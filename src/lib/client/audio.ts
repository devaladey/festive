import { checkAudio, type AudioKindName } from "../domain/audio-limits";

/** Reads a file's duration in the browser (ms). Rejects if the browser can't decode it. */
export function readDurationMs(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    let settled = false;
    const finish = (ms: number) => {
      if (settled) return;
      settled = true; URL.revokeObjectURL(url);
      ms > 0 && Number.isFinite(ms) ? resolve(ms) : reject(new Error("unreadable"));
    };
    a.preload = "metadata";
    a.onloadedmetadata = () => finish(a.duration * 1000);
    a.onerror = () => finish(-1);
    setTimeout(() => finish(-1), 8000);
    a.src = url;
  });
}

/** Validate a chosen file, then upload it. Throws Error(message) with a user-friendly message. */
export async function uploadAudioFile(file: File, kind: AudioKindName, rightsConfirmed = false): Promise<{ id: string }> {
  let ms = -1;
  try { ms = await readDurationMs(file); } catch { /* checkAudio reports it */ }
  const check = checkAudio(kind, file.size, ms);
  if (!check.ok) throw new Error(check.error);
  const res = await fetch("/api/voice", {
    method: "POST",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "x-duration-ms": String(check.durationMs), "x-audio-kind": kind,
      ...(kind === "music" && rightsConfirmed ? { "x-rights-confirmed": "true" } : {}),
    },
    body: file,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Upload failed. Please try again.");
  return { id: body.id as string };
}
