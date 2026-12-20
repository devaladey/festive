import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BlessingView } from "@/components/BlessingView";
import { SiteHeader } from "@/components/SiteHeader";
import { findActiveBlessing, toPublicBlessing } from "@/lib/blessing-service";
import { getBlessingRepo } from "@/lib/container";
import { isValidReference } from "@/lib/domain/blessing-ids";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "A festive blessing page", robots: { index: false, follow: false } };

export default async function BlessPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ref?: string }> }) {
  const { slug } = await params;
  const { ref } = await searchParams;
  const b = await findActiveBlessing(slug, { blessings: getBlessingRepo() });
  if (!b) notFound();
  return (
    <>
      <SiteHeader season={b.season} />
      <main className="wrap" style={{ maxWidth: 720, paddingBottom: 64 }}>
        <BlessingView blessing={toPublicBlessing(b)} initialRef={isValidReference(ref) ? ref : undefined} />
      </main>
    </>
  );
}
