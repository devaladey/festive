"use client";
import { useEffect, useRef, useState } from "react";
import { AUDIO_LIMITS } from "@/lib/domain/audio-limits";
import { uploadAudioFile } from "@/lib/client/audio";

const MAX_MS = 45_000;
const MIN_MS = 800;
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
type Phase = "idle" | "recording" | "uploading" | "error";

export function VoiceRecorder({ value, onChange }: { value?: string; onChange: (id: string | undefined) => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const release = () => {
    if (tick.current) clearInterval(tick.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => release, []);

  const supported = typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

  async function start() {
    setError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(s, mimeType ? { mimeType } : undefined);
      rec.current = r; chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => finish(r.mimeType);
      r.start();
      startedAt.current = performance.now();
      setSecs(0); setPhase("recording");
      tick.current = setInterval(() => {
        const ms = performance.now() - startedAt.current;
        setSecs(Math.floor(ms / 1000));
        if (ms >= MAX_MS) stop();
      }, 250);
    } catch (e: any) {
      release();
      setPhase("error");
      setError(e?.name === "NotAllowedError" ? "Microphone access was blocked. Allow it in your browser settings and try again." : "We couldn't access a microphone on this device.");
    }
  }

  async function uploadFile(file: File | undefined) {
    if (!file) return;
    setError(null); setPhase("uploading");
    try { const { id } = await uploadAudioFile(file, "voice"); onChange(id); setPhase("idle"); }
    catch (e: any) { setPhase("error"); setError(e?.message ?? "Upload failed. Please try again."); }
    finally { if (fileInput.current) fileInput.current.value = ""; }
  }

  function stop() { if (rec.current?.state === "recording") rec.current.stop(); }

  async function finish(mime: string) {
    const ms = Math.round(performance.now() - startedAt.current);
    release();
    if (ms < MIN_MS) { setPhase("error"); setError("That was too short. Hold on a little longer."); return; }
    setPhase("uploading");
    try {
      const blob = new Blob(chunks.current, { type: mime });
      const res = await fetch("/api/voice", { method: "POST", headers: { "Content-Type": blob.type || "audio/webm", "x-duration-ms": String(Math.min(ms, MAX_MS)) }, body: blob });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Upload failed");
      onChange(body.id); setPhase("idle");
    } catch (e: any) {
      setPhase("error"); setError(e?.message ?? "We couldn't save your recording. Please try again.");
    }
  }

  const uploadButton = (
    <>
      <button type="button" className="btn ghost" disabled={phase === "recording" || phase === "uploading"} onClick={() => fileInput.current?.click()}>⬆ Upload a file</button>
      <input ref={fileInput} type="file" hidden aria-label="Choose a voice message file" accept="audio/mpeg,audio/mp4,audio/ogg,audio/webm,.mp3,.m4a,.ogg,.opus,.webm" onChange={(e) => uploadFile(e.target.files?.[0])} />
    </>
  );
  if (!supported) return (
    <div className="stack" data-testid="voice-recorder">
      <p className="muted">Your browser can't record audio, but you can upload a voice note instead.</p>
      <div>{uploadButton}</div>
      {phase === "error" && <p className="err" role="alert">{error}</p>}
    </div>
  );

  return (
    <div className="stack" data-testid="voice-recorder">
      {value && phase !== "recording" && (
        <div className="stack">
          <audio controls src={`/api/voice/${value}`} preload="metadata" aria-label="Your recorded voice message" />
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button type="button" className="btn ghost" onClick={start}>Re-record</button>
            {uploadButton}
            <button type="button" className="btn ghost" onClick={() => onChange(undefined)}>Remove</button>
          </div>
        </div>
      )}
      {!value && phase === "idle" && (
        <div className="row" style={{ justifyContent: "flex-start" }}>
          <button type="button" className="btn secondary" onClick={start}>🎙 Record a voice message</button>
          {uploadButton}
        </div>
      )}
      {phase === "recording" && (
        <div className="row" style={{ justifyContent: "flex-start", alignItems: "center" }}>
          <span className="mono" role="timer" aria-live="off">● {secs}s / {MAX_MS / 1000}s</span>
          <button type="button" className="btn primary" onClick={stop}>Stop</button>
        </div>
      )}
      {phase === "uploading" && <p className="muted" role="status">Saving your recording…</p>}
      {phase === "error" && (
        <div>
          <p className="err" role="alert">{error}</p>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button type="button" className="btn ghost" onClick={start}>Try recording again</button>
            {uploadButton}
          </div>
        </div>
      )}
      <small className="muted">Record or upload (MP3, M4A, OGG, WebM) up to {AUDIO_LIMITS.voice.maxMs / 1000} seconds. Your audio is only shared through your greeting link.</small>
    </div>
  );
}
