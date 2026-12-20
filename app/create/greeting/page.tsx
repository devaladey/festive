import { SiteHeader } from "@/components/SiteHeader";
import { Wizard } from "@/components/Wizard";
import { getSeason } from "@/lib/domain/season";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create a greeting: Do Christmas for Me" };

export default function CreatePage() {
  const season = getSeason();
  return (
    <>
      <SiteHeader season={season} />
      <main className="wrap" style={{ paddingBottom: 64 }}>
        <Wizard season={season} />
      </main>
    </>
  );
}
