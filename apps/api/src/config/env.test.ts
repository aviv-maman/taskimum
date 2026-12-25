import { expect, test } from "@playwright/test";
import { EnvironmentError, readEnv } from "./env.ts";

const settings = {
  APP_URL: "http://test.taskimum.localhost:3100",
  DATABASE_URL: "postgresql://taskimum_test_app:placeholder@127.0.0.1/taskimum_test",
  NODE_ENV: "test",
  OTP_HMAC_SECRET: Buffer.alloc(32, 1).toString("base64"),
  OTP_RATE_LIMIT_SECRET: Buffer.alloc(32, 2).toString("base64"),
};

test("OTP keys are independent canonical Base64 and diagnostics omit values", () => {
  for (const value of [
    "",
    settings.OTP_RATE_LIMIT_SECRET,
    "x".repeat(44),
    `${settings.OTP_HMAC_SECRET.slice(0, -2)}F=`,
    Buffer.alloc(31).toString("base64"),
  ]) {
    try {
      readEnv({ ...settings, OTP_HMAC_SECRET: value });
      throw new Error("Accepted invalid key");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvironmentError);
      expect(String(error)).toContain("OTP_HMAC_SECRET");
      if (value) expect(String(error).includes(value)).toBe(false);
    }
  }
});

test("test settings select a loopback database and a limited application role", () => {
  const env = readEnv(settings);
  expect(env.connection.database).toBe("taskimum_test");
  expect(env.connection.username).toBe("taskimum_test_app");
  expect(env.LOG_LEVEL).toBe("silent");
});

const production = {
  ...settings,
  APP_URL: "https://example.org",
  DATABASE_URL: "postgresql://taskimum_app:placeholder@127.0.0.1/taskimum",
  EMAIL_FROM: "Taskimum <noreply@example.org>",
  NODE_ENV: "production",
  SMTP_HOST: "smtp.example.org",
  SMTP_PASSWORD: "placeholder",
  SMTP_USER: "fixture",
};

test("initial registration accepts only supported modes and owner validation waits for setup", () => {
  expect(readEnv(settings).INITIAL_REGISTRATION_MODE).toBe("open");
  expect(readEnv(production).INITIAL_REGISTRATION_MODE).toBe("disabled");
  expect(readEnv(production).INITIAL_OWNER_EMAIL).toBeUndefined();
  expect(readEnv({ ...settings, INITIAL_OWNER_EMAIL: "invalid" }).INITIAL_OWNER_EMAIL).toBe(
    "invalid",
  );
  for (const mode of ["open", "disabled"]) {
    expect(
      readEnv({ ...production, INITIAL_REGISTRATION_MODE: mode }).INITIAL_REGISTRATION_MODE,
    ).toBe(mode);
  }
  for (const mode of ["invitation-only", "true", "OPEN", " open "]) {
    expect(() => readEnv({ ...settings, INITIAL_REGISTRATION_MODE: mode })).toThrow(
      /INITIAL_REGISTRATION_MODE \(expected open or disabled\)/,
    );
  }
});

test("SMTP configuration isolates tests and requires verified production TLS", () => {
  const local = readEnv(settings).smtp;
  expect(local).toMatchObject({ host: "127.0.0.1", port: 1026, requireTLS: false, secure: false });
  expect(readEnv(production).smtp).toMatchObject({ port: 587, requireTLS: true, secure: false });
  for (const config of [
    { SMTP_PORT: "465", SMTP_SECURE: "false" },
    { SMTP_PORT: "587", SMTP_SECURE: "true" },
    { SMTP_HOST: "127.0.0.1" },
    { SMTP_PASSWORD: "" },
    { SMTP_PORT: "0" },
    { SMTP_PORT: "65536" },
    { EMAIL_FROM: "a@example.org,b@example.org" },
    { EMAIL_FROM: "Name\r\nBcc: x@example.org" },
    { EMAIL_FROM: "Name <a@example.org> <b@example.org>" },
  ]) {
    expect(() => readEnv({ ...production, ...config })).toThrow(EnvironmentError);
  }
  for (const servername of [
    "",
    "127.0.0.1",
    "::1",
    "https://test.org",
    "test.org:465",
    "test.org/test",
  ]) {
    expect(() =>
      readEnv({ ...production, SMTP_HOST: "192.0.2.1", SMTP_TLS_SERVERNAME: servername }),
    ).toThrow(EnvironmentError);
  }
  for (const port of ["465", "587", "2525"]) {
    expect(
      readEnv({
        ...production,
        SMTP_HOST: "192.0.2.1",
        SMTP_PORT: port,
        SMTP_TLS_SERVERNAME: "smtp.example.org",
      }).smtp,
    ).toMatchObject({
      requireTLS: port !== "465",
      secure: port === "465",
      tls: { servername: "smtp.example.org" },
    });
  }
  for (const config of [
    { SMTP_HOST: "smtp.example.org" },
    { SMTP_PASSWORD: "fixture", SMTP_USER: "test" },
    { SMTP_PORT: "1025" },
  ])
    expect(() => readEnv({ ...settings, ...config })).toThrow(EnvironmentError);
});

test("test settings reject development, migration and remote database targets", () => {
  for (const url of [
    "postgresql://taskimum_app:placeholder@127.0.0.1/taskimum",
    "postgresql://taskimum_test_migrator:placeholder@127.0.0.1/taskimum_test",
    "postgresql://taskimum_test_app:placeholder@db.example.org/taskimum_test",
  ]) {
    expect(() => readEnv({ ...settings, DATABASE_URL: url })).toThrow(EnvironmentError);
  }
  expect(() => readEnv({ ...settings, MIGRATION_DATABASE_URL: settings.DATABASE_URL })).toThrow(
    EnvironmentError,
  );
});
