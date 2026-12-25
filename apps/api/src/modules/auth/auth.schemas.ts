import { z } from "zod";

export const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email())
  .refine(
    (value) =>
      Buffer.byteLength(value) <= 254 &&
      Buffer.byteLength(value.slice(0, value.indexOf("@"))) <= 64,
  );
export const otp = z.string().regex(/^[0-9]{6}$/);
export const issuance = z.strictObject({ email: emailAddress });
export const submission = issuance.extend({ code: otp, timeZone: z.string().optional() });
