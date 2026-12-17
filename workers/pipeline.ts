import type { DatabaseSync } from "node:sqlite";
import { claim, persist, transaction } from "../research/storage.ts";
import { page } from "../connectors/pages.ts";
import { search, ReachError } from "../connectors/reach.ts";
import type { Job } from "../research/types.ts";
import { priceLines } from "../research/types.ts";
export async function collect(job: Job) {
  return ["site", "pricing", "features"].includes(job.channel)
    ? page(job.target)
    : search(job);
}
export async function processNext(db: DatabaseSync, read = collect) {
  const job = claim(db);
  if (!job) return false;
  const current = () =>
    !!db
      .prepare(
        "SELECT 1 FROM research_jobs WHERE id=? AND lease=? AND status='running'",
      )
      .get(job.id, job.lease);
  function finish(status: string, message: string, pause = false) {
    const now = Date.now();
    db.prepare(
      `UPDATE research_jobs SET status=?,message=?,checked=?,lease=0,
  interval=CASE WHEN ? THEN 0 ELSE interval END,due=CASE WHEN interval>0 AND ?=0 THEN ?+interval ELSE 0 END WHERE id=?`,
    ).run(status, message, now, +pause, +pause, now, job!.id);
  }
  try {
    const rows = await read(job);
    transaction(db, () => {
      if (!current()) return;
      const n = persist(db, job, rows);
      const prices =
        job.channel === "pricing"
          ? priceLines(rows[0]?.body.slice(0, 24000) || "")
          : [];
      const detail =
        job.channel !== "pricing"
          ? ""
          : prices.length
            ? " · Currency mentions to verify · " +
              prices.slice(0, 3).join(" / ")
            : " · No currency amounts detected. Check the live page.";
      finish(
        "done",
        (rows.length
          ? n + " new · " + (rows.length - n) + " unchanged"
          : "No matching results") + detail,
      );
    });
  } catch (e) {
    transaction(db, () => {
      if (!current()) return;
      const message = e instanceof Error ? e.message : "Collection failed";
      finish("failed", message.slice(0, 180), e instanceof ReachError);
    });
  }
  return true;
}
