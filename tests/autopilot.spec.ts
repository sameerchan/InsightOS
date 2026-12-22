import { test, expect } from "@playwright/test";
import { openStore } from "../research/storage.ts";
import { controlAutopilot, tickAutopilot } from "../research/autopilot.ts";
import { processNext } from "../workers/pipeline.ts";
import { analyze } from "../intelligence/engine.ts";
import { documents } from "../intelligence/store.ts";
import { randomUUID } from "node:crypto";
test("name-only onboarding, background results, feedback and pause control", async ({
  page,
}) => {
  expect(process.env.INSIGHT_TEST).toBe("1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const fill = (name: string, value: string) =>
    page.getByLabel(name, { exact: true }).fill(value);
  await page.goto("/");
  await button("Create account").first().click();
  const email = randomUUID() + "@example.test";
  await fill("Your name", "Pilot tester");
  await fill("Email", email);
  await fill("Password", "local-test-password");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create account" })
    .click();
  await button("Research a business").click();
  await fill("Business name", "Acorn");
  await button("Start research").click();
  await expect(page.locator(".autopilot")).toContainText("Research queued");
  const db = openStore();
  const id = String(
    db.prepare("SELECT active FROM users WHERE email=?").get(email)?.active,
  );
  const s = JSON.parse(
    String(db.prepare("SELECT body FROM spaces WHERE id=?").get(id)?.body),
  );
  try {
    for (let i = 0; i < 28; i++) {
      tickAutopilot(db);
      const hit = await processNext(db, async (job) => {
        // This web server intentionally has no network worker; test data enters through the real queue.
        if (job.space !== id) return [];
        const row = (url: string, title: string, body: string) => ({
          url,
          title,
          body,
          source: "Fixture public source",
        });
        if (job.channel === "app_lookup")
          return [
            row(
              "https://apps.apple.com/us/app/id10",
              "Acorn",
              JSON.stringify({
                id: 10,
                seller: "Acorn Corp",
                official: "https://acorn.example",
              }),
            ),
          ];
        if (job.channel === "apple_reviews")
          return [
            row(
              "https://apps.apple.com/us/app/id10?reviewId=7",
              "Customer review",
              "The checkout fails and customer support never responds.",
            ),
            row("https://apps.apple.com/us/app/id10?reviewId=8","Second customer review","This app crashes constantly. It is broken and frustrating."),
            row("https://apps.apple.com/us/app/id10?reviewId=9","Third customer review","The app keeps crashing. It stopped working."),
          ].map(r=>({...r,published:new Date().toISOString()}));
        if (job.channel === "discover")
          return [
            row(
              "https://birch.example/acorn",
              "Birch vs Acorn",
              "Alternative to Acorn",
            ),
          ];
        if (job.channel === "web")
          return [row("https://acorn.example", "Acorn official site", "Acorn")];
        if (job.channel === "reviews")
          return [
            row(
              "https://reviews.example/acorn",
              "Acorn reviews",
              "Unverified search lead",
            ),
          ];
        if (job.channel === "public_reviews") return [];
        if (job.channel === "site_links")
          return [
            row(new URL("/pricing", job.target).href, "Pricing", "pricing"),
          ];
        return [row(job.target, "Public page", "Plans cost $25.")];
      });
      if (!hit) break;
    }
    tickAutopilot(db);
    const rev = db
      .prepare("SELECT revision,status FROM intelligence WHERE space=?")
      .get(id)!;
    expect(rev.status).toBe("queued");
    const { docs, skipped } = documents(db, id);
    const { report, vectors } = await analyze(docs, s.goal, s.metric, skipped);
    db.prepare(
      "UPDATE intelligence SET status='done',created=?,report=?,vectors=?,analyzed=? WHERE space=?",
    ).run(
      Date.now(),
      JSON.stringify(report),
      JSON.stringify(vectors),
      rev.revision,
      id,
    );
    tickAutopilot(db);
    await page.reload();
    await expect(page.locator(".autopilot")).toContainText("Monitoring daily");
    await expect(page.locator(".autopilot")).toContainText(
      "Latest recommended investigations",
    );
    await expect(page.locator(".autopilot")).toContainText("birch.example");
    await expect(page.locator(".autopilot")).toContainText("Draft test");
    await button("Opportunities").click();
    await expect(page.getByText("Automatically suggested tests",{exact:true})).toBeVisible();

    await button("Customer voice").click();
    await expect(
      page.getByText("Customer review", { exact: true }),
    ).toBeVisible();
    await button("Intelligence").click();
    await button("Source analysis").click();
    await expect(
      page.getByText(/Public App Store reviews/).first(),
    ).toBeVisible();
    await button("Overview").click();
    await button("Pause").click();
    await expect(page.locator(".autopilot")).toContainText(
      "Automatic research paused",
    );
    await button("Resume").click();
    await expect(page.locator(".autopilot")).toContainText("Research queued");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    const unauthorized = await page.request.get(
      "/api/research?space=other-workspace",
    );
    expect(unauthorized.status()).toBe(403);
  } finally {
    controlAutopilot(db, id, "pause");
    db.close();
  }
});
