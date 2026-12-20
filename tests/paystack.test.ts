import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { PaystackProvider } from "../src/lib/payments/paystack";

const SECRET = "sk_test_secret";
const sign = (body: string, secret = SECRET) => createHmac("sha512", secret).update(body).digest("hex");
const success = (o = {}) => JSON.stringify({ event: "charge.success", data: { reference: "dcfm-aaaaaaaaaaaaaaaaaaaa", amount: 500000, currency: "NGN", ...o } });

function fakeFetch(reply: (url: string, init: RequestInit) => { status?: number; body: unknown }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    const r = reply(String(url), init);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as typeof fetch;
  return { f, calls };
}

test("webhook: valid signature on the raw body is accepted and decoded", () => {
  const p = new PaystackProvider(SECRET);
  const raw = success();
  const r = p.parseWebhook(raw, sign(raw));
  assert.deepEqual(r, { valid: true, event: { type: "success", reference: "dcfm-aaaaaaaaaaaaaaaaaaaa", amountKobo: 500000, currency: "NGN" } });
});

test("webhook: wrong, missing, tampered or other-secret signatures are rejected", () => {
  const p = new PaystackProvider(SECRET);
  const raw = success();
  assert.equal(p.parseWebhook(raw, null).valid, false);
  assert.equal(p.parseWebhook(raw, "deadbeef").valid, false);
  assert.equal(p.parseWebhook(raw, sign(raw, "other")).valid, false);
  assert.equal(p.parseWebhook(success({ amount: 1 }), sign(raw)).valid, false, "body changed after signing");
  assert.equal(p.parseWebhook(raw, sign(raw).toUpperCase()).valid, true, "hex case-insensitive");
});

test("webhook: other events and garbage bodies are authentic but ignored", () => {
  const p = new PaystackProvider(SECRET);
  const other = JSON.stringify({ event: "transfer.success", data: {} });
  assert.deepEqual(p.parseWebhook(other, sign(other)), { valid: true, event: { type: "ignored" } });
  assert.deepEqual(p.parseWebhook("not json", sign("not json")), { valid: true, event: { type: "ignored" } });
  const floaty = success({ amount: 50.5 });
  assert.deepEqual(p.parseWebhook(floaty, sign(floaty)), { valid: true, event: { type: "ignored" } });
});

test("initialize sends the right request and returns the checkout URL", async () => {
  const { f, calls } = fakeFetch(() => ({ body: { status: true, data: { authorization_url: "https://checkout.paystack.com/abc" } } }));
  const out = await new PaystackProvider(SECRET, f).initialize({
    reference: "dcfm-x", amountKobo: 500000, email: "guest@x.ng", callbackUrl: "https://x.ng/bless/a?ref=dcfm-x", metadata: { blessing: "a" },
  });
  assert.equal(out.checkoutUrl, "https://checkout.paystack.com/abc");
  assert.equal(calls[0].url, "https://api.paystack.co/transaction/initialize");
  assert.equal((calls[0].init.headers as any).Authorization, `Bearer ${SECRET}`);
  const sent = JSON.parse(calls[0].init.body as string);
  assert.deepEqual([sent.amount, sent.currency, sent.reference], [500000, "NGN", "dcfm-x"]);
});

test("initialize surfaces provider errors", async () => {
  const bad = fakeFetch(() => ({ status: 400, body: { status: false, message: "Invalid key" } }));
  await assert.rejects(new PaystackProvider(SECRET, bad.f).initialize({ reference: "r", amountKobo: 1, email: "a@b.c", callbackUrl: "x" }), /Invalid key/);
  const noUrl = fakeFetch(() => ({ body: { status: true, data: {} } }));
  await assert.rejects(new PaystackProvider(SECRET, noUrl.f).initialize({ reference: "r", amountKobo: 1, email: "a@b.c", callbackUrl: "x" }), /authorization_url/);
});

test("verify maps provider statuses", async () => {
  const run = (status: string, extra = {}) => new PaystackProvider(SECRET, fakeFetch((url) => {
    assert.match(url, /\/transaction\/verify\/dcfm-x$/);
    return { body: { status: true, data: { status, amount: 500000, currency: "NGN", ...extra } } };
  }).f).verify("dcfm-x");
  assert.deepEqual(await run("success"), { status: "success", amountKobo: 500000, currency: "NGN" });
  for (const s of ["failed", "abandoned", "reversed"]) assert.deepEqual(await run(s), { status: "failed" });
  for (const s of ["ongoing", "pending", "queued"]) assert.deepEqual(await run(s), { status: "pending" });
});

test("a missing secret key is refused at construction", () => {
  assert.throws(() => new PaystackProvider(""), /required/);
});
