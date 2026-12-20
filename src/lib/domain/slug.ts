import { randomInt } from "node:crypto";

// No 0/o/1/l/i so slugs survive being read out or typed from a WhatsApp screenshot.
export const SLUG_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const SLUG_LENGTH = 8;

export function generateSlug(length = SLUG_LENGTH): string {
  let out = "";
  for (let i = 0; i < length; i++) out += SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)];
  return out;
}

const SLUG_RE = new RegExp(`^[${SLUG_ALPHABET}]{${SLUG_LENGTH}}$`);
export const isValidSlug = (s: unknown): s is string => typeof s === "string" && SLUG_RE.test(s);
