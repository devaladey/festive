"use client";
import { useEffect, useState, type ComponentProps } from "react";
import {
  EFFECTS, INTENSITIES, MUSIC, OPENINGS, RELATIONSHIPS, STYLES, THEMES, labelOf,
} from "@/lib/domain/options";
import { draftMessage, whatsappShareUrl } from "@/lib/domain/templates";
import { LIMITS, STEPS, STEP_FIELDS, validateStep, type Step } from "@/lib/domain/validation";
import type { FieldErrors, NewGreetingInput, Season } from "@/lib/domain/types";
import { AiAssist } from "./AiAssist";
import { Choices } from "./Choices";
import { GreetingExperience } from "./GreetingExperience";
import { MusicUploader } from "./MusicUploader";
import { VoiceRecorder } from "./VoiceRecorder";

type Draft = Partial<Record<keyof NewGreetingInput, string>>;
// The exact shape GreetingExperience expects, taken from the component itself.
type GreetingView = ComponentProps<typeof GreetingExperience>["greeting"];
type DraftStyle = Parameters<typeof draftMessage>[0]["style"];

const DRAFT_KEY = "dcfm-draft-v1";
const TITLES = ["People", "Style", "Message", "Music & Voice", "Experience", "Preview"];
const INITIAL: Draft = { music: "none", effect: "none", intensity: "balanced", opening: "envelope", theme: "classic-christmas" };

export function Wizard({ season }: { season: Season }) {
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<Draft>(INITIAL);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<{ url: string } | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [restored, setRestored] = useState(false);

  // Restore an unfinished draft saved on this device.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) setDraft({ ...INITIAL, ...JSON.parse(saved) });
    } catch { /* storage unavailable: start fresh */ }
    setRestored(true);
  }, []);
  // Only save after the restore has run, so defaults never overwrite a saved draft.
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* ignore */ }
  }, [draft, restored]);

  const set = (k: keyof NewGreetingInput, v: string) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const text = (k: keyof NewGreetingInput, label: string, hint?: string, max?: number) => (
    <label className="field">
      <span>{label}{hint && <em className="muted"> ({hint})</em>}</span>
      <input type="text" value={draft[k] ?? ""} maxLength={max} onChange={(e) => set(k, e.target.value)} aria-invalid={!!errors[k]} />
      {errors[k] && <div className="err" role="alert">{errors[k]}</div>}
    </label>
  );
  const err = (k: keyof NewGreetingInput) => errors[k] && <div className="err" role="alert">{errors[k]}</div>;

  const next = () => {
    const e = validateStep(step as Step, draft);
    setErrors(e);
    if (Object.keys(e).length === 0) setStep((s) => s + 1);
  };

  async function publish() {
    setBusy(true); setFailure(null);
    try {
      const res = await fetch("/api/greetings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const body = await res.json();
      if (res.status === 422) {
        setErrors(body.fields ?? {});
        const bad = Object.keys(body.fields ?? {})[0] as keyof NewGreetingInput | undefined;
        setFailure("Some details need fixing. Go back and check the highlighted fields.");
        if (bad) setStep(STEPS.find((s) => STEP_FIELDS[s].includes(bad)) ?? 1);
      } else if (!res.ok) {
        setFailure("We couldn't publish your greeting right now. Please try again.");
      } else {
        setDone({ url: body.url });
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      }
    } catch {
      setFailure("Network problem. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  if (done) {
    const wa = whatsappShareUrl(done.url, draft.recipientName ?? "", draft.senderName ?? "");
    return (
      <div className="card stack" data-testid="published">
        <span className="badge">Published</span>
        <h2>Your greeting is live! 🎉</h2>
        <p className="muted">Share this link. {draft.recipientName} can open it right away, no login needed.</p>
        <div className="share-box">
          <input type="text" readOnly value={done.url} aria-label="Greeting link" className="mono" onFocus={(e) => e.currentTarget.select()} />
          <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(done.url)}>Copy link</button>
        </div>
        <div className="row" style={{ justifyContent: "flex-start" }}>
          <a className="btn secondary" href={wa} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
          <a className="btn ghost" href={done.url}>Open it</a>
        </div>
      </div>
    );
  }

  const preview = {
    recipientName: draft.recipientName || "Your friend",
    senderName: draft.senderName || "You",
    nickname: draft.nickname || undefined,
    message: draft.message || "Your message will appear here.",
    theme: (draft.theme ?? "classic-christmas") as GreetingView["theme"],
    opening: (draft.opening ?? "envelope") as GreetingView["opening"],
    effect: (draft.effect ?? "none") as GreetingView["effect"],
    music: (draft.music ?? "none") as GreetingView["music"],
    intensity: (draft.intensity ?? "balanced") as GreetingView["intensity"],
    season,
    surpriseMessage: draft.surpriseMessage || undefined,
    voiceUrl: draft.voiceNoteId ? `/api/voice/${draft.voiceNoteId}` : undefined,
    musicUrl: draft.customMusicId
      ? `/api/voice/${draft.customMusicId}`
      : draft.music && draft.music !== "none" && draft.music !== "custom"
        ? `/audio/${draft.music}.mp3`
        : undefined,
  };

  return (
    <div className="split">
      <div className="card">
        <div className="progress" aria-label={`Step ${step} of 6`}>
          {TITLES.map((t, i) => <span key={t} className={i + 1 < step ? "done" : i + 1 === step ? "now" : ""} />)}
        </div>
        <p className="step-no">Step {step} of 6 · {TITLES[step - 1]}</p>

        {step === 1 && (
          <div className="stack">
            <h2>First, who is this greeting for?</h2>
            {text("recipientName", "Who are you sending this to?", undefined, LIMITS.name)}
            {text("senderName", "And who is sending the greeting?", undefined, LIMITS.name)}
            <div><p style={{ margin: "0 0 6px" }}>What's your relationship with them?</p>
              <Choices name="relationship" options={RELATIONSHIPS} value={draft.relationship} onPick={(v) => set("relationship", v)} />{err("relationship")}</div>
            {text("nickname", "What do you commonly call them?", "optional", LIMITS.nickname)}
          </div>
        )}

        {step === 2 && (
          <div className="stack">
            <h2>What kind of feeling should your greeting leave?</h2>
            <Choices name="style" options={STYLES} value={draft.style} onPick={(v) => set("style", v)} />{err("style")}
          </div>
        )}

        {step === 3 && (
          <div className="stack">
            <h2>Let's put your feelings into words.</h2>
            <AiAssist
              draft={draft.message ?? ""}
              canGenerate={!!draft.style}
              onMessage={(m) => set("message", m)}
              build={(mode, d) => ({
                kind: "greeting", mode, recipientName: draft.recipientName, senderName: draft.senderName,
                relationship: draft.relationship, style: draft.style, nickname: draft.nickname, draft: mode === "improve" ? d : undefined,
              })}
            />
            <button type="button" className="btn ghost" disabled={!draft.style}
              onClick={() => set("message", draftMessage({ recipientName: draft.recipientName ?? "", senderName: draft.senderName ?? "", nickname: draft.nickname, style: draft.style as DraftStyle }, season))}>
              Insert a sample for my style
            </button>
            <label className="field"><span>Your greeting message</span>
              <textarea value={draft.message ?? ""} maxLength={LIMITS.messageMax} onChange={(e) => set("message", e.target.value)} aria-invalid={!!errors.message} />
              <small className="muted">{Array.from(draft.message ?? "").length} / {LIMITS.messageMax}</small>
              {err("message")}</label>
          </div>
        )}

        {step === 4 && (
          <div className="stack">
            <h2>Let's give your greeting a voice.</h2>
            <p className="muted">Background music and a voice message are both optional.</p>
            <Choices name="music" options={MUSIC} value={draft.music}
              onPick={(v) => setDraft((d) => ({ ...d, music: v, customMusicId: undefined }))} />
            <h3>Or use your own track</h3>
            <MusicUploader value={draft.customMusicId}
              onChange={(id) => setDraft((d) => ({ ...d, customMusicId: id, music: id ? "custom" : "none" }))} />
            {err("customMusicId")}{err("music")}
            <h3>Voice message</h3>
            <VoiceRecorder value={draft.voiceNoteId} onChange={(id) => setDraft((d) => ({ ...d, voiceNoteId: id }))} />
            {err("voiceNoteId")}
          </div>
        )}

        {step === 5 && (
          <div className="stack">
            <h2>Let's make the moment unforgettable.</h2>
            <h3>Visual theme</h3><Choices name="theme" options={THEMES} value={draft.theme} onPick={(v) => set("theme", v)} />
            <h3>How should it open?</h3><Choices name="opening" options={OPENINGS} value={draft.opening} onPick={(v) => set("opening", v)} />
            <h3>Visual effects</h3><Choices name="effect" options={EFFECTS} value={draft.effect} onPick={(v) => set("effect", v)} />
            <Choices name="intensity" options={INTENSITIES} value={draft.intensity} onPick={(v) => set("intensity", v)} />
            <label className="field"><span>Surprise ending <em className="muted">(optional)</em></span>
              <textarea style={{ minHeight: 90 }} value={draft.surpriseMessage ?? ""} maxLength={LIMITS.surprise} onChange={(e) => set("surpriseMessage", e.target.value)} />
              {err("surpriseMessage")}</label>
          </div>
        )}

        {step === 6 && (
          <div className="stack">
            <h2>Your greeting is ready!</h2>
            <p className="muted">
              For <b>{draft.recipientName}</b> · {labelOf(STYLES, draft.style ?? "")} · {labelOf(THEMES, draft.theme ?? "")} · {labelOf(MUSIC, draft.music ?? "none")}
            </p>
            {failure && <div className="err" role="alert">{failure}</div>}
            <button className="btn primary" disabled={busy} onClick={publish}>{busy ? "Publishing…" : "Publish & get my link"}</button>
          </div>
        )}

        <div className="nav">
          <button className="btn ghost" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>← Back</button>
          {step < 6 && <button className="btn primary" onClick={next}>Continue →</button>}
          {step === 6 && <button className="btn ghost" onClick={() => setPreviewKey((k) => k + 1)}>Replay preview</button>}
        </div>
      </div>

      <aside>
        <p className="step-no">Live preview</p>
        <GreetingExperience key={`${previewKey}-${preview.theme}-${preview.opening}-${step >= 6}`} greeting={preview} initialStage={step >= 6 ? "closed" : "open"} />
      </aside>
    </div>
  );
}