import { json } from "./http";
import type { AudioKind, VoiceRepository } from "./repo/voice-types";

export { AUDIO_LIMITS } from "./domain/audio-limits";
import { AUDIO_LIMITS } from "./domain/audio-limits";
export const VOICE_LIMITS = AUDIO_LIMITS.voice; // kept for existing imports
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Identify the container from its first bytes. We never trust the client's Content-Type. */
export function sniffAudio(b: Buffer): "audio/webm" | "audio/ogg" | "audio/mp4" | "audio/mpeg" | null {
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";           // EBML (webm)
  if (b.subarray(0, 4).toString("latin1") === "OggS") return "audio/ogg";
  if (b.subarray(4, 8).toString("latin1") === "ftyp") return "audio/mp4";                              // m4a / Safari / iOS
  if (b.subarray(0, 3).toString("latin1") === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  return null;
}

export interface VoiceDeps { voices: VoiceRepository; now?: () => Date }

const mb = (n: number) => `${n / 1_000_000} MB`;

/**
 * POST /api/voice: raw audio body.
 * Headers: x-duration-ms (required), x-audio-kind: voice|music (default voice),
 * x-rights-confirmed: true (required for music: "I own this or have permission to use it").
 * The route also carries uploaded files, not only recordings.
 */
export async function handleVoiceUpload(req: Request, deps: VoiceDeps): Promise<Response> {
  const kindHeader = req.headers.get("x-audio-kind") ?? "voice";
  if (kindHeader !== "voice" && kindHeader !== "music") return json({ error: "Unknown audio kind" }, 422);
  const kind: AudioKind = kindHeader;
  const L = AUDIO_LIMITS[kind];
  const label = kind === "music" ? "track" : "recording";

  if (Number(req.headers.get("content-length") ?? 0) > L.maxBytes) return json({ error: `That ${label} is too large (max ${mb(L.maxBytes)})` }, 413);
  const duration = Number(req.headers.get("x-duration-ms"));
  if (!Number.isInteger(duration) || duration < L.minMs || duration > L.maxMs) {
    return json({ error: `Audio must be between ${L.minMs / 1000} and ${L.maxMs / 1000} seconds` }, 422);
  }
  const now = (deps.now ?? (() => new Date()))();
  if (kind === "music" && req.headers.get("x-rights-confirmed") !== "true") {
    return json({ error: "Please confirm you own this track or have permission to use it" }, 422);
  }
  let bytes: Buffer;
  try { bytes = Buffer.from(await req.arrayBuffer()); } catch { return json({ error: `Could not read your ${label}` }, 400); }
  if (bytes.length > L.maxBytes) return json({ error: `That ${label} is too large (max ${mb(L.maxBytes)})` }, 413);
  const mime = sniffAudio(bytes);
  if (!mime) return json({ error: "That doesn't look like an audio file. Try MP3, M4A, OGG/Opus or WebM." }, 415);
  const { id } = await deps.voices.insert({ kind, mime, durationMs: duration, bytes, createdAt: now, rightsConfirmedAt: kind === "music" ? now : undefined });
  return json({ id, kind, durationMs: duration, url: `/api/voice/${id}` }, 201);
}

/** GET /api/voice/:id with Range support (Safari will not play audio without it). */
export async function handleVoiceGet(id: string, req: Request, deps: VoiceDeps): Promise<Response> {
  if (!UUID_RE.test(id)) return json({ error: "Not found" }, 404);
  const v = await deps.voices.get(id);
  if (!v) return json({ error: "Not found" }, 404);
  if (v.removed) return json({ error: "This audio was removed" }, 410);
  const total = v.bytes.length;
  const base = {
    "Content-Type": v.mime, "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=86400", "Content-Disposition": "inline",
  };
  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    let start: number, end: number;
    if (range[1] === "") { start = Math.max(0, total - Number(range[2])); end = total - 1; }
    else { start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), total - 1) : total - 1; }
    if (start >= total || start > end) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${total}` } });
    return new Response(new Uint8Array(v.bytes.subarray(start, end + 1)), {
      status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(new Uint8Array(v.bytes), { status: 200, headers: { ...base, "Content-Length": String(total) } });
}
