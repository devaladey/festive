import type { Metadata } from "next";
import { BlessingManage } from "@/components/BlessingManage";
import { SiteHeader } from "@/components/SiteHeader";
import { getSeason } from "@/lib/domain/season";

export const dynamic = "force-dynamic";
// The private token is in the URL: never leak it via Referer, never index it.
export const metadata: Metadata = { title: "Manage your blessing page", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function EditBlessing({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ token?: string }> }) {
  const { slug } = await params;
  const { token } = await searchParams;
  return (
    <>
      <SiteHeader season={getSeason()} />
      <main className="wrap" style={{ maxWidth: 720, paddingBottom: 64 }}><BlessingManage slug={slug} token={token ?? ""} /></main>
    </>
  );
}
