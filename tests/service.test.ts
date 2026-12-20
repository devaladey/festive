import test from "node:test";
import assert from "node:assert/strict";
import { createGreeting, openGreeting, toPublic } from "../src/lib/service";
import { MemoryGreetingRepository } from "../src/lib/repo/memory";
import { SlugTakenError, type GreetingRepository } from "../src/lib/repo/types";
import { valid } from "./fixtures";

const fixed = () => new Date("2026-12-18T10:00:00+01:00");

test("creates a greeting with slug, season and timestamp", async () => {
  const repo = new MemoryGreetingRepository();
  const r = await createGreeting(valid, { repo, now: fixed, newSlug: () => "abcd2345" });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.greeting.slug, "abcd2345");
    assert.equal(r.greeting.season, "christmas");
    assert.equal(r.greeting.viewCount, 0);
    assert.equal(r.greeting.createdAt.toISOString(), fixed().toISOString());
  }
});

test("greeting created on Dec 29 is stamped odun", async () => {
  const repo = new MemoryGreetingRepository();
  const r = await createGreeting(valid, { repo, now: () => new Date("2026-12-29T09:00:00+01:00") });
  assert.ok(r.ok && r.greeting.season === "odun");
});

test("invalid input never touches the repository", async () => {
  let calls = 0;
  const repo: GreetingRepository = {
    insert: async () => { calls++; throw new Error("should not be called"); },
    findBySlug: async () => null,
    recordView: async () => {},
  };
  const r = await createGreeting({ ...valid, message: "" }, { repo });
  assert.ok(!r.ok);
  assert.equal(calls, 0);
});

test("retries on slug collision and succeeds with the next slug", async () => {
  const repo = new MemoryGreetingRepository();
  await createGreeting(valid, { repo, newSlug: () => "aaaaaaaa" });
  const seq = ["aaaaaaaa", "aaaaaaaa", "bbbbbbbb"];
  const r = await createGreeting(valid, { repo, newSlug: () => seq.shift()! });
  assert.ok(r.ok && r.greeting.slug === "bbbbbbbb");
});

test("gives up after 5 collisions instead of looping forever", async () => {
  const repo = new MemoryGreetingRepository();
  await createGreeting(valid, { repo, newSlug: () => "aaaaaaaa" });
  await assert.rejects(createGreeting(valid, { repo, newSlug: () => "aaaaaaaa" }), /unique slug/);
});

test("non-collision database errors propagate", async () => {
  const repo: GreetingRepository = {
    insert: async () => { throw new Error("connection refused"); },
    findBySlug: async () => null,
    recordView: async () => {},
  };
  await assert.rejects(createGreeting(valid, { repo }), /connection refused/);
});

test("openGreeting counts views and stamps first_opened_at once", async () => {
  const repo = new MemoryGreetingRepository();
  await createGreeting(valid, { repo, newSlug: () => "abcd2345" });
  await openGreeting("abcd2345", { repo, now: () => new Date("2026-12-19T08:00:00Z") });
  await openGreeting("abcd2345", { repo, now: () => new Date("2026-12-20T08:00:00Z") });
  const g = await repo.findBySlug("abcd2345");
  assert.equal(g?.viewCount, 2);
  assert.equal(g?.firstOpenedAt?.toISOString(), "2026-12-19T08:00:00.000Z");
});

test("malformed or unknown slugs return null; malformed ones skip the DB", async () => {
  let lookups = 0;
  const base = new MemoryGreetingRepository();
  const repo: GreetingRepository = {
    insert: (g) => base.insert(g),
    findBySlug: async (s) => { lookups++; return base.findBySlug(s); },
    recordView: (s, a) => base.recordView(s, a),
  };
  assert.equal(await openGreeting("../etc/passwd", { repo }), null);
  assert.equal(lookups, 0);
  assert.equal(await openGreeting("zzzzzzzz", { repo }), null);
  assert.equal(lookups, 1);
});

test("a failing view counter does not break opening the greeting", async () => {
  const base = new MemoryGreetingRepository();
  await createGreeting(valid, { repo: base, newSlug: () => "abcd2345" });
  const repo: GreetingRepository = {
    insert: (g) => base.insert(g),
    findBySlug: (s) => base.findBySlug(s),
    recordView: async () => { throw new Error("db hiccup"); },
  };
  const g = await openGreeting("abcd2345", { repo });
  assert.equal(g?.recipientName, "Tunde Bakare");
});

test("toPublic hides id and analytics", async () => {
  const repo = new MemoryGreetingRepository();
  const r = await createGreeting(valid, { repo });
  assert.ok(r.ok);
  if (r.ok) {
    const p = toPublic(r.greeting) as Record<string, unknown>;
    for (const k of ["id", "viewCount", "firstOpenedAt"]) assert.ok(!(k in p), k);
    assert.equal(typeof p.createdAt, "string");
    assert.equal(p.recipientName, "Tunde Bakare");
  }
});
