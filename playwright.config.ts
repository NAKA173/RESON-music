import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
const url = "http://127.0.0.1:3126";
export default defineConfig({
  testDir: "./tests/browser",
  use: {
    baseURL: url,
    launchOptions: { executablePath: process.env.RESON_BROWSER },
  },
  webServer: {
    command: "npm run dev -- --port 3126", url, reuseExistingServer: false, timeout: 45_000,
    env: {
      RESON_DATA_DIR: process.env.RESON_DATA_DIR || resolve(".reson", "test-" + randomUUID()),
      RESON_NEXT_DIR: ".next-verify",
    },
  },
});
