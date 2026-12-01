import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:4721",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:4721/api/health",
    reuseExistingServer: true,
    timeout: 120_000,
    env: { ...process.env, LONG_WAY_SKIP_REMOTE: "1" },
  },
});
