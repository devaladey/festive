import Link from "next/link";
import { seasonBrand } from "@/lib/domain/season";
import type { Season } from "@/lib/domain/types";

export function SiteHeader({ season }: { season: Season }) {
  const b = seasonBrand(season);
  return (
    <header className="top">
      <Link href="/" className="brand">🎁 {b.name}</Link>
      <span className="badge gold">{b.badge}</span>
    </header>
  );
}
