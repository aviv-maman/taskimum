import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { VerificationContext } from "../../db/schema/auth.ts";
import type { otpLimits } from "../../db/schema/otp-limits.ts";

type SignIn =
  | Pick<Extract<VerificationContext, { kind: "sign-in" }>, "userId" | "authVersion" | "kind">
  | Pick<Extract<VerificationContext, { kind: "registration" }>, "userId" | "authVersion" | "kind">;
export type IdentityKind = Exclude<VerificationContext["kind"], "registration" | "sign-in">;
export type Proof = SignIn & { id: string; identifier: string };
export type StoredProof = Proof & { codeDigest: Buffer };

export function identifier(email: string, purpose: IdentityKind | "sign-in" = "sign-in"): string {
  return createHash("sha256")
    .update(JSON.stringify(["taskimum.verification-identifier.v1", purpose, email]))
    .digest("hex");
}

export function accountKey(
  secret: Buffer,
  scope: typeof otpLimits.$inferSelect.scope,
  subject: string,
): Buffer<ArrayBuffer> {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["taskimum.otp-limit.v1", scope, subject]))
    .digest();
}

export function digest(secret: Buffer, proof: Proof, code: string): Buffer<ArrayBuffer> {
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "taskimum.email-otp.v1",
        proof.id,
        "sign-in",
        proof.identifier,
        proof.kind === "registration" ? "registration" : "existing-user",
        proof.userId,
        proof.authVersion?.toString() ?? null,
        code,
      ]),
    )
    .digest();
}

export function matches(secret: Buffer, proof: StoredProof, code: string): boolean {
  return (
    Buffer.isBuffer(proof.codeDigest) &&
    proof.codeDigest.length === 32 &&
    timingSafeEqual(proof.codeDigest, digest(secret, proof, code))
  );
}

export function newCode(
  secret: Buffer,
  previous: StoredProof | undefined,
  draw = () => randomInt(0, 1_000_000),
): string {
  let code: string;
  do {
    code = String(draw()).padStart(6, "0");
  } while (previous && matches(secret, previous, code));

  return code;
}
