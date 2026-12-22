import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Space } from "./model.ts";
import type { State } from "../intelligence/types.ts";

const text = z.string().trim().min(1).max(600);
const number = z
  .string()
  .trim()
  .min(1)
  .max(30)
  .regex(/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i)
  .transform(Number)
  .pipe(z.number().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER));
const fields = {
  hypothesis: text,
  owner: text.max(100),
  review: z.iso.date(),
  baseline: number,
  target: number,
};
const ref = { id: z.uuid(), version: z.number().int().positive() };
const command = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("plan"),
    theme: text.max(100),
    brief: z.number(),
    ...fields,
  }),
  z.object({ op: z.literal("edit"), ...ref, ...fields }),
  z.object({ op: z.literal("start"), ...ref }),
  z.object({
    op: z.literal("close"),
    ...ref,
    decision: z.enum(["Adopt", "Iterate", "Stop"]),
    result: number.optional(),
    reason: text,
  }),
]);

export function changeExperiment(
  space: Space,
  input: unknown,
  readBrief: () => State,
) {
  const parsed = command.safeParse(input);
  if (space.trial || !parsed.success)
    return "Check the experiment fields and enter valid numbers.";
  const d = parsed.data;
  const tests = (space.experiments ??= []);
  if ((d.op === "plan" || d.op === "edit") && d.target === d.baseline)
    return "Choose a target different from the baseline.";
  if (d.op === "plan") {
    const state = readBrief();
    const topic = state.report?.topics.find((t) => t.name === d.theme);
    if (
      !topic ||
      state.created !== d.brief ||
      state.stale ||
      ["running", "queued"].includes(state.status) ||
      state.decisions[d.theme] !== "Test"
    )
      return "This priority changed. Review it in Intelligence before planning a test.";
    if (tests.some((t) => t.theme === d.theme && !t.outcome))
      return "There is already an open test for this theme.";
    const { op, ...plan } = d;
    tests.unshift({
      ...plan,
      id: randomUUID(),
      version: 1,
      metric: space.metric,
      notes: topic.ids.length,
      negative: topic.negative,
    });
    return "";
  }
  const test = tests.find((t) => t.id === d.id);
  if (!test || test.version !== d.version || test.outcome)
    return "This experiment changed. Reload to see the latest decision.";
  if (d.op === "close") {
    if (!test.started && (d.decision !== "Stop" || d.result !== undefined))
      return "Start the test before recording results.";
    if (d.decision !== "Stop" && d.result === undefined)
      return "Enter the observed value or stop without a measurement.";
    test.outcome = {
      date: Date.now(),
      decision: d.decision,
      result: d.result,
      reason: d.reason,
    };
  } else {
    if (test.started) return "A running test has a fixed plan.";
    if (d.op === "start") test.started = Date.now();
    else {
      const { op, id, version, ...fields } = d;
      Object.assign(test, fields);
    }
  }
  test.version++;
  return "";
}
