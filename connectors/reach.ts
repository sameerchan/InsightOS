import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { existsSync } from "node:fs";
import { safeURL, type Job, type Observation } from "../research/types.ts";
import { searchProvider } from "../runtime/config.ts";
const execute = promisify(execFile);
const installed = join(
  homedir(),
  ".agent-reach",
  "venv",
  "Scripts",
  "agent-reach.exe",
);
const binary =
  process.env.AGENT_REACH_BIN ||
  (process.platform === "win32" && existsSync(installed)
    ? installed
    : "agent-reach");
export function query(job: Job) {
  const q = job.target;
  switch (job.channel) {
    case "discover":
      return q + " competitors alternatives official websites";
    case "reviews":
      return q + " customer reviews complaints";
    case "reddit":
      return "site:reddit.com/r/ " + q;
    case "social":
      return q + " (site:x.com OR site:youtube.com OR site:linkedin.com/posts)";
    case "ads":
      return q + " advertising campaigns creative examples ad library";
    default:
      return q;
  }
}
export class ReachError extends Error {}
export function decodeExa(raw: unknown): Observation[] {
  const results = (raw as {results?: unknown})?.results;
  if(!Array.isArray(results))throw new ReachError("Exa returned an unreadable response.");
  return results.slice(0,6).flatMap(row=>{
    try {
      const url=safeURL(String(row.url));
      const title=String(row.title||url.hostname).slice(0,240);
      const content=Array.isArray(row.highlights)?row.highlights.filter((v:unknown)=>typeof v==="string").join("\n"):"";
      return [{url:url.href,title,body:(content||title).slice(0,5000),source:"Exa · public search result",published:typeof row.publishedDate==="string"?row.publishedDate.slice(0,60):""}];
    } catch{return [];}
  });
}
export async function searchExa(q: string, request = fetch) {
  const key=process.env.EXA_API_KEY;
  if(!key)throw new ReachError("Search is unavailable. Configure EXA_API_KEY on the server.");
  let response:Response;
  try {
    response=await request("https://api.exa.ai/search",{method:"POST",headers:{"x-api-key":key,"content-type":"application/json"},body:JSON.stringify({query:q,numResults:6,type:"auto",contents:{highlights:true}}),redirect:"error",signal:AbortSignal.timeout(45000)});
  }catch{throw new ReachError("Exa search request failed.");}
  if(response.status===429)throw new ReachError("Exa · RATE_LIMITED");
  if(response.status===401||response.status===403)throw new ReachError("Exa · PLATFORM_BLOCKED · Check the server credential.");
  if(!response.ok)throw new ReachError("Exa search returned HTTP "+response.status);
  const reader=response.body?.getReader(); if(!reader)throw new ReachError("Exa returned no content.");
  try {
    let length=0;const chunks:Uint8Array[]=[];
    while(true){const item=await reader.read();if(item.done)break;length+=item.value.byteLength;if(length>4000000)throw new ReachError("Exa response too large.");chunks.push(item.value);}
    return decodeExa(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  }catch{throw new ReachError("Exa returned an unreadable response.");}
  finally{await reader.cancel().catch(()=>{});}
}
export function decode(raw: string) {
  const data = JSON.parse(raw);
  if (!data.ok)
    throw new ReachError(
      "Agent Reach · " +
        String(data.error?.code || "unavailable").slice(0, 50) +
        " · automatic checks paused.",
    );
  const results: Observation[] = [];
  for (const row of data.items || []) {
    try {
      const url = safeURL(row.url);
      for (const k of Array.from(url.searchParams.keys()))
        if (/^(utm_|gclid|fbclid)/i.test(k)) url.searchParams.delete(k);
      const title = String(row.title || url.hostname);
      results.push({
        url: url.href,
        title,
        body: String(row.text || title).slice(0, 5000),
        source:
          "Agent Reach · " + String(data.backend || "web") + " · search result",
        published: String(row.published_at || "").slice(0, 60),
      });
    } catch {
      continue;
    }
  }
  return results;
}
export async function search(job: Job) {
  const q = query(job);
  if (q.startsWith("-") || /[\x00-\x1f]/.test(q))
    throw new ReachError("Invalid search query.");
  const provider=searchProvider();
  if(provider==="off")throw new ReachError("Public search is disabled. Direct sources and imports are available.");
  if(provider==="exa")return searchExa(q);
  const env: NodeJS.ProcessEnv = {
    PYTHONUTF8: "1",
    NODE_ENV: process.env.NODE_ENV,
  };
  for (const key of [
    "PATH",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "SystemRoot",
    "TEMP",
    "TMP",
    "EXA_API_KEY",
  ])
    if (process.env[key]) env[key] = process.env[key];
  if (binary === installed) env.PATH = dirname(binary) + ";" + env.PATH;
  let raw = "";
  try {
    const result = await execute(binary, ["web", "search", q, "--limit", "6"], {
      windowsHide: true,
      env,
      timeout: 45000,
      maxBuffer: 4000000,
    });
    raw = result.stdout;
  } catch (e) {
    raw = (e as { stdout?: string }).stdout || "";
    if (!raw)
      throw new ReachError(
        "Agent Reach unavailable. Check the executable or run agent-reach doctor --text.",
      );
  }
  try {
    return decode(raw);
  } catch (e) {
    if (e instanceof ReachError) throw e;
    throw new ReachError("Agent Reach returned an unreadable response.");
  }
}
