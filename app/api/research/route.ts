import { session, db } from "../../store";
import { enqueue, feed, transaction, persist } from "../../../research/storage";
import {
  channels,
  safeURL,
  automatedChannels,
  type Channel,
} from "../../../research/types";
import { controlAutopilot } from "../../../research/autopilot";
import { parseFile } from "../../../connectors/uploads";
import { NextRequest } from "next/server";
import { z } from "zod";
import { allow, boundedJSON, validOrigin } from "../../../runtime/guard";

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
    const store=db();
    const owner=store.prepare("SELECT owner FROM spaces WHERE id=?").get(s.id)?.owner;
    if(!owner||!allow(store,"export:"+owner,10,300000))return fail("Export temporarily unavailable.",429);
    let cursor=Number.MAX_SAFE_INTEGER,started=false;
    const encoder=new TextEncoder();
    const stream=new ReadableStream<Uint8Array>({pull(controller){
      const rows=store.prepare("SELECT e.*,j.channel,j.target FROM evidence e JOIN research_jobs j ON j.id=e.job WHERE j.space=? AND e.id<? ORDER BY e.id DESC LIMIT 100").all(s.id,cursor);
      if(!rows.length){controller.enqueue(encoder.encode(started?"]":"[]"));controller.close();return;}
      controller.enqueue(encoder.encode((started?",":"[")+rows.map(row=>JSON.stringify(row)).join(",")));
      cursor=Number(rows.at(-1)!.id);started=true;
    }});
    return new Response(stream, {
      headers: {
        "Content-Type":"application/json; charset=utf-8",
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
    op: z.literal("autopilot"),
    action: z.enum(["start", "pause", "now", "dismiss", "restore"]),
    candidate: z.string().max(2000).optional(),
  }),
  z.object({
    op: z.literal("snapshot"),
    channel: z.enum(["site", "pricing", "features"]),
    target: z.string().trim().min(1).max(500),
    body: z.string().trim().min(35).max(24000),
  }),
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
  if (!validOrigin(req.headers))
    return fail("Request origin mismatch.", 403);
  const s = await access(req);
  if (!s) return fail("Workspace unavailable.", 403);
  const owner=db().prepare("SELECT owner FROM spaces WHERE id=?").get(s.id)?.owner;
  if(!owner)return fail("Workspace unavailable.",403);
  if(!allow(db(),"research-write:"+owner,80,300000))return fail("Too many changes. Try again shortly.",429);
  const parsed = change.safeParse(await boundedJSON(req,1100000).catch(() => null));
  if (!parsed.success) return fail("Check the source details and try again.");
  const d = parsed.data,
    store = db();
  try {
    if (d.op === "autopilot") {
      controlAutopilot(store, s.id, d.action, d.candidate);
    } else if (d.op === "add") {
      if (automatedChannels.includes(d.channel))
        return fail("This source is managed by Autopilot.");
      if (d.channel === "upload") return fail("Select a file to import.");
      const page = ["site", "pricing", "features"].includes(d.channel);
      if (
        !page &&
        (/^[\s-]|[\x00-\x1f]/.test(d.target) || d.target.length > 180)
      )
        return fail("Use a short search phrase without leading dashes.");
      const target = page ? safeURL(d.target).href : d.target;
      const saved=transaction(store,()=>{
        if(!store.prepare("SELECT 1 FROM spaces WHERE id=? AND owner=?").get(s.id,owner))return false;
        const n=Number(store.prepare("SELECT count(*) n FROM research_jobs WHERE space=? AND channel!='upload'").get(s.id)?.n);
        const exists=store.prepare("SELECT 1 FROM research_jobs WHERE space=? AND channel=? AND target=?").get(s.id,d.channel,target);
        if(!exists&&n>=50)return false;
        enqueue(store,s.id,d.channel,target,d.days*86400000);
        return true;
      });
      if (!saved)
        return fail(
          "Remove a source before adding more. Limit 50 per workspace.",
        );
    } else if (d.op === "snapshot") {
      const target = safeURL(d.target).href;
      const saved = transaction(store, () => {
        if(!store.prepare("SELECT 1 FROM spaces WHERE id=? AND owner=?").get(s.id,owner))return false;
        const previous = store
          .prepare(
            "SELECT * FROM research_jobs WHERE space=? AND channel=? AND target=?",
          )
          .get(s.id, d.channel, target);
        if (previous?.status === "running") return false;
        if (
          !previous &&
          Number(
            store
              .prepare(
                "SELECT COUNT(*) n FROM research_jobs WHERE space=? AND channel!='upload'",
              )
              .get(s.id)?.n,
          ) >= 50
        )
          return false;
        const job = enqueue(
          store,
          s.id,
          d.channel,
          target,
          Number(previous?.interval ?? 0),
        );
        persist(store, job, [
          {
            url: target,
            title: new URL(target).hostname,
            body: d.body,
            source: "User-provided public page excerpt",
          },
        ]);
        store
          .prepare(
            "UPDATE research_jobs SET status='done',checked=?,due=?,message='Manual page excerpt saved' WHERE id=?",
          )
          .run(
            Date.now(),
            job.interval ? Date.now() + job.interval : 0,
            job.id,
          );
        return true;
      });
      if (!saved)
        return fail(
          "Source is running or the workspace source limit was reached.",
          409,
        );
    } else if (d.op === "import") {
      const rows = parseFile(d.name, d.body);
      transaction(store, () => {
        if(!store.prepare("SELECT 1 FROM spaces WHERE id=? AND owner=?").get(s.id,owner))throw Error("Workspace unavailable.");
        if(!store.prepare("SELECT 1 FROM research_jobs WHERE space=? AND channel='upload' AND target=?").get(s.id,d.name)&&Number(store.prepare("SELECT count(*) n FROM research_jobs WHERE space=? AND channel='upload'").get(s.id)?.n)>=100)throw Error("Import limit reached. Remove an old import first.");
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
