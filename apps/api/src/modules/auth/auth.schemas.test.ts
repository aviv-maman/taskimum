import assert from "node:assert/strict";
import { test } from "@playwright/test";
import * as schema from "./auth.schemas.ts";

const email = "user@example.test";
const replacementEmail = "next@example.test";
const code = "012345";
const expectedSessionId = "00000000-0000-7000-8000-000000000001";
const expectedSetVersion = "00000000-0000-7000-8000-000000000002";
const session = { expectedSessionId };

test("clients cannot set device, actor or credential fields", () => {
  const entry = { email, intent: "sign-in" };
  const requests = [
    [schema.signInCodeRequest, entry],
    [schema.signInRequest, { ...entry, code }],
    [schema.sessionPrecondition, session],
    [schema.reauthentication, { ...session, code }],
    [schema.renewal, { mode: "renew" }],
    [schema.revocationTarget, { sessionId: expectedSessionId }],
  ] as const;
  for (const [contract, valid] of requests) {
    assert(contract.safeParse(valid).success);
    for (const [field, value] of Object.entries({
      browserFamily: "Firefox",
      ipAddress: "192.0.2.1",
      osFamily: "Linux",
      tokenDigest: "synthetic",
      userAgent: "Synthetic",
      userId: expectedSessionId,
    })) {
      assert(!contract.safeParse({ ...valid, [field]: value }).success, field);
    }
  }
});

test("entry contracts require explicit intent and reject identity overrides", () => {
  for (const intent of ["sign-in", "register"]) {
    const input = { email, intent };
    assert(schema.signInCodeRequest.safeParse(input).success);
    assert(schema.signInRequest.safeParse({ ...input, code, timeZone: "UTC" }).success);
    for (const field of ["purpose", "profile", "registrationMode", "userId"]) {
      assert(!schema.signInCodeRequest.safeParse({ ...input, [field]: email }).success);
      assert(!schema.signInRequest.safeParse({ ...input, code, [field]: email }).success);
    }
  }
  for (const intent of [undefined, "registration", "", true]) {
    assert(!schema.signInCodeRequest.safeParse({ email, intent }).success);
    assert(!schema.signInRequest.safeParse({ code, email, intent }).success);
  }
  assert(!schema.accepted.safeParse({ email, resendAfterSeconds: 60, status: "accepted" }).success);
  assert(
    !schema.registrationAvailability.safeParse({ email, registrationAvailable: true }).success,
  );
});

test("authentication preconditions cannot supply account or renewal authority", () => {
  assert(schema.reauthentication.safeParse({ ...session, code }).success);
  assert(!schema.reauthentication.safeParse({ ...session, code, email }).success);
  assert(!schema.sessionPrecondition.safeParse({ expectedSessionId: "invalid" }).success);
  assert(schema.revocationTarget.safeParse({ sessionId: expectedSessionId }).success);
  for (const mode of ["renew", "cookie-only"]) {
    assert(schema.renewal.safeParse({ mode }).success);
    assert(!schema.renewal.safeParse({ mode, ...session }).success);
    assert(!schema.renewal.safeParse({ mode, renewAfter: null }).success);
  }
  const user = {
    email,
    id: expectedSessionId,
    name: "User",
    onboardingComplete: false,
    owner: false,
  };
  const response = { renewAfter: null, sessionId: expectedSessionId, user };
  assert(schema.currentSession.safeParse(response).success);
  assert(!schema.currentSession.safeParse({ ...response, token: "private" }).success);
  assert(
    !schema.currentSession.safeParse({ ...response, user: { ...user, authVersion: 1 } }).success,
  );
});

test("onboarding, repair and regeneration have distinct continuity requirements", () => {
  assert(!schema.displayName.safeParse({ name: "User" }).success);
  assert.equal(schema.displayName.parse({ ...session, name: " User " }).name, "User");
  assert(!schema.displayName.safeParse({ ...session, name: " " }).success);
  assert(!schema.displayName.safeParse({ ...session, name: "x".repeat(101) }).success);
  assert(!schema.confirmOnboarding.safeParse(session).success);
  assert(schema.confirmOnboarding.safeParse({ ...session, expectedSetVersion }).success);
  assert(schema.regenerateCodes.safeParse({ confirmed: true, expectedSetVersion }).success);
  assert(!schema.regenerateCodes.safeParse({ confirmed: false, expectedSetVersion }).success);
  assert(!schema.repairCodes.safeParse({ confirmed: true, expectedSetVersion }).success);
  assert(schema.repairCodes.safeParse({ ...session, confirmed: true }).success);
  const status = { setVersion: expectedSetVersion, status: "complete" };
  assert(schema.recoveryStatus.safeParse(status).success);
  assert(!schema.recoveryStatus.safeParse({ ...status, codes: [] }).success);
  assert(!schema.recoveryStatus.safeParse({ ...status, status: "inconsistent" }).success);
});

test("identity changes bind confirmation to a replacement address and distinct proofs", () => {
  const change = { ...session, replacementEmail };
  assert(schema.replacementRequest.safeParse({ ...change, currentCode: code }).success);
  assert(schema.replacementRequest.safeParse({ ...change, resend: true }).success);
  assert(
    !schema.replacementRequest.safeParse({ ...change, currentCode: code, resend: true }).success,
  );
  assert(!schema.confirmEmailChange.safeParse({ ...change, code }).success);
  assert(schema.confirmEmailChange.safeParse({ ...change, code, confirmed: true }).success);
  const codes = Array.from({ length: 10 }, (_, i) => `${"0000-".repeat(7)}00A${i}`);
  assert(schema.recoverySet.safeParse({ codes, setVersion: expectedSetVersion }).success);
  assert(
    !schema.recoverySet.safeParse({ codes: codes.slice(1), setVersion: expectedSetVersion })
      .success,
  );
  for (const recoveryCode of [codes[0], "ab01".repeat(8)]) {
    const input = { email, recoveryCode, replacementEmail };
    assert(schema.recoveryRequest.safeParse(input).success);
    assert(!schema.confirmRecovery.safeParse({ ...input, code }).success);
    assert(schema.confirmRecovery.safeParse({ ...input, code, confirmed: true }).success);
  }
  for (const recoveryCode of ["f".repeat(31), "g".repeat(32), `${"f".repeat(32)} `, "-".repeat(39)])
    assert(!schema.recoveryRequest.safeParse({ email, recoveryCode, replacementEmail }).success);
});
