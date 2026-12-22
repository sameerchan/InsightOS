import { ArrowRight, ArrowUpRight, Play, Pause, RefreshCw } from "lucide-react";
import type { Space } from "./model";
import type { useResearch } from "./research";

export function Autopilot({
  space,
  client,
  route,
  competitors = false,
  review,
}: {
  space: Space;
  client: ReturnType<typeof useResearch>;
  route: (page: number) => void;
  competitors?: boolean;
  review?: (url: string) => void;
}) {
  const auto = client.feed?.automation;
  const control = (action: string, candidate?: string) =>
    client.send({ op: "autopilot", action, candidate });
  const status = auto?.status;
  if (!auto && competitors) return null;
  const candidates =
    auto?.candidates.filter((c) => c.status === "candidate") ?? [];
  const dismissed =
    auto?.candidates.filter((c) => c.status === "dismissed") ?? [];
  const direct = client.feed?.feedback ?? 0;
  const published = (client.feed?.items ?? [])
    .filter(
      (item) =>
        ["apple_reviews", "public_reviews"].includes(item.channel) &&
        item.published &&
        Number.isFinite(Date.parse(item.published)),
    )
    .map((item) => Date.parse(item.published ?? ""))
    .sort((a, b) => a - b);
  return (
    <section className="autopilot">
      <div className="line">
        <div>
          <div className="eyebrow">
            {competitors ? "Discovered automatically" : "Autopilot"}
          </div>
          <h3>
            {competitors
              ? "Competitor candidates"
              : status === "ready"
                ? "Monitoring daily"
                : status === "partial"
                  ? "Collection has gaps"
                  : status === "collecting"
                    ? "Collecting public evidence"
                    : status === "analyzing"
                      ? "Analyzing evidence"
                      : status === "paused"
                        ? "Automatic research paused"
                        : auto
                          ? "Research queued"
                          : "Run research automatically"}
          </h3>
        </div>
        {!competitors &&
          (auto?.enabled ? (
            <button disabled={client.busy} onClick={() => control("pause")}>
              <Pause /> Pause
            </button>
          ) : (
            <button
              className="cta"
              disabled={client.busy}
              onClick={() => control("start")}
            >
              <Play /> {auto ? "Resume" : "Enable autopilot"}
            </button>
          ))}
      </div>
      {!competitors && (
        <>
          <p>
            {auto?.message ??
              "Find the business, collect public reviews, discover competitor candidates, and update intelligence daily."}
          </p>
          {auto && (
            <>
              <div
                className="autopilot-progress"
                aria-label="Source task progress"
                role="progressbar"
                aria-valuenow={auto.finishedJobs}
                aria-valuemin={0}
                aria-valuemax={Math.max(1, auto.totalJobs)}
              >
                <span
                  style={{
                    width:
                      ((auto.finishedJobs - auto.failedJobs - auto.emptyJobs) / Math.max(1, auto.totalJobs)) * 100 +
                      "%",
                  }}
                />
                <span className="empty" style={{width:(auto.emptyJobs / Math.max(1,auto.totalJobs))*100+"%"}} />
                <span className="unavailable" style={{width:(auto.failedJobs / Math.max(1,auto.totalJobs))*100+"%"}} />
              </div>
              <small>
                {auto.finishedJobs}/{auto.totalJobs} sources finished ·{" "}
                {auto.finishedJobs-auto.failedJobs-auto.emptyJobs} collected · {auto.emptyJobs} empty · {auto.failedJobs} unavailable · Cycle {auto.cycle || 1}
              </small>
              <div className="autopilot-stats">
                <div>
                  <b>{direct}</b>
                  <small>Customer feedback records</small>
                </div>
                <div>
                  <b>{candidates.length}</b>
                  <small>Competitor candidates</small>
                </div>
                <div>
                  <b>{auto.corrections}</b>
                  <small>Reviewed corrections</small>
                </div>
                <div>
                  <b>{auto.learned}</b>
                  <small>Labels learned from review</small>
                </div>
              </div>
              {published.length > 0 && (
                <small>
                  Visible review dates ·{" "}
                  {new Date(published[0]).toLocaleDateString()} –{" "}
                  {new Date(published.at(-1)!).toLocaleDateString()}. Public
                  listings may contain older featured reviews.
                </small>
              )}
              <p><small>{auto.recentReviews} dated public reviews in the last 30 days · {auto.reviewSources} public source domains. {auto.latestReview ? "Newest dated review: " + new Date(auto.latestReview).toLocaleDateString() + "." : "No dated public reviews."} {auto.recentReviews < 5 && "Limited recent evidence. Treat current customer priorities as preliminary."}</small></p>
              <p>
                {auto.website ? (
                  <>
                    Business website ·{" "}
                    <a href={auto.website} target="_blank" rel="noreferrer">
                      {auto.website} <ArrowUpRight />
                    </a>
                  </>
                ) : auto.enabled ? (
                  "Looking for a unique official business domain. Add the website in Settings if the name is ambiguous."
                ) : (
                  "Enable monitoring to discover the business website."
                )}
              </p>
              {!!auto.recommendations.length && (
                <div>
                  <h4>Latest recommended investigations</h4>
                  {auto.recommendations.map((t) => (
                    <div className="item" key={t.name}>
                      <span>
                        <b>
                          {t.name} · {t.score}/100
                        </b>
                        <small>
                          {t.negative} negative notes · {t.action}
                        </small>
                        {t.proposal && <small>Draft test · {t.proposal}</small>}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {auto.next > 0 && (
                <small>
                  Next automatic cycle · {new Date(auto.next).toLocaleString()}
                </small>
              )}
              <div className="actions">
                <button
                  disabled={
                    client.busy ||
                    !auto.enabled ||
                    ["collecting", "analyzing", "queued"].includes(auto.status)
                  }
                  onClick={() => control("now")}
                >
                  <RefreshCw /> Run now
                </button>
                <button onClick={() => route(6)}>
                  Inspect sources <ArrowRight />
                </button>
                <button onClick={() => route(7)}>
                  Open intelligence <ArrowRight />
                </button>
              </div>
            </>
          )}
        </>
      )}
      {(competitors || candidates.length > 0) && (
        <div className="auto-candidates">
          {!candidates.length && (
            <p>
              Candidate websites appear when a public result explicitly mentions
              a competing or alternative offer.
            </p>
          )}
          {candidates.map((c) => (
            <div className="item" key={c.url}>
              <span>
                <a href={c.url} target="_blank" rel="noreferrer">
                  {c.name} <ArrowUpRight />
                </a>
                <small>
                  <a href={c.evidence} target="_blank" rel="noreferrer">
                    Discovery evidence
                  </a>{" "}
                  · {c.independentEvidence ? <a href={c.independentEvidence} target="_blank" rel="noreferrer">Second comparison source</a> : "Vendor claim; independent evidence needed"}
                </small>
              </span>
              {review && !space.rivals.some((r) => r.url === c.url) && (
                <button disabled={client.busy} onClick={() => review(c.url)}>
                  Save candidate
                </button>
              )}
              <button
                disabled={client.busy}
                aria-label={"Dismiss candidate " + c.name}
                onClick={() => control("dismiss", c.url)}
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}
      {dismissed.length > 0 && (
        <details>
          <summary>{dismissed.length} dismissed candidates</summary>
          {dismissed.map((c) => (
            <div className="item" key={c.url}>
              <span>{c.name}</span>
              <button
                onClick={() => control("restore", c.url)}
                disabled={client.busy}
              >
                Restore
              </button>
            </div>
          ))}
        </details>
      )}
      {client.error && <p role="alert">{client.error}</p>}
    </section>
  );
}
