import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { validBlessing } from "./fixtures";
import { MemoryBlessingRepository } from "../src/lib/repo/blessing-memory";
import { PaystackProvider } from "../src/lib/payments/paystack";
import * as api from "../src/lib/api-blessing";

const SECRET = "sk_test_x";
const NOW = () => new Date("2026-12-18T10:00:00+01:00");
function setup() {
  const blessings = new MemoryBlessingRepository();
  const f = (async (url: any, init: any) => {
    if (String(url).endsWith("/transaction/initialize")) {
      const b = JSON.parse(init.body);
      return new Response(JSON.stringify({ status: true, data: { authorization_url: `https://checkout.test/${b.reference}` } }));
    }
    return new Response(JSON.stringify({ status: true, data: { status: "ongoing" } }));
  }) as typeof fetch;
  return { deps: { blessings, payments: new PaystackProvider(SECRET, f), now: NOW }, blessings };
}
const req = (url: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://x.ng${url}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers });

test("end to end over HTTP handlers: create, view, give, webhook, status, owner totals", async () => {
  const { deps } = setup();
  const created = await api.handleBlessingCreate(req("/api/blessings", "POST", validBlessing), deps);
  assert.equal(created.status, 201);
  const c = await created.json();
  assert.equal(c.url, `https://x.ng/bless/${c.slug}`);
  assert.equal(c.editUrl, `https://x.ng/bless/edit/${c.slug}?token=${c.editToken}`);

  const pub = await (await api.handleBlessingGet(c.slug, deps)).json();
  assert.equal(pub.displayName, 'Chinedu "ChiBoy"');
  assert.ok(!("editTokenHash" in pub) && !("id" in pub));

  const start = await api.handleContributionStart(c.slug, req(`/x`, "POST", { amountNaira: 5000 }), deps);
  assert.equal(start.status, 201);
  const { reference, checkoutUrl } = await start.json();
  assert.equal(checkoutUrl, `https://checkout.test/${reference}`);
  assert.equal((await (await api.handleContributionStatus(reference, deps)).json()).status, "pending");

  const raw = JSON.stringify({ event: "charge.success", data: { reference, amount: 500000, currency: "NGN" } });
  const sig = createHmac("sha512", SECRET).update(raw).digest("hex");
  const delivered = await api.handlePaystackWebhook(new Request("https://x.ng/api/webhooks/paystack", { method: "POST", body: raw, headers: { "x-paystack-signature": sig } }), deps);
  assert.equal(delivered.status, 200);
  assert.equal((await delivered.json()).outcome, "confirmed");
  assert.equal((await (await api.handleContributionStatus(reference, deps)).json()).status, "confirmed");

  const owner = await api.handleBlessingManage(c.slug, req("/m", "GET", undefined, { "x-edit-token": c.editToken }), deps);
  const stats = await owner.json();
  assert.equal(stats.confirmedCount, 1); assert.equal(stats.confirmedKobo, 500000);
  assert.equal((await api.handleBlessingManage(c.slug, req("/m", "GET"), deps)).status, 404);
  assert.equal((await api.handleBlessingManage(c.slug, req("/m", "GET", undefined, { "x-edit-token": "wrongwrongwrongwrongwrong" }), deps)).status, 404);
});

test("webhook with a forged signature is 401 and confirms nothing", async () => {
  const { deps, blessings } = setup();
  const c = await (await api.handleBlessingCreate(req("/api/blessings", "POST", validBlessing), deps)).json();
  const { reference } = await (await api.handleContributionStart(c.slug, req("/x", "POST", { amountNaira: 2000 }), deps)).json();
  const raw = JSON.stringify({ event: "charge.success", data: { reference, amount: 200000, currency: "NGN" } });
  for (const sig of [null, "abc", createHmac("sha512", "wrong").update(raw).digest("hex")]) {
    const r = await api.handlePaystackWebhook(new Request("https://x.ng/w", { method: "POST", body: raw, headers: sig ? { "x-paystack-signature": sig } : {} }), deps);
    assert.equal(r.status, 401);
  }
  assert.equal((await blessings.findContribution(reference))?.status, "pending");
});

test("contribution endpoint maps errors to statuses", async () => {
  const { deps } = setup();
  const c = await (await api.handleBlessingCreate(req("/api/blessings", "POST", validBlessing), deps)).json();
  const start = (slug: string, body: unknown) => api.handleContributionStart(slug, req("/x", "POST", body), deps).then((r) => r.status);
  assert.equal(await start(c.slug, { amountNaira: 5 }), 422);
  assert.equal(await start(c.slug, { amountNaira: "5000" }), 422);
  assert.equal(await start(c.slug, {}), 422);
  assert.equal(await start("ghost-abcd", { amountNaira: 5000 }), 404);
  assert.equal(await start("../etc", { amountNaira: 5000 }), 404);
  assert.equal(await api.handleContributionStart(c.slug, new Request("https://x.ng/x", { method: "POST", body: "{bad" }), deps).then((r) => r.status), 400);
  const noPay = { ...deps, payments: null };
  assert.equal(await api.handleContributionStart(c.slug, req("/x", "POST", { amountNaira: 5000 }), noPay).then((r) => r.status), 503);
});

test("owner PATCH works with the token only, and disabling makes the page 404 publicly", async () => {
  const { deps } = setup();
  const c = await (await api.handleBlessingCreate(req("/api/blessings", "POST", validBlessing), deps)).json();
  const patch = (token: string | null, body: unknown) => api.handleBlessingUpdate(c.slug, req("/x", "PATCH", body, token ? { "x-edit-token": token } : {}), deps);
  assert.equal((await patch(null, { requestMessage: "Hacked page message!!" })).status, 404);
  assert.equal((await patch(c.editToken, { theme: "nope" })).status, 422);
  assert.equal((await patch(c.editToken, { requestMessage: "A brand new honest message!" })).status, 200);
  assert.equal((await (await api.handleBlessingGet(c.slug, deps)).json()).requestMessage, "A brand new honest message!");
  assert.equal((await patch(c.editToken, { status: "disabled" })).status, 200);
  assert.equal((await api.handleBlessingGet(c.slug, deps)).status, 404);
});

test("create validates and caps body size", async () => {
  const { deps } = setup();
  assert.equal((await api.handleBlessingCreate(req("/api/blessings", "POST", { ...validBlessing, theme: "x" }), deps)).status, 422);
  assert.equal((await api.handleBlessingCreate(req("/api/blessings", "POST", { ...validBlessing, requestMessage: "x".repeat(30_000) }), deps)).status, 413);
});
