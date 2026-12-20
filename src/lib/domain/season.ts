import type { Season } from "./types";

export const LAGOS_TZ = "Africa/Lagos";

/** Calendar date (month 1-12, day) as seen on a wall clock in Lagos. */
export function lagosDateParts(now: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LAGOS_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/**
 * "Do Christmas for Me" runs Dec 1-27; "Do Odun for Me" takes over from
 * Dec 28 (Lagos time) and stays through January. Everything else (Feb-Nov)
 * falls back to the Christmas branding so the app never looks broken
 * out of season.
 */
export function getSeason(now: Date = new Date()): Season {
  const { month, day } = lagosDateParts(now);
  if (month === 12 && day >= 28) return "odun";
  if (month === 1) return "odun";
  return "christmas";
}

export const seasonBrand = (s: Season) =>
  s === "odun"
    ? { name: "Do Odun for Me", badge: "Lagos Season • Dec 28 onward", wish: "Happy New Year" }
    : { name: "Do Christmas for Me", badge: "Lagos Season • Dec 1–27", wish: "Merry Christmas" };
