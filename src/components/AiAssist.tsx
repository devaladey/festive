"use client";
import { useState } from "react";

type Props = {
  /** Builds the request body for the AI endpoint. */
  build: (mode: "generate" | "improve", draft: string) => Record<string, unknown>;
  draft: string;
  minDraft?: number;
  canGenerate: boolean;
  onMessage: (text: string) => void;
};

/** "Write with AI" + "Improve my draft". Never overwrites silently: the previous text can be restored. */
export function AiAssist({ build, draft, minDraft = 10, canGenerate, onMessage }: Props) {
  const [busy, setBusy] = useState<null | "generate" | "improve">(null);
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [undo, setUndo] = useState<string | null>(null);

  async function run(mode: "generate" | "improve") {
    setBusy(mode); setNote(null); setFailed(false);
    try {
      const res = await fetch("/api/ai/message", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(build(mode, draft)) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setUndo(draft || null);
        onMessage(body.message);
        setNote(body.source === "template" ? "AI isn't available right now, so we filled in a starter message you can edit." : "Done! Edit anything you like.");
      } else if (res.status === 429) {
        setFailed(true); setNote(`You're going fast! Try again in ${res.headers.get("retry-after") ?? "a few"} seconds.`);
      } else {
        setFailed(true); setNote(body.error ?? "Something went wrong. Please try again.");
      }
    } catch {
      setFailed(true); setNote("Network problem. Check your connection and try again.");
    } finally { setBusy(null); }
  }

  return (
    <div className="stack" style={{ marginTop: 0 }}>
      <div className="row" style={{ justifyContent: "flex-start" }}>
        <button type="button" className="btn ghost" disabled={!canGenerate || busy !== null} onClick={() => run("generate")}>
          {busy === "generate" ? "Writing…" : "✨ Write it with AI"}
        </button>
        <button type="button" className="btn ghost" disabled={Array.from(draft).length < minDraft || busy !== null} onClick={() => run("improve")}>
          {busy === "improve" ? "Improving…" : "Improve my draft"}
        </button>
        {undo !== null && <button type="button" className="btn ghost" onClick={() => { onMessage(undo); setUndo(null); setNote("Restored your previous text."); }}>↩ Undo</button>}
      </div>
      {note && <p role="status" className={failed ? "err" : "muted"} style={{ margin: 0 }}>{note}</p>}
    </div>
  );
}
