import { expect, test } from "@playwright/test";
import { readWebEnv, WebEnvironmentError } from "#env-schema";

const origins = {
  API_BASE_URL: "http://127.0.0.1:8100",
  APP_URL: "http://test.taskimum.localhost:3100",
};

test("test origins retain their ports and normalize trailing slashes", () => {
  expect(readWebEnv({ ...origins, APP_URL: `${origins.APP_URL}/`, NODE_ENV: "test" })).toEqual({
    ...origins,
    NODE_ENV: "test",
  });
});

test("production rejects the browser test origin and insecure remote APIs", () => {
  expect(() => readWebEnv({ ...origins, NODE_ENV: "production" })).toThrow(WebEnvironmentError);
  expect(() =>
    readWebEnv({
      API_BASE_URL: "http://api.example.org",
      APP_URL: "https://app.example.org",
      NODE_ENV: "production",
    }),
  ).toThrow(WebEnvironmentError);
});
