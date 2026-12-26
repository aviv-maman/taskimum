import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { nameIssue } from "./validation";

test("workspace name feedback distinguishes UTF-8 bytes and visible characters", () => {
  const valid = (value: string) => nameIssue(value) === undefined;
  for (const cluster of [
    "e\u0301",
    "\u{1F1EE}\u{1F1F1}",
    "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}",
  ]) {
    assert(valid("a".repeat(99) + cluster));
    assert(!valid("a".repeat(100) + cluster));
  }
  const accents = "\u0301".repeat(1023);
  assert(valid(`a${accents}`));
  assert(valid(`ab${accents}`));
  assert(!valid(`abc${accents}`));
  for (const value of ["", " ", "a\n", "\tfoo", "a\u2028", "\u0001a"]) assert(!valid(value));
  assert.equal(nameIssue(`abc${accents}`), "bytes");
  assert.equal(nameIssue("a".repeat(101)), "length");
});
