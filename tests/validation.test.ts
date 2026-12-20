import test from "node:test";
import assert from "node:assert/strict";
import { validateGreeting, validateStep } from "../src/lib/domain/validation";

import { valid } from "./fixtures";

test("accepts a minimal valid greeting and fills defaults", () => {
  const r = validateGreeting(valid);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.music, "none");
    assert.equal(r.value.effect, "none");
    assert.equal(r.value.intensity, "balanced");
    assert.equal(r.value.nickname, undefined);
  }
});

test("trims whitespace, strips control characters, drops unknown keys", () => {
  const r = validateGreeting({ ...valid, recipientName: "  Tunde\u0000  ", isAdmin: true, id: "x" });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.recipientName, "Tunde");
    assert.ok(!("isAdmin" in r.value) && !("id" in r.value));
  }
});

test("collects every error at once", () => {
  const r = validateGreeting({ message: "short", style: "nope" });
  assert.ok(!r.ok);
  if (!r.ok) {
    for (const f of ["recipientName", "senderName", "relationship", "style", "message", "theme", "opening"]) {
      assert.ok(r.errors[f as keyof typeof r.errors], `expected error for ${f}`);
    }
  }
});

test("length limits are enforced; emoji count as one character", () => {
  assert.ok(!validateGreeting({ ...valid, recipientName: "x".repeat(61) }).ok);
  assert.ok(validateGreeting({ ...valid, recipientName: "🎄".repeat(60) }).ok);
  assert.ok(!validateGreeting({ ...valid, message: "x".repeat(1501) }).ok);
  assert.ok(!validateGreeting({ ...valid, surpriseMessage: "x".repeat(301) }).ok);
});

test("rejects non-string and non-object input", () => {
  assert.ok(!validateGreeting({ ...valid, recipientName: 42 }).ok);
  assert.ok(!validateGreeting({ ...valid, theme: { $ne: null } }).ok);
  for (const bad of [null, undefined, "str", 5, [valid]]) assert.ok(!validateGreeting(bad).ok);
});

test("validateStep gates only that step's fields", () => {
  assert.deepEqual(Object.keys(validateStep(1, {})).sort(), ["recipientName", "relationship", "senderName"]);
  assert.deepEqual(validateStep(1, valid), {});
  assert.deepEqual(Object.keys(validateStep(2, {})), ["style"]);
  assert.deepEqual(Object.keys(validateStep(3, { message: "hi" })), ["message"]);
  assert.deepEqual(validateStep(4, {}), {}); // music is optional (defaults to none)
  assert.deepEqual(Object.keys(validateStep(5, {})).sort(), ["opening", "theme"]);
});
