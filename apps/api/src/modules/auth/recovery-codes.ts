import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { savedCode } from "./auth.schemas.ts";

export type CodeState =
  | { readonly status: "unissued" | "inconsistent"; readonly setVersion?: never }
  | { readonly status: "complete"; readonly setVersion: string };

type RecordRow = { id: string; slot: number; codeDigest: Buffer; userId: string };
const uuid = z.uuidv7();

function digest(userId: string, bytes: Buffer): Buffer<ArrayBuffer> {
  return createHash("sha256")
    .update("taskimum.recovery-code.v1\0", "ascii")
    .update(`${userId.toLowerCase()}\0`, "ascii")
    .update(bytes)
    .digest();
}

export function generateCodes(
  userId: string,
): { code: string; record: { codeDigest: Buffer<ArrayBuffer>; slot: number; userId: string } }[] {
  return Array.from({ length: 10 }, (_, index) => {
    const bytes = randomBytes(16);
    const code = bytes
      .toString("hex")
      .toUpperCase()
      .replace(/(.{4})(?=.)/g, "$1-");

    return { code, record: { codeDigest: digest(userId, bytes), slot: index + 1, userId } };
  });
}

export function classifyCodes(userId: string, complete: boolean, rows: RecordRow[]): CodeState {
  if (!rows.length && !complete) return { status: "unissued" } as const;
  const first = rows.find((row) => row.slot === 1);
  if (
    rows.length !== 10 ||
    !first ||
    !rows.every(
      (row) =>
        row.userId === userId &&
        uuid.safeParse(row.id).success &&
        Number.isInteger(row.slot) &&
        row.slot >= 1 &&
        row.slot <= 10 &&
        Buffer.isBuffer(row.codeDigest) &&
        row.codeDigest.length === 32,
    ) ||
    new Set(rows.map((row) => row.slot)).size !== 10 ||
    new Set(rows.map((row) => row.id)).size !== 10 ||
    new Set(rows.map((row) => row.codeDigest.toString("hex"))).size !== 10
  )
    return { status: "inconsistent" } as const;

  return { setVersion: first.id, status: "complete" } as const;
}

const synthetic = Buffer.alloc(32);

export function matchCode(
  value: string,
  userId: string | undefined,
  rows: RecordRow[],
): string | undefined {
  if (!savedCode.safeParse(value).success) return;
  const id = userId ?? "00000000-0000-0000-0000-000000000000";
  const candidate = digest(id, Buffer.from(value.replaceAll("-", ""), "hex"));
  const usable = userId && classifyCodes(id, true, rows).status === "complete";
  let count = 0;
  let matched: string | undefined;
  for (let i = 0; i < 10; i++) {
    const row = usable ? rows[i] : undefined;
    if (timingSafeEqual(candidate, row?.codeDigest ?? synthetic)) {
      count++;
      matched = row?.id;
    }
  }

  return count === 1 ? matched : undefined;
}
