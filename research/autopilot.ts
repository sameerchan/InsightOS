import type { DatabaseSync } from "node:sqlite";
import type { Space } from "../app/model.ts";
import { brandedTitle, normalizeName, pageRole } from "../connectors/public-feedback.ts";
import { enqueue, transaction } from "./storage.ts";
import {
  safeURL,
  type Candidate,
  type Channel,
  type Observation,
} from "./types.ts";
import { getState, requestRun } from "../intelligence/store.ts";

const DAY = 86400000;
const maxJobs = 42;
const domain = (url: string) => safeURL(url).hostname.replace(/^www\./, "");
const root = (url: string) => safeURL(url).origin;
const domainBrand = (host: string) => normalizeName(host.split(".")[0]);
const excludedDomains =
  /^(?:google|bing|yahoo|duckduckgo|youtube|facebook|instagram|linkedin|reddit|tiktok|x|twitter|wikipedia|g2|capterra|trustpilot|softwareadvice|getapp|alternativeto|producthunt|apple|apps|play|comparably|glassdoor|yelp|bbb|amazon|medium|forbes|quora|pissedconsumer|owler|crunchbase|zoominfo)$/i;
const comparable = (name: string, host: string) =>
  normalizeName(name) === domainBrand(host);

export function chooseWebsite(
  name: string,
  rows: Observation[],
  provided: string,
  appSites: string[],
) {
  if (provided) return root(provided);
  const matches = new Set<string>();
  for (const row of rows) {
    try {
      if (
        comparable(name, domain(row.url)) &&
        normalizeName(row.title).includes(normalizeName(name))
      )
        matches.add(root(row.url));
    } catch {}
  }
  for (const site of appSites) {
    try {
      if (site && comparable(name, domain(site))) matches.add(root(site));
    } catch {}
  }
  const hosts = [
    ...new Map([...matches].map((url) => [domain(url), url])).values(),
  ];
  return hosts.length === 1 ? hosts[0] : "";
}
export function competitorCandidates(
  name: string,
  official: string,
  rows: Observation[],
  dismissed: string[],
) {
  const list = new Map<string, Candidate>();
  for (const row of rows) {
    try {
      const host = domain(row.url),
        key = domainBrand(host),
        target = normalizeName(name);
      if (
        !key ||
        excludedDomains.test(key) ||
        key === target ||
        (official && host === domain(official)) ||
        dismissed.some(d=>d===host||domainBrand(d)===key)
      )
        continue;
      const independent = rows.find((r) => {
        try {
          const other = domain(r.url);
          const text = normalizeName(r.title + " " + r.body);
          return other !== host && other !== domain(official || row.url) && text.includes(key) && text.includes(target) && /compar|alternativ|competitor|\bvs\b/i.test(r.title + " " + r.body);
        } catch { return false; }
      });
      const title = normalizeName(row.title);
      const paired = row.title.split(/\b(?:vs\.?|versus|compared with|compared to|alternative to)\b/i);
      const direct = paired.length>=2 && title.includes(key) && title.includes(target) &&
        ((normalizeName(paired[0]).includes(key)&&normalizeName(paired.slice(1).join(" ")).includes(target))||
          (normalizeName(paired[0]).includes(target)&&normalizeName(paired.slice(1).join(" ")).includes(key)));
      // A comparison publisher is not automatically one of the businesses it lists.
      // Prefer official product/homepage results independently named in a comparison.
      const ownIdentity = title.includes(key) || normalizeName(row.body).includes(key);
      if (!ownIdentity || (!direct&&!independent)) continue;
      const prior=list.get(key);
      if(prior&&!host.endsWith(".com")&&new URL(prior.url).hostname.endsWith(".com"))continue;
      list.set(key, {
        name: host,
        url: root(row.url),
        evidence: row.url,
        status: "candidate",
        independentEvidence: independent?.url,
      });
    } catch {}
  }
  return [...list.values()].sort((a,b)=>Number(!!b.independentEvidence)-Number(!!a.independentEvidence)).slice(0, 3);
}
export function comparisonNames(name: string, rows: Observation[]) {
  const found=new Map<string,string>();
  for(const row of rows) {
    if(!normalizeName(row.title).includes(normalizeName(name))||! /\b(?:competitor\w*|alternativ\w*|compar\w*)\b/i.test(row.title))continue;
    for(const line of row.body.split("\n")) {
      const heading=line.match(/^\s*#{2,4}\s+(?:\d+[.)]\s*)?([\p{Lu}][\p{L}\p{N}&+.' -]{1,45})\s*$/u)?.[1]?.trim();
      if(!heading||/\b(?:best|top|comparison|competitors?|alternatives?|pricing|features|conclusion|overview|how|why|what|guide|reviews?|table|summary|choose|tips)\b/i.test(heading))continue;
      if(heading.split(/\s+/).some((word,i)=>i>0&&!/^(?:\p{Lu}|&|of$|and$|the$)/u.test(word)))continue;
      const key=normalizeName(heading);
      if(key.includes(normalizeName(name))||key.length<3)continue;
      found.set(key,heading);
    }
  }
  return [...found.values()].slice(0,6);
}

export function controlAutopilot(
  db: DatabaseSync,
  space: string,
  op: "start" | "pause" | "now" | "dismiss" | "restore",
  candidate?: string,
) {
  return transaction(db, () => {
    if(!db.prepare("SELECT 1 FROM spaces WHERE id=?").get(space))return;
    if (op === "dismiss" || op === "restore") {
      const row = db
        .prepare("SELECT candidates,dismissed FROM autopilot WHERE space=?")
        .get(space);
      if (!row) return;
      const candidates: Candidate[] = JSON.parse(String(row.candidates));
      const selected = candidates.find((c) => c.url === candidate);
      if (!selected) return;
      const host = domain(selected.url),
        dismissed: string[] = JSON.parse(String(row.dismissed));
      if (op === "restore") {
        selected.status = "candidate";
        db.prepare(
          "UPDATE autopilot SET candidates=?,dismissed=?,next=0 WHERE space=?",
        ).run(
          JSON.stringify(candidates),
          JSON.stringify(dismissed.filter((d) => d !== host)),
          space,
        );
        db.prepare(
          "UPDATE research_jobs SET status='queued',message='' WHERE status='paused' AND message='Competitor dismissed' AND EXISTS(SELECT 1 FROM autopilot WHERE space=? AND enabled=1) AND id IN (SELECT job FROM autopilot_jobs WHERE space=? AND managed=1 AND key LIKE ?)",
        ).run(space, space, "rival:" + host + ":%");
        return;
      }
      if (!dismissed.includes(host)) dismissed.push(host);
      selected.status = "dismissed";
      db.prepare(
        "UPDATE autopilot SET candidates=?,dismissed=? WHERE space=?",
      ).run(JSON.stringify(candidates), JSON.stringify(dismissed), space);
      // Only queued automatic jobs are paused; existing observations stay in history.
      db.prepare(
        "UPDATE research_jobs SET status='paused',message='Competitor dismissed' WHERE status='queued' AND id IN (SELECT job FROM autopilot_jobs WHERE space=? AND managed=1 AND key LIKE ?)",
      ).run(space, "rival:" + host + ":%");
      return;
    }
    if (op === "pause") {
      db.prepare(
        "UPDATE autopilot SET enabled=0,status='paused',message='Automatic research paused' WHERE space=?",
      ).run(space);
      db.prepare(
        "UPDATE research_jobs SET status='paused',message='Autopilot paused' WHERE status='queued' AND id IN (SELECT job FROM autopilot_jobs WHERE space=? AND managed=1)",
      ).run(space);
      return;
    }
    db.prepare("INSERT OR IGNORE INTO autopilot(space) VALUES(?)").run(space);
    db.prepare(
      "UPDATE autopilot SET enabled=1,next=0,status=CASE WHEN status='collecting' OR status='analyzing' THEN status ELSE 'queued' END,message='Preparing automatic research' WHERE space=?",
    ).run(space);
  });
}

function evidenceFor(
  db: DatabaseSync,
  space: string,
  key: string,
): Observation[] {
  return db
    .prepare(
      "SELECT e.url,e.title,e.body,e.source,e.published FROM autopilot_jobs a JOIN research_jobs j ON j.id=a.job JOIN evidence e ON e.job=j.id WHERE a.space=? AND a.key=? ORDER BY e.id DESC LIMIT 30",
    )
    .all(space, key) as Observation[];
}
function ensureJob(
  db: DatabaseSync,
  space: string,
  cycle: number,
  key: string,
  channel: Channel,
  target: string,
) {
  const mapping = db
    .prepare("SELECT * FROM autopilot_jobs WHERE space=? AND key=?")
    .get(space, key);
  if (mapping?.cycle === cycle) return;
  const total = Number(
    db
      .prepare(
        "SELECT count(*) n FROM autopilot_jobs WHERE space=? AND cycle=?",
      )
      .get(space, cycle)?.n,
  );
  if (total >= maxJobs) return;
  const prior = db
    .prepare(
      "SELECT id,status,message FROM research_jobs WHERE space=? AND channel=? AND target=?",
    )
    .get(space, channel, target);
  const managed =
    !prior || (Number(mapping?.job) === Number(prior.id) && !!mapping?.managed);
  let id = Number(prior?.id);
  if (!prior) {
    if (
      Number(
        db
          .prepare("SELECT count(*) n FROM research_jobs WHERE space=?")
          .get(space)?.n,
      ) >= 120
    )
      return;
    id = enqueue(db, space, channel, target).id;
  } else if (
    managed &&
    prior.status !== "running" &&
    prior.status !== "queued" &&
    !/NEED_LOGIN|PLATFORM_BLOCKED|BUSY/i.test(String(prior.message))
  ) {
    db.prepare(
      "UPDATE research_jobs SET status='queued',due=0,message='' WHERE id=?",
    ).run(id);
  }
  // Reuse a user's existing source without changing its schedule.
  db.prepare("INSERT OR REPLACE INTO autopilot_jobs VALUES(?,?,?,?,?)").run(
    space,
    key,
    cycle,
    id,
    +managed,
  );
}

export function tickAutopilot(db: DatabaseSync, now = Date.now()) {
  if (
    !db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE name='spaces' AND type='table'",
      )
      .get()
  )
    return;
  for (const row of db
    .prepare(
      "SELECT a.*,s.body FROM autopilot a JOIN spaces s ON s.id=a.space WHERE a.enabled=1 ORDER BY a.started",
    )
    .all()) {
    const s: Space = JSON.parse(String(row.body));
    if (s.trial) continue;
    let cycle = Number(row.cycle),
      started = Number(row.started);
    const active = ["collecting", "analyzing"].includes(String(row.status));
    if (!active && Number(row.next) > now) {
      // A manual import/correction after a completed cycle can also refresh analysis.
      const st = getState(db, s);
      const hasEvidence = !!db
        .prepare(
          "SELECT 1 FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=? LIMIT 1",
        )
        .get(s.id);
      if (
        hasEvidence &&
        (!st.report || st.stale) &&
        !["queued", "running"].includes(st.status) &&
        st.status !== "failed" &&
        now - Number(row.last_analysis) > 60000
      ) {
        if (!requestRun(db, s))
          db.prepare("UPDATE autopilot SET last_analysis=? WHERE space=?").run(
            now,
            s.id,
          );
      }
      continue;
    }
    if (!active) {
      cycle++;
      started = now;
      db.prepare(
        "UPDATE autopilot SET cycle=?,started=?,status='collecting',message='Finding the business and public sources',last_analysis=0 WHERE space=?",
      ).run(cycle, started, s.id);
    }
    const add = (key: string, channel: Channel, target: string) =>
      ensureJob(db, s.id, cycle, key, channel, target);
    let website = "",
      candidates: Candidate[] = [];
    transaction(db, () => {
      if (
        !db
          .prepare("SELECT 1 FROM autopilot WHERE space=? AND enabled=1")
          .get(s.id)
      )
        return;
      const query =
        s.name +
        (s.industry && s.industry !== "General business"
          ? " " + s.industry
          : "");
      // Start with independent sources. Search cooldowns do not block App Store or website collection.
      add("identity", "web", query + " official website");
      add("competitors", "discover", query);
      add("review-search", "reviews", query);
      add("play-search", "web", "site:play.google.com/store/apps/details " + query + " app");
      add(
        "apps",
        "app_lookup",
        JSON.stringify({ name: s.name, website: s.url }),
      );
      const appRows = evidenceFor(db, s.id, "apps").filter(r=>brandedTitle(r.title,s.name));
      const apps = appRows.flatMap((r) => {
        try {
          return [JSON.parse(r.body) as { id: number; official: string }];
        } catch {
          return [];
        }
      });
      const ids = [...new Set(apps.map((a) => a.id))];
      website = chooseWebsite(
        s.name,
        evidenceFor(db, s.id, "identity"),
        s.url,
        apps.map((a) => a.official),
      );
      // Only an unambiguous app identity starts review ingestion.
      if (ids.length === 1)
        add("app-review:" + ids[0], "apple_reviews", String(ids[0]));
      const play = evidenceFor(db, s.id, "play-search").find((r) => {
        try {
          const url = safeURL(r.url);
          const title = r.title.replace(/\s*[-–|]\s*(?:Apps on Google Play|Google Play).*$/i, "");
          return url.hostname === "play.google.com" && url.pathname === "/store/apps/details" && !!url.searchParams.get("id") && brandedTitle(title, s.name);
        } catch { return false; }
      });
      if (play) {
        const url = safeURL(play.url);
        const canonical = new URL("https://play.google.com/store/apps/details");
        canonical.searchParams.set("id", url.searchParams.get("id")!);
        canonical.searchParams.set("hl", "en");
        canonical.searchParams.set("gl", "US");
        add("play-reviews", "public_reviews", JSON.stringify({url: canonical.href, name: s.name}));
      }
      const dismissed: string[] = JSON.parse(String(row.dismissed));
      const discovery = [...evidenceFor(db, s.id, "competitors"), ...evidenceFor(db, s.id, "competitor-check")];
      const hints = comparisonNames(s.name, discovery);
      const peers = hints.flatMap(h=>evidenceFor(db,s.id,"peer:"+normalizeName(h)));
      candidates = competitorCandidates(
        s.name,
        website,
        [...discovery,...peers],
        dismissed,
      );
      // Resolve up to three names from comparison headings to official sites when search returns only publishers.
      if(candidates.length<3)for(const hint of hints.filter(h=>!candidates.some(c=>domainBrand(domain(c.url))===normalizeName(h))).slice(0,3-candidates.length))
        add("peer:"+normalizeName(hint),"web",hint+" official website");
      if (candidates.some((c) => !c.independentEvidence))
        add("competitor-check", "web", query + " independent competitor comparison " + candidates.map(c => c.name).join(" "));
      for (const manual of s.rivals.filter((r) => r.url)) {
        try {
          if (
            !dismissed.includes(domain(manual.url)) &&
            !candidates.some((c) => domain(c.url) === domain(manual.url))
          )
            candidates.push({
              name: manual.name,
              url: root(manual.url),
              evidence: manual.url,
              status: "candidate",
            });
        } catch {}
      }
      const historical: Candidate[] = JSON.parse(String(row.candidates));
      candidates = [
        ...candidates.slice(0, 5),
        ...historical.filter((c) => c.status === "dismissed"),
      ];
      function monitor(prefix: string, url: string) {
        add(prefix + "site", "site", url);
        add(prefix + "links", "site_links", url);
        const links = evidenceFor(db, s.id, prefix + "links");
        const linkStatus = db
          .prepare(
            "SELECT j.status FROM autopilot_jobs a JOIN research_jobs j ON j.id=a.job WHERE a.space=? AND a.key=?",
          )
          .get(s.id, prefix + "links")?.status;
        if (
          linkStatus &&
          !["queued", "running"].includes(String(linkStatus)) &&
          !links.length
        )
          add(
            prefix + "page-search",
            "web",
            "site:" + domain(url) + " pricing plans features services",
          );
        const fallback = evidenceFor(db, s.id, prefix + "page-search").flatMap(
          (row) => {
            try {
              if (domain(row.url) !== domain(url) && !domain(row.url).endsWith("." + domain(url))) return [];
              const kind = pageRole(new URL(row.url));
              return kind ? [{ ...row, body: kind }] : [];
            } catch {
              return [];
            }
          },
        );
        // Preserve canonical page monitoring and capture a few separately discovered official help articles.
        const supplements = fallback.filter(r=>domain(r.url)!==domain(url) && r.body==="pricing").slice(0,5);
        for (const link of [...links, ...fallback.filter(r=>!supplements.includes(r))]) {
          try {
            if (
              (domain(link.url) !== domain(url) && !domain(link.url).endsWith("." + domain(url))) ||
              !["pricing", "features"].includes(link.body)
            )
              continue;
            add(prefix + link.body, link.body as Channel, link.url);
          } catch {}
        }
        for (const link of supplements)
          add(prefix + "pricing-help:" + link.url,"pricing",link.url);
      }
      if (website) monitor("own:", website);
      for (const c of candidates.filter((c) => c.status === "candidate"))
        monitor("rival:" + domain(c.url) + ":", c.url);
      // Review search excerpts remain leads. Only explicit structured reviews of the
      // requested business enter the public-feedback channel.
      const reviewPages = (key: string) => evidenceFor(db, s.id, key).filter((r) => normalizeName(r.title).includes(normalizeName(s.name)) && /\b(?:reviews?|ratings?|complaints?|customer experiences?)\b/i.test(r.title));
      const distinct = new Map<string, Observation>();
      for (const r of [...reviewPages("review-search").slice(0,6), ...reviewPages("review-fallback")]) {
        try { if (!distinct.has(domain(r.url))) distinct.set(domain(r.url),r); } catch {}
      }
      // Retain original directories and permit a bounded second set of distinct sources.
      for (const r of [...distinct.values()].slice(0, 8)) {
        try {
          const url = safeURL(r.url).href;
          add(
            "review-page:" + url,
            "public_reviews",
            JSON.stringify({ url, name: s.name }),
          );
        } catch {}
      }
      const baseStatus = db
        .prepare(
          "SELECT j.status FROM autopilot_jobs a JOIN research_jobs j ON j.id=a.job WHERE a.space=? AND a.key='review-search'",
        )
        .get(s.id)?.status;
      const recentCount = Number(db.prepare(`SELECT count(*) n FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=? AND j.channel IN ('apple_reviews','public_reviews') AND julianday(e.published)>=julianday('now','-30 days')`).get(s.id)?.n ?? 0);
      const publicSources = new Set(db.prepare(`SELECT DISTINCT e.url FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=? AND j.channel IN ('apple_reviews','public_reviews')`).all(s.id).flatMap(r=>{try{return [domain(String(r.url))]}catch{return []}}));
      const appStatus = db
        .prepare(
          "SELECT j.status FROM autopilot_jobs a JOIN research_jobs j ON j.id=a.job WHERE a.space=? AND a.key='apps'",
        )
        .get(s.id)?.status;
      const directPending = !!db
        .prepare(
          "SELECT 1 FROM autopilot_jobs a JOIN research_jobs j ON j.id=a.job WHERE a.space=? AND a.cycle=? AND j.channel IN ('apple_reviews','public_reviews') AND j.status IN ('queued','running')",
        )
        .get(s.id, cycle);
      if (
        baseStatus === "done" &&
        appStatus &&
        !["queued", "running"].includes(String(appStatus)) &&
        (recentCount < 5 || publicSources.size < 2) &&
        !directPending
      )
        add(
          "review-fallback",
          "web",
          query + " recent customer experiences independent consumer review sites product service reviews",
        );
      db.prepare(
        "UPDATE autopilot SET website=?,candidates=? WHERE space=?",
      ).run(website, JSON.stringify(candidates), s.id);
    });
    // A provider cooldown must not keep the entire current cycle open for an hour.
    if (db.prepare("SELECT 1 FROM research_pause WHERE until>?").get(now))
      db.prepare(`UPDATE research_jobs SET status='failed',message='Deferred · search provider cooldown',checked=? WHERE status='queued' AND channel NOT IN ('site','pricing','features','app_lookup','apple_reviews','public_reviews','site_links') AND id IN (SELECT job FROM autopilot_jobs WHERE space=? AND cycle=? AND managed=1)`).run(now,s.id,cycle);
    if (
      !db
        .prepare("SELECT 1 FROM autopilot WHERE space=? AND enabled=1")
        .get(s.id)
    )
      continue;
    const jobs = db
      .prepare(
        "SELECT j.status,j.channel,j.message FROM autopilot_jobs a LEFT JOIN research_jobs j ON j.id=a.job WHERE a.space=? AND a.cycle=?",
      )
      .all(s.id, cycle);
    const pending = jobs.filter((j) =>
      ["queued", "running"].includes(String(j.status)),
    ).length;
    const failures = jobs.filter(
      (j) => !j.status || ["failed", "paused"].includes(String(j.status)),
    ).length;
    const counts = db
      .prepare(
        "SELECT count(*) total,count(CASE WHEN channel IN ('upload','apple_reviews','public_reviews') THEN 1 END) notes FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=?",
      )
      .get(s.id)!;
    const state = getState(db, s),
      working = ["queued", "running"].includes(state.status);
    const fresh = !!state.report && !state.stale;
    const canAnalyze =
      Number(counts.total) > 0 &&
      !working &&
      (!fresh || state.status === "failed") &&
      (!Number(row.last_analysis) ||
        (!pending && state.status !== "failed") ||
        now - Number(row.last_analysis) > 60000);
    if (
      canAnalyze &&
      (!pending || Number(counts.notes) > 0 || now - started > 90000)
    ) {
      if (!requestRun(db, s)) {
        db.prepare(
          "UPDATE autopilot SET last_analysis=?,status='analyzing',message='Analyzing available evidence in the background' WHERE space=?",
        ).run(now, s.id);
        continue;
      }
    }
    if (pending) {
      const cooldown = Number(
        db.prepare("SELECT until FROM research_pause WHERE until>?").get(now)
          ?.until ?? 0,
      );
      db.prepare(
        "UPDATE autopilot SET status='collecting',message=? WHERE space=?",
      ).run(
        pending +
          " sources queued or running" +
          (failures ? " · " + failures + " unavailable" : "") +
          (cooldown
            ? " · Search paused until " + new Date(cooldown).toLocaleString()
            : ""),
        s.id,
      );
    } else if (working) {
      db.prepare(
        "UPDATE autopilot SET status='analyzing',message='Local analyst is preparing the brief' WHERE space=?",
      ).run(s.id);
    } else if (fresh || state.status === "failed" || !Number(counts.total)) {
      const gaps = [
        !website ? "Business website unresolved" : "",
        !Number(counts.notes) ? "No direct customer feedback found" : "",
        Number(counts.notes) && !db.prepare(`SELECT 1 FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=? AND j.channel IN ('apple_reviews','public_reviews') AND julianday(e.published)>=julianday('now','-30 days')`).get(s.id) ? "No public reviews dated in the last 30 days" : "",
        !candidates.some((c) => c.status === "candidate")
          ? "No competitor candidate verified"
          : "",
        failures ? failures + " source failures" : "",
        state.status === "failed" ? "Analysis failed" : "",
      ].filter(Boolean);
      db.prepare(
        "UPDATE autopilot SET status=?,message=?,next=? WHERE space=?",
      ).run(
        gaps.length ? "partial" : "ready",
        gaps.length
          ? gaps.join(" · ")
          : "Brief updated. Daily monitoring scheduled.",
        now + DAY,
        s.id,
      );
    }
  }
}
