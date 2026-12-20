import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { getSeason, seasonBrand } from "@/lib/domain/season";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create: Do Christmas for Me" };

export default function CreateHub() {
  const season = getSeason();
  const b = seasonBrand(season);
  return (
    <>
      <SiteHeader season={season} />
      <main className="wrap" style={{ paddingBottom: 64 }}>
        <section className="hero" style={{ paddingBottom: 24 }}>
          <h1>What kind of festive experience are we creating today?</h1>
          <p className="muted">Whether you're spreading joy or making a playful case for someone to bless you, we've got you.</p>
        </section>
        <div className="grid3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
          <div className="card stack">
            <span className="badge">For someone else</span>
            <h2>Make Someone's {season === "odun" ? "New Year" : "Christmas"} Special</h2>
            <p className="muted">Create a beautiful personalised greeting with music, your own voice, and a surprise ending.</p>
            <Link className="btn primary" href="/create/greeting">Create a Greeting</Link>
          </div>
          <div className="card stack">
            <span className="badge gold">Because even the messenger deserves a blessing</span>
            <h2>{b.name}!</h2>
            <p className="muted">Your own festive page with humour, drama and a voluntary blessing request your people can answer.</p>
            <Link className="btn secondary" href="/create/blessing">Create My Own</Link>
          </div>
        </div>
        <p className="muted" style={{ textAlign: "center", marginTop: 24 }}>✓ No account required · ✓ Free to create and share · ✓ Works on mobile and desktop</p>
      </main>
    </>
  );
}
