import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "@playwright/test";
import { recoverySet } from "./auth.schemas.ts";
import { classifyCodes, generateCodes, matchCode } from "./recovery-codes.ts";

const userId = "00000000-0000-7000-8000-0000000000ab";
const codes = generateCodes(userId);
const records = codes.map(({ record }, index) => ({
  ...record,
  id: `00000000-0000-7000-8000-00000000000${index}`,
}));
test("saved codes use ten independent fixed-size values bound to the original account", () => {
  const first = records[0];
  assert(
    first &&
      recoverySet.safeParse({ codes: codes.map((item) => item.code), setVersion: first.id })
        .success,
  );
  assert(new Set(codes.map((item) => item.code)).size === 10);
  for (const { code, record } of codes) {
    const hex = code.replaceAll("-", "").toLowerCase();
    const digest = createHash("sha256")
      .update(
        Buffer.concat([
          Buffer.from("taskimum.recovery-code.v1"),
          Buffer.alloc(1),
          Buffer.from(userId),
          Buffer.alloc(1),
          Buffer.from(hex, "hex"),
        ]),
      )
      .digest();
    assert(record.codeDigest.equals(digest));
    const id = records[record.slot - 1]?.id;
    assert(id && matchCode(code, userId, records) === id && matchCode(hex, userId, records) === id);
    assert(!matchCode(code, undefined, records));
    assert(!matchCode(code, userId, records.slice(1)));
    assert(
      !matchCode(
        code,
        first.id,
        records.map((row): typeof row => ({ ...row, userId: first.id })),
      ),
    );
  }
});
test("partial, duplicate and malformed recovery sets fail closed", () => {
  assert.equal(classifyCodes(userId, false, []).status, "unissued");
  assert.equal(classifyCodes(userId, true, []).status, "inconsistent");
  for (let count = 1; count < 10; count++) {
    assert.equal(classifyCodes(userId, false, records.slice(0, count)).status, "inconsistent");
  }
  assert.equal(classifyCodes(userId, false, records.toReversed()).status, "complete");
  const first = records[0];
  assert(first);
  for (const patch of [
    { id: first.id },
    { userId: first.id },
    { slot: 1 },
    { slot: 0 },
    { slot: 11 },
    { codeDigest: first.codeDigest },
    { codeDigest: Buffer.alloc(31) },
  ]) {
    const rows = records.map((row) => (row.slot === 3 ? { ...row, ...patch } : row));
    assert.equal(classifyCodes(userId, false, rows).status, "inconsistent");
  }
});
