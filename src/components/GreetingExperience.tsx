"use client";
import { useRef, useState } from "react";
import { MUSIC, OPENINGS, labelOf } from "@/lib/domain/options";
import type { PublicGreeting } from "@/lib/service";
import { ReportBox } from "./ReportBox";

export type Stage = "closed" | "open" | "ending";
type View = Pick<PublicGreeting, "recipientName" | "senderName" | "message" | "theme" | "opening" | "effect" | "music" | "intensity" | "season" | "surpriseMessage" | "nickname"> & { voiceUrl?: string; musicUrl?: string; hasUploadedAudio?: boolean; slug?: string };

const FX_ICON: Record<string, string> = { confetti: "🎉", lights: "✨", snow: "❄️", fireworks: "🎆", hearts: "💖", particles: "✦" };
const COUNT = { subtle: 4, balanced: 7, celebratory: 11 } as const;
const OPEN_ICON: Record<string, string> = { envelope: "✉️", gift: "🎁", card: "📖", "magical-reveal": "🪄" };

export function GreetingExperience({ greeting, initialStage }: { greeting: View; initialStage?: Stage }) {
  const immediate = greeting.opening === "immediate";
  const [stage, setStage] = useState<Stage>(initialStage ?? (immediate ? "open" : "closed"));
  const [audioFailed, setAudioFailed] = useState(false);
  const music = useRef<HTMLAudioElement>(null);
  const musicWasPlaying = useRef(false);
  const hasMusic = !!greeting.musicUrl;
  const musicLabel = greeting.music === "custom" ? "Custom track" : labelOf(MUSIC, greeting.music);
  const fx = greeting.effect !== "none" ? FX_ICON[greeting.effect] : null;
  const wish = greeting.season === "odun" ? "Happy New Year" : "Merry Christmas";

  return (
    <section className={`exp theme-${greeting.theme}`} aria-live="polite" data-stage={stage}>
      {fx && stage !== "closed" && (
        <div className="fx" aria-hidden="true">
          {Array.from({ length: COUNT[greeting.intensity as keyof typeof COUNT] ?? 7 }, (_, i) => <span key={i}>{fx}</span>)}
        </div>
      )}

      {hasMusic && !audioFailed && (
        <audio
          ref={music} loop preload="auto" controls hidden={stage === "closed"}
          src={greeting.musicUrl} aria-label={`Background music: ${musicLabel}`}
          onError={() => setAudioFailed(true)}
        />
      )}

      {stage === "closed" && (
        <>
          <h2>A festive surprise for {greeting.recipientName}</h2>
          <p>From {greeting.senderName}. Tap below to open it.</p>
          <div className="envelope" aria-hidden="true">{OPEN_ICON[greeting.opening] ?? "✉️"}</div>
          <button className="btn primary" onClick={() => { setStage("open"); music.current?.play().catch(() => {}); }}>
            {labelOf(OPENINGS, greeting.opening)}
          </button>
        </>
      )}

      {stage === "open" && (
        <div className="reveal" style={{ display: "contents" }}>
          <h2>{wish}, {greeting.nickname || greeting.recipientName}!</h2>
          <p className="message">{greeting.message}</p>
          {hasMusic && (
            <p className="mono">{audioFailed ? "♪ Music couldn't be loaded" : `♪ ${musicLabel}`}</p>
          )}
          {greeting.voiceUrl && (
            <div className="stack" style={{ textAlign: "center" }}>
              <p className="mono">🎙 A voice message from {greeting.senderName}</p>
              <audio
                controls preload="none" src={greeting.voiceUrl} aria-label={`Voice message from ${greeting.senderName}`}
                onPlay={() => { musicWasPlaying.current = !!music.current && !music.current.paused; music.current?.pause(); }}
                onPause={() => { if (musicWasPlaying.current) { musicWasPlaying.current = false; music.current?.play().catch(() => {}); } }}
              />
            </div>
          )}
          <button className="btn secondary" onClick={() => setStage("ending")}>Continue to surprise ending →</button>
        </div>
      )}

      {stage === "ending" && (
        <div className="reveal" style={{ display: "contents" }}>
          <h2>One more thing…</h2>
          <p className="message">
            {greeting.surpriseMessage || `${greeting.senderName} wishes you and yours a blessed season. Go and enjoy it!`}
          </p>
          <p className="sig">With love, {greeting.senderName}</p>
          <button className="btn ghost" onClick={() => setStage("open")}>← Read it again</button>
        </div>
      )}
      {greeting.hasUploadedAudio && greeting.slug && stage !== "closed" && <ReportBox slug={greeting.slug} />}
    </section>
  );
}
