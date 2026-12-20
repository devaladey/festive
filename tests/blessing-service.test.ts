import test from "node:test";
import assert from "node:assert/strict";
import { validBlessing } from "./fixtures";
import { MemoryBlessingRepository } from "../src/lib/repo/blessing-memory";
import { applyProviderResult, createBlessing, findActiveBlessing, getContributionStatus, handleProviderWebhook, startContribution, toPublicBlessing, updateBlessing, type BlessingDeps } from "../src/lib/blessing-service";
import type { PaymentProvider, VerifyResult } from "../src/lib/payments/types";

const NOW = new Date("2026-12-18T10:00:00+01:00");

function setup(opts: { init?: () => Promise<{ checkoutUrl: string }>; verify?: () => Promise<VerifyResult>; noPayments?: boolean } = {}) {
  const blessings = new MemoryBlessingRepository();
  const initCalls: any[] = [];
  const payments: PaymentProvider = {
    name: "test",
    initialize: async (i) => { initCalls.push(i); return opts.init ? opts.init() : { checkoutUrl: `https://pay.test/${i.reference}` }; },
    parseWebhook: (raw, sig) => (sig === "ok" ? { valid: true, event: JSON.parse(raw) } : { valid: false }),
    verify: opts.verify ?? (async () => ({ status: "pending" })),
  };
  let n = 0;
  const deps: BlessingDeps = {
    blessings, payments: opts.noPayments ? null : payments, now: () => NOW,
    newReference: () => `dcfm-${String(++n).padStart(20, "0").replace(/0/g, "a")}`,
  };
  return { deps, blessings, initCalls };
}
const make = async (deps: BlessingDeps, over = {}) => {
  const r = await createBlessing({ ...validBlessing, ...over }, deps);
  assert.ok(r.ok); if (!r.ok) throw 0;
  return r;
};

test("create: stores only the token hash, stamps season, returns the token once", async () => {
  const { deps, blessings } = setup();
  const r = await make(deps);
  assert.equal(r.blessing.season, "christmas");
  assert.notEqual(r.blessing.editTokenHash, r.editToken);
  assert.equal((await blessings.findBySlug(r.blessing.slug))?.editTokenHash, r.blessing.editTokenHash);
  const pub = toPublicBlessing(r.blessing) as Record<string, unknown>;
  for (const k of ["id", "editTokenHash", "status", "createdAt"]) assert.ok(!(k in pub), k);
});

test("create: invalid input is rejected; slug collisions retry", async () => {
  const { deps } = setup();
  assert.ok(!(await createBlessing({ ...validBlessing, theme: "x" }, deps)).ok);
  const seq = ["same-abcd", "same-abcd", "same-efgh"];
  deps.newSlug = () => seq.shift()!;
  await make(deps);
  assert.equal((await make(deps)).blessing.slug, "same-efgh");
});

test("owner edits need the token; others get 'not_found'; status can disable the page", async () => {
  const { deps } = setup();
  const { blessing, editToken } = await make(deps);
  assert.deepEqual(await updateBlessing(blessing.slug, "wrong-token-wrong-token", { displayName: "Hacked" }, deps), { ok: false, reason: "not_found" });
  assert.deepEqual(await updateBlessing(blessing.slug, undefined, {}, deps), { ok: false, reason: "not_found" });
  const ok = await updateBlessing(blessing.slug, editToken, { requestMessage: "Updated message for my people!", status: "disabled" }, deps);
  assert.ok(ok.ok && ok.blessing.requestMessage === "Updated message for my people!" && ok.blessing.status === "disabled");
  assert.equal(await findActiveBlessing(blessing.slug, deps), null, "disabled page is unavailable to visitors");
  const bad = await updateBlessing(blessing.slug, editToken, { theme: "nope" }, deps);
  assert.ok(!bad.ok && bad.reason === "invalid");
  assert.ok(!(await updateBlessing(blessing.slug, editToken, { status: "deleted" }, deps)).ok);
});

test("edit cannot overwrite fields it doesn't own (token hash, slug, id)", async () => {
  const { deps, blessings } = setup();
  const { blessing, editToken } = await make(deps);
  await updateBlessing(blessing.slug, editToken, { editTokenHash: "x", slug: "evil", id: "y", displayName: "Still Me" }, deps);
  const after = await blessings.findBySlug(blessing.slug);
  assert.equal(after?.slug, blessing.slug);
  assert.equal(after?.editTokenHash, blessing.editTokenHash);
  assert.equal(after?.displayName, "Still Me");
});

test("start: creates a pending contribution in kobo and returns the provider checkout URL", async () => {
  const { deps, blessings, initCalls } = setup();
  const { blessing } = await make(deps);
  const r = await startContribution(blessing.slug, 5000, "https://x.ng", deps);
  assert.ok(r.ok);
  if (r.ok) {
    const c = await blessings.findContribution(r.reference);
    assert.equal(c?.status, "pending");
    assert.equal(c?.amountKobo, 500_000);
    assert.equal(r.checkoutUrl, `https://pay.test/${r.reference}`);
    assert.equal(initCalls[0].callbackUrl, `https://x.ng/bless/${blessing.slug}?ref=${r.reference}`);
    assert.match(initCalls[0].email, /^guest\+dcfm-.*@/);
  }
});

test("start: refuses bad amounts, unknown/disabled pages, giving off, and missing provider", async () => {
  const { deps } = setup();
  const { blessing, editToken } = await make(deps);
  for (const amt of [100, 600_000, 1500.5, "5000", null]) {
    const r = await startContribution(blessing.slug, amt, "https://x.ng", deps);
    assert.ok(!r.ok && r.reason === "invalid_amount", String(amt));
  }
  assert.deepEqual(await startContribution("nope-abcd", 5000, "https://x.ng", deps), { ok: false, reason: "not_found" });
  await updateBlessing(blessing.slug, editToken, { givingEnabled: false }, deps);
  assert.deepEqual(await startContribution(blessing.slug, 5000, "https://x.ng", deps), { ok: false, reason: "giving_disabled" });
  await updateBlessing(blessing.slug, editToken, { givingEnabled: true, status: "disabled" }, deps);
  assert.deepEqual(await startContribution(blessing.slug, 5000, "https://x.ng", deps), { ok: false, reason: "not_found" });

  const none = setup({ noPayments: true });
  const b2 = await make(none.deps);
  assert.deepEqual(await startContribution(b2.blessing.slug, 5000, "https://x.ng", none.deps), { ok: false, reason: "payments_unavailable" });
});

test("start: provider failure marks the attempt failed (no phantom pending rows)", async () => {
  const { deps, blessings } = setup({ init: async () => { throw new Error("paystack down"); } });
  const { blessing } = await make(deps);
  const r = await startContribution(blessing.slug, 5000, "https://x.ng", deps);
  assert.deepEqual(r, { ok: false, reason: "provider_error" });
  const row = await blessings.findContribution("dcfm-aaaaaaaaaaaaaaaaaaa1");
  assert.ok(row, "attempt was recorded before calling the provider");
  assert.equal(row.status, "failed");
});

async function pending(deps: BlessingDeps, naira = 5000) {
  const { blessing } = await make(deps);
  const r = await startContribution(blessing.slug, naira, "https://x.ng", deps);
  assert.ok(r.ok); if (!r.ok) throw 0;
  return { blessing, ref: r.reference };
}

test("confirm: only a matching provider success confirms; replays are idempotent", async () => {
  const { deps, blessings } = setup();
  const { blessing, ref } = await pending(deps);
  assert.equal(await applyProviderResult(ref, { status: "success", amountKobo: 500_000, currency: "NGN" }, deps), "confirmed");
  assert.equal(await applyProviderResult(ref, { status: "success", amountKobo: 500_000, currency: "NGN" }, deps), "already_confirmed");
  assert.deepEqual(await blessings.stats((await blessings.findBySlug(blessing.slug))!.id), { confirmedCount: 1, confirmedKobo: 500_000 });
});

test("confirm: wrong amount or currency never confirms (and fails the attempt)", async () => {
  const { deps, blessings } = setup();
  const a = await pending(deps);
  assert.equal(await applyProviderResult(a.ref, { status: "success", amountKobo: 100_000, currency: "NGN" }, deps), "mismatch");
  assert.equal((await blessings.findContribution(a.ref))?.status, "failed");
  const b = await pending(deps);
  assert.equal(await applyProviderResult(b.ref, { status: "success", amountKobo: 500_000, currency: "USD" }, deps), "mismatch");
  assert.equal((await blessings.findContribution(b.ref))?.status, "failed");
});

test("a late 'failed' never downgrades a confirmed payment; a late success can recover a failed one", async () => {
  const { deps, blessings } = setup();
  const a = await pending(deps);
  await applyProviderResult(a.ref, { status: "success", amountKobo: 500_000, currency: "NGN" }, deps);
  assert.equal(await applyProviderResult(a.ref, { status: "failed" }, deps), "already_confirmed");
  assert.equal((await blessings.findContribution(a.ref))?.status, "confirmed");

  const b = await pending(deps);
  assert.equal(await applyProviderResult(b.ref, { status: "failed" }, deps), "failed");
  assert.equal(await applyProviderResult(b.ref, { status: "success", amountKobo: 500_000, currency: "NGN" }, deps), "confirmed");
});

test("unknown references are ignored safely", async () => {
  const { deps } = setup();
  assert.equal(await applyProviderResult("dcfm-nonexistentnonexist", { status: "success", amountKobo: 1, currency: "NGN" }, deps), "unknown");
});

test("webhook: unauthenticated is refused and changes nothing; authentic success confirms", async () => {
  const { deps, blessings } = setup();
  const { ref } = await pending(deps);
  const evt = JSON.stringify({ type: "success", reference: ref, amountKobo: 500_000, currency: "NGN" });
  assert.equal(await handleProviderWebhook(evt, "forged", deps), "unauthorized");
  assert.equal((await blessings.findContribution(ref))?.status, "pending");
  assert.equal(await handleProviderWebhook(evt, "ok", deps), "confirmed");
  assert.equal(await handleProviderWebhook(JSON.stringify({ type: "ignored" }), "ok", deps), "ignored");
  assert.equal(await handleProviderWebhook(evt, "ok", { ...deps, payments: null }), "no_provider");
});

test("status: pending until the provider says otherwise; reconciles if the webhook is late", async () => {
  let verdict: VerifyResult = { status: "pending" };
  const { deps } = setup({ verify: async () => verdict });
  const { ref } = await pending(deps);
  assert.equal((await getContributionStatus(ref, deps))?.status, "pending");
  verdict = { status: "success", amountKobo: 500_000, currency: "NGN" };
  // within the 10s verify throttle: still the cached pending
  assert.equal((await getContributionStatus(ref, deps))?.status, "pending");
  const later = { ...deps, now: () => new Date(NOW.getTime() + 11_000) };
  const s = await getContributionStatus(ref, later);
  assert.equal(s?.status, "confirmed");
  assert.equal(s?.amountKobo, 500_000);
  assert.equal(s?.blessing.displayName, 'Chinedu "ChiBoy"');
});

test("status: provider errors keep it pending; invalid/unknown references are null", async () => {
  const { deps } = setup({ verify: async () => { throw new Error("timeout"); } });
  const { ref } = await pending(deps);
  const later = { ...deps, now: () => new Date(NOW.getTime() + 60_000) };
  assert.equal((await getContributionStatus(ref, later))?.status, "pending");
  assert.equal(await getContributionStatus("junk", deps), null);
  assert.equal(await getContributionStatus("dcfm-zzzzzzzzzzzzzzzzzzzz", deps), null);
});
