import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";

export const ci = process.env.CI === "true";

export function sharedConfig(suite: "unit-api" | "e2e"): PlaywrightTestConfig {
  return {
    expect: { timeout: 5_000 },
    failOnFlakyTests: ci,
    forbidOnly: ci,
    fullyParallel: false,
    outputDir: `test-results/${suite}`,
    reporter: ci
      ? [["github"], ["html", { open: "never", outputFolder: `playwright-report/${suite}` }]]
      : "list",
    retries: 0,
    timeout: 30_000,
    workers: 1,
  };
}

export default defineConfig({
  ...sharedConfig("unit-api"),
  projects: [
    {
      name: "unit",
      testDir: "./apps",
      testMatch: ["**/api/src/**/*.test.ts", "**/web/src/**/*.test.ts"],
    },
    {
      name: "api",
      testDir: "./apps/api/tests/integration",
      testMatch: "**/*.test.ts",
    },
  ],
});
