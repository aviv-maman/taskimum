"use server";

// cspell:words reauthentications
import { z } from "zod";
import { callApi, failure, sessionSchema } from "@/lib/api/client";
import type * as Api from "@/lib/api/generated/types.gen";

const accepted = z.strictObject({
  resendAfterSeconds: z.literal(60),
  status: z.literal("accepted"),
});
const code = z.string().regex(/^[A-F0-9]{4}(?:-[A-F0-9]{4}){7}$/);
const set = z.strictObject({
  codes: z.tuple([code, code, code, code, code, code, code, code, code, code]),
  setVersion: z.uuidv7(),
});
const changed = z.strictObject({ changed: z.literal(true), recovery: set.nullable() });
const revoked = z.strictObject({ revoked: z.literal(true) });

export async function requestCode(body: Api.RequestSignInCodeData["body"]) {
  return callApi(
    "/api/v1/auth/sign-in-codes" satisfies Api.RequestSignInCodeData["url"],
    accepted satisfies z.ZodType<Api.RequestSignInCodeResponse>,
    { body, method: "POST" },
  );
}

export async function verifyCode(body: Api.CreateSessionData["body"]) {
  return callApi(
    "/api/v1/auth/sessions" satisfies Api.CreateSessionData["url"],
    sessionSchema satisfies z.ZodType<Api.CreateSessionResponse>,
    { body, cookie: "issue", method: "POST" },
  );
}

export async function requestFresh(body: Api.RequestReauthenticationCodeData["body"]) {
  return callApi(
    "/api/v1/auth/reauthentication-codes" satisfies Api.RequestReauthenticationCodeData["url"],
    accepted satisfies z.ZodType<Api.RequestReauthenticationCodeResponse>,
    { body, method: "POST" },
  );
}

export async function verifyFresh(body: Api.ReauthenticateData["body"]) {
  return callApi(
    "/api/v1/auth/reauthentications" satisfies Api.ReauthenticateData["url"],
    sessionSchema satisfies z.ZodType<Api.ReauthenticateResponse>,
    { body, cookie: "issue", method: "POST" },
  );
}

export async function saveName(body: Api.SaveDisplayNameData["body"]) {
  return callApi(
    "/api/v1/users/me/display-name" satisfies Api.SaveDisplayNameData["url"],
    z.strictObject({ name: z.string() }) satisfies z.ZodType<Api.SaveDisplayNameResponse>,
    { body, method: "PATCH" },
  );
}

export async function finishSetup(body: Api.CompleteOnboardingData["body"]) {
  return callApi(
    "/api/v1/users/me/onboarding/complete" satisfies Api.CompleteOnboardingData["url"],
    z.strictObject({
      onboardingComplete: z.literal(true),
    }) satisfies z.ZodType<Api.CompleteOnboardingResponse>,
    { body, method: "POST" },
  );
}

export async function issueCodes(body: Api.IssueRecoveryCodesData["body"]) {
  return callApi(
    "/api/v1/recovery-codes" satisfies Api.IssueRecoveryCodesData["url"],
    set satisfies z.ZodType<Api.IssueRecoveryCodesResponse>,
    { body, method: "POST" },
  );
}

export async function regenerate(body: Api.RegenerateRecoveryCodesData["body"]) {
  return callApi(
    "/api/v1/recovery-codes/regenerate" satisfies Api.RegenerateRecoveryCodesData["url"],
    set satisfies z.ZodType<Api.RegenerateRecoveryCodesResponse>,
    { body, method: "POST" },
  );
}

export async function repair(body: Api.RepairRecoveryCodesData["body"]) {
  return callApi(
    "/api/v1/recovery-codes/repair" satisfies Api.RepairRecoveryCodesData["url"],
    set satisfies z.ZodType<Api.RepairRecoveryCodesResponse>,
    { body, method: "POST" },
  );
}

export async function signOut(body: Api.SignOutData["body"]) {
  if (!z.strictObject({ confirmed: z.literal(true) }).safeParse(body).success) return failure(400);
  return callApi(
    "/api/v1/sessions/current/sign-out" satisfies Api.SignOutData["url"],
    revoked satisfies z.ZodType<Api.SignOutResponse>,
    { body, cookie: "sign-out", method: "POST" },
  );
}

export async function signOutAll(body: Api.SignOutAllData["body"]) {
  if (!z.strictObject({ confirmed: z.literal(true) }).safeParse(body).success) return failure(400);
  return callApi(
    "/api/v1/sessions/sign-out-all" satisfies Api.SignOutAllData["url"],
    revoked satisfies z.ZodType<Api.SignOutAllResponse>,
    { body, cookie: "sign-out", method: "POST" },
  );
}

export async function requestRecovery(body: Api.RequestAccountRecoveryCodeData["body"]) {
  return callApi(
    "/api/v1/auth/account-recovery-codes" satisfies Api.RequestAccountRecoveryCodeData["url"],
    accepted satisfies z.ZodType<Api.RequestAccountRecoveryCodeResponse>,
    { body, method: "POST" },
  );
}

export async function completeRecovery(body: Api.RecoverAccountData["body"]) {
  return callApi(
    "/api/v1/auth/account-recoveries" satisfies Api.RecoverAccountData["url"],
    changed satisfies z.ZodType<Api.RecoverAccountResponse>,
    { body, method: "POST" },
  );
}

export async function verifyOriginal(body: Api.VerifyCurrentAddressData["body"]) {
  return callApi(
    "/api/v1/users/me/email-change/current-codes" satisfies Api.VerifyCurrentAddressData["url"],
    accepted satisfies z.ZodType<Api.VerifyCurrentAddressResponse>,
    { body, method: "POST" },
  );
}

export async function verifyNew(body: Api.VerifyReplacementAddressData["body"]) {
  return callApi(
    "/api/v1/users/me/email-change/replacement-codes" satisfies Api.VerifyReplacementAddressData["url"],
    accepted satisfies z.ZodType<Api.VerifyReplacementAddressResponse>,
    { body, method: "POST" },
  );
}

export async function changeEmail(body: Api.ChangeEmailData["body"]) {
  return callApi(
    "/api/v1/users/me/email-change" satisfies Api.ChangeEmailData["url"],
    changed satisfies z.ZodType<Api.ChangeEmailResponse>,
    { body, cookie: "remove", method: "POST" },
  );
}

export async function revoke(sessionId: string, body: Api.RevokeSessionData["body"]) {
  if (!z.uuidv7().safeParse(sessionId).success) return failure(400);
  const template: Api.RevokeSessionData["url"] = "/api/v1/sessions/{sessionId}/revoke";
  return callApi(template.replace("{sessionId}", sessionId), revoked, { body, method: "POST" });
}
