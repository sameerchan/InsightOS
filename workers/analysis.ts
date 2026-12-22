import { openStore } from "../research/storage.ts";
import { install, documents, learningExamples } from "../intelligence/store.ts";
import { retain } from "../intelligence/critic.ts";
import { analyze, ask } from "../intelligence/engine.ts";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { archiveNext } from "./weekly.ts";

const db = openStore();
install(db);
if (process.send) process.on("disconnect", () => process.exit());
function beat() {
  db.prepare("INSERT OR REPLACE INTO ai_health VALUES(1,?)").run(Date.now());
}
beat();
const timer = setInterval(beat, 5000);
async function next() {
  const now = Date.now();
  const job = db
    .prepare(
      `UPDATE intelligence SET ticket=?,status='running',lease=?,progress='Preparing local models' WHERE space=(
 SELECT space FROM intelligence WHERE status='queued' OR (status='running' AND lease<?) ORDER BY rowid LIMIT 1)
 RETURNING space,ticket,question,revision`,
    )
    .get(randomUUID(), now + 120000, now);
  if (!job) return false;
  const { ticket, space, revision, question } = job;
  const heartbeat = setInterval(
    () =>
      db
        .prepare("UPDATE intelligence SET lease=? WHERE ticket=?")
        .run(Date.now() + 120000, ticket),
    15000,
  );
  try {
    if (question) {
      const cached = db
        .prepare("SELECT vectors,answers FROM intelligence WHERE ticket=?")
        .get(ticket);
      if (!cached) return true;
      const profile = db
        .prepare("SELECT body FROM spaces WHERE id=?")
        .get(space);
      const business = profile ? JSON.parse(String(profile.body)) : undefined;
      const answer = await ask(
        String(question),
        JSON.parse(String(cached.vectors)),
        business
          ? [
              business.name,
              ...business.rivals.map((r: { name: string }) => r.name),
            ]
          : [],
      );
      const answers = [answer, ...JSON.parse(String(cached.answers))].slice(
        0,
        10,
      );
      db.prepare(
        "UPDATE intelligence SET status='done',progress='',question='',answers=? WHERE ticket=?",
      ).run(JSON.stringify(answers), ticket);
    } else {
      const profile = db
        .prepare("SELECT body FROM spaces WHERE id=?")
        .get(space);
      if (!profile) throw Error("Missing workspace");
      const business = JSON.parse(String(profile.body));
      const { goal, metric } = business;
      const website = db.prepare("SELECT website FROM autopilot WHERE space=?").get(space)?.website;
      const { docs, skipped } = documents(db, String(space));
      if (!docs.length) throw Error("No evidence");
      const { report, vectors } = await analyze(
        docs,
        goal,
        metric,
        skipped,
        (msg) => {
          if (
            !db
              .prepare("UPDATE intelligence SET progress=? WHERE ticket=?")
              .run(msg, ticket).changes
          )
            throw Error("Cancelled");
        },
        learningExamples(db, String(space)),
        {name:business.name,industry:business.industry,website:website ? String(website) : business.url},
      );
      const prior = db
        .prepare(
          "SELECT report,decisions,analyzed,answers FROM intelligence WHERE ticket=?",
        )
        .get(ticket);
      if (!prior) return true;
      const previous = prior.report
        ? JSON.parse(String(prior.report))
        : undefined;
      const unchanged =
        previous &&
        prior.analyzed === revision &&
        previous.goal === goal &&
        previous.metric === metric &&
        previous.model === report.model;
      const decisions = retain(
        previous,
        report,
        JSON.parse(String(prior.decisions)),
      );
      db.prepare(
        `UPDATE intelligence SET status='done',progress='',analyzed=?,created=?,report=?,vectors=?,answers=?,decisions=? WHERE ticket=?`,
      ).run(
        revision,
        Date.now(),
        JSON.stringify(report),
        JSON.stringify(vectors),
        unchanged ? prior.answers : "[]",
        JSON.stringify(decisions),
        ticket,
      );
    }
  } catch (e) {
    console.error(
      "Intelligence run failed",
      e instanceof Error ? e.name : "Error",
    );
    db.prepare(
      "UPDATE intelligence SET status='failed',progress='Analysis failed. Check model installation and try again.' WHERE ticket=?",
    ).run(ticket);
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}
let checkReports = 0;
try {
  while (true) {
    let worked = await next();
    if (!worked && Date.now() >= checkReports) {
      let failed = 0;
      try {
        worked = await archiveNext(db);
      } catch (e) {
        failed = 1;
        console.error(
          "Weekly report failed",
          e instanceof Error ? e.name : "Error",
        );
      }
      db.prepare("INSERT OR REPLACE INTO weekly_health VALUES(1,?,?)").run(
        Date.now(),
        failed,
      );
      if (!worked) checkReports = Date.now() + 60000;
    }
    if (!worked && process.argv.includes("--once")) break;
    await delay(worked ? 100 : 1000);
  }
} finally {
  clearInterval(timer);
  db.close();
}
