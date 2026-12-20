"use client";
import { useEffect, useState } from "react";
import { formatNaira } from "@/lib/domain/money";

type Data = { slug: string; displayName: string; requestMessage: string; givingEnabled: boolean; status: "active" | "disabled"; confirmedCount: number; confirmedKobo: number };

export function BlessingManage({ slug, token }: { slug: string; token: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const headers = { "x-edit-token": token, "Content-Type": "application/json" };

  const load = async () => {
    const res = await fetch(`/api/blessings/${slug}/manage`, { headers });
    if (!res.ok) return setState("missing");
    const d = await res.json(); setData(d); setMessage(d.requestMessage); setState("ready");
  };
  useEffect(() => { load().catch(() => setState("missing")); /* eslint-disable-next-line */ }, []);

  /** Saves a change. `optimistic` is applied immediately and rolled back if the save fails. */
  async function patch(body: Record<string, unknown>, okNote: string, optimistic?: Partial<Data>) {
    setNote(null);
    const before = data;
    if (optimistic) setData((d) => (d ? { ...d, ...optimistic } : d));
    try {
      const res = await fetch(`/api/blessings/${slug}`, { method: "PATCH", headers, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.fields?.requestMessage ?? out.error ?? "Couldn't save. Please try again.");
      setData((d) => (d ? { ...d, ...out } : d)); setNote(okNote);
    } catch (e: any) {
      setData(before); setNote(e?.message ?? "Couldn't save. Please try again.");
    }
  }

  if (state === "loading") return <p className="muted">Loading your page…</p>;
  if (state === "missing" || !data) return (
    <div className="card stack"><h2>We couldn't open that edit link</h2><p className="muted">The link may be incomplete or wrong. Use the full private link you saved when you published.</p></div>
  );
  return (
    <div className="stack" data-testid="manage">
      <div className="card stack">
        <span className="badge">{data.status === "active" ? "Live" : "Paused"}</span>
        <h2>{data.displayName}</h2>
        <div className="grid3">
          <div><p className="step-no">Confirmed blessings</p><h3 data-testid="count">{data.confirmedCount}</h3></div>
          <div><p className="step-no">Total confirmed</p><h3 data-testid="total">{formatNaira(data.confirmedKobo)}</h3></div>
        </div>
        <p className="muted">Only payments confirmed by Paystack are counted.</p>
        <a className="btn ghost" href={`/bless/${data.slug}`}>Open visitor view</a>
      </div>
      <div className="card stack">
        <h3>Edit your message</h3>
        <textarea value={message} maxLength={600} onChange={(e) => setMessage(e.target.value)} aria-label="Your festive message" />
        <button className="btn primary" onClick={() => patch({ requestMessage: message }, "Saved!")}>Save message</button>
        <label className="choice on" style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <input type="checkbox" style={{ position: "static", opacity: 1 }} checked={data.givingEnabled} onChange={(e) => patch({ givingEnabled: e.target.checked }, e.target.checked ? "Blessings are on." : "Blessings are off.", { givingEnabled: e.target.checked })} />
          Accept voluntary blessings
        </label>
        <button className="btn ghost" onClick={() => { const next = data.status === "active" ? "disabled" : "active"; patch({ status: next }, next === "disabled" ? "Page paused. Visitors will see it as unavailable." : "Page is live again.", { status: next }); }}>
          {data.status === "active" ? "Pause this page" : "Make this page live again"}
        </button>
        {note && <p role="status" className="muted">{note}</p>}
      </div>
    </div>
  );
}
