import { useState, useEffect } from "react";
import { ArrowRight, Download, CalendarDays } from "lucide-react";
import type { Space } from "./model";
import type { Feed } from "../research/types";
import type { Week, Dashboard } from "../intelligence/weekly";
import "./executive.css";

export function downloadMarkdown(name: string, lines: string[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([lines.join("\n\n")], { type: "text/markdown" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const categories = ["notes", "pages", "leads"] as const;
const labels = {
  notes: "Customer notes",
  pages: "Page snapshots",
  leads: "Discovery leads",
};
const range = (w: Week) => w.start + " – " + w.through;
const elapsedDays = (w: Week) =>
  w.days.slice(0, 1 + ((new Date(w.through + "T00:00:00").getDay() + 6) % 7));
const decision = (d: Week["decisions"][number]) =>
  d.theme +
  " · " +
  d.decision +
  " · " +
  d.metric +
  (d.result === undefined
    ? " · No measurement"
    : " · " +
      d.baseline +
      " → " +
      d.result +
      " · Target " +
      d.target +
      (d.met ? " met" : " missed"));
const topic = (t: Week["topics"][number]) =>
  t.name + " · " + t.count + " total · " + t.negative + " negative";

function exportWeek(name: string, w: Week, zone: string) {
  const lines = [
    "# " + name + " · Weekly intelligence",
    range(w) + " · " + zone,
    "Generated " + new Date(w.generated).toISOString(),
    "## Recommended next step",
    w.action,
    "## New evidence",
    categories.map((k) => labels[k] + " · " + w.totals[k]).join(" / "),
    "Day | Customer notes | Page snapshots | Discovery leads\n--- | ---: | ---: | ---:\n" +
      elapsedDays(w)
        .map((d, i) => [weekdays[i], d.notes, d.pages, d.leads].join(" | "))
        .join("\n"),
    "## Customer themes",
    w.covered +
      " unique notes analyzed from " +
      w.totals.notes +
      " customer records. " +
      (w.unresolved ?? 0) +
      " need theme review. Discovery leads are unverified.",
    ...w.topics.map(topic),
    ...(w.proposals?.length
      ? [
          "## Draft experiments",
          ...w.proposals.map((t) => t.name + " · " + t.proposal),
        ]
      : []),
    "## Monitored changes",
    ...(w.changes.length
      ? w.changes.map(([host, n]) => host + " · " + n + " changed snapshots")
      : ["No changed snapshots recorded."]),
    "## Decisions",
    ...(w.decisions.length
      ? w.decisions.map(decision)
      : ["No decisions recorded."]),
  ];
  downloadMarkdown("InsightOS-week-" + w.start + ".md", lines);
}

function Activity({ week: w }: { week: Week }) {
  const max = Math.max(1, ...w.days.map((d) => d.notes + d.pages + d.leads));
  const last = elapsedDays(w).length - 1;
  return (
    <section className="activity">
      <div className="line">
        <h3>Evidence collected</h3>
        <small>By capture date</small>
      </div>
      <div className="legend">
        {categories.map((k) => (
          <div key={k}>
            <strong>{w.totals[k]}</strong>
            <small>
              <i className={k} />
              {labels[k]}
            </small>
          </div>
        ))}
      </div>
      <div
        className="week-plot"
        role="img"
        aria-label={elapsedDays(w)
          .map(
            (d, i) =>
              weekdays[i] +
              " " +
              categories.map((k) => d[k] + " " + labels[k]).join(", "),
          )
          .join(". ")}
      >
        {w.days.map((d, i) => (
          <div
            key={i}
            title={
              i > last
                ? "Upcoming"
                : categories.map((k) => labels[k] + " " + d[k]).join(" · ")
            }
          >
            <div className="stack">
              <small>{i > last ? "" : d.notes + d.leads + d.pages}</small>
              {categories.map((k) => (
                <i
                  className={k}
                  style={{ height: (100 * d[k]) / max + "%" }}
                  key={k}
                />
              ))}
            </div>
            <small>{weekdays[i]}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Executive({
  space,
  feed,
  route,
  reports = false,
}: {
  space: Space;
  feed?: Feed;
  route: (n: number) => void;
  reports?: boolean;
}) {
  const [data, set] = useState<Dashboard>();
  const [error, warn] = useState(false);
  const [selected, choose] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(
      "/api/intelligence?space=" +
        encodeURIComponent(space.id) +
        "&weekly" +
        (reports ? "&archive" : ""),
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        const body = await r.json();
        if (!controller.signal.aborted) {
          set(body);
          warn(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          warn(true);
          set(undefined);
        }
      });
    return () => controller.abort();
  }, [space.id, feed, reports]);
  if (error)
    return (
      <p role="alert">
        Could not load the weekly brief. Check your connection or sign in again.
      </p>
    );
  if (!data) return <p role="status">Loading weekly brief…</p>;
  const w = data.past.find((item) => item.start === selected) ?? data.live;
  const live = w === data.live;
  const failed = feed?.jobs.filter((j) => j.status === "failed").length ?? 0;
  const changed = w.changes.reduce((n, [, count]) => n + count, 0);
  const measured = w.decisions.filter((d) => d.met !== undefined);
  const actionPage = w.totals.notes ? 7 : changed ? 6 : 2;
  return (
    <div className="executive">
      <div className="line week-heading">
        <div>
          <div className="eyebrow">
            {live ? "Week to date" : "Completed week"}
          </div>
          <h2>{reports ? "Weekly intelligence" : "Executive overview"}</h2>
        </div>
        {reports ? (
          <div className="actions">
            <select
              aria-label="Report week"
              value={live ? "" : w.start}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">This week · {range(data.live)}</option>
              {data.past.map((p) => (
                <option key={p.start} value={p.start}>
                  {range(p)}
                </option>
              ))}
            </select>
            <button
              className="cta"
              onClick={() => exportWeek(space.name, w, data.timeZone)}
            >
              <Download /> Download week
            </button>
          </div>
        ) : (
          <button onClick={() => route(4)}>
            <CalendarDays />
            {range(w)} <ArrowRight />
          </button>
        )}
      </div>
      {reports && (
        <p>
          Monday to Sunday · {data.timeZone} · Compiled{" "}
          {new Date(w.generated).toLocaleString()}. Active weeks are saved
          automatically for 12 weeks while the analyst is running.
        </p>
      )}
      <div className="week-grid">
        <Activity week={w} />
        <section className="focus">
          <div className="eyebrow">Next step</div>
          <h3>{w.action}</h3>
          <small>
            {w.covered} unique notes analyzed · {w.totals.notes} collected ·{" "}
            {w.unresolved ?? 0} need review
          </small>
          {w.topics.map((t) => (
            <div className="topic-row" key={t.name}>
              <b>{t.name}</b>
              <small>
                {t.negative} negative / {t.count}
              </small>
            </div>
          ))}
          {live && (
            <button onClick={() => route(actionPage)}>
              {actionPage === 7
                ? "Open intelligence"
                : actionPage === 6
                  ? "Review changes"
                  : "Import feedback"}{" "}
              <ArrowRight />
            </button>
          )}
        </section>
      </div>
      <div className="week-grid">
        <section>
          <h3>Monitored changes · {changed}</h3>
          {w.changes.map(([host, n]) => (
            <div className="topic-row" key={host}>
              <b>{host}</b>
              <small>{n} changed</small>
            </div>
          ))}
          <p>
            {changed
              ? "Check the original pages before acting on a change."
              : "No changed snapshots in this period. Initial captures are counted separately."}
          </p>
          <button onClick={() => route(6)}>
            Open research <ArrowRight />
          </button>
        </section>
        <section>
          <h3>Decisions · {w.decisions.length}</h3>
          <p>
            {measured.length
              ? measured.filter((d) => d.met).length +
                " of " +
                measured.length +
                " measured tests met their target."
              : "No measured outcomes in this period."}
          </p>
          {w.decisions.map((d, i) => (
            <div className="topic-row" key={i}>
              {decision(d)}
            </div>
          ))}
          {live &&
            data.due.map((d, i) => (
              <div className="topic-row" key={i}>
                <b>Review due · {d.theme}</b>
                <small>
                  {d.owner} · {d.review}
                </small>
              </div>
            ))}
          <button onClick={() => route(3)}>
            View experiments <ArrowRight />
          </button>
        </section>
      </div>
      {(reports ||
        failed > 0 ||
        !data.online ||
        feed?.online === false ||
        data.schedule === "retrying") && (
        <div className="line health" role="status">
          <span>
            Research {feed?.online ? "online" : "offline"} · Analyst{" "}
            {data.online ? "online" : "offline"} · Weekly reports{" "}
            {data.online ? data.schedule : "paused"} · {failed} failed sources
          </span>
          {failed > 0 && (
            <button onClick={() => route(6)}>
              Inspect sources <ArrowRight />
            </button>
          )}
          {(!data.online || feed?.online === false) && (
            <small>Restart the local app to resume background work.</small>
          )}
        </div>
      )}
    </div>
  );
}
