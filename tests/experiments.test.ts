import assert from "node:assert/strict";
import { test } from "node:test";
import { trial, metTarget, stage, type Space } from "../app/model.ts";
import { changeExperiment } from "../app/experiment-actions.ts";
import type { State } from "../intelligence/types.ts";

const make = (): Space => ({
  ...trial,
  id: "studio",
  trial: false,
  metric: "Wait time in minutes",
});
const theme = "Booking";
const topic = {
  name: theme,
  negative: 2,
  ids: [1, 2, 3],
  score: 40,
  support: "Survey",
  goalFit: 0.6,
  action: "Verify",
};
const state: State = {
  report: {
    topics: [topic],
    findings: [],
    comparisons: [],
    passages: 3,
    duplicates: 0,
    goal: "Reduce waits",
    metric: "Wait time in minutes",
    elapsed: 100,
    skipped: 0,
    model: "test",
  },
  created: 123,
  online: true,
  status: "done",
  progress: "",
  stale: false,
  answers: [],
  decisions: { Booking: "Test" },
};
const plan = {
  op: "plan",
  brief: 123,
  theme,
  owner: "Lee",
  review: "2027-01-20",
  baseline: "12.5",
  target: "6",
  hypothesis: "Compare a dedicated check-in desk with the current process.",
};
test("plans require a current, approved priority and validated numeric inputs", () => {
  const space = make();
  for (const invalid of [
    { stale: true },
    { status: "queued" },
    { created: 124 },
    { decisions: { Booking: "Dismiss" } },
    { report: undefined },
  ]) {
    assert.ok(changeExperiment(space, plan, () => ({ ...state, ...invalid })));
  }
  for (const invalid of [
    { baseline: "" },
    { baseline: "Infinity" },
    { target: "12.5" },
    { review: "2027-02-29" },
    { owner: " " },
    { theme: "Another topic" },
  ]) {
    assert.ok(changeExperiment(space, { ...plan, ...invalid }, () => state));
  }
  assert.equal(space.experiments?.length, 0);
  assert.ok(changeExperiment({ ...space, trial: true }, plan, () => state));
  assert.equal(
    changeExperiment(
      space,
      { ...plan, metric: "Spoof", notes: 999 },
      () => state,
    ),
    "",
  );
  assert.equal(space.experiments![0].notes, 3);
  assert.equal(space.experiments![0].metric, space.metric);
  assert.ok(changeExperiment(space, plan, () => state));
});
test("running plans lock, decisions survive stale updates and zero can meet a lower goal", () => {
  const space = make();
  const apply = (input: object) => changeExperiment(space, input, () => state);
  assert.equal(apply(plan), "");
  const t = space.experiments![0];
  const ref = () => ({ id: t.id, version: t.version });
  const start = { ...ref(), op: "start" };
  assert.ok(changeExperiment(make(), start, () => state));
  assert.equal(apply({ ...plan, ...ref(), op: "edit", owner: "Kim" }), "");
  assert.equal(t.owner, "Kim");
  assert.ok(apply(start));
  assert.equal(apply({ ...ref(), op: "start" }), "");
  assert.equal(stage(t), "Testing");
  assert.ok(apply({ ...plan, ...ref(), op: "edit", target: "100" }));
  const close = {
    ...ref(),
    op: "close",
    decision: "Adopt",
    reason: "No queue in pilot",
  };
  assert.ok(apply(close));
  assert.equal(apply({ ...close, result: "0" }), "");
  assert.equal(t.outcome?.result, 0);
  assert.equal(metTarget(t, 0), true);
  assert.equal(metTarget(t, 7), false);
  assert.equal(metTarget({ ...t, baseline: 0, target: 4 }, 4), true);
  assert.equal(metTarget({ ...t, baseline: 0, target: 4 }, 3), false);
  assert.ok(apply({ ...close, ...ref(), decision: "Stop" }));
  assert.equal(stage(t), "Adopt");
});
test("a cancelled plan has no fabricated outcome", () => {
  const space = make();
  changeExperiment(space, plan, () => state);
  const t = space.experiments![0];
  const cancel = {
    id: t.id,
    version: t.version,
    op: "close",
    decision: "Stop",
    reason: "Pilot postponed",
  };
  assert.ok(changeExperiment(space, { ...cancel, result: "0" }, () => state));
  assert.equal(
    changeExperiment(space, cancel, () => state),
    "",
  );
  assert.equal(t.outcome?.result, undefined);
  assert.equal(t.started, undefined);
});
