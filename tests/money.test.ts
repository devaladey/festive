import test from "node:test";
import assert from "node:assert/strict";
import { formatNaira, nairaToKobo, validateAmountNaira } from "../src/lib/domain/money";

test("naira <-> kobo and formatting", () => {
  assert.equal(nairaToKobo(5000), 500_000);
  assert.equal(formatNaira(500_000), "₦5,000");
  assert.equal(formatNaira(2_000_000n), "₦20,000");
});

test("amount validation: whole naira within limits only", () => {
  assert.ok(validateAmountNaira(500).ok && validateAmountNaira(500_000).ok && validateAmountNaira(2000).ok);
  for (const bad of [499, 0, -5000, 500_001, 1500.5, NaN, Infinity, "5000", null, undefined, {}, [5000], true]) {
    assert.equal(validateAmountNaira(bad).ok, false, String(bad));
  }
});
