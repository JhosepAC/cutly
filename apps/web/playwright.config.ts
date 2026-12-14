import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";
const aiPort = Number(process.env.AI_MOCK_PORT ?? 4010);
const aiURL = `http://127.0.0.1:${aiPort}`;
const aiToken = "e2e-ai-service-token-1234";
const sessionSecret = "e2e-session-secret-0123456789abcdef";
const csrfSecret = "e2e-csrf-secret-0123456789abcdef0123";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  ...(process.env.CI ? { workers: 2 } : {}),
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node e2e/support/ai-mock.mjs",
      url: `${aiURL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        AI_MOCK_PORT: String(aiPort),
        AI_SERVICE_TOKEN: aiToken,
      },
    },
    {
      command: "pnpm build && pnpm start",
      url: `${baseURL}/api/v1/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        AI_SERVICE_URL: aiURL,
        AI_SERVICE_TOKEN: aiToken,
        SESSION_SECRET: sessionSecret,
        CSRF_SECRET: csrfSecret,
        APP_ORIGIN: baseURL,
      },
    },
  ],
});
