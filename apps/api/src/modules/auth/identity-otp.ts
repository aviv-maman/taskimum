import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { IdentityKind } from "./otp.ts";

export type Binding = {
  userId: string;
  authVersion: bigint;
  addressChangeDigest: Buffer;
  initiatingSessionId: string | null;
  recoveryCodeId: string | null;
};
export type IdentityProof = Binding & {
  kind: IdentityKind;
  id: string;
  identifier: string;
  authorizationExpiresAt: string;
  micros: string;
};
export type StoredIdentity = IdentityProof & { codeDigest: Buffer };

export function addressDigest(email: string, replacementEmail: string): Buffer<ArrayBuffer> {
  return createHash("sha256")
    .update(JSON.stringify(["taskimum.address-change.v1", email, replacementEmail]))
    .digest();
}

export function sameBinding(a: Binding, b: Binding): boolean {
  return (
    a.userId === b.userId &&
    a.authVersion === b.authVersion &&
    a.initiatingSessionId === b.initiatingSessionId &&
    a.recoveryCodeId === b.recoveryCodeId &&
    a.addressChangeDigest.equals(b.addressChangeDigest)
  );
}

export function identityDigest(
  secret: Buffer,
  proof: IdentityProof,
  code: string,
): Buffer<ArrayBuffer> {
  const emailChange = proof.kind === "email-change-current" || proof.kind === "email-change-new";
  if (
    emailChange !== (proof.initiatingSessionId !== null) ||
    (proof.kind === "account-recovery") !== (proof.recoveryCodeId !== null) ||
    proof.addressChangeDigest.length !== 32 ||
    proof.authVersion < 0n ||
    !/^\d+$/.test(proof.micros)
  )
    throw new Error("Invalid identity context");

  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "taskimum.identity-otp.v1",
        proof.id,
        proof.kind,
        proof.identifier,
        "existing-user",
        proof.userId,
        proof.authVersion.toString(),
        code,
        proof.addressChangeDigest.toString("hex"),
        proof.initiatingSessionId,
        proof.recoveryCodeId,
        proof.micros,
      ]),
    )
    .digest();
}

export function matchesIdentity(secret: Buffer, proof: StoredIdentity, code: string): boolean {
  return (
    Buffer.isBuffer(proof.codeDigest) &&
    proof.codeDigest.length === 32 &&
    timingSafeEqual(proof.codeDigest, identityDigest(secret, proof, code))
  );
}
