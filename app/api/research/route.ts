import { session, db } from "../../store";
import { enqueue, feed, transaction, persist } from "../../../research/storage";
import { channels, safeURL, type Channel } from "../../../research/types";
import { parseFile } from "../../../connectors/uploads";
import { NextRequest } from "next/server";
import { z } from "zod";

async function access(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("space");
  const s = await session();
  return s?.spaces.find((w) => w.id === id && !w.trial);
}
const fail = (message: string, status = 400) =>
  Response.json({ message }, { status });
export async function GET(req: NextRequest) {
  const s = await access(req);
  if (!s) return fail("Workspace unavailable.", 403);
  if (req.nextUrl.searchParams.has("export")) {
    const rows = db()
      .prepare(
        "SELECT e.*,j.channel,j.target FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=? ORDER BY e.id DESC",
      )
      .all(s.id);
    return Response.json(rows, {
      headers: {
        "Content-Disposition": 'attachment; filename="insight-evidence.json"',
        "Cache-Control": "no-store",
      },
    });
  }
  return Response.json(feed(db(), s.id), {
    headers: { "Cache-Control": "no-store" },
  });
}
const change = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("add"),
    channel: z.enum(Object.keys(channels) as [Channel, ...Channel[]]),
    target: z.string().trim().min(1).max(500),
    days: z.union([z.literal(0), z.literal(1), z.literal(7)]),
  }),
  z.object({
    op: z.literal("import"),
    name: z.string().max(120),
    body: z.string().max(512000),
  }),
  z.object({
    op: z.enum(["run", "pause", "remove"]),
    id: z.number().int().positive(),
  }),
]);
export async function POST(req: NextRequest) {
  if (
    req.headers.get("origin") !== "http://" + req.headers.get("host") &&
    req.headers.get("origin") !== "https://" + req.headers.get("host")
  )
    return fail("Request origin mismatch.", 403);
  const s = await access(req);
  if (!s) return fail("Workspace unavailable.", 403);
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length") || 0) > 1100000
  )
    return fail("Send JSON under 1 MB.");
  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("Check the source details and try again.");
  const d = parsed.data,
    store = db();
  try {
    if (d.op === "add") {
      if (d.channel === "upload") return fail("Select a file to import.");
      const page = ["site", "pricing", "features"].includes(d.channel);
      if (
        !page &&
        (/^[\s-]|[\x00-\x1f]/.test(d.target) || d.target.length > 180)
      )
        return fail("Use a short search phrase without leading dashes.");
      const target = page ? safeURL(d.target).href : d.target;
      const active = store
        .prepare(
          "SELECT COUNT(*) n FROM research_jobs WHERE space=? AND channel!='upload'",
        )
        .get(s.id);
      if (Number(active?.n) >= 50)
        return fail(
          "Remove a source before adding more. Limit 50 per workspace.",
        );
      enqueue(store, s.id, d.channel, target, d.days * 86400000);
    } else if (d.op === "import") {
      const rows = parseFile(d.name, d.body);
      transaction(store, () => {
        const job = enqueue(store, s.id, "upload", d.name);
        const added = persist(store, job, rows);
        store
          .prepare(
            "UPDATE research_jobs SET status='done',checked=?,message=? WHERE id=?",
          )
          .run(
            Date.now(),
            added + " added · " + (rows.length - added) + " duplicates",
            job.id,
          );
      });
    } else {
      const sql =
        d.op === "remove"
          ? "DELETE FROM research_jobs"
          : d.op === "pause"
            ? "UPDATE research_jobs SET interval=0,due=0"
            : "UPDATE research_jobs SET status='queued',due=0,message=''";
      const guard =
        d.op === "remove" ? "" : " AND channel!='upload' AND status!='running'";
      if (
        !store.prepare(sql + " WHERE id=? AND space=?" + guard).run(d.id, s.id)
          .changes
      )
        return fail("Source unavailable or still running.", 409);
    }
  } catch (e) {
    if (e instanceof Error && !("code" in e)) return fail(e.message);
    return fail("Unable to save. Check the URL or file format.");
  }
  return Response.json(feed(store, s.id));
}
