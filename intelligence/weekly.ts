import type { DatabaseSync } from "node:sqlite";
import { isFeedback } from "../research/types.ts";
import { metTarget, type Space } from "../app/model.ts";
import type { Finding, Topic } from "./types.ts";
import { algorithm } from "./models.ts";
import { getState } from "./store.ts";
import { negativeFor } from "./issues.ts";

export function monday(now: number, offset = 0) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return d.getTime();
}
function date(n: number) {
  const d = new Date(n);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function summarize(
  db: DatabaseSync,
  s: Space,
  start: number,
  now: number,
  findings: Finding[] | undefined,
  ranked?: Topic[],
) {
  const end = Math.min(monday(start, 1), now + 1);
  const within = (time: number) => time >= start && time < end;
  const days = Array.from({ length: 7 }, () => ({
    notes: 0,
    leads: 0,
    pages: 0,
  }));
  const changes = new Map<string, number>();
  const rows = db
    .prepare(
      `SELECT (cast(strftime('%w',e.seen/1000,'unixepoch','localtime') as integer)+6)%7 as weekday,
 j.channel,j.target,count(*) as amount,sum(e.delta!='') as changes
 FROM research_jobs j JOIN evidence e ON e.job=j.id WHERE j.space=? AND e.seen>=? AND e.seen<?
 GROUP BY weekday,j.id`,
    )
    .all(s.id, start, end);
  for (const row of rows) {
    const day = days[Number(row.weekday)];
    if (isFeedback(String(row.channel))) day.notes += Number(row.amount);
    else if (["site", "pricing", "features"].includes(String(row.channel))) {
      day.pages += Number(row.amount);
      if (row.changes) {
        const host =
          URL.parse(String(row.target))?.hostname ?? "Monitored page";
        changes.set(host, (changes.get(host) ?? 0) + Number(row.changes));
      }
    } else day.leads += Number(row.amount);
  }
  const notes =
    findings?.filter(
      (f) => isFeedback(f.source.channel) && within(f.source.seen),
    ) ?? [];
  const themes = new Map<
    string,
    { name: string; count: number; negative: number }
  >();
  for (const f of notes)
    for (const name of [f.theme, ...(f.secondaryThemes ?? [])].filter(
      (n) => n !== "Needs review" && n !== "General feedback",
    )) {
      const t = themes.get(name) ?? { name, count: 0, negative: 0 };
      t.count++;
      if (negativeFor(f, name)) t.negative++;
      themes.set(name, t);
    }
  const topics = [...themes.values()]
    .sort(
      (a, b) =>
        (ranked?.findIndex((t) => t.name === a.name) ?? 0) -
          (ranked?.findIndex((t) => t.name === b.name) ?? 0) ||
        b.negative - a.negative ||
        b.count - a.count,
    )
    .slice(0, 3);
  const decisions = (s.experiments ?? []).flatMap((t) => {
    const o = t.outcome;
    if (!o || !within(o.date)) return [];
    return [
      {
        theme: t.theme,
        decision: o.decision,
        metric: t.metric,
        baseline: t.baseline,
        target: t.target,
        result: o.result,
        met: o.result === undefined ? undefined : metTarget(t, o.result),
      },
    ];
  });
  const totals = days.reduce(
    (sum, d) => ({
      notes: sum.notes + d.notes,
      leads: sum.leads + d.leads,
      pages: sum.pages + d.pages,
    }),
    { notes: 0, leads: 0, pages: 0 },
  );
  const top = topics[0];
  const action =
    totals.notes && !findings
      ? "Refresh Intelligence before drawing conclusions from new feedback."
      : top?.name === "Needs review"
        ? "Classify the unresolved notes before prioritizing a change."
        : top?.negative
          ? "Review the negative notes for " +
            top.name +
            " and verify the issue with another customer."
          : changes.size
            ? "Verify the changes on monitored pages before revising your offer."
            : notes.length
              ? "Ask customers which improvement would matter most to them."
              : "Collect first-hand feedback before prioritizing a change.";
  return {
    algorithm,
    start: date(start),
    through: date(end - 1),
    generated: now,
    days,
    totals,
    changes: [...changes.entries()],
    covered: notes.length,
    unresolved: notes.filter((f) => f.theme === "Needs review").length,
    topics,
    proposals: topics.flatMap((t) => {
      const rankedTopic = ranked?.find((x) => x.name === t.name);
      return t.negative >= 2 && rankedTopic?.proposal
        ? [{ name: t.name, proposal: rankedTopic.proposal }]
        : [];
    }),
    decisions,
    action,
  };
}
export type Week = ReturnType<typeof summarize>;

export function dashboard(
  db: DatabaseSync,
  s: Space,
  archive: boolean,
  now = Date.now(),
) {
  const state = getState(db, s);
  const live = summarize(
    db,
    s,
    monday(now),
    now,
    state.stale ? undefined : state.report?.findings,
    state.stale ? undefined : state.report?.topics,
  );
  const past: Week[] = archive
    ? db
        .prepare(
          "SELECT body FROM weekly_reports WHERE space=? AND start>=? AND start<? ORDER BY start DESC LIMIT 12",
        )
        .all(s.id, monday(now, -12), monday(now))
        .map((r) => JSON.parse(String(r.body)))
    : [];
  const due = (s.experiments ?? [])
    .filter((t) => !t.outcome && t.review <= date(now))
    .sort((a, b) => a.review.localeCompare(b.review));
  const scheduler = db
    .prepare("SELECT stamp,failed FROM weekly_health WHERE id=1")
    .get();
  const schedule = scheduler?.failed
    ? "retrying"
    : Number(scheduler?.stamp) > now - 180000
      ? "online"
      : "pending";
  return {
    live,
    past,
    online: state.online,
    schedule,
    due: due.map((t) => ({ theme: t.theme, review: t.review, owner: t.owner })),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
export type Dashboard = ReturnType<typeof dashboard>;
