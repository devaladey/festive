import test from "node:test";
import assert from "node:assert/strict";
import { getSeason } from "../src/lib/domain/season";

test("Dec 1-27 is christmas", () => {
  assert.equal(getSeason(new Date("2026-12-01T12:00:00+01:00")), "christmas");
  assert.equal(getSeason(new Date("2026-12-27T12:00:00+01:00")), "christmas");
});

test("Dec 28 onward is odun", () => {
  assert.equal(getSeason(new Date("2026-12-28T12:00:00+01:00")), "odun");
  assert.equal(getSeason(new Date("2026-12-31T23:59:00+01:00")), "odun");
  assert.equal(getSeason(new Date("2027-01-05T09:00:00+01:00")), "odun");
});

test("the switch happens at Lagos midnight, not UTC midnight", () => {
  // 23:30 UTC on Dec 27 is already 00:30 on Dec 28 in Lagos (UTC+1)
  assert.equal(getSeason(new Date("2026-12-27T23:30:00Z")), "odun");
  // 22:59 UTC on Dec 27 is 23:59 on Dec 27 in Lagos
  assert.equal(getSeason(new Date("2026-12-27T22:59:00Z")), "christmas");
});

test("out of season falls back to christmas branding", () => {
  assert.equal(getSeason(new Date("2026-06-15T12:00:00Z")), "christmas");
  assert.equal(getSeason(new Date("2026-11-30T12:00:00Z")), "christmas");
});
