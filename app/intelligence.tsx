"use client";
import { useEffect, useState, useRef, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Download,
  RefreshCw,
  Sparkles,
  Search,
} from "lucide-react";
import type { State, Passage, Correction } from "../intelligence/types";
import { isLead } from "../intelligence/critic";
import type { Space } from "./model";
import { channels, isFeedback } from "../research/types";
import "./intelligence.css";

export function Cite({ item }: { item: Passage }) {
  const s = item.source;
  return (
    <details className="citation">
      <summary>
        #{s.id} · {channels[s.channel]} · {s.title.slice(0, 85)}
      </summary>
      <blockquote>{item.quote}</blockquote>
      <small>
        {s.source} · Captured {new Date(s.seen).toLocaleDateString()}{" "}
        {s.published && " · Published " + s.published}
      </small>
      {s.url && (
        <a target="_blank" rel="noreferrer" href={s.url}>
          Open source <ArrowUpRight />
        </a>
      )}
    </details>
  );
}
const tabs = [
  "Priorities",
  "Source analysis",
  "Ask evidence",
  "Market comparison",
  "Critique",
];
export function useIntelligence(space: Space, total?: number) {
  const url = "/api/intelligence?space=" + encodeURIComponent(space.id);
  const [state, set] = useState<State>(),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const report = state?.report;
  const running = state?.status === "queued" || state?.status === "running";
  const ticket = useRef(0);
  async function refresh(body?: object) {
    const id = ++ticket.current;
    if (body) wait(true);
    try {
      const res = await fetch(
        url,
        body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : { cache: "no-store" },
      );
      const json = await res.json();
      if (id !== ticket.current) return;
      if (!res.ok) {
        warn(json.message);
        if (res.status === 403) set(undefined);
        return;
      }
      if (body) warn("");
      set(json);
    } catch {
      if (id === ticket.current)
        warn("Could not reach the intelligence service.");
    } finally {
      if (body) wait(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [total]);
  useEffect(() => {
    if (busy) return;
    const t = setInterval(
      () => {
        if (!document.hidden) void refresh();
      },
      running ? 1300 : 15000,
    );
    return () => clearInterval(t);
  }, [busy, running]);
  return { state, busy, error, report, running, url, refresh };
}
export default function Intelligence({
  space,
  total,
  research,
  opportunities,
}: {
  space: Space;
  total?: number;
  research: () => void;
  opportunities: () => void;
}) {
  const { state, busy, error, report, running, url, refresh } = useIntelligence(
    space,
    total,
  );
  const [selected, setSelected] = useState<number[]>([]);
  const [batchTheme, setBatchTheme] = useState("");
  const [tab, go] = useState(0),
    [question, edit] = useState(""),
    [filter, limit] = useState("All");
  function analyze() {
    if (
      report &&
      !confirm(
        "Refresh the brief? Decisions carry over for unchanged issues. Changes to evidence, goals or the model reset Q&A. Export first to keep a copy.",
      )
    )
      return;
    go(0);
    limit("All");
    void refresh({ op: "analyze" });
  }
  function correct(id: number, correction: Correction) {
    void refresh({ op: "correct", id, created: state?.created, correction });
  }
  const locked = busy || running || !!state?.stale;
  const audit = report?.audit;
  function ask(e: FormEvent) {
    e.preventDefault();
    void refresh({ op: "ask", question });
    edit("");
  }
  if (space.trial) return null;
  const negative =
    report?.findings.filter((f) => f.sentiment === "negative").length || 0;
  const unclassified =
    report?.findings.filter(
      (f) => isFeedback(f.source.channel) && f.theme === "Needs review",
    ).length || 0;
  const sources =
    report?.findings.filter(
      (f) =>
        filter === "All" ||
        (filter === "review-queue" && isFeedback(f.source.channel) && (!!f.suggestion || (!f.correction?.theme && (f.theme === "Needs review" || f.sentiment === "uncertain")))) ||
        (filter.startsWith("priority:")
          ? isFeedback(f.source.channel) &&
            (f.theme === filter.slice(9) ||
              f.secondaryThemes?.includes(filter.slice(9)))
          : f.theme === filter ||
            f.secondaryThemes?.includes(filter) ||
            f.sentiment === filter),
    ) || [];
  return (
    <div className="intel">
      <section className="intro">
        <div className="line">
          <div>
            <div className="eyebrow">LOCAL AI · MULTILINGUAL</div>
            <h3>
              {report
                ? "Evidence brief"
                : "Which issues deserve a closer look?"}
            </h3>
          </div>
          <small>
            {state
              ? state.online
                ? "● Analyst online"
                : "Worker offline"
              : "Connecting…"}
          </small>
        </div>
        <p>
          {report
            ? "Analyzed " +
              new Date(state!.created).toLocaleString() +
              " · " +
              report.passages +
              " passages · " +
              (report.elapsed / 1000).toFixed(1) +
              "s · " +
              report.duplicates +
              " duplicates skipped" +
              (report.skipped
                ? " · " + report.skipped + " records outside sample"
                : "")
            : "Group recurring themes, check sentiment in customer notes and ask questions with citations. Up to 250 records across sources are processed on this computer."}
        </p>
        {report?.profile && <p><small>Business context · {report.profile.industry} · {report.profile.provisional ? "Provisional, from public search results" : report.profile.ids.length ? "From captured business pages" : "Workspace setting"}{report.profile.ids.length ? " · " + report.profile.ids.map(id=>"#"+id).join(", ") : ""}</small></p>}
        {report?.learning?.some(l=>l.examples>0) && <p><small>{report.learning.map(l=>`${l.language} feedback learning · ${l.examples} reviewed examples · ${l.correct}/${l.accepted} accepted leave-one-out decisions · ${l.calibrated?"calibrated threshold":"conservative threshold"} ${l.threshold.toFixed(2)}`).join(" · ")}</small></p>}
        {state?.stale && (
          <p className="notice">
            Evidence, settings or the model changed. Refresh before using these
            findings.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {state?.status === "failed" && <p role="alert">{state.progress}</p>}
        <div className="actions">
          {total === 0 ? (
            <button className="cta" onClick={research}>
              Collect evidence <ArrowRight />
            </button>
          ) : (
            <button
              disabled={busy || running || !total}
              className="cta"
              onClick={analyze}
            >
              {report ? <RefreshCw /> : <Sparkles />}
              {running
                ? state?.progress || "Working…"
                : report
                  ? "Refresh analysis"
                  : "Analyze evidence"}
            </button>
          )}
          {report && (
            <a download href={url + "&export=1"}>
              <Download /> Export brief
            </a>
          )}
        </div>
      </section>
      {running && <p role="status">Updating your brief…</p>}
      {report && state && (
        <>
          <div className="metrics">
            <button
              onClick={() => {
                limit("All");
                go(1);
              }}
            >
              <small>Unique records</small>
              <strong>{report.findings.length}</strong>
            </button>
            <button
              onClick={() => {
                limit("negative");
                go(1);
              }}
            >
              <small>Negative notes</small>
              <strong>{negative}</strong>
            </button>
            <button
              onClick={() => {
                limit("Needs review");
                go(1);
              }}
            >
              <small>Unclassified</small>
              <strong>{unclassified}</strong>
            </button>
          </div>
          <div className="actions tabs">
            {tabs.map((label, i) => (
              <button
                key={label}
                aria-pressed={i === tab}
                onClick={() => {
                  limit("All");
                  go(i);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 0 && (
            <>
              <details className="method">
                <summary>How priorities are estimated</summary>
                <p>
                  Only unique customer notes count. Out of 100, volume
                  contributes up to 25, source labels 20, similarity to your
                  goal 25, negative feedback 20 and the presence of imported
                  notes 10. This score orders investigations. Source labels can
                  refer to the same customer. Test marks a candidate for review.
                  It does not launch an experiment.
                </p>
              </details>
              {!report.topics.length && (
                <section>
                  No ranked customer themes. Import feedback or classify notes
                  in Source analysis. Search leads and monitored pages appear
                  under Market comparison.
                </section>
              )}
              {report.topics.map((t) => (
                <section key={t.name}>
                  <div className="line">
                    <h3>{t.name}</h3>
                    <b className="score">{t.score}</b>
                  </div>
                  <small>
                    {t.ids.length} records · {t.negative} negative notes ·{" "}
                    {t.support}
                  </small>
                  <p>{t.action}</p>
                  <div className="line">
                    <button
                      onClick={() => {
                        limit("priority:" + t.name);
                        go(1);
                      }}
                    >
                      Review evidence <ArrowRight />
                    </button>
                    {state.decisions[t.name] === "Test" && (
                      <button className="cta" onClick={opportunities}>
                        View in Opportunities <ArrowRight />
                      </button>
                    )}
                    <select
                      aria-label={"Decision for " + t.name}
                      disabled={busy || running || state.stale}
                      value={state.decisions[t.name] || "Unreviewed"}
                      onChange={(e) =>
                        refresh({
                          op: "review",
                          name: t.name,
                          decision: e.target.value,
                          created: state.created,
                        })
                      }
                    >
                      {["Unreviewed", "Investigate", "Test", "Dismiss"].map(
                        (d) => (
                          <option key={d}>{d}</option>
                        ),
                      )}
                    </select>
                  </div>
                </section>
              ))}
            </>
          )}
          {tab === 1 && (
            <section>
              <div className="line">
                <h3>{sources.length} matching records</h3>
                <select
                  aria-label="Filter findings"
                  value={filter}
                  onChange={(e) => limit(e.target.value)}
                >
                  {report.topics.map((t) => (
                    <option key={t.name} value={"priority:" + t.name}>
                      Priority · {t.name}
                    </option>
                  ))}
                  <option value="review-queue">Needs human review</option>
                  {[
                    "All",
                    "negative",
                    "neutral",
                    "positive",
                    "uncertain",
                    "unrated",
                    "Needs review",
                    "mixed",
                    ...new Set(
                      report.findings
                        .flatMap((f) => [f.theme, ...(f.secondaryThemes ?? [])])
                        .filter((t) => t !== "Needs review"),
                    ),
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <p>
                Multiple issue labels may be assigned. Sentiment describes the
                selected passage and applies only to customer notes. Topic
                similarity refers to the original model suggestion. Corrections
                rerun analysis and clear previous Q&A. Export first to keep a
                copy.
              </p>
              <div className="actions">
                <input
                  aria-label="Batch theme"
                  placeholder="Theme for selected notes"
                  maxLength={70}
                  value={batchTheme}
                  onChange={(e) => setBatchTheme(e.target.value)}
                />
                <button
                  disabled={
                    locked ||
                    !selected.length ||
                    selected.length > 100 ||
                    !batchTheme.trim()
                  }
                  onClick={() => {
                    if (!state) return;
                    void refresh({
                      op: "correctBatch",
                      edits: selected.map((id) => ({
                        id,
                        created: state.created,
                        correction: {
                          ...report.findings.find((f) => f.source.id === id)
                            ?.correction,
                          theme: batchTheme.trim(),
                        },
                      })),
                    });
                    setSelected([]);
                  }}
                >
                  Apply to {selected.length} selected
                </button>
              </div>
              <datalist id="theme-options">
                {[
                  ...new Set(
                    report.findings.flatMap((f) => [
                      f.theme,
                      ...(f.secondaryThemes ?? []),
                    ]),
                  ),
                ].map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              {sources.map((f) => (
                <div className="finding" key={f.source.id}>
                  <label>
                    <input
                      type="checkbox"
                      disabled={
                        locked ||
                        !isFeedback(f.source.channel) ||
                        (!selected.includes(f.source.id) &&
                          selected.length >= 100)
                      }
                      checked={selected.includes(f.source.id)}
                      onChange={(e) =>
                        setSelected((ids) =>
                          e.target.checked
                            ? [...ids, f.source.id]
                            : ids.filter((id) => id !== f.source.id),
                        )
                      }
                    />{" "}
                    Select #{f.source.id}
                  </label>
                  <b>{f.theme}</b>{" "}
                  {f.secondaryThemes?.length
                    ? " · Also: " + f.secondaryThemes.join(", ")
                    : ""}{" "}
                  · {f.sentiment} ·{" "}
                  {f.correction?.theme || f.correction?.sentiment
                    ? "Reviewed"
                    : f.similarity.toFixed(2) + " similarity"}
                  {!!f.learnedFrom?.length && (
                    <small>
                      {" "}
                      · Learned from reviewed notes{" "}
                      {f.learnedFrom.map((id) => "#" + id).join(", ")}
                    </small>
                  )}
                  {f.source.rating && <small> · {f.source.rating}/5 source rating</small>}
                  {!!f.aspects?.length && <small> · {f.aspects.map(a => a.theme + " (" + a.sentiment + ")").join(" · ")}</small>}
                  {f.suggestion && <div className="review"><small>Possible correction: {f.suggestion.theme} · similarity {f.suggestion.similarity.toFixed(2)} · reviewed notes {f.suggestion.examples.map(id=>"#"+id).join(", ")}</small><button disabled={locked} onClick={()=>correct(f.source.id,{...f.correction,theme:f.suggestion!.theme})}>Confirm suggested theme</button><button disabled={locked} onClick={()=>correct(f.source.id,{...f.correction,rejectedThemes:[...new Set([...(f.correction?.rejectedThemes??[]),f.suggestion!.theme])].slice(-20)})}>Reject suggestion</button></div>}
                  {isLead(f.source)
                    ? " · Search lead"
                    : !isFeedback(f.source.channel)
                      ? " · Monitored page"
                      : ""}
                  <p>
                    {f.quote.slice(0, 170)}
                    {f.quote.length > 170 ? "…" : ""}
                  </p>
                  <Cite item={f} />
                  <details className="review">
                    <summary>Review record #{f.source.id}</summary>
                    {isFeedback(f.source.channel) && (
                      <form
                        key={state.created}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const data = new FormData(e.currentTarget);
                          const theme = String(data.get("theme")).trim();
                          const sentiment = String(data.get("sentiment"));
                          correct(f.source.id, {
                            include: f.correction?.include,
                            rejectedThemes: f.correction?.rejectedThemes,
                            theme: theme || undefined,
                            sentiment: sentiment || undefined,
                          });
                        }}
                      >
                        <label>
                          Theme
                          <input
                            name="theme"
                            placeholder={f.theme}
                            defaultValue={f.correction?.theme}
                            list="theme-options"
                            maxLength={70}
                          />
                        </label>
                        <label>
                          Sentiment
                          <select
                            name="sentiment"
                            defaultValue={f.correction?.sentiment ?? ""}
                          >
                            <option value="">Automatic</option>
                            {[
                              "negative",
                              "positive",
                              "mixed",
                              "neutral",
                              "uncertain",
                            ].map((t) => (
                              <option key={t}>{t}</option>
                            ))}
                          </select>
                        </label>
                        <button disabled={locked}>Save correction</button>
                      </form>
                    )}
                    <div className="actions">
                      <button
                        disabled={locked}
                        onClick={() =>
                          correct(f.source.id, {
                            ...f.correction,
                            excluded: true,
                          })
                        }
                      >
                        Exclude from analysis
                      </button>
                      {Object.values(f.correction ?? {}).some(Boolean) && (
                        <button
                          disabled={locked}
                          onClick={() => correct(f.source.id, {})}
                        >
                          Reset to automatic
                        </button>
                      )}
                    </div>
                  </details>
                </div>
              ))}
            </section>
          )}
          {tab === 4 && (
            <section>
              <h3>Evidence quality</h3>
              {!audit ? (
                <p>Refresh analysis to run the quality checks.</p>
              ) : (
                <>
                  <p>
                    {
                      report.findings.filter((f) =>
                        isFeedback(f.source.channel),
                      ).length
                    }{" "}
                    customer notes · {audit.leads} search leads ·{" "}
                    {report.comparisons.length} monitored pages
                  </p>
                  <p>
                    {audit.trimmed} lines of page clutter removed ·{" "}
                    {audit.removed.length} records set aside
                  </p>
                  {audit.notes.length ? (
                    <ul>
                      {audit.notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>
                      No automatic warnings. Check the original sources before
                      acting.
                    </p>
                  )}
                  <button
                    onClick={() => {
                      limit(unclassified ? "Needs review" : "All");
                      go(1);
                    }}
                  >
                    Review {unclassified ? "unclassified records" : "sources"}{" "}
                    <ArrowRight />
                  </button>
                  {audit.removed.length > 0 && <h3>Records set aside</h3>}
                  {audit.duplicateCandidates?.map((pair) => (
                    <p key={pair.first + "-" + pair.second}>
                      Possible paraphrase: #{pair.first} and #{pair.second} ·{" "}
                      {pair.similarity} similarity. Review both before excluding
                      either.
                    </p>
                  ))}
                  {audit.removed.map((r) => (
                    <div key={r.source.id} className="finding">
                      <b>{r.reason}</b>
                      {r.kept !== undefined && " · Kept #" + r.kept}
                      <Cite item={{ source: r.source, quote: r.sample }} />
                      {r.reason === "Excluded by reviewer" && (
                        <button
                          disabled={locked}
                          onClick={() => correct(r.source.id, r.restore ?? {})}
                        >
                          Restore record
                        </button>
                      )}
                      {r.reason === "No usable text" && r.canInclude && (
                        <button
                          disabled={locked}
                          onClick={() =>
                            correct(r.source.id, { include: true })
                          }
                        >
                          Include original text
                        </button>
                      )}
                    </div>
                  ))}
                </>
              )}
            </section>
          )}
          {tab === 3 && (
            <>
              <section>
                <h3>Monitored pages</h3>
                <p>
                  Latest snapshots in this brief. Check currency, billing period
                  and usage limits before comparing offers.
                </p>
                {!report.comparisons.length && (
                  <button onClick={research}>
                    Monitor a page <ArrowRight />
                  </button>
                )}
                {report.comparisons.map((c) => (
                  <div className="finding" key={c.source.id}>
                    <h3>{new URL(c.source.url).hostname}</h3>
                    <p>
                      {c.plans?.map((p,i) => <span key={i}>{p.plan} · {p.currency} {p.amount} · {p.billing}{p.limits.length ? " · " + p.limits.join("; ") : ""}<br/></span>)}
                      {c.offers?.map((o,i)=><span key={"offer"+i}>{o.name} · {o.currency} {o.amount}{o.highAmount?"–"+o.highAmount:""}{o.availability?" · "+o.availability:""}<br/></span>)}
                      {c.fees?.map((f,i)=><span key={"fee"+i}>{f.plan} · {f.kind} · {f.percent}%{f.condition?" · "+f.condition:""}<br/></span>)}
                      {!c.plans?.length&&!c.offers?.length&&!c.fees?.length&&"No verified plan, product price or named fee rate extracted from this page."}
                    </p>
                    {c.change && (
                      <details className="citation">
                        <summary>Changes since last snapshot</summary>
                        <blockquote>{c.change}</blockquote>
                      </details>
                    )}
                    <Cite item={{ source: c.source, quote: c.summary }} />
                  </div>
                ))}
              </section>
              <section>
                <h3>Market and advertising leads</h3>
                <p>
                  Search excerpts need verification. They do not establish ad
                  performance or market share.
                </p>
                {report.findings
                  .filter((f) => isLead(f.source))
                  .map((f) => (
                    <Cite key={f.source.id} item={f} />
                  ))}
                <button onClick={research}>
                  Research another source <ArrowRight />
                </button>
              </section>
            </>
          )}
          {tab === 2 && (
            <section>
              <h3>Ask about your sources</h3>
              <form onSubmit={ask}>
                <label>
                  Question
                  <input
                    placeholder="What did customers say about delivery?"
                    required
                    minLength={3}
                    maxLength={240}
                    value={question}
                    onChange={(e) => edit(e.target.value)}
                  />
                </label>
                <button
                  disabled={busy || running || state.stale}
                  className="cta"
                >
                  <Search /> Ask
                </button>
              </form>
              <small>
                Only customer notes and monitored pages can supply excerpts.
                Compare the original sources. The latest ten questions are saved
                with this brief.
              </small>
              {state.answers.map((a, i) => (
                <div className="finding" key={i}>
                  <h3>{a.question}</h3>
                  <p>
                    {a.answer
                      ? a.synthesis ? a.answer.split("\n").map((line,i)=><span key={i}>{line}<br/></span>) : "“" + a.answer + "” · #" + a.citation
                      : a.reason ||
                        "No supported answer found. Try a narrower question."}
                  </p>
                  {a.conflicts?.map((c, i) => (
                    <p key={i}>
                      “{c.answer}” · #{c.citation}
                    </p>
                  ))}
                  <small>
                    {a.answer
                      ? "Source and related passages"
                      : "Nearest passages"}
                  </small>
                  {[...a.hits]
                    .sort(
                      (x, y) =>
                        Number(y.source.id === a.citation) -
                        Number(x.source.id === a.citation),
                    )
                    .map((h) => (
                      <Cite key={h.source.id} item={h} />
                    ))}
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
