import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as B from "../src/lib/repo/blessing-postgres";
import * as V from "../src/lib/repo/voice-postgres";
import * as R from "../src/lib/repo/report-postgres";
import type { Queryable } from "../src/lib/repo/postgres";
import { SlugTakenError } from "../src/lib/repo/types";

const migrations = readdirSync(new URL("../db/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()
  .map((f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), "utf8")).join("\n");
const placeholders = (sql: string) => new Set(sql.match(/\$\d+/g)).size;
class FakePool implements Queryable {
  calls: { text: string; values: unknown[] }[] = [];
  constructor(private reply: (t: string, v: unknown[]) => any = () => ({ rows: [] })) {}
  async query(text: string, values: unknown[] = []) { this.calls.push({ text, values }); return this.reply(text, values); }
}
const blessingRow = { id: "b1", slug: "chiboy-abcd", edit_token_hash: "h", display_name: "ChiBoy", location: null, personality: "funny-playful", request_style: "general", request_message: "m", theme: "luxury-festive", effects: ["confetti"], giving_enabled: true, suggested_amounts: [2000], status: "active", season: "christmas", created_at: new Date(), updated_at: new Date() };

test("every statement's placeholders match its bound values", async () => {
  const pool = new FakePool((t) => ({ rows: t.startsWith("SELECT count") ? [{ n: 0, total: 0 }] : [blessingRow] }));
  const repo = new B.PostgresBlessingRepository(pool);
  await repo.insert({ ...(blessingRow as any), slug: "chiboy-abcd", displayName: "ChiBoy", editTokenHash: "h", personality: "funny-playful", requestStyle: "general", requestMessage: "m", theme: "luxury-festive", effects: [], givingEnabled: true, suggestedAmounts: [], season: "christmas", createdAt: new Date() });
  await repo.findBySlug("x"); await repo.findById("x");
  await repo.markConfirmed("r", new Date()); await repo.markFailed("r"); await repo.stats("b1");
  for (const c of pool.calls) assert.equal(placeholders(c.text), c.values.length, c.text.slice(0, 40));
});

test("columns used in INSERTs exist in the migrations", () => {
  for (const sql of [B.B_INSERT_SQL, B.C_INSERT_SQL, V.VOICE_INSERT_SQL, R.REPORT_INSERT_SQL]) {
    const table = sql.match(/INSERT INTO (\w+)/)![1];
    const cols = sql.match(/\(([^)]*)\)\s*VALUES/s)![1].split(",").map((c) => c.trim());
    const ddl = migrations.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(([\\s\\S]*?)\\n\\);`))![1];
    for (const c of cols) {
      const inCreate = new RegExp(`^\\s*${c}\\s`, "m").test(ddl);
      const added = new RegExp(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${c}\\b`).test(migrations);
      assert.ok(inCreate || added, `${table}.${c} is defined by a migration`);
    }
  }
});

test("confirmation SQL is a guarded single-statement transition (race-safe, never downgrades)", () => {
  assert.match(B.C_CONFIRM_SQL, /WHERE reference = \$1 AND status <> 'confirmed'/);
  assert.match(B.C_FAIL_SQL, /AND status = 'pending'/);
  assert.match(V.VOICE_CLAIM_SQL, /greeting_slug IS NULL/);
});

test("buildUpdate: only whitelisted columns, always parameterised, slug stays $1", () => {
  const at = new Date();
  const q = B.buildUpdate("chiboy-abcd", { displayName: "New", status: "disabled", effects: ["fireworks"] }, at);
  assert.equal(q.text, "UPDATE blessing_pages SET display_name = $2, effects = $3, status = $4, updated_at = $5 WHERE slug = $1 RETURNING *");
  assert.deepEqual(q.values, ["chiboy-abcd", "New", ["fireworks"], "disabled", at]);
  const evil = B.buildUpdate("s", { ["slug; DROP TABLE x" as any]: "x", editTokenHash: "y" } as any, at);
  assert.ok(!evil.text.includes("DROP") && !evil.text.includes("edit_token_hash"));
  assert.equal(placeholders(evil.text), evil.values.length);
});

test("bigint amounts from pg (strings) become numbers; NULL location maps to undefined", async () => {
  const pool = new FakePool(() => ({ rows: [{ id: "c1", blessing_id: "b1", reference: "dcfm-x", amount_kobo: "500000", currency: "NGN", provider: "paystack", status: "pending", created_at: new Date(), confirmed_at: null }] }));
  const c = await new B.PostgresBlessingRepository(pool).findContribution("dcfm-x");
  assert.strictEqual(c?.amountKobo, 500000);
  assert.equal(B.blessingFromRow(blessingRow).location, undefined);
});

test("duplicate blessing slug maps to SlugTakenError; other errors propagate", async () => {
  const dup = new FakePool(() => { throw Object.assign(new Error("dup"), { code: "23505", constraint: "blessing_pages_slug_key" }); });
  await assert.rejects(new B.PostgresBlessingRepository(dup).insert({ slug: "a-bcde", editTokenHash: "h", displayName: "x", personality: "funny-playful", requestStyle: "general", requestMessage: "m", theme: "luxury-festive", effects: [], givingEnabled: true, suggestedAmounts: [], season: "christmas", createdAt: new Date() }), SlugTakenError);
  const down = new FakePool(() => { throw new Error("ECONNRESET"); });
  await assert.rejects(new B.PostgresBlessingRepository(down).findBySlug("x"), /ECONNRESET/);
});

test("voice repo: claim returns true only when a row was updated", async () => {
  const yes = new V.PostgresVoiceRepository(new FakePool(() => ({ rows: [{ id: "v" }] })));
  const no = new V.PostgresVoiceRepository(new FakePool(() => ({ rows: [] })));
  assert.equal(await yes.claim("v", "slug"), true);
  assert.equal(await no.claim("v", "slug"), false);
  const bytes = Buffer.from([1, 2, 3]);
  const got = await new V.PostgresVoiceRepository(new FakePool(() => ({ rows: [{ id: "v", mime: "audio/webm", duration_ms: 5000, bytes, greeting_slug: null }] }))).get("v");
  assert.deepEqual(got?.bytes, bytes); assert.equal(got?.claimed, false);
});

test("audio SQL: kind and rights are stored; removed audio can't be claimed; removal is single-shot", async () => {
  const pool = new FakePool(() => ({ rows: [{ id: "v" }] }));
  const repo = new V.PostgresVoiceRepository(pool);
  const at = new Date();
  await repo.insert({ kind: "music", mime: "audio/mpeg", durationMs: 30000, bytes: Buffer.from([1]), createdAt: at, rightsConfirmedAt: at });
  assert.equal(placeholders(V.VOICE_INSERT_SQL), pool.calls[0].values.length);
  assert.deepEqual(pool.calls[0].values.slice(0, 3), ["music", "audio/mpeg", 30000]);
  assert.equal(pool.calls[0].values[5], at);
  await repo.insert({ kind: "voice", mime: "audio/webm", durationMs: 5000, bytes: Buffer.from([1]), createdAt: at });
  assert.equal(pool.calls[1].values[5], null, "no rights timestamp for voice notes");
  assert.match(V.VOICE_CLAIM_SQL, /removed_at IS NULL/);
  assert.match(V.VOICE_REMOVE_SQL, /removed_at IS NULL/);
  assert.equal(placeholders(V.VOICE_REMOVE_SQL), 2);
  const gone = new V.PostgresVoiceRepository(new FakePool(() => ({ rows: [] })));
  assert.equal(await gone.remove("v", at), false);
});

test("audio rows map kind and removed state", async () => {
  const row = { id: "v", kind: "music", mime: "audio/mpeg", duration_ms: 30000, bytes: Buffer.from([1]), greeting_slug: null, removed_at: new Date() };
  const m = await new V.PostgresVoiceRepository(new FakePool(() => ({ rows: [row] }))).meta("v");
  assert.deepEqual(m, { id: "v", kind: "music", mime: "audio/mpeg", durationMs: 30000, claimed: false, removed: true });
});

test("reports insert is parameterised", async () => {
  const pool = new FakePool();
  await new R.PostgresReportRepository(pool).insert({ greetingSlug: "abcd2345", reason: "x'; DROP TABLE reports;--", createdAt: new Date() });
  assert.equal(placeholders(R.REPORT_INSERT_SQL), 3);
  assert.equal(pool.calls[0].text, R.REPORT_INSERT_SQL);
});
