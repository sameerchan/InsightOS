import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { existsSync } from "node:fs";
import { safeURL, type Job, type Observation } from "../research/types.ts";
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
