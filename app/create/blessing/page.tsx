import { BlessingWizard } from "@/components/BlessingWizard";
import { SiteHeader } from "@/components/SiteHeader";
import { getSeason } from "@/lib/domain/season";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create your blessing page: Do Christmas for Me" };

export default function CreateBlessing() {
  const season = getSeason();
  return (
    <>
      <SiteHeader season={season} />
      <main className="wrap" style={{ paddingBottom: 64 }}><BlessingWizard season={season} /></main>
    </>
  );
}
