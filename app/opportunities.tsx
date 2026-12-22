import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  FlaskConical,
  Play,
  Pencil,
} from "lucide-react";
import { isFeedback } from "../research/types";
import { Cite, useIntelligence } from "./intelligence";
import { stage, metTarget, type Experiment, type Space } from "./model";
import type { Topic } from "../intelligence/types";
import "./opportunities.css";

export type Editor =
  | { op: "plan"; topic: Topic; brief: number }
  | { op: "edit" | "close"; test: Experiment };
const date = (n: number) => new Date(n).toLocaleDateString();
const due = (review: string) =>
  new Date(review + "T23:59:59").getTime() < Date.now();
const display = (value: number) =>
  value.toLocaleString(undefined, { maximumSignificantDigits: 15 });
const ref = (test: Experiment) => ({ id: test.id, version: test.version });

export function ExperimentForm({
  editor,
  owner,
  metric,
  save,
  busy,
}: {
  editor: Editor;
  owner: string;
  metric: string;
  save: (command: object) => void;
  busy: boolean;
}) {
  const test = editor.op === "plan" ? undefined : editor.test;
  const [decision, choose] = useState("");
  const [actual, measure] = useState("");
  const closing = editor.op === "close";
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (data.result === "") delete data.result;
    save({
      ...data,
      op: editor.op,
      ...(editor.op === "plan"
        ? { theme: editor.topic.name, brief: editor.brief }
        : ref(editor.test)),
    });
  }
  return (
    <form onSubmit={submit} className="experiment-form">
      <div className="eyebrow">
        {test?.theme ?? (editor.op === "plan" && editor.topic.name)}
      </div>
      {closing ? (
        <>
          <p>{editor.test.hypothesis}</p>
          {editor.test.started && (
            <>
              <h3>{editor.test.metric}</h3>
              <p>
                Baseline {editor.test.baseline} → Target {editor.test.target}
              </p>
              <label>
                Decision
                <select
                  required
                  name="decision"
                  value={decision}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="" disabled>
                    Choose a decision
                  </option>
                  <option>Adopt</option>
                  <option>Iterate</option>
                  <option>Stop</option>
                </select>
              </label>
              <label>
                Observed value{decision === "Stop" ? " (optional)" : ""}
                <input
                  type="number"
                  name="result"
                  step="any"
                  required={decision !== "Stop"}
                  value={actual}
                  onChange={(e) => measure(e.target.value)}
                />
              </label>
              {actual !== "" && (
                <p role="status">
                  {metTarget(editor.test, Number(actual))
                    ? "Target met"
                    : "Target missed"}{" "}
                  · Verify sample size and other changes before attributing the
                  result.
                </p>
              )}
            </>
          )}
          {!editor.test.started && (
            <input type="hidden" name="decision" value="Stop" />
          )}
          <label>
            Decision rationale
            <textarea
              name="reason"
              required
              maxLength={600}
              placeholder="What informed this decision? What should happen next?"
            />
          </label>
          <small>Saving closes this experiment and locks the decision.</small>
        </>
      ) : (
        <>
          {editor.op === "plan" && <p>{editor.topic.action}</p>}
          <label>
            Hypothesis and test
            <textarea
              required
              name="hypothesis"
              maxLength={600}
              defaultValue={test?.hypothesis}
              placeholder="If we change … for … we expect … Compare with …"
            />
          </label>
          <div className="paired">
            <label>
              Owner
              <input
                required
                maxLength={100}
                name="owner"
                defaultValue={test?.owner ?? owner}
              />
            </label>
            <label>
              Review date
              <input
                required
                type="date"
                name="review"
                defaultValue={test?.review}
              />
            </label>
          </div>
          <h3>{test?.metric ?? metric}</h3>
          <p>
            Use the same units and time window for both values. A lower target
            means a decrease is better.
          </p>
          <div className="paired">
            <label>
              Baseline
              <input
                required
                name="baseline"
                type="number"
                step="any"
                defaultValue={test?.baseline}
              />
            </label>
            <label>
              Target
              <input
                required
                name="target"
                type="number"
                step="any"
                defaultValue={test?.target}
              />
            </label>
          </div>
        </>
      )}
      <button className="cta" disabled={busy}>
        {busy ? "Saving…" : closing ? "Save decision" : "Save plan"}{" "}
        <ArrowRight />
      </button>
    </form>
  );
}

export function Opportunities({
  space,
  total,
  open,
  start,
  intelligence,
  busy,
  autonomous = false,
}: {
  space: Space;
  total?: number;
  open: (editor: Editor) => void;
  start: (command: object) => void;
  intelligence: () => void;
  busy: boolean;
  autonomous?: boolean;
}) {
  const { state, report, error, running } = useIntelligence(space, total);
  const tests = space.experiments ?? [];
  const active = tests.filter((t) => !t.outcome);
  const history = tests
    .filter((t) => t.outcome)
    .sort((a, b) => b.outcome!.date - a.outcome!.date);
  const candidates =
    report?.topics.filter(
      (t) =>
        state?.decisions[t.name] === "Test" &&
        !active.some((x) => x.theme === t.name) &&
        !history.some(
          (x) =>
            x.theme === t.name &&
            x.brief === state?.created &&
            x.outcome?.decision !== "Iterate",
        ),
    ) ?? [];
  const historyOnly =
    history.length > 0 &&
    !active.length &&
    !candidates.length &&
    state &&
    !state.stale &&
    !running &&
    !error;
  function evidence(name: string) {
    return (
      <details className="sources">
        <summary>Review supporting notes</summary>
        {report?.findings
          .filter(
            (f) =>
              isFeedback(f.source.channel) &&
              (f.theme === name || f.secondaryThemes?.includes(name)),
          )
          .map((f) => (
            <Cite item={f} key={f.source.id} />
          ))}
      </details>
    );
  }
  function card(t: Experiment) {
    const value = t.outcome?.result;
    const reached = value !== undefined && metTarget(t, value);
    return (
      <section key={t.id} className="test-card">
        <div className="line">
          <span className="phase" data-running={!!t.started && !t.outcome}>
            {stage(t)}
          </span>
          <small>
            {t.owner} ·{" "}
            {t.outcome ? (
              "Closed " + date(t.outcome.date)
            ) : (
              <span className={due(t.review) ? "notice" : ""}>
                <CalendarDays /> {due(t.review) ? "Overdue" : "Review"}{" "}
                {t.review}
              </span>
            )}
          </small>
        </div>
        <h3>{t.theme}</h3>
        <p>{t.hypothesis}</p>
        <div className="measure">
          <div className="line">
            <b>{t.metric}</b>
            {value !== undefined && (
              <span className={reached ? "good" : "badge"}>
                {reached ? "Target met" : "Target missed"}
              </span>
            )}
          </div>
          <dl>
            {[
              ["Baseline", t.baseline],
              ["Target", t.target],
              ["Observed", value],
            ].map(([label, n]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{typeof n === "number" ? display(n) : "—"}</dd>
              </div>
            ))}
          </dl>
          {value !== undefined && (
            <small>
              Change from baseline · {value > t.baseline ? "+" : ""}
              {display(value - t.baseline)}
            </small>
          )}
        </div>
        {t.outcome && (
          <p>
            <b>Rationale</b> · {t.outcome.reason}
          </p>
        )}
        <small>
          Brief from {date(t.brief)} · {t.notes} notes · {t.negative} negative
          {t.started && " · Started " + date(t.started)}
        </small>
        {state?.created === t.brief && !state.stale && evidence(t.theme)}
        {state && (state.created !== t.brief || state.stale) && !t.outcome && (
          <p className="notice">
            This plan uses an earlier brief. Review the latest evidence before
            acting.
          </p>
        )}
        {!t.outcome && (
          <div className="actions">
            {!t.started && (
              <>
                <button
                  className="cta"
                  disabled={busy}
                  onClick={() => start({ op: "start", ...ref(t) })}
                >
                  <Play /> Start test
                </button>
                <button
                  onClick={() => open({ op: "edit", test: t })}
                  disabled={busy}
                >
                  <Pencil /> Edit
                </button>
              </>
            )}
            <button
              className={t.started ? "cta" : ""}
              disabled={busy}
              onClick={() => open({ op: "close", test: t })}
            >
              {t.started ? "Record outcome" : "Cancel plan"}
            </button>
          </div>
        )}
        {!t.started && !t.outcome && (
          <small>
            Starting locks this plan. Run the test in your business and enter
            results here.
          </small>
        )}
      </section>
    );
  }
  return (
    <div className="intel opportunities">
      <div className="line board-heading">
        <h2>Experiment tracker</h2>
        <button onClick={intelligence}>
          Review priorities <ArrowRight />
        </button>
      </div>
      {autonomous &&
        state &&
        !state.stale &&
        !running &&
        report?.topics.some((t) => t.proposal) && (
          <section>
            <h3>Automatically suggested tests</h3>
            <p>
              Validate the supporting notes, baseline and success metric before
              starting.
            </p>
            {report.topics
              .filter(
                (t) =>
                  t.proposal &&
                  !active.some((a) => a.theme === t.name) &&
                  !["Test", "Dismiss"].includes(state.decisions[t.name]),
              )
              .slice(0, 3)
              .map((t) => (
                <div className="theme" key={t.name}>
                  <b>
                    {t.name} · {t.score}/100
                  </b>
                  <p>{t.proposal}</p>
                  {evidence(t.name)}
                  <button onClick={intelligence}>
                    Review priority <ArrowRight />
                  </button>
                </div>
              ))}
          </section>
        )}
      {historyOnly ? (
        <p>No open tests. Review priorities to choose another experiment.</p>
      ) : (
        <div className="board">
          <div>
            <h3 className="lane">
              Open experiments <span>{active.length}</span>
            </h3>
            {!active.length && (
              <section>
                <FlaskConical />
                <h3>No open tests</h3>
                <p>
                  Choose a candidate to set a baseline, define success and
                  assign an owner.
                </p>
              </section>
            )}
            {active.map(card)}
          </div>
          <div>
            <h3 className="lane">
              Ready to plan{" "}
              <span>{state?.stale || running ? "—" : candidates.length}</span>
            </h3>
            {error ? (
              <p role="alert">{error}</p>
            ) : !state || running ? (
              <section role="status">Checking the latest brief…</section>
            ) : state.stale ? (
              <section>
                Refresh the analysis in Intelligence before planning a new test.
              </section>
            ) : !candidates.length ? (
              <section>
                Mark a customer priority as <b>Test</b> in Intelligence to bring
                it here. Refresh the brief to revisit closed ideas.
              </section>
            ) : (
              candidates.map((t) => (
                <section key={t.name}>
                  <div className="line">
                    <h3>{t.name}</h3>
                    <b
                      className="score"
                      aria-label={"Priority score " + t.score}
                    >
                      {t.score}
                    </b>
                  </div>
                  <small>
                    {t.ids.length} notes · {t.negative} negative · {t.support}
                  </small>
                  <p>{t.action}</p>
                  {evidence(t.name)}
                  <button
                    className="cta"
                    disabled={busy}
                    onClick={() =>
                      open({ op: "plan", topic: t, brief: state.created })
                    }
                  >
                    Plan experiment <ArrowRight />
                  </button>
                </section>
              ))
            )}
          </div>
        </div>
      )}
      {history.length > 0 && (
        <>
          <h3 className="lane">
            <CheckCircle2 /> Decision history <span>{history.length}</span>
          </h3>
          {history.map(card)}
        </>
      )}
    </div>
  );
}
