"use client";
import { useEffect, useRef, useState } from "react";
import { formatNaira, MAX_NAIRA, MIN_NAIRA, nairaToKobo, validateAmountNaira } from "@/lib/domain/money";
import { labelOf } from "@/lib/domain/options";
import { PERSONALITIES } from "@/lib/domain/blessing-options";
import type { PublicBlessing } from "@/lib/blessing-service";

type View = Pick<PublicBlessing, "displayName" | "location" | "personality" | "requestMessage" | "theme" | "effects" | "givingEnabled" | "suggestedAmounts" | "season">;
const FX: Record<string, string> = { confetti: "🎉", sparkles: "✨", fireworks: "🎆", lights: "💡" };
const firstName = (n: string) => n.replace(/["“”]/g, "").trim().split(/\s+/)[0] || n;

/** The public blessing page. `preview` renders the same card with giving disabled (used in the creator). */
export function BlessingView({ blessing, initialRef, preview = false }: { blessing: View & { slug?: string }; initialRef?: string; preview?: boolean }) {
  const [ref, setRef] = useState<string | undefined>(initialRef);
  const emoji = blessing.effects.map((e) => FX[e]).filter(Boolean);
  const brand = blessing.season === "odun" ? "Do Odun for Me" : "Do Christmas for Me";
  return (
    <div className="stack">
      <section className={`exp bless theme-b-${blessing.theme}`} data-testid="blessing-card">
        {emoji.length > 0 && <div className="fx" aria-hidden="true">{emoji.flatMap((e, i) => [0, 1, 2].map((k) => <span key={`${i}${k}`}>{e}</span>))}</div>}
        <span className="badge gold">{brand}!</span>
        <h1 style={{ fontSize: 32, lineHeight: "38px" }}>{blessing.displayName}</h1>
        <p className="mono">{[blessing.location, labelOf(PERSONALITIES, blessing.personality)].filter(Boolean).join(" • ")}</p>
        <p className="message">{blessing.requestMessage}</p>
        <p className="muted" style={{ color: "inherit", opacity: 0.85 }}>Thank you for stopping by. Whether you give or just cheer me on, I appreciate you!</p>
      </section>
      {blessing.givingEnabled && (
        <GiveBox key={ref ?? "ready"} slug={blessing.slug ?? ""} name={firstName(blessing.displayName)} amounts={blessing.suggestedAmounts}
          initialRef={ref} preview={preview} onReset={() => setRef(undefined)} />
      )}
    </div>
  );
}

type Phase = "ready" | "starting" | "pending" | "confirmed" | "failed" | "stale";

function GiveBox({ slug, name, amounts, initialRef, preview, onReset }: {
  slug: string; name: string; amounts: number[]; initialRef?: string; preview: boolean; onReset: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(amounts.includes(5000) ? 5000 : amounts[0] ?? null);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>(initialRef ? "pending" : "ready");
  const tries = useRef(0);

  const amount = custom.trim() !== "" ? Number(custom.replace(/,/g, "")) : picked;
  const check = amount == null ? { ok: false as const, error: "Pick an amount" } : validateAmountNaira(amount);

  // Returning from checkout: poll until the provider has confirmed (or failed) the payment.
  useEffect(() => {
    if (!initialRef) return;
    let stop = false;
    const poll = async () => {
      if (stop) return;
      try {
        const res = await fetch(`/api/contributions/${initialRef}`);
        const body = await res.json().catch(() => null);
        if (res.ok && body?.blessing?.slug === slug) {
          if (body.status === "confirmed") return setPhase("confirmed");
          if (body.status === "failed") return setPhase("failed");
        } else if (res.status === 404) return setPhase("failed");
      } catch { /* keep polling */ }
      if (++tries.current >= 40) return setPhase("stale"); // ~2 minutes
      setTimeout(poll, 3000);
    };
    poll();
    return () => { stop = true; };
  }, [initialRef, slug]);

  async function give() {
    if (!check.ok) return setError(check.error);
    setError(null); setPhase("starting");
    try {
      const res = await fetch(`/api/blessings/${slug}/contributions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountNaira: check.naira }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setPhase("ready"); return setError(body.error ?? "We couldn't start the payment. Please try again."); }
      window.location.assign(body.checkoutUrl);
    } catch { setPhase("ready"); setError("Network problem. Check your connection and try again."); }
  }

  if (phase === "pending" || phase === "stale") return (
    <div className="card stack" role="status" data-testid="state-pending">
      <h3>⏳ Payment pending confirmation</h3>
      <p className="muted">{phase === "stale"
        ? "We're still waiting for the payment provider. You can close this page. If your payment went through, it will be recorded."
        : "Waiting for payment provider confirmation. We will only mark this blessing complete once the provider confirms it."}</p>
      <button className="btn ghost" onClick={onReset}>Cancel &amp; return</button>
    </div>
  );
  if (phase === "confirmed") return (
    <div className="card stack" role="status" data-testid="state-confirmed">
      <h3>✅ Blessing confirmed!</h3>
      <p className="muted">Payment provider confirmed your blessing for {name}. Thank you for spreading festive joy!</p>
    </div>
  );
  if (phase === "failed") return (
    <div className="card stack" role="alert" data-testid="state-failed">
      <h3>Payment could not be completed</h3>
      <p className="muted">The payment provider did not confirm this transaction. No blessing was recorded.</p>
      <button className="btn primary" onClick={onReset}>Try Again</button>
    </div>
  );

  return (
    <div className="card stack" data-testid="give-box">
      <span className="badge">100% Voluntary</span>
      <h2>Bless {name}</h2>
      <p className="muted">Giving is completely optional. Pick an amount below or enter your own if you'd like to support.</p>
      <div className="choices" role="radiogroup" aria-label="Blessing amount">
        {amounts.map((a) => (
          <label key={a} className={`choice ${custom === "" && picked === a ? "on" : ""}`}>
            <input type="radio" name="amount" checked={custom === "" && picked === a} onChange={() => { setPicked(a); setCustom(""); setError(null); }} />
            {formatNaira(nairaToKobo(a))}
          </label>
        ))}
      </div>
      <label className="field"><span>Or enter custom amount (₦)</span>
        <input type="text" inputMode="numeric" value={custom} placeholder={`${MIN_NAIRA.toLocaleString()} to ${MAX_NAIRA.toLocaleString()}`}
          onChange={(e) => { setCustom(e.target.value.replace(/[^\d,]/g, "")); setError(null); }} />
      </label>
      {error && <div className="err" role="alert">{error}</div>}
      <button className="btn primary" disabled={preview || phase === "starting"} onClick={give}>
        {phase === "starting" ? "Taking you to secure checkout…" : preview ? "Preview only" : `Bless ${name}${check.ok ? ` (${formatNaira(nairaToKobo(check.naira))})` : ""}`}
      </button>
      <small className="muted">Payments are processed securely by Paystack. We never see your card details.</small>
    </div>
  );
}
