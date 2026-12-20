import test from "node:test";
import assert from "node:assert/strict";
import { generateSlug, isValidSlug, SLUG_ALPHABET, SLUG_LENGTH } from "../src/lib/domain/slug";

test("slugs have the right length and alphabet", () => {
  for (let i = 0; i < 500; i++) {
    const s = generateSlug();
    assert.equal(s.length, SLUG_LENGTH);
    assert.ok([...s].every((c) => SLUG_ALPHABET.includes(c)), s);
    assert.ok(isValidSlug(s));
  }
});

test("no look-alike characters", () => {
  for (const bad of ["0", "o", "1", "l", "i"]) assert.ok(!SLUG_ALPHABET.includes(bad), bad);
});

test("500 slugs are all distinct", () => {
  assert.equal(new Set(Array.from({ length: 500 }, () => generateSlug())).size, 500);
});

test("isValidSlug rejects junk", () => {
  for (const bad of ["", "short", "ABCDEFGH", "abcd efg", "abcdefg!", "abcdefghi", "../../etc", null, undefined, 42]) {
    assert.equal(isValidSlug(bad), false, String(bad));
  }
});
