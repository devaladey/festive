import test from "node:test";
import assert from "node:assert/strict";
import { FIND_SQL, INSERT_SQL, VIEW_SQL, PostgresGreetingRepository, type Queryable } from "../src/lib/repo/postgres";
import { SlugTakenError } from "../src/lib/repo/types";
import type { NewGreeting } from "../src/lib/domain/types";

const g: NewGreeting = {
  slug: "abcd2345", recipientName: "Tunde", senderName: "Amaka", relationship: "friend",
  style: "heartfelt-emotional", message: "Merry Christmas, Tunde!", music: "none",
  theme: "classic-christmas", opening: "envelope", effect: "confetti", intensity: "balanced",
  season: "christmas", createdAt: new Date("2026-12-18T09:00:00Z"),
};

class FakePool implements Queryable {
  calls: { text: string; values: unknown[] }[] = [];
  constructor(private reply: (text: string, values: unknown[]) => any) {}
  async query(text: string, values: unknown[] = []) {
    this.calls.push({ text, values });
    return this.reply(text, values);
  }
}

const placeholders = (sql: string) => new Set(sql.match(/\$\d+/g)).size;
const dbRow = (vals: unknown[]) => ({
  id: "11111111-1111-1111-1111-111111111111", slug: vals[0], recipient_name: vals[1], sender_name: vals[2],
  relationship: vals[3], relationship_note: vals[4], nickname: vals[5], style: vals[6], message: vals[7],
  music: vals[8], theme: vals[9], opening: vals[10], effect: vals[11], intensity: vals[12],
  surprise_message: vals[13], season: vals[14], created_at: vals[15], view_count: 0, first_opened_at: null,
});

test("INSERT placeholders line up with the bound values, in column order", async () => {
  const pool = new FakePool((_t, v) => ({ rows: [dbRow(v)] }));
  const saved = await new PostgresGreetingRepository(pool).insert(g);
  const call = pool.calls[0];
  assert.equal(placeholders(INSERT_SQL), call.values.length);
  assert.equal(call.values.length, INSERT_SQL.match(/^INSERT[^(]*\(([^)]*)\)/s)![1].split(",").length);
  assert.equal(call.values[0], "abcd2345");
  assert.equal(call.values[4], null);  // relationship_note omitted -> NULL
  assert.equal(call.values[13], null); // surprise_message omitted -> NULL
  assert.equal(saved.recipientName, "Tunde");
  assert.equal(saved.relationshipNote, undefined); // NULL maps back to undefined
  assert.equal(saved.firstOpenedAt, null);
});

test("every column the INSERT names exists in the migration", async () => {
  const { readFileSync } = await import("node:fs");
  const { readdirSync } = await import("node:fs");
  const dir = new URL("../db/migrations/", import.meta.url);
  const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  const cols = INSERT_SQL.match(/^INSERT[^(]*\(([^)]*)\)/s)![1].split(",").map((s) => s.trim());
  for (const c of cols) assert.match(sql, new RegExp(`\\b${c}\\b`), c);
});

test("unique violation on the slug becomes SlugTakenError", async () => {
  const pool = new FakePool(() => { throw Object.assign(new Error("dup"), { code: "23505", constraint: "greetings_slug_key" }); });
  await assert.rejects(new PostgresGreetingRepository(pool).insert(g), SlugTakenError);
});

test("other errors (including other unique violations) are not swallowed", async () => {
  const other = new FakePool(() => { throw Object.assign(new Error("dup pk"), { code: "23505", constraint: "greetings_pkey" }); });
  await assert.rejects(new PostgresGreetingRepository(other).insert(g), /dup pk/);
  const down = new FakePool(() => { throw new Error("ECONNREFUSED"); });
  await assert.rejects(new PostgresGreetingRepository(down).insert(g), /ECONNREFUSED/);
});

test("findBySlug uses a parameterised query and maps snake_case rows", async () => {
  const pool = new FakePool((_t, v) => v[0] === "abcd2345" ? { rows: [dbRow(Object.values({ ...[g.slug, g.recipientName, g.senderName, g.relationship, null, "Tee", g.style, g.message, g.music, g.theme, g.opening, g.effect, g.intensity, null, g.season, g.createdAt] }))] } : { rows: [] });
  const repo = new PostgresGreetingRepository(pool);
  const hit = await repo.findBySlug("abcd2345");
  assert.equal(hit?.nickname, "Tee");
  assert.equal(hit?.theme, "classic-christmas");
  assert.equal(await repo.findBySlug("zzzzzzzz"), null);
  assert.equal(placeholders(FIND_SQL), 1);
  assert.ok(!pool.calls[0].text.includes("abcd2345")); // value never interpolated into SQL
});

test("recordView binds slug and timestamp", async () => {
  const pool = new FakePool(() => ({ rows: [] }));
  const at = new Date("2026-12-19T08:00:00Z");
  await new PostgresGreetingRepository(pool).recordView("abcd2345", at);
  assert.equal(placeholders(VIEW_SQL), 2);
  assert.deepEqual(pool.calls[0].values, ["abcd2345", at]);
});

test("SQL injection attempts stay inside bound values", async () => {
  const pool = new FakePool(() => ({ rows: [] }));
  await new PostgresGreetingRepository(pool).findBySlug("x'; DROP TABLE greetings;--");
  assert.equal(pool.calls[0].text, FIND_SQL);
});
