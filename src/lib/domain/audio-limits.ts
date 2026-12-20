// Shared by the server (enforcement) and the browser (friendly early errors).
export const AUDIO_LIMITS = {
  voice: { maxBytes: 1_500_000, minMs: 500, maxMs: 45_000 },
  music: { maxBytes: 5_000_000, minMs: 5_000, maxMs: 120_000 },
} as const;
export type AudioKindName = keyof typeof AUDIO_LIMITS;

const MB = (n: number) => `${n / 1_000_000} MB`;
const SEC = (ms: number) => (ms % 1000 === 0 ? `${ms / 1000}` : `${(ms / 1000).toFixed(1)}`);

/** Friendly pre-upload check. The server re-checks everything; this only saves a round trip. */
export function checkAudio(kind: AudioKindName, sizeBytes: number, durationMs: number):
  { ok: true; durationMs: number } | { ok: false; error: string } {
  const L = AUDIO_LIMITS[kind];
  const what = kind === "music" ? "track" : "voice message";
  if (sizeBytes > L.maxBytes) return { ok: false, error: `That ${what} is too large (${(sizeBytes / 1_000_000).toFixed(1)} MB). The maximum is ${MB(L.maxBytes)}.` };
  if (!Number.isFinite(durationMs) || durationMs <= 0) return { ok: false, error: `We couldn't read that file. Try an MP3, M4A, OGG or WebM ${what}.` };
  if (durationMs < L.minMs) return { ok: false, error: `That ${what} is too short. It needs at least ${SEC(L.minMs)} seconds.` };
  if (durationMs > L.maxMs) return { ok: false, error: `That ${what} is ${Math.round(durationMs / 1000)} seconds long. The maximum is ${SEC(L.maxMs)} seconds, so please trim it and try again.` };
  return { ok: true, durationMs: Math.round(durationMs) };
}
