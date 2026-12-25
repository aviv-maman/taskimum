import nodemailer from "nodemailer";
// cspell:words EDNS EAUTH ETLS EMAXRECIPIENTS EHLO HELO
import { z } from "zod";
import type { EmailSettings } from "../../config/env.ts";
import { emailAddress, otp } from "./auth.schemas.ts";
import type { Outcome } from "./delivery.ts";

const messageSchema = z.strictObject({
  code: otp,
  email: z.string().refine((value) => {
    const result = emailAddress.safeParse(value);
    return result.success && result.data === value;
  }),
  validUntil: z.number(),
});

export function transport({ from, ...settings }: EmailSettings) {
  return nodemailer.createTransport({
    ...settings,
    connectionTimeout: 10000,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
    dnsTimeout: 5000,
    greetingTimeout: 5000,
    logger: false,
    maxRecipients: 1,
    pool: false,
    socketTimeout: 10000,
    transactionLog: false,
  });
}

function failure(error: unknown): Outcome {
  if (error && typeof error === "object") {
    if (
      "responseCode" in error &&
      typeof error.responseCode === "number" &&
      error.responseCode >= 400 &&
      error.responseCode < 600
    )
      return "rejected";
    // A socket timeout can also happen after the server received the message.
    if ("code" in error && error.code === "ETIMEDOUT") {
      return "timeoutType" in error &&
        typeof error.timeoutType === "string" &&
        ["CONNECT_TIMEOUT", "GREETING_TIMEOUT", "UPGRADE_TIMEOUT"].includes(error.timeoutType)
        ? "failed"
        : "unconfirmed";
    }
    // Nodemailer wraps TLS and TCP setup errors as socket errors. Connection loss
    // alone cannot establish whether the server accepted a completed message.
    const setupErrors = new Set([
      "EDNS",
      "EAUTH",
      "ETLS",
      "EMAXRECIPIENTS",
      "ECONNREFUSED",
      "DEPTH_ZERO_SELF_SIGNED_CERT",
      "ERR_TLS_CERT_ALTNAME_INVALID",
      "CERT_HAS_EXPIRED",
      "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    ]);
    if (
      ("code" in error && typeof error.code === "string" && setupErrors.has(error.code)) ||
      ("originalCode" in error &&
        typeof error.originalCode === "string" &&
        setupErrors.has(error.originalCode))
    )
      return "failed";
    if (
      "command" in error &&
      typeof error.command === "string" &&
      ["AUTH", "EHLO", "HELO", "STARTTLS", "MAIL FROM", "RCPT TO"].includes(error.command)
    )
      return "failed";
  }
  return "unconfirmed";
}

export function smtpSender(settings: EmailSettings) {
  const client = transport(settings);
  const { from } = settings;
  return async (message: unknown, signal: AbortSignal): Promise<Outcome> => {
    const parsed = messageSchema.safeParse(message);
    if (!parsed.success || signal.aborted || performance.now() >= parsed.data.validUntil)
      return "not_attempted";
    const { email, code } = parsed.data;
    try {
      const result = await client.sendMail({
        envelope: { from: from.address, to: [email] },
        from,
        signal,
        subject: "Your Taskimum sign-in code",
        text: `Your Taskimum sign-in code is ${code}. It expires five minutes after you request it. If you did not request it, ignore this email.`,
        to: { address: email, name: "" },
      });
      return result.accepted.length === 1 &&
        result.accepted[0] === email &&
        result.rejected.length === 0 &&
        result.envelope.to.length === 1 &&
        result.envelope.to[0] === email
        ? "accepted"
        : "unconfirmed";
    } catch (error) {
      return failure(error);
    }
  };
}
