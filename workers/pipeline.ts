import type { DatabaseSync } from "node:sqlite";
import { claim, persist, transaction } from "../research/storage.ts";
import {
  lookupApps,
  appleReviews,
  structuredReviews,
  siteLinks,
} from "../connectors/public-feedback.ts";
import { page } from "../connectors/pages.ts";
import { search, ReachError } from "../connectors/reach.ts";
import type { Job } from "../research/types.ts";
import { priceLines, feeRates } from "../research/types.ts";
import { hosted,searchProvider } from "../runtime/config.ts";
import { allow } from "../runtime/guard.ts";
export async function collect(job: Job) {
  if (job.channel === "app_lookup") return lookupApps(job.target);
  if (job.channel === "apple_reviews") return appleReviews(job.target);
  if (job.channel === "public_reviews") return structuredReviews(job.target);
  if (job.channel === "site_links") return siteLinks(job.target);
  return ["site", "pricing", "features"].includes(job.channel)
    ? page(job.target)
    : search(job);
}
export async function processNext(db: DatabaseSync, read = collect, lane: "all" | "direct" | "search" = "all") {
  const job = claim(db, Date.now(), lane);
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
  let host: string | undefined;
  try {
    host = ["site", "pricing", "features", "site_links", "public_reviews"].includes(job.channel)
      ? URL.parse(job.channel === "public_reviews" ? JSON.parse(job.target).url : job.target)?.hostname.replace(/^www\./, "")
      : undefined;
    if (host && db.prepare("SELECT 1 FROM source_pause WHERE host=? AND until>?").get(host, Date.now())) {
      transaction(db, () => { if (current()) finish("failed", "Deferred · same public host recently denied or rate-limited access."); });
      return true;
    }
    if(read===collect&&hosted()&&!host&&!['app_lookup','apple_reviews'].includes(job.channel)&&searchProvider()!=="off") {
      const owner=db.prepare("SELECT owner FROM spaces WHERE id=?").get(job.space)?.owner;
      const limit=Number(process.env.INSIGHT_SEARCH_DAILY_LIMIT) || 250;
      const permitted=owner&&transaction(db,()=>allow(db,"search-owner:"+owner,40,86400000)&&allow(db,"search-global",Math.max(1,Math.min(10000,limit)),86400000));
      if(!permitted){transaction(db,()=>{if(current())finish("failed","Daily search budget reached. Direct sources continue.");});return true;}
    }
    const rows = await read(job);
    transaction(db, () => {
      if (!current()) return;
      const n = persist(db, job, rows);
      const prices =
        job.channel === "pricing"
          ? priceLines(rows[0]?.body.slice(0, 24000) || "")
          : [];
      const feeCount=job.channel==="pricing"?feeRates(rows[0]?.body||"").length:0;
      const detail =
        job.channel !== "pricing"
          ? ""
          : prices.length
            ? " · Currency mentions to verify · " +
              prices.slice(0, 3).join(" / ")
            : feeCount?" · "+feeCount+" named percentage rates captured":" · No currency amounts detected. Check the live page.";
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
      if (
        e instanceof ReachError &&
        /RATE_LIMITED|PLATFORM_BLOCKED/i.test(message)
      )
        db.prepare("INSERT OR REPLACE INTO research_pause VALUES(1,?)").run(
          Date.now() + 3600000,
        );
      if (host && /HTTP (?:403|429)\b/.test(message))
        db.prepare("INSERT OR REPLACE INTO source_pause VALUES(?,?)").run(host, Date.now() + 3600000);
      finish("failed", message.slice(0, 180), e instanceof ReachError);
    });
  }
  return true;
}
