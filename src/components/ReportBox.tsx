"use client";
import { useState } from "react";

/** Lets a recipient flag a greeting that carries uploaded audio (e.g. a track they object to). */
export function ReportBox({ slug }: { slug: string }) {
  const [state, setState] = useState<"closed" | "open" | "sending" | "sent">("closed");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null); setState("sending");
    try {
      const res = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, reason }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setState("open"); return setError(body.fields?.reason ?? body.error ?? "We couldn't send your report. Please try again."); }
      setState("sent");
    } catch { setState("open"); setError("Network problem. Please try again."); }
  }

  if (state === "sent") return <p role="status" className="muted" style={{ color: "inherit", opacity: 0.85 }}>Thank you. We'll review this greeting.</p>;
  if (state === "closed") return <button type="button" className="btn ghost" style={{ fontSize: 13, padding: "6px 14px", color: "inherit", borderColor: "currentColor", opacity: 0.8 }} onClick={() => setState("open")}>Report this greeting</button>;
  return (
    <div className="stack" style={{ width: "100%", maxWidth: 420, textAlign: "left" }}>
      <label className="field"><span style={{ color: "inherit" }}>What's wrong with this greeting?</span>
        <textarea style={{ minHeight: 80 }} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      {error && <div className="err" role="alert" style={{ color: "#ffd6d2" }}>{error}</div>}
      <div className="row" style={{ justifyContent: "flex-start" }}>
        <button type="button" className="btn primary" disabled={state === "sending"} onClick={send}>{state === "sending" ? "Sending…" : "Send report"}</button>
        <button type="button" className="btn ghost" style={{ color: "inherit", borderColor: "currentColor" }} onClick={() => setState("closed")}>Cancel</button>
      </div>
    </div>
  );
}
