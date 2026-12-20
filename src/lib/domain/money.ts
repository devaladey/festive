// All money is stored as integer kobo. 1 naira = 100 kobo.
export const MIN_NAIRA = 500;
export const MAX_NAIRA = 500_000;

export const nairaToKobo = (naira: number) => naira * 100;

export function formatNaira(kobo: number | bigint): string {
  const naira = Number(kobo) / 100;
  return "₦" + naira.toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/** A gift must be a whole number of naira within limits. Rejects strings, floats, NaN, Infinity. */
export function validateAmountNaira(v: unknown): { ok: true; naira: number } | { ok: false; error: string } {
  if (typeof v !== "number" || !Number.isFinite(v) || !Number.isInteger(v)) {
    return { ok: false, error: "Enter a whole number of naira" };
  }
  if (v < MIN_NAIRA) return { ok: false, error: `The minimum blessing is ${formatNaira(nairaToKobo(MIN_NAIRA))}` };
  if (v > MAX_NAIRA) return { ok: false, error: `The maximum blessing is ${formatNaira(nairaToKobo(MAX_NAIRA))}` };
  return { ok: true, naira: v };
}
