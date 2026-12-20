import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { getSeason, seasonBrand } from "@/lib/domain/season";

// The season flips at midnight Lagos time, so never prerender this at build time.
export const dynamic = "force-dynamic";

const STEPS = [
  ["Step 1", "Choose your greeting style.", "Warm and heartfelt, corporate clean, or pure Nigerian festive drama."],
  ["Step 2", "Personalise your experience.", "Add music, your own message, festive animations, and an optional surprise ending."],
  ["Step 3", "Share your unique link.", "Drop it straight into WhatsApp, Instagram, or a family group chat. No login or app download."],
];

export default function Home() {
  const season = getSeason();
  const b = seasonBrand(season);
  return (
    <>
      <SiteHeader season={season} />
      <main className="wrap">
        <section className="hero">
          <span className="badge">100% Free • No Login Required • WhatsApp Ready</span>
          <h1 style={{ marginTop: 16 }}>
            {season === "odun" ? "A new year is here. Who are you blessing today?" : "Christmas is here. Who are you blessing today?"}
          </h1>
          <p>Create beautiful greetings and send unforgettable surprises, with music, a personal message and a surprise ending.</p>
          <div className="row">
            <Link className="btn primary" href="/create">Create a Greeting</Link>
            <a className="btn ghost" href="#how">See How It Works</a>
          </div>
        </section>
        <section id="how" className="stack" style={{ paddingBottom: 64 }}>
          <h2 style={{ textAlign: "center" }}>Simple as sending a voice note</h2>
          <div className="grid3">
            {STEPS.map(([n, t, d]) => (
              <div className="card" key={n}><span className="step-no">{n}</span><h3>{t}</h3><p className="muted">{d}</p></div>
            ))}
          </div>
          <p className="muted" style={{ textAlign: "center" }}>
            Right now you're on <b>{b.name}</b>. It switches automatically on Dec 28 (Lagos time).
          </p>
        </section>
      </main>
    </>
  );
}
