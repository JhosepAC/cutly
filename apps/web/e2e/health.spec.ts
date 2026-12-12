import { expect, test } from "@playwright/test";

test("health endpoint reports ok", async ({ request }) => {
  const response = await request.get("/api/v1/health");

  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok", service: "web" });
});

test("readiness endpoint responds", async ({ request }) => {
  const response = await request.get("/api/v1/ready");

  expect([200, 503]).toContain(response.status());
});

test("landing page renders the skeleton", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Quita el fondo");
});
