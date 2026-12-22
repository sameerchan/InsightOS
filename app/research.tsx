"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Download,
  RefreshCw,
  Trash2,
  Search,
  Globe,
  Upload,
  Pause,
  ArrowRight,
} from "lucide-react";
import {
  channels,
  automatedChannels,
  isFeedback,
  type Channel,
  type Feed,
} from "../research/types";
import type { Space } from "./model";
import "./research.css";

const stamp = (n: number) => new Date(n).toLocaleString();
function displayTarget(j: { channel: Channel; target: string }) {
  try {
    if (j.channel === "app_lookup")
      return JSON.parse(j.target).name + " · US App Store";
    if (j.channel === "apple_reviews") return "App Store ID " + j.target;
    if (j.channel === "public_reviews") return JSON.parse(j.target).url;
  } catch {}
  return j.target;
}
export function useResearch(space?: Space) {
  const key = space && !space.trial ? space.id : "";
  const url = "/api/research?space=" + encodeURIComponent(key);
  const [result, set] = useState<{ key: string; feed: Feed }>();
  const [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const feed = result?.key === key ? result.feed : undefined;
  const version = useRef(0);
  async function send(input?: object) {
    const ticket = ++version.current;
    if (input) {
      wait(true);
      warn("");
    }
    try {
      const response = await fetch(
        url,
        input
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(input),
            }
          : { cache: "no-store" },
      );
      const payload = await response.json();
      if (!response.ok) throw Error(payload.message || "Check your session.");
      if (ticket === version.current) {
        set({ key, feed: payload });
        if (input) warn("");
      }
      return true;
    } catch (e) {
      if (ticket === version.current)
        warn(e instanceof Error ? e.message : "Could not load research.");
      return false;
    } finally {
      if (input) wait(false);
    }
  }
  useEffect(() => {
    if (!key) return;
    warn("");
    void send();
    return () => {
      version.current++;
    };
  }, [key]);
  const active = feed?.jobs.some((j) =>
    ["queued", "running"].includes(j.status),
  );
  useEffect(() => {
    if (!key || busy) return;
    const timer = setInterval(
      () => {
        if (!document.hidden) void send();
      },
      active ? 2500 : 15000,
    );
    return () => clearInterval(timer);
  }, [key, active, busy]);
  return { feed, error, busy, send, url };
}
type Client = ReturnType<typeof useResearch>;
export function Research({
  client,
  space,
  review,
  feedback = false,
}: {
  client: Client;
  space: Space;
  review: (url: string) => void;
  feedback?: boolean;
}) {
  const { feed, error, busy, send, url } = client;
  const [channel, choose] = useState<Channel>(
    feedback ? "upload" : space.url ? "site" : "discover",
  );
  const [target, setTarget] = useState(
    space.url || space.name + " " + space.industry,
  );
  const [excerpt, setExcerpt] = useState("");
  const [days, schedule] = useState(0),
    [tab, show] = useState("Evidence"),
    [filter, limit] = useState(""),
    [term, search] = useState(""),
    [problem, setProblem] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const direct = ["site", "features", "pricing"].includes(channel);
  const jobs =
    feed?.jobs.filter((j) => !feedback || isFeedback(j.channel)) || [];
  const items =
    feed?.items.filter(
      (r) =>
        (!feedback || isFeedback(r.channel)) &&
        (!filter || String(r.job) === filter) &&
        [r.title, r.source, r.body, r.url]
          .join(" ")
          .toLowerCase()
          .includes(term.toLowerCase()),
    ) || [];
  function select(c: Channel) {
    choose(c);
    setExcerpt("");
    setProblem("");
    setTarget(
      ["site", "pricing", "features"].includes(c)
        ? space.url
        : c === "discover"
          ? space.name + " " + space.industry
          : space.name,
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setProblem("");
    let ok = false;
    if (channel === "upload") {
      const f = file.current?.files?.[0];
      if (!f || f.size > 512000) {
        setProblem("Select a file up to 500 KB.");
        return;
      }
      ok = await send({ op: "import", name: f.name, body: await f.text() });
      if (ok && file.current) file.current.value = "";
    } else if (direct && excerpt.trim()) {
      ok = await send({ op: "snapshot", target, channel, body: excerpt });
      if (ok) setExcerpt("");
    } else ok = await send({ op: "add", target, days, channel });
    if (ok) {
      show(channel === "upload" ? "Evidence" : "Sources");
      limit("");
      search("");
    }
  }
  return (
    <div className="research">
      <section className="capture">
        <div className="line">
          <h3>{feedback ? "Import customer feedback" : "Collect evidence"}</h3>
          <small className="indicator">
            {feed?.online
              ? "● Worker online"
              : feed
                ? "Worker offline · checks queued"
                : "Connecting…"}
          </small>
        </div>
        <form onSubmit={submit}>
          {!feedback && (
            <div className="methods">
              {(
                [
                  ["site", "Monitor a page", Globe],
                  ["discover", "Agent Reach", Search],
                  ["upload", "Import file", Upload],
                ] as const
              ).map(([k, title, Icon]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={
                    k === "site"
                      ? direct
                      : k === "upload"
                        ? channel === k
                        : !direct && channel !== "upload"
                  }
                  onClick={() => select(k)}
                >
                  <Icon />
                  {title}
                </button>
              ))}
            </div>
          )}
          {channel === "upload" ? (
            <>
              <p>
                Upload CSV with a text column and optional title, source, date
                and url. TXT and Markdown use one note per paragraph. Up to 500
                KB.
              </p>
              <label>
                Feedback file
                <input type="file" ref={file} accept=".csv,.txt,.md" required />
              </label>
            </>
          ) : (
            <>
              <div className="inputs">
                <label>
                  Source type
                  <select
                    value={channel}
                    onChange={(e) => select(e.target.value as Channel)}
                  >
                    {Object.entries(channels)
                      .filter(
                        ([k]) =>
                          k !== "upload" &&
                          !automatedChannels.includes(k as Channel) &&
                          ["site", "pricing", "features"].includes(k) ===
                            direct,
                      )
                      .map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {direct ? "Public page URL" : "Search query"}
                  <input
                    list="targets"
                    type={direct ? "url" : "text"}
                    value={target}
                    required
                    maxLength={direct ? 500 : 180}
                    placeholder={
                      direct
                        ? "https://example.org/pricing"
                        : "Business name or topic"
                    }
                    onChange={(e) => setTarget(e.target.value)}
                  />
                </label>
                <datalist id="targets">
                  {[space, ...space.rivals].map((r, i) => (
                    <option key={i} value={direct ? r.url : r.name}>
                      {r.name}
                    </option>
                  ))}
                </datalist>
                <label>
                  Repeat
                  <select
                    value={days}
                    onChange={(e) => schedule(+e.target.value)}
                  >
                    <option value="0">Once</option>
                    <option value="1">Daily</option>
                    <option value="7">Weekly</option>
                  </select>
                </label>
              </div>
              {direct && (
                <details>
                  <summary>
                    Import a public page excerpt if collection fails
                  </summary>
                  <label>
                    Public page text
                    <textarea
                      value={excerpt}
                      onChange={(e) => setExcerpt(e.target.value)}
                      maxLength={24000}
                      placeholder="Paste relevant publicly visible content from the URL above."
                    />
                  </label>
                  <small>
                    Saved with manual provenance. Verify the page and date.
                  </small>
                </details>
              )}
              <small>
                {direct
                  ? "Enter the exact page to compare its HTML text over time. Prices loaded with JavaScript may be missing."
                  : "Sends this query to Agent Reach web search. Results are public search excerpts. Verify the original source."}{" "}
                {days > 0 && "Checks run while the worker is running."}
              </small>
            </>
          )}
          <button className="cta" disabled={busy}>
            {busy
              ? "Saving…"
              : channel === "upload"
                ? "Import notes"
                : direct
                  ? excerpt.trim()
                    ? "Save excerpt"
                    : "Check page"
                  : "Run search"}
            <ArrowRight />
          </button>
        </form>
        {(error || problem) && <p role="alert">{problem || error}</p>}
      </section>
      <section>
        <div className="line">
          <div className="methods">
            {["Evidence", "Sources"].map((t, i) => (
              <button key={t} aria-pressed={t === tab} onClick={() => show(t)}>
                {t} ·{" "}
                {i
                  ? jobs.length
                  : feedback
                    ? feed?.feedback || 0
                    : feed?.total || 0}
              </button>
            ))}
          </div>
          {!feedback && !!feed?.total && (
            <a href={url + "&export=1"} download>
              <Download /> Export JSON
            </a>
          )}
        </div>
        {tab === "Sources" ? (
          <>
            {!jobs.length && <p>No sources yet.</p>}
            {jobs.map((j) => (
              <div className="entry" key={j.id}>
                <div className="line">
                  <strong>{channels[j.channel]}</strong>
                  <small className={j.status === "failed" ? "bad" : ""}>
                    {j.status} ·{" "}
                    {j.interval
                      ? j.interval === 86400000
                        ? "daily"
                        : "weekly"
                      : "once"}
                  </small>
                </div>
                <p>{displayTarget(j)}</p>
                <small>
                  {j.message} {j.checked ? " · " + stamp(j.checked) : ""}
                  {j.due ? " · Next " + stamp(j.due) : ""}
                </small>
                <div className="actions">
                  <button
                    onClick={() => {
                      limit(String(j.id));
                      show("Evidence");
                      search("");
                    }}
                  >
                    View history
                  </button>
                  {j.channel !== "upload" && (
                    <button
                      disabled={
                        busy || ["queued", "running"].includes(j.status)
                      }
                      onClick={() => send({ op: "run", id: j.id })}
                    >
                      <RefreshCw />
                      Run again
                    </button>
                  )}
                  {!!j.interval && (
                    <button
                      disabled={busy || j.status === "running"}
                      onClick={() => send({ op: "pause", id: j.id })}
                    >
                      <Pause />
                      Stop repeating
                    </button>
                  )}
                  <button
                    disabled={busy}
                    aria-label={"Delete " + j.target}
                    onClick={async () => {
                      if (
                        confirm(
                          "Delete this source and its evidence history?",
                        ) &&
                        (await send({ op: "remove", id: j.id }))
                      )
                        limit("");
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            ))}
          </>
        ) : (
          <>
            <div className="inputs filters">
              <input
                aria-label="Search evidence"
                placeholder="Search recent evidence"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
              <select
                aria-label="Filter source"
                value={filter}
                onChange={(e) => limit(e.target.value)}
              >
                <option value="">All sources</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {channels[j.channel]} · {displayTarget(j)}
                  </option>
                ))}
              </select>
            </div>
            {(feed?.total || 0) > 150 && (
              <small>
                Filtering the newest 150 workspace records. Use the research
                export for full history.
              </small>
            )}
            {!items.length && (
              <p>
                {feed?.total
                  ? "No matching evidence in this view."
                  : "Collected evidence will appear here. Check Sources for progress."}
              </p>
            )}
            {items.map((r) => (
              <div className="entry" key={r.id}>
                <div className="line">
                  <small>
                    {channels[r.channel]} · {r.source}
                  </small>
                  <small>Captured {stamp(r.seen)}</small>
                </div>
                <h3>{r.title}</h3>
                {r.url && (
                  <a href={r.url} rel="noreferrer" target="_blank">
                    {new URL(r.url).hostname} <ArrowUpRight />
                  </a>
                )}
                {r.delta && (
                  <details open>
                    <summary>Changes since last snapshot</summary>
                    <pre>{r.delta}</pre>
                  </details>
                )}
                <details>
                  <summary>
                    {r.body.slice(0, 145)}
                    {r.body.length > 145 ? "…" : ""}
                  </summary>
                  <pre>{r.body}</pre>
                  {r.body.length === 1800 && (
                    <small>
                      Preview limited to 1,800 characters. Export JSON from
                      Research for the stored text.
                    </small>
                  )}
                </details>
                <small>
                  Last seen {stamp(r.last)}{" "}
                  {r.published && " · Source date " + r.published}
                </small>
                {r.channel === "discover" && r.url && (
                  <button onClick={() => review(r.url)}>
                    Review as competitor <ArrowRight />
                  </button>
                )}
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
