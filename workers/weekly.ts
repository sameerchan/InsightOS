import type { DatabaseSync } from "node:sqlite";
import type { Space } from "../app/model.ts";
import { algorithm } from "../intelligence/models.ts";
import { analyze } from "../intelligence/engine.ts";
import { documents, learningExamples } from "../intelligence/store.ts";
import { monday, summarize } from "../intelligence/weekly.ts";
import { transaction } from "../research/storage.ts";

// Work on one completed week between interactive jobs. The web server creates spaces on first use.
export async function archiveNext(db: DatabaseSync, now = Date.now()) {
  if (
    !db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='spaces'",
      )
      .get()
  )
    return false;
  const cutoff = monday(now, -12);
  db.prepare("DELETE FROM weekly_reports WHERE start<?").run(cutoff);
  const workspaces = db
    .prepare("SELECT body FROM spaces WHERE json_extract(body,'$.trial')=0")
    .all();
  for (const row of workspaces) {
    const space: Space = JSON.parse(String(row.body));
    const saved = new Set(
      db
        .prepare(
          "SELECT start FROM weekly_reports WHERE space=? AND json_extract(body,'$.algorithm')=?",
        )
        .all(space.id, algorithm)
        .map((r) => Number(r.start)),
    );
    for (let i = 1; i <= 12; i++) {
      const start = monday(now, -i),
        end = monday(now, 1 - i);
      if (saved.has(start)) continue;
      const activity = db
        .prepare(
          "SELECT 1 FROM research_jobs j JOIN evidence e ON e.job=j.id WHERE j.space=? AND e.seen>=? AND e.seen<? LIMIT 1",
        )
        .get(space.id, start, end);
      if (
        !activity &&
        !space.experiments?.some(
          (t) => t.outcome && t.outcome.date >= start && t.outcome.date < end,
        )
      )
        continue;
      const window = { start, end };
      const source = documents(db, space.id, window);
      const result = source.docs.length
        ? await analyze(
            source.docs,
            space.goal,
            space.metric,
            source.skipped,
            undefined,
            learningExamples(db, space.id),
          )
        : undefined;
      transaction(db, () => {
        // Deletion or a correction during inference must not resurrect withdrawn feedback.
        if (
          !db
            .prepare("SELECT 1 FROM spaces WHERE id=? AND body=?")
            .get(space.id, row.body) ||
          JSON.stringify(source) !==
            JSON.stringify(documents(db, space.id, window))
        )
          return;
        const week = summarize(
          db,
          space,
          start,
          now,
          result?.report.findings,
          result?.report.topics,
        );
        db.prepare("INSERT OR REPLACE INTO weekly_reports VALUES(?,?,?)").run(
          space.id,
          start,
          JSON.stringify(week),
        );
      });
      return true;
    }
  }
  return false;
}
