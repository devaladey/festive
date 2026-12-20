import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { valid, validBlessing, webmBytes } from "./fixtures";
import { handleCreate, handleGet } from "../src/lib/api";
import { handleHealth } from "../src/lib/api-health";
import { handleBlessingCreate, handleContributionStart } from "../src/lib/api-blessing";
import * as C from "../src/lib/container";
import { MemoryBlessingRepository } from "../src/lib/repo/blessing-memory";
import { MemoryGreetingRepository } from "../src/lib/repo/memory";
import { MemoryVoiceRepository } from "../src/lib/repo/voice-memory";
import { handleVoiceUpload } from "../src/lib/voice";

const KEYS = ["NODE_ENV", "DATABASE_URL", "PAYSTACK_SECRET_KEY", "ALLOW_VOLATILE_PAYMENTS", "ANTHROPIC_API_KEY", "MEMORY_AUDIO_MAX_MB"] as const;
let saved: Record<string, string | undefined>;
let warnings: string[];
const realWarn = console.warn;
beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
  C.resetContainerForTests();
  warnings = []; console.warn = (...a: unknown[]) => { warnings.push(a.join(" ")); };
});
afterEach(() => {
  for (const k of KEYS) saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]);
  C.resetContainerForTests(); console.warn = realWarn;
});
const env = (o: Record<string, string>) => Object.assign(process.env, o);

test("production with no DATABASE_URL runs in memory instead of refusing to start", () => {
  env({ NODE_ENV: "production" });
  assert.equal(C.storageMode(), "memory");
  assert.equal(C.isDurable(), false);
  assert.ok(C.getRepo() instanceof MemoryGreetingRepository);
  assert.ok(C.getBlessingRepo() instanceof MemoryBlessingRepository);
  assert.ok(C.getVoiceRepo() instanceof MemoryVoiceRepository);
  C.getReportRepo();
});

test("it warns loudly, but only once, that production data is volatile", () => {
  env({ NODE_ENV: "production" });
  C.getRepo(); C.getRepo(); C.getBlessingRepo(); C.getVoiceRepo(); C.getReportRepo();
  const volatile = warnings.filter((w) => /IN-MEMORY/.test(w));
  assert.equal(volatile.length, 1);
  assert.match(volatile[0], /lost on every restart/);
});

test("development and test modes are quiet", () => {
  env({ NODE_ENV: "development" }); C.getRepo();
  assert.deepEqual(warnings, []);
});

test("repositories are singletons within the process (same data across requests)", async () => {
  env({ NODE_ENV: "production" });
  const r = await handleCreate(new Request("https://x.ng/api/greetings", { method: "POST", body: JSON.stringify(valid) }), { repo: C.getRepo(), voices: C.getVoiceRepo() });
  const { slug } = await r.json();
  assert.equal(C.getRepo(), C.getRepo());
  assert.equal((await handleGet(slug, { repo: C.getRepo() })).status, 200);
});

test("with DATABASE_URL set the mode is postgres", () => {
  env({ DATABASE_URL: "postgres://x" });
  assert.equal(C.storageMode(), "postgres");
  assert.equal(C.isDurable(), true);
});

test("payments: off without a key; on with a key + Postgres; blocked in production memory mode", () => {
  assert.equal(C.paymentsStatus().enabled, false);
  assert.equal(C.getPayments(), null);

  env({ PAYSTACK_SECRET_KEY: "sk_test_x", DATABASE_URL: "postgres://x", NODE_ENV: "production" });
  assert.deepEqual(C.paymentsStatus(), { enabled: true });
  assert.equal(C.getPayments()?.name, "paystack");

  delete process.env.DATABASE_URL;
  const blocked = C.paymentsStatus();
  assert.equal(blocked.enabled, false);
  assert.match(blocked.reason!, /in-memory/);
  assert.equal(C.getPayments(), null);
  assert.ok(warnings.some((w) => /\[payments\]/.test(w)));
});

test("payments in production memory mode can be explicitly allowed (with a warning)", () => {
  env({ PAYSTACK_SECRET_KEY: "sk_test_x", NODE_ENV: "production", ALLOW_VOLATILE_PAYMENTS: "true" });
  assert.equal(C.paymentsStatus().enabled, true);
  assert.equal(C.getPayments()?.name, "paystack");
  assert.ok(warnings.some((w) => /forgotten on restart/.test(w)));
  env({ ALLOW_VOLATILE_PAYMENTS: "1" });
  assert.equal(C.paymentsStatus().enabled, false, "only the exact value 'true' opts in");
});

test("payments in development memory mode work (nothing to lose)", () => {
  env({ PAYSTACK_SECRET_KEY: "sk_test_x", NODE_ENV: "development" });
  assert.equal(C.paymentsStatus().enabled, true);
});

test("blocked payments surface to visitors as 'payments unavailable', not a crash", async () => {
  env({ NODE_ENV: "production", PAYSTACK_SECRET_KEY: "sk_test_x" });
  const deps = { blessings: C.getBlessingRepo(), payments: C.getPayments() };
  const c = await (await handleBlessingCreate(new Request("https://x.ng/api/blessings", { method: "POST", body: JSON.stringify(validBlessing) }), deps)).json();
  const res = await handleContributionStart(c.slug, new Request("https://x.ng/x", { method: "POST", body: JSON.stringify({ amountNaira: 5000 }) }), deps);
  assert.equal(res.status, 503);
});

test("health reports the storage mode, with a warning when volatile", async () => {
  env({ NODE_ENV: "production", PAYSTACK_SECRET_KEY: "sk_test_x" });
  const body = await handleHealth({ storage: C.storageMode(), durable: C.isDurable(), ai: !!process.env.ANTHROPIC_API_KEY, payments: C.paymentsStatus() }).json();
  assert.equal(body.ok, true); assert.equal(body.storage, "memory"); assert.equal(body.durable, false);
  assert.match(body.warning, /lost on restart/);
  assert.equal(body.payments.enabled, false);
  assert.ok(!JSON.stringify(body).includes("sk_test_x"), "never leaks secrets");
  const pg = await handleHealth({ storage: "postgres", durable: true, ai: false, payments: { enabled: true } }).json();
  assert.ok(!("warning" in pg));
});

// ---- bounds: a public in-memory server must not be growable without limit ----

test("greetings: oldest are dropped beyond the cap", async () => {
  const repo = new MemoryGreetingRepository(3);
  const base = { ...valid, music: "none", effect: "none", intensity: "balanced", season: "christmas", createdAt: new Date() } as any;
  for (const s of ["aaaaaaaa", "bbbbbbbb", "cccccccc", "dddddddd"]) await repo.insert({ ...base, slug: s });
  assert.equal(await repo.findBySlug("aaaaaaaa"), null);
  assert.ok(await repo.findBySlug("dddddddd"));
});

test("blessings: evicting a page also drops its contributions", async () => {
  const repo = new MemoryBlessingRepository(2, 100);
  const mk = (slug: string) => ({ ...validBlessing, slug, editTokenHash: "h", effects: [], givingEnabled: true, suggestedAmounts: [], season: "christmas", createdAt: new Date() } as any);
  const a = await repo.insert(mk("a-aaaa"));
  await repo.createContribution({ blessingId: a.id, reference: "dcfm-r1", amountKobo: 100, provider: "p", createdAt: new Date() });
  await repo.insert(mk("b-bbbb")); await repo.insert(mk("c-cccc"));
  assert.equal(await repo.findBySlug("a-aaaa"), null);
  assert.equal(await repo.findContribution("dcfm-r1"), null);
});

test("audio: total bytes are capped; never-published recordings are evicted before published ones", async () => {
  const voices = new MemoryVoiceRepository(10_000);
  const put = (n: number) => voices.insert({ kind: "voice", mime: "audio/webm", durationMs: 5000, bytes: webmBytes(n), createdAt: new Date() });
  const published = await put(3000); await voices.claim(published.id, "abcd2345");
  const draft1 = await put(3000);
  const draft2 = await put(3000);
  const newest = await put(3000); // pushes over the cap
  assert.ok(voices.totalBytes <= 10_000);
  assert.ok(await voices.meta(published.id), "published audio survives");
  assert.equal(await voices.meta(draft1.id), null, "oldest unpublished draft evicted first");
  assert.ok(await voices.meta(newest.id) && await voices.meta(draft2.id));
});

test("audio: even when everything is published the cap holds (oldest published go last)", async () => {
  const voices = new MemoryVoiceRepository(8_000);
  const ids: string[] = [];
  for (let i = 0; i < 4; i++) { const { id } = await voices.insert({ kind: "music", mime: "audio/mpeg", durationMs: 9000, bytes: webmBytes(3000), createdAt: new Date() }); await voices.claim(id, `slug${i}`); ids.push(id); }
  assert.ok(voices.totalBytes <= 8_000);
  assert.equal(await voices.meta(ids[0]), null);
  assert.ok(await voices.meta(ids[3]));
});

test("end to end in production memory mode: record, publish, fetch, all via handlers", async () => {
  env({ NODE_ENV: "production" });
  const voices = C.getVoiceRepo();
  const up = await handleVoiceUpload(new Request("https://x.ng/api/voice", { method: "POST", body: webmBytes() as any, headers: { "x-duration-ms": "9000" } }), { voices });
  const { id } = await up.json();
  const res = await handleCreate(new Request("https://x.ng/api/greetings", { method: "POST", body: JSON.stringify({ ...valid, voiceNoteId: id }) }), { repo: C.getRepo(), voices });
  assert.equal(res.status, 201);
  const { slug } = await res.json();
  const got = await (await handleGet(slug, { repo: C.getRepo() })).json();
  assert.equal(got.voiceUrl, `/api/voice/${id}`);
});
