import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { SLUG_ALPHABET } from "./slug";

const pick = (n: number) => Array.from({ length: n }, () => SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)]).join("");

/** "Chinedu \"ChiBoy\"" -> "chinedu-k3f9". Readable, but the 4-char suffix keeps it unguessable-ish and unique. */
export function makeBlessingSlug(displayName: string): string {
  const base = displayName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 16);
  return `${base || "blessing"}-${pick(4)}`;
}
const BLESSING_SLUG_RE = new RegExp(`^[a-z0-9]{1,16}-[${SLUG_ALPHABET}]{4}$`);
export const isValidBlessingSlug = (s: unknown): s is string => typeof s === "string" && BLESSING_SLUG_RE.test(s);

/** Private edit token: 144 bits, shown once; only its SHA-256 is stored. */
export const generateEditToken = () => randomBytes(18).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export function tokenMatches(token: unknown, storedHash: string): boolean {
  if (typeof token !== "string" || token.length < 16 || token.length > 64) return false;
  const a = Buffer.from(hashToken(token));
  const b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Checkout reference. Paystack allows only alphanumerics, - . = so no underscores. */
export const generateReference = () => `dcfm-${pick(20)}`;
export const isValidReference = (s: unknown): s is string => typeof s === "string" && /^dcfm-[a-z0-9]{20}$/.test(s);
