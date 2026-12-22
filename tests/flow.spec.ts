import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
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
  await page.locator("input[type=file]").setInputFiles({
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
  const aiLink = link!.replace("/research?", "/intelligence?");
  if (process.env.AI_TEST === "1") {
    await page.locator("input[type=file]").setInputFiles({
      name: "plans.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "text,source\nThe Pro plan costs 35 dollars monthly.,Customer\nThe monthly price is terribly expensive.,Customer",
      ),
    });
    await button("Import notes").click();
    await expect(page.getByText(/Evidence · 3/)).toBeVisible();
    await button("Intelligence").click();
    await button("Analyze evidence").click();
    await expect(page.getByText("Evidence brief")).toBeVisible({
      timeout: 35000,
    });
    await page.getByLabel("Decision for Pricing & value").selectOption("Test");
    await expect(page.getByLabel("Decision for Pricing & value")).toHaveValue(
      "Test",
    );
    await button("Critique").click();
    await expect(page.getByText("Evidence quality")).toBeVisible();
    await button("Source analysis").click();
    const shipping = page
      .locator(".finding")
      .filter({ hasText: "Faster shipping" });
    await shipping.locator(".review summary").click();
    await shipping.getByLabel("Theme").fill("Dispatch timing");
    await button("Save correction").click();
    await expect(shipping.locator("b")).toHaveText("Dispatch timing", {
      timeout: 30000,
    });
    await shipping
      .getByRole("button", { name: "Exclude from analysis" })
      .click();
    await expect(shipping).toHaveCount(0, { timeout: 30000 });
    await button("Critique").click();
    await button("Restore record").click();
    await expect(button("Restore record")).toHaveCount(0, { timeout: 30000 });
    await button("Priorities").click();
    await expect(page.getByLabel("Decision for Pricing & value")).toHaveValue(
      "Test",
    );
    await expect(page.getByLabel("Decision for Dispatch timing")).toBeVisible();
    await button("Ask evidence").click();
    await fill("Question", "How much does the Pro plan cost?");
    await button("Ask").click();
    await expect(page.getByText(/“35 dollars monthly”/)).toBeVisible({
      timeout: 30000,
    });
    const answer = (await (await page.request.get(aiLink)).json()).answers[0];
    expect(
      answer.hits.find(
        (h: { source: { id: number } }) => h.source.id === answer.citation,
      ).quote,
    ).toContain(answer.answer);
    await page.reload();
    await button("Intelligence").click();
    await expect(page.getByLabel("Decision for Pricing & value")).toHaveValue(
      "Test",
    );
    await button("View in Opportunities").click();
    await page.getByText("Review supporting notes").first().click();
    await expect(page.locator(".sources .citation").first()).toBeVisible();
    await button("Plan experiment").click();
    await fill(
      "Hypothesis and test",
      "Compare an upfront quote with the existing booking form.",
    );
    await fill("Review date", "2027-02-14");
    await fill("Baseline", "0");
    await fill("Target", "8");
    await button("Save plan").click();
    await button("Edit").click();
    await fill("Target", "9");
    await button("Save plan").click();
    await expect(page.locator(".measure")).toContainText("9");
    await button("Start test").click();
    await expect(button("Record outcome")).toBeVisible();
    await button("Overview").click();
    await expect(page.getByText("Executive overview")).toBeVisible();
    await expect(page.locator(".focus")).toContainText(
      "3 unique notes analyzed",
    );
    await expect(
      page.getByRole("button", { name: /Active tests/ }),
    ).toContainText("1");
    await button("Opportunities").click();
    await button("Record outcome").click();
    const decision = page
      .getByRole("dialog")
      .getByRole("combobox", { name: "Decision" });
    await expect(decision).toHaveValue("");
    await decision.selectOption("Adopt");
    await fill("Observed value", "10");
    await fill("Decision rationale", "Enough bookings to continue the pilot.");
    await button("Save decision").click();
    await expect(page.locator(".measure")).toContainText("Target met");
    await page.reload();
    await button("Opportunities").click();
    await expect(page.getByText(/Enough bookings/)).toBeVisible();
    await expect(button("Start test")).toHaveCount(0);
    await expect(page.locator(".measure")).toContainText(
      "Change from baseline · +10",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1280, height: 800 });
    await button("Research").click();
  }
  if (process.env.LIVE_RESEARCH === "1") {
    await button("Agent Reach").click();
    await fill("Search query", "Photoroom");
    await button("Run search").click();
    await expect(page.getByText(/new ·/).first()).toBeVisible({
      timeout: 65000,
    });
    await page.getByRole("button", { name: /^Evidence · \d+$/ }).click();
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
  await expect(page.getByLabel("Report week")).toBeVisible();
  const weekly = page.waitForEvent("download");
  await button("Download week").click();
  const brief = await weekly;
  expect(brief.suggestedFilename()).toMatch(
    /^InsightOS-week-\d{4}-\d{2}-\d{2}\.md$/,
  );
  const body = await readFile(await brief.path(), "utf8");
  expect(body).toContain("Weekly intelligence");
  expect(body).not.toContain("Faster shipping");
  const elapsed = await page
    .locator(".week-plot .stack small")
    .allTextContents();
  expect(
    body.split("\n").filter((line) => /^[A-Z][a-z]{2} \| \d/.test(line)),
  ).toHaveLength(elapsed.filter(Boolean).length);
  if (process.env.AI_TEST === "1") {
    expect(body).toContain("Pricing & value · Adopt");
    expect(body).toContain("Target 9 met");
    await expect(page.locator(".executive")).toContainText(
      "1 of 1 measured tests met their target",
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1280, height: 800 });
  const download = page.waitForEvent("download");
  await button("Download report").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("InsightOS.md");
  if (process.env.AI_TEST === "1") {
    const markdown = await readFile(await file.path(), "utf8");
    expect(markdown).toContain("Observed 10 · Target met");
    expect(markdown).toContain("Enough bookings to continue the pilot.");
  }
  await button("Research").click();
  await button("Monitor a page").click();
  await fill("Public page URL", "https://example.org/pricing");
  await page
    .getByText("Import a public page excerpt if collection fails")
    .click();
  await fill(
    "Public page text",
    "An example public pricing page offers a monthly plan for $25.",
  );
  await button("Save excerpt").click();
  await expect(page.getByText(/Manual page excerpt saved/)).toBeVisible();
  const snapshotRows = await (await page.request.get(link!)).json();
  expect(
    snapshotRows.some(
      (row: { source: string; channel: string }) =>
        row.source === "User-provided public page excerpt" &&
        row.channel === "site",
    ),
  ).toBeTruthy();
  await button("Sign out").first().click();
  await signin("other" + email);
  await expect(button("Use sample data")).toBeVisible();
  await expect(page.getByText("Test studio")).toHaveCount(0);
  expect((await page.request.get(link!)).status()).toBe(403);
  expect((await page.request.get(aiLink)).status()).toBe(403);
  expect((await page.request.get(aiLink + "&weekly&archive")).status()).toBe(
    403,
  );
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
  await page.setViewportSize({width:1280,height:800});
  await button("Settings").click();
  await button("Delete workspace").click();
  await page.getByRole("dialog").getByRole("textbox").fill("Test studio");
  await button("Permanently delete workspace").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await page.request.get(link!)).status()).toBe(403);
  await button("Settings").click();
  await button("Delete account").click();
  await page.getByRole("dialog").getByRole("textbox").fill(email);
  await button("Permanently delete account").click();
  await expect(button("Create account")).toBeVisible();
});
