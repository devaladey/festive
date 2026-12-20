"use client";
import { useRef, useState } from "react";
import { AUDIO_LIMITS } from "@/lib/domain/audio-limits";
import { uploadAudioFile } from "@/lib/client/audio";

/** "Use your own track": the file picker stays locked until the person confirms they have the rights. */
export function MusicUploader({ value, onChange }: { value?: string; onChange: (id: string | undefined) => void }) {
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null); setBusy(true);
    try {
      const { id } = await uploadAudioFile(file, "music", rights);
      setName(file.name); onChange(id);
    } catch (e: any) { setError(e?.message ?? "Upload failed. Please try again."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  return (
    <div className="stack" data-testid="music-uploader">
      {value ? (
        <div className="stack">
          <p className="mono">♪ Using your own track{name ? `: ${name}` : ""}</p>
          <audio controls src={`/api/voice/${value}`} preload="metadata" aria-label="Your uploaded track" />
          <button type="button" className="btn ghost" onClick={() => { setName(null); onChange(undefined); }}>Remove my track</button>
        </div>
      ) : (
        <>
          <label className="choice" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <input type="checkbox" style={{ position: "static", opacity: 1, marginTop: 4 }} checked={rights} onChange={(e) => setRights(e.target.checked)} />
            <span>I own this track or have permission to use it, and I'm happy for it to play on my greeting.</span>
          </label>
          <button type="button" className="btn secondary" disabled={!rights || busy} onClick={() => input.current?.click()}>
            {busy ? "Uploading…" : "⬆ Upload a track"}
          </button>
          <input ref={input} type="file" hidden aria-label="Choose a music file" accept="audio/mpeg,audio/mp4,audio/ogg,audio/webm,.mp3,.m4a,.ogg,.opus,.webm" onChange={(e) => pick(e.target.files?.[0])} />
          <small className="muted">MP3, M4A, OGG or WebM · {AUDIO_LIMITS.music.minMs / 1000} to {AUDIO_LIMITS.music.maxMs / 1000} seconds · up to {AUDIO_LIMITS.music.maxBytes / 1_000_000} MB. It loops behind your message.</small>
        </>
      )}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
