"use client";
import { useState, useEffect, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  ArrowRight,
  Plus,
  Moon,
  Sun,
  Menu,
  X,
  LayoutGrid,
  Radar,
  MessagesSquare,
  Layers,
  FileText,
  Settings,
  LogOut,
  ChevronsUpDown,
  Download,
  Trash2,
  Pencil,
  Check,
  ChevronRight,
  Building2,
  FlaskConical,
} from "lucide-react";
import {
  trial,
  ideas,
  phases,
  stage,
  metTarget,
  type Session,
  type Rival,
} from "./model";
import { ExperimentForm, Opportunities, type Editor } from "./opportunities";
import { authenticate, logout, change } from "./actions";
import { Research, useResearch } from "./research";
import Intelligence from "./intelligence";
import { Autopilot } from "./autopilot";
import { Executive, downloadMarkdown } from "./executive";
import { Sparkles } from "lucide-react";
import { Telescope } from "lucide-react";

const pages = [
  "Overview",
  "Competitors",
  "Customer voice",
  "Opportunities",
  "Reports",
  "Settings",
  "Research",
  "Intelligence",
];
const icons = [
  LayoutGrid,
  Radar,
  MessagesSquare,
  Layers,
  FileText,
  Settings,
  Telescope,
  Sparkles,
];
function Brand() {
  return (
    <b className="brand">
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden>
        {Array.from({ length: 12 }, (_, i) => (
          <path
            d="M16 1v9"
            stroke="currentColor"
            strokeWidth="3.4"
            transform={"rotate(" + i * 30 + " 16 16)"}
            key={i}
          />
        ))}
      </svg>
      InsightOS
    </b>
  );
}
function Chart() {
  return (
    <section className="chart">
      <div className="line">
        <h3>Checkout conversion</h3>
        <small>Last 7 days</small>
      </div>
      <strong>42%</strong> <span className="good">↗ 6 pp</span>
      <svg
        viewBox="0 0 600 170"
        role="img"
        aria-label="Conversion rose from 36% on Monday to 42% on Sunday"
      >
        <defs>
          <linearGradient id="fill" x2="0" y2="1">
            <stop stopColor="#ff7149" stopOpacity=".28" />
            <stop offset="1" stopColor="#ff7149" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[30, 85, 140].map((y) => (
          <path
            d={"M10 " + y + "h580"}
            key={y}
            stroke="currentColor"
            opacity=".13"
            strokeDasharray="5 4"
          />
        ))}
        <path
          d="M10 120L107 86L204 100L300 60L396 74L493 45L590 30V155H10Z"
          fill="url(#fill)"
        />
        <polyline
          points="10,120 107,86 204,100 300,60 396,74 493,45 590,30"
          fill="none"
          stroke="#f8663d"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        {[120, 86, 100, 60, 74, 45, 30].map((y, i) => (
          <circle key={i} cx={10 + (i * 580) / 6} cy={y} r="5" fill="#ff7649" />
        ))}
      </svg>
      <div className="line">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <small key={d}>{d}</small>
        ))}
      </div>
    </section>
  );
}
function Field({
  name,
  label,
  value = "",
  required = true,
  type = "text",
  hint = "",
}: {
  name: string;
  label: string;
  value?: string;
  required?: boolean;
  type?: string;
  hint?: string;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        required={required}
        type={type}
        defaultValue={value}
        placeholder={hint}
        minLength={type === "password" ? 10 : 1}
        maxLength={
          type === "password"
            ? 128
            : type === "url"
              ? 500
              : name === "notes"
                ? 500
                : 100
        }
      />
    </label>
  );
}
export default function Workspace({
  initial,
  google,
  failed,
  signup,
  searchMode,
}: {
  initial: Session | null;
  google: boolean;
  failed: boolean;
  signup: "local" | "invite" | "google";
  searchMode: "reach" | "exa" | "off";
}) {
  const [data, set] = useState(initial),
    [page, go] = useState(0),
    [panel, open] = useState(failed ? "Sign in" : ""),
    [error, warn] = useState(
      failed ? "Google sign-in failed. Try your original sign-in method." : "",
    ),
    [busy, wait] = useState(false);
  const [dark, theme] = useState(false),
    [drawer, toggle] = useState(false),
    [idx, select] = useState(-1);
  useEffect(() => {
    theme(localStorage.getItem("insight-theme") === "dark");
  }, []);
  const space =
    data?.spaces.find((w) => w.id === data.active) ?? data?.spaces[0];
  const client = useResearch(space);
  const [lead, setLead] = useState<Rival>();
  const [editor, setEditor] = useState<Editor>();
  function editExperiment(value: Editor) {
    setEditor(value);
    modal(
      value.op === "plan"
        ? "Plan experiment"
        : value.op === "edit"
          ? "Edit plan"
          : value.test.started
            ? "Record outcome"
            : "Cancel plan",
    );
  }
  const demo = space?.trial,
    rival =
      space?.rivals[idx] || (panel === "Add competitor" ? lead : undefined);
  function review(url: string) {
    const u = new URL(url);
    modal("Add competitor");
    setLead({
      name: u.hostname.replace(/^www\./, ""),
      url: u.origin,
      notes: "Candidate from " + url.slice(0, 450),
    });
  }
  function route(p: number) {
    go(p);
    toggle(false);
    window.scrollTo(0, 0);
  }
  function modal(p: string, i = -1) {
    setLead(undefined);
    warn("");
    select(i);
    open(p);
    toggle(false);
  }
  async function run(job: () => Promise<void>) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await job();
    } catch {
      warn("Could not save. Check your connection and retry.");
    } finally {
      wait(false);
    }
  }
  async function update(
    action: string,
    input: unknown = null,
    id = space?.id || "",
  ) {
    await run(async () => {
      const res = await change(action, id, input);
      if(action==="delete_account"&&!res.error){location.assign("/");return;}
      if (res.error || !res.data) {
        warn(res.error || "Reload and sign in again.");
        return;
      }
      set(res.data);
      modal("");
      if (["demo", "create", "switch", "auto_create", "delete_workspace"].includes(action))
        route(0);
    });
  }
  const auth = panel === "Sign in" || panel === "Create account";
  const autoCreate = panel === "Research a business";
  const business = panel === "New workspace" || panel === "Edit workspace";
  const edit = panel === "Edit workspace" ? space : null;
  const manage = panel === "Add competitor" || panel === "Edit competitor";
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      values = Object.fromEntries(form.entries());
    if (auth)
      return run(async () => {
        const msg = await authenticate(
          panel === "Sign in" ? "login" : "register",
          form,
        );
        if (msg) warn(msg);
        else location.assign("/");
      });
    if (autoCreate) return update("auto_create", values);
    if (business) return update(edit ? "edit" : "create", values);
    if (manage && space) {
      const next = space.rivals.slice();
      next[idx < 0 ? next.length : idx] = values as unknown as Rival;
      return update("rivals", next);
    }
    if (panel === "Profile") return update("name", values.name);
    if(panel==="Delete workspace")return update("delete_workspace",values.confirm);
    if(panel==="Delete account")return update("delete_account",values.confirm);
  }
  function download() {
    if (!space) return;
    const lines = [
      "# " + space.name,
      space.trial ? "Synthetic demo data" : "Workspace summary",
      space.goal,
      "Metric · " + space.metric,
      "## Competitors",
      ...space.rivals.map((r) => "- " + r.name + " " + r.url + " — " + r.notes),
    ];
    if (space.trial)
      lines.push(
        "## Opportunities",
        ...ideas.map(
          (a, i) =>
            "### " +
            a.title +
            " · " +
            space.stages[i] +
            "\n" +
            a.reason +
            "\n" +
            a.proof +
            "\n" +
            a.test,
        ),
      );
    if (space.experiments?.length) {
      lines.push("## Experiments and decisions");
      for (const t of space.experiments) {
        const actual = t.outcome?.result;
        lines.push(
          "### " + t.theme + " · " + stage(t),
          t.hypothesis,
          "Evidence brief · " +
            new Date(t.brief).toISOString() +
            " · " +
            t.notes +
            " notes · " +
            t.negative +
            " negative",
          "Owner · " + t.owner + " · Review " + t.review,
          t.metric + " · Baseline " + t.baseline + " · Target " + t.target,
        );
        if (t.started)
          lines.push("Started " + new Date(t.started).toISOString());
        if (t.outcome)
          lines.push(
            actual === undefined
              ? "No result recorded"
              : "Observed " +
                  actual +
                  " · " +
                  (metTarget(t, actual) ? "Target met" : "Target missed"),
            new Date(t.outcome.date).toISOString() +
              " · " +
              t.outcome.decision +
              " · " +
              t.outcome.reason,
          );
      }
    }
    downloadMarkdown("InsightOS.md", lines);
  }
  const mode = (
    <button
      className="icon"
      aria-label="Toggle theme"
      onClick={() => {
        theme(!dark);
        localStorage.setItem("insight-theme", dark ? "light" : "dark");
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  const exit = (
    <button
      onClick={() =>
        run(async () => {
          await logout();
          location.assign("/");
        })
      }
    >
      <LogOut /> Sign out
    </button>
  );
  const autoAdd = (
    <button className="cta" onClick={() => modal("Research a business")}>
      <Sparkles /> Research a business
    </button>
  );
  const add = (
    <button className="cta" onClick={() => modal("New workspace")}>
      <Plus />
      New workspace
    </button>
  );
  const cards = (
    <section>
      <div className="line">
        <h3>Opportunities</h3>
        <small>Sample priority / 100</small>
      </div>
      {ideas.map((a, i) => (
        <button
          className="item"
          key={a.title}
          onClick={() =>
            data ? modal("Experiment brief", i) : modal("Create account")
          }
        >
          <b className="score">{a.score}</b>
          <span>
            {a.title}
            <small>
              {a.theme} · {space?.stages[i] || "Review"}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </section>
  );
  const rivals = space && (
    <section>
      <div className="line">
        <h3>
          {client.feed?.automation ? "Saved competitors" : "Competitors"} ·{" "}
          {space.rivals.length}
        </h3>
        <button onClick={() => modal("Add competitor")}>
          <Plus /> Add
        </button>
      </div>
      {!space.rivals.length && (
        <p>
          {client.feed?.automation
            ? "Save a discovered candidate or add a competitor website to your manual watchlist."
            : "Add a competitor’s website and your observations to start a watchlist."}
        </p>
      )}
      {space.rivals.map((r, i) => (
        <div className="item" key={i}>
          <b className="avatar">{r.name[0]}</b>
          <span>
            {r.name}{" "}
            {r.url && (
              <a
                href={r.url}
                target="_blank"
                rel="noreferrer"
                aria-label={"Visit " + r.name}
              >
                <ArrowUpRight />
              </a>
            )}
            <small>{r.notes}</small>
          </span>
          <button
            aria-label={"Edit " + r.name}
            onClick={() => modal("Edit competitor", i)}
          >
            <Pencil />
          </button>
        </div>
      ))}
    </section>
  );

  return (
    <div className={dark ? "app dark" : "app"}>
      {!space ? (
        <div className="landing">
          <header>
            <Brand />
            {mode}
            {data ? (
              <>{exit}<button onClick={()=>modal("Delete account")}>Delete account</button></>
            ) : (
              <button onClick={() => modal("Sign in")}>
                Sign in <ArrowUpRight />
              </button>
            )}
          </header>
          <main>
            <div>
              <div className="eyebrow">MARKET INTELLIGENCE</div>
              <h1>
                {data ? (
                  "What are you working on?"
                ) : (
                  <>
                    What should you
                    <br />
                    <em>test next?</em>
                  </>
                )}
              </h1>
              <p>
                {data
                  ? "Set a goal for your first business or explore a sample workspace with fictional retail data."
                  : "Bring customer feedback and competitor moves into one place. Pick an experiment, then track what happened."}
              </p>
              <div className="actions">
                {data ? (
                  <>
                    {autoAdd}
                    {add}
                    <button onClick={() => update("demo")}>
                      Use sample data
                    </button>
                  </>
                ) : (
                  <>
                    {signup==="google" ? <a className="cta" href="/api/google">Create account with Google <ArrowRight /></a> : <button
                      className="cta"
                      onClick={() => modal("Create account")}
                    >
                      Create account <ArrowRight />
                    </button>}
                    <button onClick={() => modal("Sign in")}>Sign in</button>
                  </>
                )}
              </div>
            </div>
            <div className="preview">
              <div className="line">
                <b>Field Supply</b>
                <small>SAMPLE · RETAIL</small>
              </div>
              <Chart />
              <div className="item">
                <b className="score">92</b>
                <span>
                  {ideas[0].title}
                  <small>Pricing · Suggested experiment</small>
                </span>
              </div>
            </div>
          </main>
        </div>
      ) : (
        <div className="shell">
          {drawer && (
            <button
              aria-label="Close menu"
              className="shade"
              onClick={() => toggle(false)}
            />
          )}
          <aside className={drawer ? "expanded" : ""}>
            <Brand />
            <button className="switch" onClick={() => modal("Workspaces")}>
              <Building2 />
              <span>{space.name}</span>
              <ChevronsUpDown />
            </button>
            <nav>
              {[0, 6, 7, 1, 2, 3, 4, 5].map((i) => {
                const p = pages[i];
                const Icon = icons[i];
                return (
                  <button
                    className={page === i ? "current" : ""}
                    key={p}
                    onClick={() => route(i)}
                  >
                    <Icon />
                    {p}
                  </button>
                );
              })}
            </nav>
            <button className="user" onClick={() => route(5)}>
              <b className="avatar">{data?.user.name[0]}</b>
              <span>
                {data?.user.name}
                <small>My profile</small>
              </span>
            </button>
            {exit}
          </aside>
          <div className="content">
            <header>
              <button
                className="menu"
                aria-label="Menu"
                onClick={() => toggle(true)}
              >
                <Menu />
              </button>
              <button className="crumb" onClick={() => modal("Workspaces")}>
                {space.name} <ChevronsUpDown />
              </button>
              {demo && <small className="badge">Sample data</small>}
              {mode}
            </header>
            <motion.main
              key={space.id + page}
              initial={{ opacity: 0.6, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="eyebrow">{space.industry}</div>
              <h1>{pages[page]}</h1>
              <p>
                {space.goal} · {space.metric}
              </p>
              {page === 0 && (
                <>
                  <div className="metrics">
                    {[
                      client.feed?.automation
                        ? "Competitor candidates"
                        : "Competitors",
                      "Customer notes",
                      "Active tests",
                    ].map((label, i) => (
                      <button key={label} onClick={() => route(i + 1)}>
                        <small>
                          {label} <ArrowUpRight />
                        </small>
                        <strong>
                          {
                            [
                              client.feed?.automation
                                ? client.feed.automation.candidates.filter(
                                    (c) => c.status === "candidate",
                                  ).length
                                : space.rivals.length,
                              demo ? 39 : client.feed?.feedback || 0,
                              demo
                                ? space.stages.filter((s) => s === "Testing")
                                    .length
                                : (space.experiments?.filter(
                                    (t) => t.started && !t.outcome,
                                  ).length ?? 0),
                            ][i]
                          }
                        </strong>
                      </button>
                    ))}
                  </div>
                  {!demo && (
                    <>
                      <Autopilot
                        space={space}
                        client={client}
                        route={route}
                        review={review}
                      />
                      <Executive
                        space={space}
                        feed={client.feed}
                        route={route}
                      />
                    </>
                  )}
                  <div className="cols">
                    <div>
                      {demo ? (
                        <Chart />
                      ) : (
                        !client.feed?.total && (
                          <section>
                            <h3>Waiting for evidence</h3>
                            <p>
                              {client.feed?.jobs.length || 0} research sources ·
                              Track pricing, find competitors or import customer
                              notes.
                            </p>
                            <button className="cta" onClick={() => route(6)}>
                              Open research <ArrowRight />
                            </button>
                          </section>
                        )
                      )}
                      {rivals}
                    </div>
                    {demo ? (
                      cards
                    ) : (
                      <section>
                        <h3>Recent evidence</h3>
                        {client.feed?.items.slice(0, 4).map((r) => (
                          <button
                            className="item"
                            key={r.id}
                            onClick={() => route(6)}
                          >
                            <span>
                              {r.title}
                              <small>{r.source}</small>
                            </span>
                            <ChevronRight />
                          </button>
                        ))}
                        {!client.feed?.total && (
                          <p>Your latest sources will appear here.</p>
                        )}
                      </section>
                    )}
                  </div>
                </>
              )}
              {page === 1 && (
                <>
                  {rivals}
                  {!demo && (
                    <Autopilot
                      space={space}
                      client={client}
                      route={route}
                      competitors
                      review={review}
                    />
                  )}
                  {!demo && (
                    <button onClick={() => route(6)}>
                      Discover competitors in Research <ArrowRight />
                    </button>
                  )}
                </>
              )}
              {page === 6 &&
                (demo ? (
                  <section>
                    <h3>Use a real workspace for research</h3>
                    <p>Sample workspaces stay separate from live sources.</p>
                    {add}
                  </section>
                ) : (
                  <Research
                    key={space.id}
                    space={space}
                    client={client}
                    review={review}
                  />
                ))}
              {page === 2 &&
                (demo ? (
                  <section>
                    <h3>Customer themes · 39 notes</h3>
                    {ideas.map((a, i) => (
                      <div className="theme" key={i}>
                        <div className="line">
                          <b>{a.theme}</b>
                          <small>{[18, 12, 9][i]} notes</small>
                        </div>
                        <div className="bar">
                          <div
                            style={{ width: ([18, 12, 9][i] / 39) * 100 + "%" }}
                          />
                        </div>
                        <p>{a.reason}</p>
                        <button onClick={() => modal("Experiment brief", i)}>
                          Review experiment <ArrowRight />
                        </button>
                      </div>
                    ))}
                  </section>
                ) : (
                  <Research
                    key={space.id}
                    space={space}
                    client={client}
                    review={review}
                    feedback
                  />
                ))}
              {page === 7 &&
                (demo ? (
                  <section>
                    <h3>Analyze your own evidence</h3>
                    <p>
                      Create a business and add research or customer feedback to
                      run the local models.
                    </p>
                    {add}
                  </section>
                ) : (
                  <Intelligence
                    key={space.id}
                    space={space}
                    total={client.feed?.total}
                    research={() => route(6)}
                    opportunities={() => route(3)}
                  />
                ))}
              {page === 3 &&
                (demo ? (
                  cards
                ) : (
                  <Opportunities
                    space={space}
                    total={client.feed?.total}
                    open={editExperiment}
                    start={(command) => update("experiment", command)}
                    intelligence={() => route(7)}
                    busy={busy}
                    autonomous={!!client.feed?.automation?.enabled}
                  />
                ))}
              {page === 4 && !demo && (
                <Executive
                  space={space}
                  feed={client.feed}
                  route={route}
                  reports
                />
              )}
              {page === 4 && (
                <section>
                  <FileText />
                  <h3>Workspace brief</h3>
                  <p>
                    Download a Markdown summary of your goal, competitor notes
                    and experiment decisions.
                  </p>
                  <button onClick={download}>
                    <Download /> Download report
                  </button>
                </section>
              )}
              {page === 5 && (
                <div className="cols">
                  <section>
                    <h3>Business</h3>
                    <p>
                      {space.name} · {space.industry}
                    </p>
                    <p>{space.url}</p>
                    {demo ? (
                      <small>Sample business details are fixed.</small>
                    ) : (
                      <button onClick={() => modal("Edit workspace")}>
                        Edit workspace
                      </button>
                    )}
                    {autoAdd}
                    {add}
                    <p><small>Public research · {searchMode==="off"?"Direct sources and imports only":searchMode==="exa"?"Exa search":"Agent Reach search"}</small></p>
                    <button onClick={()=>modal("Delete workspace")}><Trash2/> Delete workspace</button>
                  </section>
                  <section>
                    <h3>{data?.user.name}</h3>
                    <p>{data?.user.email}</p>
                    <button onClick={() => modal("Profile")}>
                      Edit profile
                    </button>
                    {exit}
                    <button onClick={()=>modal("Delete account")}><Trash2/> Delete account</button>
                  </section>
                </div>
              )}
            </motion.main>
          </div>
        </div>
      )}
      {!panel && error && <div role="alert">{error}</div>}

      <Dialog.Root
        open={!!panel}
        onOpenChange={(on) => {
          if (!on && !busy) modal("");
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content
            aria-describedby={undefined}
            className={"sheet app " + (dark ? "dark" : "")}
          >
            <div className="line">
              <Dialog.Title>{panel}</Dialog.Title>
              <Dialog.Close aria-label="Close">
                <X />
              </Dialog.Close>
            </div>
            {panel === "Workspaces" && (
              <>
                {data?.spaces.map((w) => (
                  <button
                    className="item"
                    key={w.id}
                    onClick={() => update("switch", null, w.id)}
                  >
                    <span>
                      {w.name}
                      <small>{w.trial ? "Sample" : w.industry}</small>
                    </span>
                    {w.id === space?.id && <Check />}
                  </button>
                ))}
                {autoAdd}
                {add}
                {!data?.spaces.some((w) => w.trial) && (
                  <button onClick={() => update("demo")}>Explore sample</button>
                )}
              </>
            )}
            {editor &&
              space &&
              data &&
              [
                "Plan experiment",
                "Edit plan",
                "Record outcome",
                "Cancel plan",
              ].includes(panel) && (
                <ExperimentForm
                  key={panel}
                  editor={editor}
                  metric={space.metric}
                  owner={data.user.name}
                  busy={busy}
                  save={(command) => update("experiment", command)}
                />
              )}
            {panel === "Experiment brief" && idx >= 0 && (
              <>
                <h3>{ideas[idx].title}</h3>
                <p>{ideas[idx].reason}</p>
                <small>{ideas[idx].proof}</small>
                <p>
                  <FlaskConical /> {ideas[idx].test}
                </p>
                <label>
                  Decision
                  <select
                    value={space?.stages[idx]}
                    disabled={busy}
                    onChange={(e) =>
                      update(
                        "stages",
                        space?.stages.map((s, i) =>
                          i === idx ? e.target.value : s,
                        ),
                      )
                    }
                  >
                    {phases.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {panel === "Remove competitor" && (
              <>
                <p>Remove {rival?.name} and its notes from this workspace?</p>
                <button
                  onClick={() =>
                    update(
                      "rivals",
                      space?.rivals.filter((_, i) => i !== idx),
                    )
                  }
                >
                  Confirm removal
                </button>
              </>
            )}
            {(panel==="Delete workspace"||panel==="Delete account")&&(
              <form onSubmit={submit}>
                <p>{panel==="Delete workspace"?"This permanently removes this workspace and its research, reports and decisions from the live database.":"This permanently removes your account, all workspaces and active sessions from the live database. A recent sign-in is required."}</p>
                <label>Enter {panel==="Delete workspace"?space?.name:data?.user.email} to confirm<input name="confirm" required maxLength={254}/></label>
                <button disabled={busy}>{panel==="Delete workspace"?"Permanently delete workspace":"Permanently delete account"}</button>
              </form>
            )}
            {(auth ||
              business ||
              autoCreate ||
              manage ||
              panel === "Profile") && (
              <form key={panel} onSubmit={submit}>
                {auth ? (
                  <>
                    {panel === "Create account" && (
                      <Field name="name" label="Your name" />
                    )}
                    {panel==="Create account"&&signup==="invite"&&<Field name="invite" label="Invite code" type="password"/>}
                    <Field type="email" name="email" label="Email" />
                    <Field
                      type="password"
                      name="password"
                      label="Password"
                      hint="At least 10 characters"
                    />
                  </>
                ) : autoCreate ? (
                  <>
                    <p>
                      Enter a business name. Autopilot will find public evidence
                      and update your workspace as collection completes.
                    </p>
                    {searchMode==="off"&&<p><small>Public search is disabled on this server. App Store feedback and available direct sources may still be collected.</small></p>}
                    <Field
                      name="name"
                      label="Business name"
                      hint="e.g. Manychat"
                    />
                    <Field
                      name="url"
                      label="Website (optional)"
                      type="url"
                      required={false}
                    />
                    <Field
                      name="industry"
                      label="Industry or location (optional)"
                      required={false}
                      hint="Helps resolve similar names"
                    />
                  </>
                ) : business ? (
                  <>
                    <Field
                      name="name"
                      label="Business name"
                      value={edit?.name}
                    />
                    <Field
                      name="url"
                      label="Website (optional)"
                      type="url"
                      value={edit?.url}
                      required={false}
                      hint="https://…"
                    />
                    <Field
                      name="industry"
                      label="Industry"
                      value={edit?.industry}
                      hint="e.g. Hospitality"
                    />
                    <Field
                      name="goal"
                      label="Business goal"
                      value={edit?.goal}
                      hint="Increase direct bookings"
                    />
                    <Field
                      name="metric"
                      label="Success metric"
                      value={edit?.metric}
                      hint="Direct bookings per week"
                    />
                  </>
                ) : manage ? (
                  <>
                    <Field
                      name="name"
                      label="Competitor name"
                      value={rival?.name}
                    />
                    <Field
                      name="url"
                      label="Website (optional)"
                      type="url"
                      value={rival?.url}
                      required={false}
                    />
                    <Field
                      name="notes"
                      label="Observation (optional)"
                      value={rival?.notes}
                      required={false}
                    />
                  </>
                ) : (
                  <Field
                    name="name"
                    label="Display name"
                    value={data?.user.name}
                  />
                )}
                <button className="cta" disabled={busy}>
                  {busy
                    ? "Saving…"
                    : auth
                      ? panel
                      : autoCreate
                        ? "Start research"
                        : "Save"}{" "}
                  <ArrowRight />
                </button>
              </form>
            )}
            {auth && google && <a href="/api/google">Continue with Google</a>}
            {manage && rival && idx >= 0 && (
              <button onClick={() => modal("Remove competitor", idx)}>
                <Trash2 /> Remove
              </button>
            )}
            {error && <p role="alert">{error}</p>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
