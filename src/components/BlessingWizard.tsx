"use client";
import { useEffect, useState } from "react";
import { BLESSING_EFFECTS, BLESSING_THEMES, PERSONALITIES, PRESET_AMOUNTS_NAIRA, REQUEST_STYLES } from "@/lib/domain/blessing-options";
import type { BlessingErrors, NewBlessingInput } from "@/lib/domain/blessing-types";
import { BLESSING_LIMITS, BLESSING_STEP_FIELDS, validateBlessingStep } from "@/lib/domain/blessing-validation";
import { formatNaira, nairaToKobo } from "@/lib/domain/money";
import { labelOf } from "@/lib/domain/options";
import { blessingTemplate } from "@/lib/domain/templates";
import type { Season } from "@/lib/domain/types";
import { AiAssist } from "./AiAssist";
import { BlessingView } from "./BlessingView";
import { Choices, MultiChoices } from "./Choices";

type Draft = Omit<Partial<NewBlessingInput>, "effects" | "suggestedAmounts" | "givingEnabled"> & {
  effects: string[]; suggestedAmounts: number[]; givingEnabled: boolean;
};
const KEY = "dcfm-blessing-draft-v1";
const TITLES = ["You & Vibe", "Request Message", "Theme & Effects", "Blessing Setup", "Preview & Publish"];
const INITIAL: Draft = { effects: [], givingEnabled: true, suggestedAmounts: [...PRESET_AMOUNTS_NAIRA], theme: "nigerian-christmas-celebration" };

export function BlessingWizard({ season }: { season: Season }) {
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<Draft>(INITIAL);
  const [errors, setErrors] = useState<BlessingErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<{ url: string; editUrl: string } | null>(null);

  useEffect(() => {
    try { const s = localStorage.getItem(KEY); if (s) setDraft({ ...INITIAL, ...JSON.parse(s) }); } catch { /* fresh start */ }
  }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(draft)); } catch { /* ignore */ } }, [draft]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setDraft((d) => ({ ...d, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const err = (k: keyof NewBlessingInput) => errors[k] && <div className="err" role="alert">{errors[k]}</div>;

  const next = () => {
    const e = validateBlessingStep(step as 1 | 2 | 3 | 4, draft);
    setErrors(e);
    if (!Object.keys(e).length) setStep((s) => s + 1);
  };

  async function publish() {
    setBusy(true); setFailure(null);
    try {
      const res = await fetch("/api/blessings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const body = await res.json().catch(() => ({}));
      if (res.status === 422) {
        setErrors(body.fields ?? {});
        const bad = Object.keys(body.fields ?? {})[0] as keyof NewBlessingInput | undefined;
        setFailure("Some details need fixing. Go back and check the highlighted fields.");
        if (bad) setStep(([1, 2, 3, 4] as const).find((s) => BLESSING_STEP_FIELDS[s].includes(bad)) ?? 1);
      } else if (!res.ok) {
        setFailure("We couldn't publish your page right now. Your details are safely saved. Please retry.");
      } else {
        setDone({ url: body.url, editUrl: body.editUrl });
        try { localStorage.removeItem(KEY); } catch { /* ignore */ }
      }
    } catch { setFailure("Network problem. Your details are safely saved. Please retry."); }
    finally { setBusy(false); }
  }

  if (done) {
    const waText = encodeURIComponent(`🎁 Do Christmas for ${draft.displayName}! Take a look: ${done.url}`);
    return (
      <div className="stack" data-testid="blessing-published">
        <div className="card stack">
          <span className="badge">Published</span>
          <h2>Your page is live! 🎉</h2>
          <h3>Public sharing link</h3>
          <div className="share-box">
            <input type="text" readOnly value={done.url} aria-label="Public link" className="mono" onFocus={(e) => e.currentTarget.select()} />
            <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(done.url)}>Copy Link</button>
          </div>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <a className="btn secondary" href={`https://wa.me/?text=${waText}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
            <a className="btn ghost" href={done.url}>Open Visitor View</a>
          </div>
        </div>
        <div className="card stack" style={{ borderColor: "var(--error)" }}>
          <span className="badge" style={{ background: "var(--error-container)", color: "var(--error)" }}>CONFIDENTIAL</span>
          <h3>Private edit link</h3>
          <input type="text" readOnly value={done.editUrl} aria-label="Private edit link" className="mono" onFocus={(e) => e.currentTarget.select()} />
          <p className="muted">Keep this private link safe. Anyone with it can edit your page and see your totals. It is shown only once and we can't recover it, so save it now. Never share it publicly.</p>
          <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(done.editUrl)}>Copy private link</button>
        </div>
      </div>
    );
  }

  const view = {
    displayName: draft.displayName || "Your name", location: draft.location, personality: draft.personality ?? "funny-playful",
    requestMessage: draft.requestMessage || "Your message will appear here.", theme: draft.theme ?? "nigerian-christmas-celebration",
    effects: draft.effects as never[], givingEnabled: draft.givingEnabled, suggestedAmounts: draft.suggestedAmounts, season,
  };

  return (
    <div className="split">
      <div className="card">
        <div className="progress" aria-label={`Step ${step} of 5`}>
          {TITLES.map((t, i) => <span key={t} className={i + 1 < step ? "done" : i + 1 === step ? "now" : ""} />)}
        </div>
        <p className="step-no">Step {step} of 5 · {TITLES[step - 1]}</p>

        {step === 1 && (
          <div className="stack">
            <h2>Personalise your page</h2>
            <label className="field"><span>Display name or nickname</span>
              <input type="text" maxLength={BLESSING_LIMITS.name} value={draft.displayName ?? ""} onChange={(e) => set("displayName", e.target.value)} aria-invalid={!!errors.displayName} />
              {err("displayName")}</label>
            <label className="field"><span>Location <em className="muted">(optional)</em></span>
              <input type="text" maxLength={BLESSING_LIMITS.location} value={draft.location ?? ""} onChange={(e) => set("location", e.target.value)} /></label>
            <div><p style={{ margin: "0 0 6px" }}>Choose a personality</p>
              <Choices name="personality" options={PERSONALITIES} value={draft.personality} onPick={(v) => set("personality", v as never)} />{err("personality")}</div>
          </div>
        )}

        {step === 2 && (
          <div className="stack">
            <h2>Request style &amp; message</h2>
            <p className="muted">Pick a request style or write your own. We never overwrite your edited words automatically.</p>
            <Choices name="requestStyle" options={REQUEST_STYLES} value={draft.requestStyle} onPick={(v) => set("requestStyle", v as never)} />{err("requestStyle")}
            <AiAssist
              draft={draft.requestMessage ?? ""} canGenerate={!!draft.displayName && !!draft.personality && !!draft.requestStyle}
              onMessage={(m) => set("requestMessage", m)}
              build={(mode, d) => ({ kind: "blessing", mode, displayName: draft.displayName, location: draft.location, personality: draft.personality, requestStyle: draft.requestStyle, draft: mode === "improve" ? d : undefined })}
            />
            <button type="button" className="btn ghost" disabled={!draft.personality}
              onClick={() => set("requestMessage", blessingTemplate({ displayName: draft.displayName ?? "", location: draft.location, personality: draft.personality ?? "funny-playful", requestStyle: draft.requestStyle ?? "general" }, season))}>
              Insert sample for this style
            </button>
            <label className="field"><span>Your festive message</span>
              <textarea value={draft.requestMessage ?? ""} maxLength={BLESSING_LIMITS.messageMax} onChange={(e) => set("requestMessage", e.target.value)} aria-invalid={!!errors.requestMessage} />
              <small className="muted">{Array.from(draft.requestMessage ?? "").length} / {BLESSING_LIMITS.messageMax}</small>
              {err("requestMessage")}</label>
          </div>
        )}

        {step === 3 && (
          <div className="stack">
            <h2>Festive page theme &amp; effects</h2>
            <Choices name="theme" options={BLESSING_THEMES} value={draft.theme} onPick={(v) => set("theme", v as never)} />{err("theme")}
            <h3>Festive effects <em className="muted">(optional)</em></h3>
            <MultiChoices name="effects" options={BLESSING_EFFECTS} values={draft.effects} onChange={(v) => set("effects", v)} />
            <button type="button" className="btn ghost" onClick={() => set("effects", [])}>Turn effects off</button>
          </div>
        )}

        {step === 4 && (
          <div className="stack">
            <h2>Optional blessing section</h2>
            <p className="muted">Visitors can enjoy your page either way, and giving is always clearly marked as voluntary.</p>
            <label className="choice on" style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <input type="checkbox" style={{ position: "static", opacity: 1 }} checked={draft.givingEnabled} onChange={(e) => set("givingEnabled", e.target.checked)} />
              Include voluntary blessing section
            </label>
            {draft.givingEnabled && (
              <>
                <h3>Suggested amounts <em className="muted">(tap to toggle)</em></h3>
                <MultiChoices name="amounts" options={PRESET_AMOUNTS_NAIRA.map((a) => ({ value: String(a), label: formatNaira(nairaToKobo(a)) }))}
                  values={draft.suggestedAmounts.map(String)} onChange={(v) => set("suggestedAmounts", v.map(Number).sort((a, b) => a - b))} />
                <p className="muted">Visitors can also enter a custom amount. Payments are processed by Paystack, and a blessing is only counted once Paystack confirms it.</p>
              </>
            )}
            {err("suggestedAmounts")}
          </div>
        )}

        {step === 5 && (
          <div className="stack">
            <h2>Review &amp; publish your page</h2>
            <p className="muted"><b>{draft.displayName}</b>{draft.location ? ` • ${draft.location}` : ""} • {labelOf(PERSONALITIES, draft.personality ?? "")}</p>
            <p className="muted">{labelOf(BLESSING_THEMES, draft.theme ?? "")} • {draft.effects.map((e) => labelOf(BLESSING_EFFECTS, e)).join(", ") || "No effects"}</p>
            <p className="muted">{draft.givingEnabled ? `Voluntary support enabled (${draft.suggestedAmounts.map((a) => formatNaira(nairaToKobo(a))).join(", ") || "custom amount only"})` : "Giving is off. Visitors can only read your page."}</p>
            {failure && <div className="err" role="alert">{failure}</div>}
            <button className="btn primary" disabled={busy} onClick={publish}>{busy ? "Publishing…" : failure ? "Retry Publishing" : "Publish My Page"}</button>
          </div>
        )}

        <div className="nav">
          <button className="btn ghost" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>← Back</button>
          {step < 5 && <button className="btn primary" onClick={next}>Next →</button>}
        </div>
      </div>
      <aside>
        <p className="step-no">Visitor preview</p>
        <BlessingView blessing={view} preview />
      </aside>
    </div>
  );
}
