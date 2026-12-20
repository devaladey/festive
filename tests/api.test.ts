import test from "node:test";
import assert from "node:assert/strict";
import { handleCreate, handleGet } from "../src/lib/api";
import { MemoryGreetingRepository } from "../src/lib/repo/memory";
import { valid } from "./fixtures";

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request("https://christmas.example/api/greetings", { method: "POST", body, headers });

test("POST creates a greeting, then GET returns it publicly", async () => {
  const repo = new MemoryGreetingRepository();
  const res = await handleCreate(post(JSON.stringify(valid)), { repo });
  assert.equal(res.status, 201);
  const { slug, url } = await res.json();
  assert.match(slug, /^[2-9a-hj-km-np-z]{8}$/);
  assert.equal(url, `https://christmas.example/g/${slug}`);

  const got = await handleGet(slug, { repo });
  assert.equal(got.status, 200);
  const body = await got.json();
  assert.equal(body.recipientName, "Tunde Bakare");
  assert.ok(!("id" in body) && !("viewCount" in body));
});

test("GET does not count a view (only the recipient page does)", async () => {
  const repo = new MemoryGreetingRepository();
  const { slug } = await (await handleCreate(post(JSON.stringify(valid)), { repo })).json();
  await handleGet(slug, { repo });
  assert.equal((await repo.findBySlug(slug))?.viewCount, 0);
});

test("422 with per-field errors on invalid input", async () => {
  const res = await handleCreate(post(JSON.stringify({ ...valid, recipientName: "", message: "hi" })), { repo: new MemoryGreetingRepository() });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.ok(body.fields.recipientName && body.fields.message);
});

test("400 on malformed JSON", async () => {
  const res = await handleCreate(post("{not json"), { repo: new MemoryGreetingRepository() });
  assert.equal(res.status, 400);
});

test("413 on oversized bodies, whether declared or not", async () => {
  const repo = new MemoryGreetingRepository();
  const big = JSON.stringify({ ...valid, message: "x".repeat(30_000) });
  assert.equal((await handleCreate(post(big), { repo })).status, 413);
  assert.equal((await handleCreate(post("{}", { "content-length": "999999" }), { repo })).status, 413);
});

test("404 for unknown and malformed slugs", async () => {
  const repo = new MemoryGreetingRepository();
  assert.equal((await handleGet("zzzzzzzz", { repo })).status, 404);
  assert.equal((await handleGet("not-a-slug", { repo })).status, 404);
});

test("responses are never cached", async () => {
  const res = await handleCreate(post(JSON.stringify(valid)), { repo: new MemoryGreetingRepository() });
  assert.equal(res.headers.get("cache-control"), "no-store");
});
