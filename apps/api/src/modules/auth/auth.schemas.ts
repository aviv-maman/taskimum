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
const mode = z.enum(["open", "disabled"]);
export const registrationSetting = z.strictObject({ registrationMode: mode });
export const changeRegistration = z.strictObject({
  registrationMode: z.strictObject({ original: mode, value: mode }),
});
export const backendBuild = z.strictObject({
  commit: z
    .string()
    .regex(/^[a-fA-F0-9]{12}$/)
    .nullable(),
  version: z.string(),
});
const intent = z.enum(["sign-in", "register"]);
export type Intent = z.infer<typeof intent>;
export const signInCodeRequest = z.strictObject({ email: emailAddress, intent });
export const signInRequest = signInCodeRequest.extend({
  code: otp,
  timeZone: z.string().optional(),
});
export const registrationAvailability = z.strictObject({ registrationAvailable: z.boolean() });
export const accepted = z.strictObject({
  resendAfterSeconds: z.literal(60),
  status: z.literal("accepted"),
});

export const sessionPrecondition = z.strictObject({ expectedSessionId: z.uuidv7() });
export const reauthentication = sessionPrecondition.extend({ code: otp });
export const renewal = z.strictObject({ mode: z.enum(["renew", "cookie-only"]) });
export const revocationTarget = z.strictObject({ sessionId: z.uuidv7() });
export const sessionList = z.array(
  z.strictObject({
    browserFamily: z.enum(["Edge", "Firefox", "Chrome", "Safari"]).nullable(),
    createdAt: z.iso.datetime(),
    current: z.boolean(),
    expiresAt: z.iso.datetime(),
    ipAddress: z.union([z.ipv4(), z.ipv6()]).nullable(),
    osFamily: z.enum(["Windows", "Android", "iOS", "macOS", "Linux"]).nullable(),
    sessionId: z.uuidv7(),
  }),
);
export const securityActivity = z.strictObject({
  events: z
    .array(
      sessionList.element
        .pick({ browserFamily: true, createdAt: true, ipAddress: true, osFamily: true })
        .extend({
          eventType: z.enum([
            "sign_in",
            "sign_out",
            "sign_out_all",
            "session_revoke",
            "account_register",
            "email_change",
            "account_recovery",
            "owner_recovery",
            "recovery_codes_regenerate",
            "registration_mode_change",
          ]),
          outcome: z.enum(["success", "blocked", "failure", "unconfirmed"]),
        }),
    )
    .max(10),
  retentionDays: z.int().min(1).max(365),
});
export const schedule = z.strictObject({ renewAfter: z.iso.datetime().nullable() });
export const currentSession = schedule.extend({
  sessionId: z.uuidv7(),
  user: z.strictObject({
    email: z.email(),
    id: z.uuidv7(),
    name: z.string(),
    onboardingComplete: z.boolean(),
    owner: z.boolean(),
  }),
});

export const displayName = sessionPrecondition.extend({
  name: z
    .string()
    .trim()
    .min(1)
    .refine((value) => Array.from(value).length <= 100),
});
export const confirmOnboarding = sessionPrecondition.extend({ expectedSetVersion: z.uuidv7() });
export const regenerateCodes = z.strictObject({
  confirmed: z.literal(true),
  expectedSetVersion: z.uuidv7(),
});
export const repairCodes = sessionPrecondition.extend({ confirmed: z.literal(true) });
export const recoveryStatus = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("unissued") }),
  z.strictObject({ status: z.literal("inconsistent") }),
  z.strictObject({ setVersion: z.uuidv7(), status: z.literal("complete") }),
]);
const grouped = /^[A-F0-9]{4}(?:-[A-F0-9]{4}){7}$/;
export const recoverySet = z.strictObject({
  codes: z.array(z.string().regex(grouped)).length(10),
  setVersion: z.uuidv7(),
});
export const savedCode = z
  .string()
  .regex(/^(?:[A-Fa-f0-9]{32}|[A-Fa-f0-9]{4}(?:-[A-Fa-f0-9]{4}){7})$/);
export const recoveryRequest = z.strictObject({
  email: emailAddress,
  recoveryCode: savedCode,
  replacementEmail: emailAddress,
});
export const confirmRecovery = recoveryRequest.extend({ code: otp, confirmed: z.literal(true) });
export const emailChange = sessionPrecondition.extend({ replacementEmail: emailAddress });
export const replacementRequest = z.union([
  emailChange.extend({ currentCode: otp }),
  emailChange.extend({ resend: z.literal(true) }),
]);
export const confirmEmailChange = emailChange.extend({ code: otp, confirmed: z.literal(true) });
