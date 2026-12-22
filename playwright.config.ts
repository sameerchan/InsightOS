import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:3472";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  testIgnore: "**/autopilot.spec.ts",
  timeout: 120000,
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL || "msedge",
    screenshot: "only-on-failure",
    actionTimeout: 8000,
  },
  webServer: {
    command: "node scripts/serve.mjs start -p 3472",
    url: baseURL,
    env: { INSIGHT_TEST: "1", APP_URL: baseURL },
    timeout: 45000,
  },
});
