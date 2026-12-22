import { NextRequest } from "next/server";
import { z } from "zod";
import { session, db } from "../../store";
import { getState, requestRun } from "../../../intelligence/store";
import { transaction } from "../../../research/storage";
import { dashboard } from "../../../intelligence/weekly";
import { allow, boundedJSON, validOrigin } from "../../../runtime/guard";

async function owned(req: NextRequest) {
  const s = await session();
  return s?.spaces.find(
    (space) =>
      !space.trial && space.id === req.nextUrl.searchParams.get("space"),
  );
}
const fail = (message: string, status = 400) =>
  Response.json({ message }, { status });
export async function GET(req: NextRequest) {
  const s = await owned(req);
  if (!s) return fail("Workspace unavailable.", 403);
  const headers = new Headers({ "Cache-Control": "private,no-store" });
  if (req.nextUrl.searchParams.has("weekly"))
    return Response.json(
      dashboard(db(), s, req.nextUrl.searchParams.has("archive")),
      { headers },
    );
  if (req.nextUrl.searchParams.has("export"))
    headers.set(
      "Content-Disposition",
      'attachment; filename="insight-report.json"',
    );
  return Response.json(getState(db(), s), { headers });
}
const correctionInput = z.object({
  id: z.number().int().positive(),
  created: z.number(),
  correction: z.object({
    theme: z
      .string()
      .trim()
      .min(1)
      .max(70)
      .refine(
        (t) =>
          !(t in Object.prototype) &&
          ![
            "All",
            "negative",
            "neutral",
            "positive",
            "mixed",
            "uncertain",
            "unrated",
          ].includes(t),
      )
      .optional(),
    sentiment: z
      .enum(["negative", "neutral", "positive", "mixed", "uncertain"])
      .optional(),
    excluded: z.boolean().optional(),
    include: z.boolean().optional(),
    rejectedThemes:z.array(z.string().trim().min(1).max(70)).max(20).optional(),
  }),
});
const input = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("correctBatch"),
    edits: z
      .array(correctionInput)
      .min(1)
      .max(100)
      .refine((edits) => new Set(edits.map((e) => e.id)).size === edits.length),
  }),
  z.object({ op: z.literal("analyze") }),
  correctionInput.extend({ op: z.literal("correct") }),
  z.object({
    op: z.literal("ask"),
    question: z.string().trim().min(3).max(240),
  }),
  z.object({
    op: z.literal("review"),
    name: z.string().max(100),
    decision: z.enum(["Unreviewed", "Test", "Investigate", "Dismiss"]),
    created: z.number(),
  }),
]);
export async function POST(req: NextRequest) {
  if (!validOrigin(req.headers))
    return fail("Origin mismatch.", 403);
  const s = await owned(req);
  if (!s) return fail("Workspace unavailable.", 403);
  const owner=db().prepare("SELECT owner FROM spaces WHERE id=?").get(s.id)?.owner;
  if(!owner)return fail("Workspace unavailable.",403);
  if(!allow(db(),"analysis-write:"+owner,80,300000))return fail("Too many requests. Try again shortly.",429);
  const result = input.safeParse(await boundedJSON(req,65536).catch(() => null));
  if (!result.success) return fail("Check the request and try again.");
  const d = result.data;
  if (d.op === "review") {
    const ok = transaction(db(), () => {
      const state = getState(db(), s);
      if (
        ["queued", "running"].includes(state.status) ||
        state.stale ||
        state.created !== d.created ||
        !state.report?.topics.some((t) => t.name === d.name)
      )
        return false;
      db()
        .prepare("UPDATE intelligence SET decisions=? WHERE space=?")
        .run(
          JSON.stringify({ ...state.decisions, [d.name]: d.decision }),
          s.id,
        );
      return true;
    });
    if (!ok) return fail("Report changed. Refresh first.", 409);
  } else {
    const error = requestRun(
      db(),
      s,
      d.op === "ask" ? d.question : "",
      d.op === "correct" ? d : d.op === "correctBatch" ? d.edits : undefined,
    );
    if (error) return fail(error, 409);
  }
  return Response.json(getState(db(), s));
}
