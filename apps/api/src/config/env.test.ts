import { expect, test } from "@playwright/test";
import { EnvironmentError, readEnv } from "./env.ts";

const settings = {
  APP_URL: "http://test.taskimum.localhost:3100",
  DATABASE_URL: "postgresql://taskimum_test_app:placeholder@127.0.0.1/taskimum_test",
  NODE_ENV: "test",
};

test("test settings select a loopback database and a limited application role", () => {
  const env = readEnv(settings);
  expect(env.connection.database).toBe("taskimum_test");
  expect(env.connection.username).toBe("taskimum_test_app");
  expect(env.LOG_LEVEL).toBe("silent");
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
