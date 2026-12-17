import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import type { Channel, Job, Observation, RecordRow, Feed } from "./types.ts";
export function openStore(memory = false) {
  if (!memory) mkdirSync(".data", { recursive: true });
  const db = new DatabaseSync(
    memory
      ? ":memory:"
      : ".data/" +
        (process.env.INSIGHT_TEST === "1" ? "test" : "insight") +
        ".sqlite",
  );
  db.exec(`
 PRAGMA busy_timeout=5000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS research_jobs(
 id INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT NOT NULL,channel TEXT NOT NULL,target TEXT NOT NULL,
 interval INTEGER DEFAULT 0,due INTEGER DEFAULT 0,status TEXT DEFAULT 'queued',checked INTEGER DEFAULT 0,message TEXT DEFAULT '',lease INTEGER DEFAULT 0,
 UNIQUE(space,channel,target));
 CREATE TABLE IF NOT EXISTS evidence(
 id INTEGER PRIMARY KEY,job INTEGER NOT NULL REFERENCES research_jobs(id) ON DELETE CASCADE,
 url TEXT,title TEXT,body TEXT,source TEXT,published TEXT,seen INTEGER,last INTEGER,digest TEXT,delta TEXT);
 CREATE INDEX IF NOT EXISTS history ON evidence(job,url,id);
 CREATE INDEX IF NOT EXISTS equivalent ON evidence(job,digest);
 CREATE TABLE IF NOT EXISTS heartbeat(id INTEGER PRIMARY KEY,stamp INTEGER);
 `);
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
export function claim(db: DatabaseSync, now = Date.now()) {
  return db
    .prepare(
      `UPDATE research_jobs SET status='running',lease=?,message='' WHERE id=(
 SELECT id FROM research_jobs WHERE channel!='upload' AND
 (status='queued' OR (status='running' AND lease<?) OR (status IN ('done','failed') AND interval>0 AND due<=?))
 ORDER BY checked,id LIMIT 1) RETURNING *`,
    )
    .get(now + 180000, now, now) as (Job & { lease: number }) | undefined;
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
      db.prepare("UPDATE evidence SET last=? WHERE id=?").run(now, previous.id);
      continue;
    }
    const delta = previous && page ? changes(String(previous.body), body) : "";
    db.prepare(
      "INSERT INTO evidence(job,url,title,body,source,published,seen,last,digest,delta) VALUES(?,?,?,?,?,?,?,?,?,?)",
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
      `SELECT e.id,job,channel,url,title,substr(body,1,1800) body,source,published,seen,last,delta FROM evidence e JOIN research_jobs j ON e.job=j.id WHERE space=? ORDER BY e.id DESC LIMIT 150`,
    )
    .all(space) as RecordRow[];
  const counts = db
    .prepare(
      "SELECT COUNT(*) total,COUNT(CASE WHEN j.channel='upload' THEN 1 END) feedback FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE space=?",
    )
    .get(space)!;
  return {
    jobs,
    items,
    total: Number(counts.total),
    feedback: Number(counts.feedback),
    online: !!db
      .prepare("SELECT 1 FROM heartbeat WHERE stamp>?")
      .get(Date.now() - 20000),
  };
}
