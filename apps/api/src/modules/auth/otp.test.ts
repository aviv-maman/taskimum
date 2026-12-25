import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "@playwright/test";
import { keyFingerprint } from "../../config/env.ts";
import { emailAddress, otp } from "./auth.schemas.ts";
import { accountKey, digest, identifier, matches, newCode, type Proof } from "./otp.ts";

const key = Buffer.alloc(32, 1);
const email = "a@example.invalid";
const base = { id: "00000000-0000-7000-8000-000000000001", identifier: identifier(email) };
const registration: Proof = { ...base, authVersion: null, kind: "registration", userId: null };
const signIn: Proof = {
  ...base,
  authVersion: 0n,
  kind: "sign-in",
  userId: "00000000-0000-7000-8000-000000000002",
};

test("canonical authentication inputs and RFC 4231 test case 1", () => {
  assert.equal(
    createHmac("sha256", Buffer.alloc(20, 11)).update("Hi There").digest("hex"),
    "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
  );
  assert.equal(
    keyFingerprint({ OTP_HMAC_SECRET: key, OTP_RATE_LIMIT_SECRET: Buffer.alloc(32, 2) }).toString(
      "hex",
    ),
    "00f0deb713b4c573ce50301dc961297f4b9fdc7b8f006c103cc696afe4d2313d",
  );
  assert.equal(base.identifier, "9b1349237820f0cabfb5125953e9dcb995b7ee6a909842c21791165ed9d3e3d1");
  for (const [proof, expected] of [
    [registration, "cca7b41bfb2a0678abcbaeb5db359bc7714e40c576299c3b7ba075750609b973"],
    [signIn, "7cf3d32f190e898c90814c27bed8c7eab74a7236a37b4078f819b46474adc89c"],
    [
      { ...signIn, authVersion: 9007199254740993n },
      "80fea3af5687c82996335cc6c6c1dd4add67d6a074ece03f0ac130952482bef8",
    ],
  ] as const) {
    assert.equal(digest(key, proof, "000007").toString("hex"), expected);
  }
  assert.equal(
    new Set(
      (["email", "ip", "recovery_email", "recovery_ip", "owner_cli"] as const).map((scope) =>
        accountKey(key, scope, email).toString("hex"),
      ),
    ).size,
    5,
  );
});
test("resend skips repeated collisions with the previous context", () => {
  const previous = { ...signIn, codeDigest: digest(key, signIn, "000007") };
  const draws = [7, 7, 0];
  assert.equal(
    newCode(key, previous, () => draws.shift() ?? 9),
    "000000",
  );
  for (const changed of [
    { codeDigest: Buffer.alloc(31) },
    { identifier: identifier("b@example.invalid") },
    { id: signIn.userId },
    { userId: signIn.id },
    { authVersion: 1n },
  ]) {
    assert(!matches(key, { ...previous, ...changed }, "000007"));
  }
});
test("normalized mailboxes and six ASCII digits only", () => {
  assert.equal(emailAddress.parse("  A.b+Tag@EXAMPLE.invalid "), "a.b+tag@example.invalid");
  const max = `${"a".repeat(64)}@${"b".repeat(62)}.${"c".repeat(62)}.${"d".repeat(63)}`;
  assert(emailAddress.safeParse(max).success);
  for (const value of [`${max}x`, `${"a".repeat(65)}@example.invalid`, "a@x.org,b@x.org"])
    assert(!emailAddress.safeParse(value).success);
  for (const value of [
    " 000007",
    "+00007",
    7,
    123456,
    "000007\n",
    "１２３４５６",
    "00007",
    "0000007",
  ])
    assert(!otp.safeParse(value).success);
  assert(otp.safeParse("000007").success);
});
