import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";
const aiBaseURL = process.env.PLAYWRIGHT_AI_BASE_URL ?? "http://127.0.0.1:3001";
const aiPort = Number(process.env.AI_MOCK_PORT ?? 4010);
const aiURL = `http://127.0.0.1:${aiPort}`;
const aiToken = "e2e-ai-service-token-1234";
const sessionSecret = "e2e-session-secret-0123456789abcdef";
const csrfSecret = "e2e-csrf-secret-0123456789abcdef0123";
const ipHashSalt = "e2e-ip-hash-salt-0123456789abcdef";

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
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
      grep: /@compat/,
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
      grep: /@compat/,
    },
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 7"] },
      grep: /@compat/,
    },
    {
      name: "mobile-safari",
      use: { ...devices["iPhone 14"] },
      grep: /@compat/,
    },
  ],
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
        IP_HASH_SALT: ipHashSalt,
        APP_ORIGIN: baseURL,
        FEATURE_AI_BACKGROUNDS: "false",
      },
    },
    {
      command: "node e2e/support/start-ai-server.mjs",
      url: `${aiBaseURL}/api/v1/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        AI_SERVICE_URL: aiURL,
        AI_SERVICE_TOKEN: aiToken,
        SESSION_SECRET: sessionSecret,
        CSRF_SECRET: csrfSecret,
        IP_HASH_SALT: ipHashSalt,
        AI_E2E_PORT: new URL(aiBaseURL).port,
        APP_ORIGIN_AI: aiBaseURL,
      },
    },
  ],
});
