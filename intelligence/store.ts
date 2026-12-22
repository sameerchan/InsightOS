import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import type { State, Report, Doc, Correction } from "./types.ts";
import { algorithm } from "./models.ts";
import { transaction } from "../research/storage.ts";
import { isFeedback } from "../research/types.ts";
import type { Space } from "../app/model.ts";

export function install(db: DatabaseSync) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS intelligence(
 space TEXT PRIMARY KEY, ticket TEXT, status TEXT DEFAULT 'idle', progress TEXT DEFAULT '',question TEXT DEFAULT '',
 revision INTEGER DEFAULT 0, analyzed INTEGER DEFAULT -1, lease INTEGER DEFAULT 0, created INTEGER DEFAULT 0,
 report TEXT, vectors TEXT, answers TEXT DEFAULT '[]', decisions TEXT DEFAULT '{}');
 CREATE TABLE IF NOT EXISTS evidence_reviews(
 evidence_id INTEGER PRIMARY KEY REFERENCES evidence(id) ON DELETE CASCADE, correction TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS ai_health(id INTEGER PRIMARY KEY, stamp INTEGER);
 CREATE TABLE IF NOT EXISTS weekly_reports(
 space TEXT NOT NULL,start INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(space,start));
 CREATE TABLE IF NOT EXISTS weekly_health(id INTEGER PRIMARY KEY,stamp INTEGER,failed INTEGER);
 CREATE INDEX IF NOT EXISTS weekly_evidence ON evidence(job,seen);
 CREATE TRIGGER IF NOT EXISTS purge_weeks BEFORE DELETE ON research_jobs BEGIN
 DELETE FROM weekly_reports WHERE space=old.space;
 END;
 CREATE TRIGGER IF NOT EXISTS review_weeks AFTER INSERT ON evidence_reviews BEGIN
 DELETE FROM weekly_reports WHERE space=(SELECT j.space FROM evidence e JOIN research_jobs j ON e.job=j.id WHERE e.id=new.evidence_id)
 AND start=(SELECT unixepoch(seen/1000,'unixepoch','localtime','-6 days','weekday 1','start of day','utc')*1000 FROM evidence WHERE id=new.evidence_id);
 END;
 CREATE TRIGGER IF NOT EXISTS invalidate_new AFTER INSERT ON evidence BEGIN
 UPDATE intelligence SET revision=revision+1 WHERE space=(SELECT space FROM research_jobs WHERE id=new.job);
 END;
 CREATE TRIGGER IF NOT EXISTS purge_history BEFORE DELETE ON research_jobs BEGIN
 DELETE FROM intelligence WHERE space=old.space;
 END;
 `);
}
export function getState(db: DatabaseSync, s: Space): State {
  const r = db
    .prepare(
      "SELECT status,progress,created,report,revision,analyzed,answers,decisions FROM intelligence WHERE space=?",
    )
    .get(s.id);
  const report: Report | undefined = r?.report
    ? JSON.parse(String(r.report))
    : undefined;
  const stale =
    !!report &&
    (r?.revision !== r?.analyzed ||
      report.goal !== s.goal ||
      report.metric !== s.metric ||
      report.model !== algorithm);
  return {
    online: !!db
      .prepare("SELECT 1 FROM ai_health WHERE stamp>?")
      .get(Date.now() - 30000),
    status: String(r?.status || "idle"),
    progress: String(r?.progress || ""),
    created: Number(r?.created || 0),
    report,
    stale,
    answers: JSON.parse(String(r?.answers || "[]")),
    decisions: JSON.parse(String(r?.decisions || "{}")),
  };
}
export function requestRun(
  db: DatabaseSync,
  s: Space,
  question = "",
  edit?:
    | { id: number; created: number; correction: Correction }
    | { id: number; created: number; correction: Correction }[],
) {
  return transaction(db, () => {
    const state = getState(db, s);
    if (["queued", "running"].includes(state.status))
      return "An analysis is already pending.";
    if (question && (!state.report || state.stale))
      return "Refresh analysis before asking questions.";
    if (
      !db
        .prepare(
          "SELECT 1 FROM evidence e JOIN research_jobs j ON e.job=j.id WHERE j.space=? LIMIT 1",
        )
        .get(s.id)
    )
      return "Collect evidence first.";
    const edits = edit ? (Array.isArray(edit) ? edit : [edit]) : [];
    for (const { id, created, correction } of edits) {
      const source =
        state.report?.findings.find((f) => f.source.id === id)?.source ??
        state.report?.audit?.removed.find((f) => f.source.id === id)?.source;
      if (
        question ||
        !source ||
        state.stale ||
        created !== state.created ||
        !db
          .prepare(
            "SELECT 1 FROM evidence e JOIN research_jobs j ON e.job=j.id WHERE e.id=? AND j.space=?",
          )
          .get(id, s.id)
      )
        return "Report changed. Refresh first.";
      if (
        !isFeedback(source.channel) &&
        (correction.theme || correction.sentiment)
      )
        return "Only customer notes can be relabeled.";
    }
    for (const { id, correction } of edits) {
      db.prepare("INSERT OR REPLACE INTO evidence_reviews VALUES(?,?)").run(
        id,
        JSON.stringify(correction),
      );
      db.prepare(
        "UPDATE intelligence SET revision=revision+1 WHERE space=?",
      ).run(s.id);
    }
    db.prepare(
      `INSERT INTO intelligence(space,ticket,question,status) VALUES(?,?,?,'queued')
 ON CONFLICT(space) DO UPDATE SET ticket=excluded.ticket,question=excluded.question,status='queued',progress='Waiting for worker',lease=0`,
    ).run(s.id, randomUUID(), question);
    return "";
  });
}
export function documents(
  db: DatabaseSync,
  space: string,
  week?: { start: number; end: number },
) {
  const rows = db
    .prepare(
      `WITH library AS (
 SELECT e.id,j.id AS job,j.channel,e.source,e.url,e.title,e.seen,e.published,e.body,e.delta,e.rating,
 row_number() OVER (PARTITION BY j.id,CASE WHEN j.channel='upload' THEN cast(e.id as text) WHEN j.channel IN ('site','pricing','features') THEN '' ELSE e.url END ORDER BY e.id DESC) AS version
 FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=? ${week ? "AND j.channel IN ('upload','apple_reviews','public_reviews') AND e.seen>=? AND e.seen<?" : ""}),
 balanced AS (SELECT *,row_number() OVER (PARTITION BY job ORDER BY id DESC) AS position FROM library WHERE version=1)
 SELECT id,channel,source,url,title,seen,published,body,delta,rating,correction,count(*) OVER() AS total
 FROM balanced LEFT JOIN evidence_reviews ON evidence_id=id ORDER BY position,id DESC LIMIT 250`,
    )
    .all(space, ...(week ? [week.start, week.end] : []));
  const docs = rows.map(({ total, correction, ...row }) => ({
    ...(row as unknown as Doc),
    correction: correction ? JSON.parse(String(correction)) : undefined,
  }));
  return { docs, skipped: Number(rows[0]?.total || 0) - docs.length };
}
export function learningExamples(db: DatabaseSync, space: string) {
  const rows = db
    .prepare(
      "SELECT e.id,e.body,r.correction FROM evidence_reviews r JOIN evidence e ON e.id=r.evidence_id JOIN research_jobs j ON j.id=e.job WHERE j.space=? AND j.channel IN ('upload','apple_reviews','public_reviews') ORDER BY e.id DESC LIMIT 100",
    )
    .all(space);
  return rows.flatMap((r) => {
    const c: Correction = JSON.parse(String(r.correction));
    return c.theme &&
      !c.excluded &&
      c.theme !== "Needs review" &&
      c.theme !== "General feedback"
      ? [{ id: Number(r.id), body: String(r.body), theme: c.theme }]
      : [];
  });
}
