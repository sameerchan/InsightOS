import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import type {
  Channel,
  Job,
  Observation,
  RecordRow,
  Feed,
  Candidate,
} from "./types.ts";
export function databasePath() {
  const testSuffix = process.env.INSIGHT_TEST_DB ?? "";
  if (
    process.env.INSIGHT_TEST === "1" &&
    testSuffix &&
    !/^[a-z0-9-]{1,50}$/i.test(testSuffix)
  )
    throw Error("Invalid test database name");
  return ".data/"+(process.env.INSIGHT_TEST==="1"?"test"+(testSuffix?"-"+testSuffix:""):"insight")+".sqlite";
}
export function openStore(memory = false) {
  if (!memory) mkdirSync(".data", { recursive: true,mode:0o700 });
  const db = new DatabaseSync(memory?":memory:":databasePath());
  db.exec(`
 PRAGMA busy_timeout=5000;
 PRAGMA journal_mode=WAL;
 PRAGMA secure_delete=ON;
 CREATE TABLE IF NOT EXISTS research_jobs(
 id INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT NOT NULL,channel TEXT NOT NULL,target TEXT NOT NULL,
 interval INTEGER DEFAULT 0,due INTEGER DEFAULT 0,status TEXT DEFAULT 'queued',checked INTEGER DEFAULT 0,message TEXT DEFAULT '',lease INTEGER DEFAULT 0,
 UNIQUE(space,channel,target));
 CREATE TABLE IF NOT EXISTS evidence(
 id INTEGER PRIMARY KEY,job INTEGER NOT NULL REFERENCES research_jobs(id) ON DELETE CASCADE,
 url TEXT,title TEXT,body TEXT,source TEXT,published TEXT,seen INTEGER,last INTEGER,digest TEXT,delta TEXT,rating REAL);
 CREATE INDEX IF NOT EXISTS history ON evidence(job,url,id);
 CREATE INDEX IF NOT EXISTS equivalent ON evidence(job,digest);
 CREATE TABLE IF NOT EXISTS research_pause(id INTEGER PRIMARY KEY,until INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS source_pause(host TEXT PRIMARY KEY,until INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS autopilot(space TEXT PRIMARY KEY,enabled INTEGER DEFAULT 1,cycle INTEGER DEFAULT 0,started INTEGER DEFAULT 0,next INTEGER DEFAULT 0,status TEXT DEFAULT 'queued',message TEXT DEFAULT 'Starting discovery',website TEXT DEFAULT '',candidates TEXT DEFAULT '[]',dismissed TEXT DEFAULT '[]',last_analysis INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS autopilot_jobs(space TEXT NOT NULL,key TEXT NOT NULL,cycle INTEGER NOT NULL,job INTEGER NOT NULL,managed INTEGER NOT NULL,PRIMARY KEY(space,key));
 CREATE TABLE IF NOT EXISTS heartbeat(id INTEGER PRIMARY KEY,stamp INTEGER);
 CREATE TABLE IF NOT EXISTS request_budget(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS budget_expiry ON request_budget(expires);
 `);
  const hasRating=()=>db.prepare("PRAGMA table_info(evidence)").all().some(c=>c.name==="rating");
  if(!hasRating())transaction(db, () => {if(!hasRating())db.exec("ALTER TABLE evidence ADD COLUMN rating REAL");});
  return db;
}
export function transaction<T>(db: DatabaseSync, fn: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function enqueue(
  db: DatabaseSync,
  space: string,
  channel: Channel,
  target: string,
  interval = 0,
) {
  return db
    .prepare(
      `INSERT INTO research_jobs(space,channel,target,interval) VALUES(?,?,?,?)
 ON CONFLICT(space,channel,target) DO UPDATE SET status=CASE WHEN status='running' THEN status ELSE 'queued' END,interval=excluded.interval,due=0
 RETURNING *`,
    )
    .get(space, channel, target, interval) as Job;
}
export function claim(db: DatabaseSync, now = Date.now(), lane: "all" | "direct" | "search" = "all") {
  const direct = "('site','pricing','features','app_lookup','apple_reviews','public_reviews','site_links')";
  const filter = lane === "all" ? "" : `AND channel ${lane === "direct" ? "IN" : "NOT IN"} ${direct}`;
  return db
    .prepare(
      `UPDATE research_jobs SET status='running',lease=?,message='' WHERE id=(
 SELECT id FROM research_jobs WHERE channel!='upload' AND (channel IN ('site','pricing','features','app_lookup','apple_reviews','public_reviews','site_links') OR NOT EXISTS (SELECT 1 FROM research_pause WHERE until>?)) AND
 (status='queued' OR (status='running' AND lease<?) OR (status IN ('done','failed') AND interval>0 AND due<=?)) ${filter}
 ORDER BY CASE channel WHEN 'app_lookup' THEN 0 WHEN 'apple_reviews' THEN 1 WHEN 'public_reviews' THEN 2 ELSE 3 END,checked,id LIMIT 1) RETURNING *`,
    )
    .get(now + 180000, now, now, now) as (Job & { lease: number }) | undefined;
}
const tidy = (value: string) => value.replace(/\s+/g, " ").trim();
function changes(before: string, after: string) {
  const a = new Set(before.split("\n")),
    b = new Set(after.split("\n"));
  const lines = (s: Set<string>, other: Set<string>, label: string) =>
    Array.from(s)
      .filter((t) => !other.has(t))
      .sort((x, y) => Number(/\d/.test(y)) - Number(/\d/.test(x)))
      .slice(0, 6)
      .map((l) => label + l.slice(0, 250));
  return (
    [...lines(b, a, "+ "), ...lines(a, b, "− ")].join("\n") ||
    "Text order changed"
  );
}
export function persist(
  db: DatabaseSync,
  job: Job,
  items: Observation[],
  now = Date.now(),
) {
  let added = 0;
  const current=Number(db.prepare("SELECT count(*) n FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=?").get(job.space)?.n);
  const page = ["site", "pricing", "features"].includes(job.channel);
  for (const item of items) {
    const body = item.body
      .split("\n")
      .map(tidy)
      .filter(Boolean)
      .join("\n")
      .slice(0, 24000);
    if (!body) continue;
    const digest = createHash("sha256")
      .update(
        JSON.stringify([
          item.url,
          job.channel === "upload" ? item.source : "",
          item.published || "",
          body,
        ]),
      )
      .digest("hex");
    const previous = page
      ? db
          .prepare(
            "SELECT id,digest,body FROM evidence WHERE job=? ORDER BY id DESC LIMIT 1",
          )
          .get(job.id)
      : db
          .prepare(
            "SELECT id,digest FROM evidence WHERE job=? AND digest=? LIMIT 1",
          )
          .get(job.id, digest);
    if (previous?.digest === digest) {
      db.prepare("UPDATE evidence SET last=?,rating=coalesce(?,rating) WHERE id=?").run(now, item.rating ?? null, previous.id);
      continue;
    }
    if(current+added>=10000)throw Error("Workspace evidence limit reached. Remove an old source before collecting more.");
    const delta = previous && page ? changes(String(previous.body), body) : "";
    db.prepare(
      "INSERT INTO evidence(job,url,title,body,source,published,seen,last,digest,delta,rating) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      job.id,
      item.url,
      tidy(item.title).slice(0, 240),
      body,
      item.source,
      item.published || "",
      now,
      now,
      digest,
      delta,
      item.rating ?? null,
    );
    added++;
  }
  return added;
}
export function feed(db: DatabaseSync, space: string): Feed {
  const jobs = db
    .prepare("SELECT * FROM research_jobs WHERE space=? ORDER BY id DESC")
    .all(space) as Job[];
  const items = db
    .prepare(
      `SELECT e.id,job,channel,url,title,substr(body,1,1800) body,source,published,seen,last,delta,rating FROM evidence e JOIN research_jobs j ON e.job=j.id WHERE space=? ORDER BY e.id DESC LIMIT 150`,
    )
    .all(space) as RecordRow[];
  const counts = db
    .prepare(
      "SELECT COUNT(*) total,COUNT(CASE WHEN j.channel IN ('upload','apple_reviews','public_reviews') THEN 1 END) feedback FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE space=?",
    )
    .get(space)!;
  const auto = db.prepare("SELECT * FROM autopilot WHERE space=?").get(space);
  const jobsThisCycle = auto
    ? db
        .prepare(
          "SELECT j.status,j.message FROM autopilot_jobs a LEFT JOIN research_jobs j ON j.id=a.job WHERE a.space=? AND a.cycle=?",
        )
        .all(space, auto.cycle)
    : [];
  const coverage = db.prepare(`SELECT max(e.published) latestReview,
    count(DISTINCT CASE WHEN julianday(e.published)>=julianday('now','-30 days') THEN e.url END) recentReviews
    FROM evidence e JOIN research_jobs j ON e.job=j.id WHERE j.space=? AND j.channel IN ('apple_reviews','public_reviews')`).get(space)!;
  const reviewSources = new Set(db.prepare(`SELECT DISTINCT e.url FROM evidence e JOIN research_jobs j ON e.job=j.id WHERE j.space=? AND j.channel IN ('apple_reviews','public_reviews')`).all(space).flatMap(r=>{
    const url=URL.parse(String(r.url));return url?[url.hostname.replace(/^www\./,"")]:[];
  })).size;
  let learned = 0,
    corrections = 0;
  let recommendations: NonNullable<Feed["automation"]>["recommendations"] = [];
  if (
    auto &&
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='intelligence'",
      )
      .get()
  ) {
    const r = db
      .prepare("SELECT report FROM intelligence WHERE space=?")
      .get(space);
    if (r?.report) {
      const report = JSON.parse(String(r.report));
      learned = (report.findings ?? []).filter(
        (f: { learnedFrom?: number[] }) => f.learnedFrom?.length,
      ).length;
      recommendations = (report.topics ?? [])
        .slice(0, 3)
        .map(
          ({
            name,
            score,
            action,
            negative,
            proposal,
          }: NonNullable<Feed["automation"]>["recommendations"][number]) => ({
            name,
            score,
            action,
            negative,
            proposal,
          }),
        );
    }
    corrections = Number(
      db
        .prepare(
          "SELECT count(*) n FROM evidence_reviews r JOIN evidence e ON e.id=r.evidence_id JOIN research_jobs j ON j.id=e.job WHERE j.space=?",
        )
        .get(space)?.n ?? 0,
    );
  }
  return {
    automation: auto
      ? {
          enabled: !!auto.enabled,
          status: String(auto.status),
          cycle: Number(auto.cycle),
          started: Number(auto.started),
          next: Number(auto.next),
          message: String(auto.message),
          website: String(auto.website),
          candidates: JSON.parse(String(auto.candidates)) as Candidate[],
          totalJobs: jobsThisCycle.length,
          finishedJobs: jobsThisCycle.filter(
            (j) => !["queued", "running"].includes(String(j.status)),
          ).length,
          failedJobs: jobsThisCycle.filter(
            (j) => !j.status || ["failed", "paused"].includes(String(j.status)),
          ).length,
          emptyJobs: jobsThisCycle.filter((j) => j.status === "done" && j.message === "No matching results").length,
          latestReview: coverage.latestReview ? String(coverage.latestReview) : undefined,
          reviewSources,
          recentReviews: Number(coverage.recentReviews),
          learned,
          corrections,
          recommendations,
        }
      : undefined,
    jobs,
    items,
    total: Number(counts.total),
    feedback: Number(counts.feedback),
    online: !!db
      .prepare("SELECT 1 FROM heartbeat WHERE stamp>?")
      .get(Date.now() - 20000),
  };
}
