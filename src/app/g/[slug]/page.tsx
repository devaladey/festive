import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { GreetingExperience } from "@/components/GreetingExperience";
import { SiteHeader } from "@/components/SiteHeader";
import { getRepo } from "@/lib/container";
import { openGreeting, toPublic } from "@/lib/service";

export const dynamic = "force-dynamic";
// Recipient links are private: keep them out of search engines.
export const metadata: Metadata = { title: "A special greeting for you", robots: { index: false, follow: false } };

export default async function GreetingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const greeting = await openGreeting(slug, { repo: getRepo() });
  if (!greeting) notFound();
  return (
    <>
      <SiteHeader season={greeting.season} />
      <main className="wrap" style={{ maxWidth: 720, paddingBottom: 64 }}>
        <GreetingExperience greeting={toPublic(greeting)} />
      </main>
    </>
  );
}
