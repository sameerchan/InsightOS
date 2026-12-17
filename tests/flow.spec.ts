import { test, expect } from "@playwright/test";
test("separate accounts, workspace persistence, evidence and mobile navigation", async ({
  page,
}) => {
  const email = Date.now() + "@example.test";
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const fill = (label: string, value: string) =>
    page.getByLabel(label, { exact: true }).fill(value);
  async function signin(address: string, signup = true) {
    const mode = signup ? "Create account" : "Sign in";
    await button(mode).first().click();
    if (signup) await fill("Your name", "Tester");
    await fill("Email", address);
    await fill("Password", "local-test-password");
    await page.getByRole("dialog").getByRole("button", { name: mode }).click();
  }
  await page.goto("/");
  await signin(email);
  await button("Use sample data").click();
  await page.getByText("Show delivery costs before checkout").click();
  await page.locator("select").selectOption("Testing");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Pricing · Testing")).toBeVisible();
  await button("Settings").click();
  await button("New workspace").click();
  await fill("Business name", "Test studio");
  await fill("Industry", "Photography");
  await fill("Business goal", "Increase bookings");
  await fill("Success metric", "Bookings");
  await button("Save").click();
  await expect(page.getByText("Waiting for evidence")).toBeVisible();
  await button("Add").click();
  await fill("Competitor name", "Local rival");
  await button("Save").click();
  await expect(button("Edit Local rival")).toBeVisible();
  await button("Research").click();
  await expect(page.getByText(/Worker online/)).toBeVisible();
  await button("Import file").click();
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "review.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "text,source\nFaster shipping,Survey\nFaster shipping,Survey",
      ),
    });
  await button("Import notes").click();
  await expect(
    page.getByText("Faster shipping", { exact: true }).first(),
  ).toBeVisible();
  const link = await page.getByText("Export JSON").getAttribute("href");
  const exported = await page.request.get(link!);
  expect(await exported.json()).toHaveLength(1);
  if (process.env.LIVE_RESEARCH === "1") {
    await button("Agent Reach").click();
    await fill("Search query", "Photoroom");
    await button("Run search").click();
    await expect(page.getByText(/new ·/).first()).toBeVisible({
      timeout: 65000,
    });
    await button("Evidence · 7")
      .or(page.getByRole("button", { name: /^Evidence · [2-6]$/ }))
      .click();
    await button("Review as competitor").first().click();
    await expect(
      page.getByRole("dialog").getByLabel("Website (optional)"),
    ).toHaveValue(/^https?:/);
    await button("Close").click();
    await button("Monitor a page").click();
    await page.locator("select").first().selectOption("pricing");
    await fill("Public page URL", "https://www.photoroom.com/pricing");
    await button("Check page").click();
    await expect(page.locator(".entry").first()).toContainText("1 new", {
      timeout: 45000,
    });
    await button("View history").first().click();
    await expect(page.getByText(/Photoroom Pricing/).first()).toBeVisible();
  }
  await button("Reports").click();
  const download = page.waitForEvent("download");
  await button("Download report").click();
  expect((await download).suggestedFilename()).toBe("InsightOS.md");
  await button("Sign out").first().click();
  await signin("other" + email);
  await expect(button("Use sample data")).toBeVisible();
  await expect(page.getByText("Test studio")).toHaveCount(0);
  expect((await page.request.get(link!)).status()).toBe(403);
  await button("Sign out").click();
  await signin(email, false);
  await expect(button("Edit Local rival")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Menu").click();
  await button("Competitors").click();
  await button("Edit Local rival").click();
  await button("Remove").click();
  await button("Confirm removal").click();
  await expect(button("Edit Local rival")).toHaveCount(0);
  await expect(page.getByText(/Add a competitor’s/)).toBeVisible();
  await button("Toggle theme").click();
  await expect(page.locator(".app").first()).toHaveClass(/dark/);
  await button("Menu").click();
  await button("Research").click();
  await expect(page.getByText(/Worker online/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
