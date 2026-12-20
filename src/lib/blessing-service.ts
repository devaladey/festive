import { generateEditToken, generateReference, hashToken, isValidBlessingSlug, isValidReference, makeBlessingSlug, tokenMatches } from "./domain/blessing-ids";
import type { Blessing, BlessingErrors, BlessingStatus, Contribution, NewBlessingInput } from "./domain/blessing-types";
import { validateBlessing } from "./domain/blessing-validation";
import { nairaToKobo, validateAmountNaira } from "./domain/money";
import { getSeason } from "./domain/season";
import type { PaymentProvider, VerifyResult } from "./payments/types";
import type { BlessingPatch, BlessingRepository } from "./repo/blessing-types";
import { SlugTakenError } from "./repo/types";

export interface BlessingDeps {
  blessings: BlessingRepository;
  payments?: PaymentProvider | null;
  now?: () => Date;
  newSlug?: (displayName: string) => string;
  newToken?: () => string;
  newReference?: () => string;
  guestEmailDomain?: string;
}
const nowOf = (d: BlessingDeps) => (d.now ?? (() => new Date()))();

export type PublicBlessing = ReturnType<typeof toPublicBlessing>;
export function toPublicBlessing(b: Blessing) {
  return {
    slug: b.slug, displayName: b.displayName, location: b.location, personality: b.personality,
    requestMessage: b.requestMessage, theme: b.theme, effects: b.effects, givingEnabled: b.givingEnabled,
    suggestedAmounts: b.suggestedAmounts, season: b.season,
  };
}

export async function createBlessing(input: unknown, deps: BlessingDeps):
  Promise<{ ok: true; blessing: Blessing; editToken: string } | { ok: false; errors: BlessingErrors }> {
  const v = validateBlessing(input);
  if (!v.ok) return v;
  const now = nowOf(deps);
  const editToken = (deps.newToken ?? generateEditToken)();
  for (let i = 0; i < 5; i++) {
    try {
      const blessing = await deps.blessings.insert({
        ...v.value, slug: (deps.newSlug ?? makeBlessingSlug)(v.value.displayName),
        editTokenHash: hashToken(editToken), season: getSeason(now), createdAt: now,
      });
      return { ok: true, blessing, editToken };
    } catch (e) { if (!(e instanceof SlugTakenError)) throw e; }
  }
  throw new Error("Could not allocate a unique blessing slug");
}

/** Public lookup. Disabled and unknown pages are indistinguishable to visitors. */
export async function findActiveBlessing(slug: string, deps: BlessingDeps): Promise<Blessing | null> {
  if (!isValidBlessingSlug(slug)) return null;
  const b = await deps.blessings.findBySlug(slug);
  return b && b.status === "active" ? b : null;
}

/** Owner lookup: valid private token required. Wrong token and missing page look identical. */
export async function findOwned(slug: string, token: unknown, deps: BlessingDeps): Promise<Blessing | null> {
  if (!isValidBlessingSlug(slug)) return null;
  const b = await deps.blessings.findBySlug(slug);
  return b && tokenMatches(token, b.editTokenHash) ? b : null;
}

const EDITABLE: (keyof NewBlessingInput)[] = ["displayName", "location", "personality", "requestStyle", "requestMessage", "theme", "effects", "givingEnabled", "suggestedAmounts"];

export async function updateBlessing(slug: string, token: unknown, body: unknown, deps: BlessingDeps):
  Promise<{ ok: true; blessing: Blessing } | { ok: false; reason: "not_found" } | { ok: false; reason: "invalid"; errors: BlessingErrors }> {
  const owned = await findOwned(slug, token, deps);
  if (!owned) return { ok: false, reason: "not_found" };
  const src = (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const fields = EDITABLE.filter((f) => f in src);
  const v = validateBlessing(src, fields);
  if (!v.ok) return { ok: false, reason: "invalid", errors: v.errors };
  const patch: BlessingPatch = { ...v.value };
  if ("status" in src) {
    if (src.status !== "active" && src.status !== "disabled") return { ok: false, reason: "invalid", errors: { displayName: "Invalid status" } };
    patch.status = src.status as BlessingStatus;
  }
  const updated = await deps.blessings.update(slug, patch, nowOf(deps));
  return updated ? { ok: true, blessing: updated } : { ok: false, reason: "not_found" };
}

// ---------- contributions ----------

export type StartOutcome =
  | { ok: true; reference: string; checkoutUrl: string }
  | { ok: false; reason: "not_found" | "giving_disabled" | "payments_unavailable" | "provider_error" }
  | { ok: false; reason: "invalid_amount"; error: string };

export async function startContribution(slug: string, amountNaira: unknown, callbackBase: string, deps: BlessingDeps): Promise<StartOutcome> {
  const page = await findActiveBlessing(slug, deps);
  if (!page) return { ok: false, reason: "not_found" };
  if (!page.givingEnabled) return { ok: false, reason: "giving_disabled" };
  const amt = validateAmountNaira(amountNaira);
  if (!amt.ok) return { ok: false, reason: "invalid_amount", error: amt.error };
  if (!deps.payments) return { ok: false, reason: "payments_unavailable" };

  const reference = (deps.newReference ?? generateReference)();
  const amountKobo = nairaToKobo(amt.naira);
  await deps.blessings.createContribution({ blessingId: page.id, reference, amountKobo, provider: deps.payments.name, createdAt: nowOf(deps) });
  try {
    const { checkoutUrl } = await deps.payments.initialize({
      reference, amountKobo, email: `guest+${reference}@${deps.guestEmailDomain ?? "dochristmasforme.ng"}`,
      callbackUrl: `${callbackBase}/bless/${page.slug}?ref=${reference}`, metadata: { blessing: page.slug },
    });
    return { ok: true, reference, checkoutUrl };
  } catch (e) {
    await deps.blessings.markFailed(reference); // never leave a pending row for a checkout that doesn't exist
    console.error("[payments] initialize failed", e);
    return { ok: false, reason: "provider_error" };
  }
}

export type ApplyOutcome = "confirmed" | "already_confirmed" | "failed" | "mismatch" | "pending" | "unknown";

/** The one place that can confirm money. Called from the webhook and from reconciliation. */
export async function applyProviderResult(reference: string, result: VerifyResult, deps: BlessingDeps): Promise<ApplyOutcome> {
  const c = await deps.blessings.findContribution(reference);
  if (!c) return "unknown";
  if (result.status === "pending") return c.status === "confirmed" ? "already_confirmed" : "pending";
  if (result.status === "failed") {
    if (c.status === "confirmed") return "already_confirmed"; // never downgrade
    await deps.blessings.markFailed(reference);
    return "failed";
  }
  // success: the amount and currency must match what we asked for, or it is not our payment
  if (result.currency !== "NGN" || result.amountKobo !== c.amountKobo) {
    console.error("[payments] amount/currency mismatch", { reference, expected: c.amountKobo, got: result });
    if (c.status === "pending") await deps.blessings.markFailed(reference);
    return "mismatch";
  }
  const done = await deps.blessings.markConfirmed(reference, nowOf(deps));
  return done ? "confirmed" : "already_confirmed";
}

export async function handleProviderWebhook(rawBody: string, signature: string | null, deps: BlessingDeps):
  Promise<"unauthorized" | "no_provider" | ApplyOutcome | "ignored"> {
  if (!deps.payments) return "no_provider";
  const parsed = deps.payments.parseWebhook(rawBody, signature);
  if (!parsed.valid) return "unauthorized";
  if (parsed.event.type !== "success") return "ignored";
  const e = parsed.event;
  return applyProviderResult(e.reference, { status: "success", amountKobo: e.amountKobo, currency: e.currency }, deps);
}

const lastVerify = new Map<string, number>();
const VERIFY_EVERY_MS = 10_000;

/** What the visitor's page polls. Reconciles with the provider if a webhook hasn't landed yet. */
export async function getContributionStatus(reference: string, deps: BlessingDeps):
  Promise<null | { status: Contribution["status"]; amountKobo: number; blessing: { slug: string; displayName: string } }> {
  if (!isValidReference(reference)) return null;
  let c = await deps.blessings.findContribution(reference);
  if (!c) return null;

  if (c.status !== "confirmed" && deps.payments) {
    const t = nowOf(deps).getTime();
    if (t - (lastVerify.get(reference) ?? 0) >= VERIFY_EVERY_MS) {
      lastVerify.set(reference, t);
      if (lastVerify.size > 5000) lastVerify.clear();
      try {
        await applyProviderResult(reference, await deps.payments.verify(reference), deps);
        c = (await deps.blessings.findContribution(reference)) ?? c;
      } catch (e) { console.error("[payments] verify failed", e); } // stay pending; the webhook may still arrive
    }
  }
  const page = await deps.blessings.findById(c.blessingId);
  return { status: c.status, amountKobo: c.amountKobo, blessing: { slug: page?.slug ?? "", displayName: page?.displayName ?? "" } };
}
