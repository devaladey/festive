import test from "node:test";
import assert from "node:assert/strict";
import { validBlessing } from "./fixtures";
import { validateBlessing, validateBlessingStep } from "../src/lib/domain/blessing-validation";
import { generateEditToken, generateReference, hashToken, isValidBlessingSlug, isValidReference, makeBlessingSlug, tokenMatches } from "../src/lib/domain/blessing-ids";
import { blessingTemplate } from "../src/lib/domain/templates";

test("valid blessing gets defaults: giving on, all preset amounts", () => {
  const { displayName: _d, ...rest } = validBlessing;
  const r = validateBlessing({ displayName: "ChiBoy", ...rest, effects: undefined });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.givingEnabled, true);
    assert.deepEqual(r.value.suggestedAmounts, [2000, 5000, 10000, 20000]);
    assert.deepEqual(r.value.effects, []);
  }
});

test("rejects bad enums, effects, amounts and over-long text", () => {
  assert.ok(!validateBlessing({ ...validBlessing, theme: "neon" }).ok);
  assert.ok(!validateBlessing({ ...validBlessing, effects: ["confetti", "lasers"] }).ok);
  assert.ok(!validateBlessing({ ...validBlessing, suggestedAmounts: [1234] }).ok);
  assert.ok(!validateBlessing({ ...validBlessing, givingEnabled: "yes" }).ok);
  assert.ok(!validateBlessing({ ...validBlessing, requestMessage: "x".repeat(601) }).ok);
  assert.ok(!validateBlessing({ ...validBlessing, displayName: "  " }).ok);
});

test("duplicate effects collapse; custom-only giving (no presets) is allowed", () => {
  const r = validateBlessing({ ...validBlessing, effects: ["confetti", "confetti"], suggestedAmounts: [] });
  assert.ok(r.ok && r.value.effects.length === 1 && r.value.suggestedAmounts.length === 0);
});

test("per-step validation mirrors the 5-step creator", () => {
  assert.deepEqual(Object.keys(validateBlessingStep(1, {})).sort(), ["displayName", "personality"]);
  assert.deepEqual(Object.keys(validateBlessingStep(2, { requestMessage: "hi" })).sort(), ["requestMessage", "requestStyle"]);
  assert.deepEqual(Object.keys(validateBlessingStep(3, {})), ["theme"]);
  assert.deepEqual(validateBlessingStep(4, {}), {});
});

test("slugs: readable prefix + suffix; diacritics and symbols handled", () => {
  assert.match(makeBlessingSlug("Chinedu \"ChiBoy\""), /^chineduchiboy-[2-9a-hj-km-np-z]{4}$/);
  assert.match(makeBlessingSlug("Ọlá Adéyẹmí"), /^[a-z0-9]+-[2-9a-hj-km-np-z]{4}$/);
  assert.match(makeBlessingSlug("🎄🎄"), /^blessing-[2-9a-hj-km-np-z]{4}$/);
  assert.ok(isValidBlessingSlug(makeBlessingSlug("x".repeat(100))));
  for (const bad of ["", "no-suffix-x", "../x", "ABC-abcd", "chiboy-abc", "chiboy-abcde", null]) assert.equal(isValidBlessingSlug(bad), false, String(bad));
});

test("edit tokens: unique, hashed, and checked in a strict way", () => {
  const t = generateEditToken();
  assert.ok(t.length >= 24 && t !== generateEditToken());
  assert.ok(tokenMatches(t, hashToken(t)));
  assert.ok(!tokenMatches(t + "x", hashToken(t)));
  for (const bad of ["", "short", null, undefined, 123, "a".repeat(100)]) assert.ok(!tokenMatches(bad, hashToken(t)));
  assert.notEqual(hashToken(t), t);
});

test("references are Paystack-safe (no underscores) and validated", () => {
  const r = generateReference();
  assert.match(r, /^dcfm-[a-z0-9]{20}$/);
  assert.ok(isValidReference(r) && !isValidReference("dcfm_" + "a".repeat(20)) && !isValidReference("x"));
});

test("blessing template differs by season and falls back for unknown personalities", () => {
  const ctx = { displayName: "ChiBoy", location: "Lekki", personality: "funny-playful", requestStyle: "general" };
  assert.match(blessingTemplate(ctx, "christmas"), /Christmas/);
  assert.match(blessingTemplate(ctx, "odun"), /Odun/);
  assert.match(blessingTemplate(ctx, "christmas"), /Lekki/);
  assert.ok(blessingTemplate({ ...ctx, personality: "weird" }, "christmas").length > 20);
});
