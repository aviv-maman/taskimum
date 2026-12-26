import { defineConfig, devices } from "@playwright/test";
import { ci, sharedConfig } from "./playwright.config.ts";

function port(value: string | undefined, fallback: number) {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) throw new Error("Invalid E2E port");
  return Number(value);
}

const webPort = port(process.env.E2E_WEB_PORT, 3100);
const apiPort = port(process.env.E2E_API_PORT, 8100);
if (webPort === apiPort) throw new Error("E2E ports must be different");
const baseURL = `http://test.taskimum.localhost:${webPort}`;
const apiURL = `http://127.0.0.1:${apiPort}`;
const sharedInboxTests = [
  "**/fresh.spec.ts",
  "**/owner.spec.ts",
  "**/email.spec.ts",
  "**/recovery.spec.ts",
  "**/renewal.spec.ts",
  "**/sign-out.spec.ts",
  "**/entry.spec.ts",
  "**/workspace.spec.ts",
];
const server = { reuseExistingServer: false, timeout: 120_000 };

export default defineConfig({
  ...sharedConfig("e2e"),
  globalSetup: "./apps/api/tests/integration/mailpit.ts",
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", testIgnore: sharedInboxTests, use: { browserName: "firefox" } },
    { name: "webkit", testIgnore: sharedInboxTests, use: { browserName: "webkit" } },
    {
      name: "mobile-chrome",
      testIgnore: sharedInboxTests,
      use: { ...devices["Pixel 7"], browserName: "chromium" },
    },
  ],
  retries: ci ? 1 : 0,
  testDir: "./apps/web/tests/e2e",
  testMatch: "**/*.spec.ts",
  use: {
    acceptDownloads: true,
    actionTimeout: 10_000,
    baseURL,
    colorScheme: "light",
    headless: true,
    ignoreHTTPSErrors: false,
    javaScriptEnabled: true,
    locale: "en-US",
    navigationTimeout: 15_000,
    permissions: [],
    screenshot: "only-on-failure",
    timezoneId: "UTC",
    trace: ci ? "on-first-retry" : "off",
    video: "off",
    viewport: { height: 720, width: 1280 },
  },
  webServer: [
    {
      ...server,
      command: "node tests/integration/prepare-browser.ts && node src/server.ts",
      cwd: "./apps/api",
      env: { APP_URL: baseURL, NODE_ENV: "test", PORT: String(apiPort) },
      url: `${apiURL}/health/ready`,
    },
    {
      ...server,
      command: `pnpm build && pnpm start --port ${webPort}`,
      cwd: "./apps/web",
      env: {
        API_BASE_URL: apiURL,
        APP_URL: baseURL,
        DATABASE_URL: "",
        INITIAL_OWNER_EMAIL: "",
        INITIAL_REGISTRATION_MODE: "",
        MIGRATION_DATABASE_URL: "",
        NODE_ENV: "test",
        OTP_HMAC_SECRET: "",
        OTP_RATE_LIMIT_SECRET: "",
      },
      url: `http://127.0.0.1:${webPort}`,
    },
  ],
});
