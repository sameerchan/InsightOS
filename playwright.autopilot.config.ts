import { defineConfig } from "@playwright/test";
process.env.INSIGHT_TEST = "1";
process.env.INSIGHT_TEST_DB = "autopilot-ui";
const baseURL = "http://127.0.0.1:3478";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/autopilot.spec.ts",
  timeout: 120000,
  workers: 1,
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL || "msedge",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3478",
    url: baseURL,
    env: {
      INSIGHT_TEST: "1",
      INSIGHT_TEST_DB: "autopilot-ui",
      APP_URL: baseURL,
    },
    timeout: 45000,
  },
});
