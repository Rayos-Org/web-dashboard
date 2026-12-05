import { test, expect } from "@playwright/test";

test.describe("Admin Route Protection", () => {
  test("redirects unauthenticated /admin requests to /admin/login", async ({ page }) => {
    await page.goto("http://127.0.0.1:3000/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByText("Rayos Admin Console")).toBeVisible();
    await expect(page.getByLabel(/Operator Password/i)).toBeVisible();
  });

  test("rejects unauthenticated /api/admin/overview requests with 401", async ({ request }) => {
    const res = await request.get("http://127.0.0.1:3000/api/admin/overview");
    expect(res.status()).toBe(401);
  });
});
