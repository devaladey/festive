import test from "node:test";
import assert from "node:assert/strict";
import { valid } from "./fixtures";
import { handleReport } from "../src/lib/api-report";
import { SlidingWindowLimiter } from "../src/lib/rate-limit";
import { MemoryGreetingRepository } from "../src/lib/repo/memory";
import { MemoryReportRepository } from "../src/lib/repo/report-memory";
import { createGreeting } from "../src/lib/service";

async function setup(limit = 100) {
  const greetings = new MemoryGreetingRepository(); const reports = new MemoryReportRepository();
  const g = await createGreeting(valid, { repo: greetings }); assert.ok(g.ok);
  const deps = { greetings, reports, limiter: new SlidingWindowLimiter(limit, 60_000), now: () => new Date("2026-12-18T10:00:00Z") };
  const post = (body: unknown, ip = "1.1.1.1") => handleReport(new Request("https://x.ng/api/reports", { method: "POST", body: JSON.stringify(body), headers: { "x-forwarded-for": ip } }), deps);
  return { deps, reports, post, slug: (g as any).greeting.slug as string };
}

test("a report is stored with slug, reason and time", async () => {
  const { post, reports, slug } = await setup();
  const res = await post({ slug, reason: "This track is my copyrighted song" });
  assert.equal(res.status, 201);
  assert.deepEqual(reports.items, [{ greetingSlug: slug, reason: "This track is my copyrighted song", createdAt: new Date("2026-12-18T10:00:00Z") }]);
});

test("invalid reports are rejected: short reason, unknown/malformed slug, junk body", async () => {
  const { post, reports, slug } = await setup();
  assert.equal((await post({ slug, reason: "bad" })).status, 422);
  assert.equal((await post({ slug, reason: "x".repeat(301) })).status, 422);
  assert.equal((await post({ slug: "zzzzzzzz", reason: "does not exist" })).status, 404);
  assert.equal((await post({ slug: "../etc", reason: "path traversal" })).status, 404);
  assert.equal((await post([])).status, 422);
  assert.equal(reports.items.length, 0);
});

test("reporting is rate limited per IP", async () => {
  const { post, slug } = await setup(2);
  for (let i = 0; i < 2; i++) assert.equal((await post({ slug, reason: "spam spam spam" })).status, 201);
  const blocked = await post({ slug, reason: "spam spam spam" });
  assert.equal(blocked.status, 429);
  assert.ok(blocked.headers.get("retry-after"));
  assert.equal((await post({ slug, reason: "different person" }, "2.2.2.2")).status, 201);
});

test("the report store is bounded", async () => {
  const r = new MemoryReportRepository(3);
  for (let i = 0; i < 5; i++) await r.insert({ greetingSlug: "abcd2345", reason: `r${i}`, createdAt: new Date() });
  assert.deepEqual(r.items.map((x) => x.reason), ["r2", "r3", "r4"]);
});
