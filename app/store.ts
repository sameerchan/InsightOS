import { DatabaseSync } from "node:sqlite";
import { openStore } from "../research/storage.ts";
import { install } from "../intelligence/store.ts";
import { randomBytes, createHash } from "node:crypto";
import { cookies } from "next/headers";
import type { User, Space, Session } from "./model";

let local: DatabaseSync;
export function db() {
  if (local) return local;
  local = openStore();
  install(local);
  local.exec(`
 PRAGMA busy_timeout=3000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,name TEXT,secret TEXT,google TEXT UNIQUE,active TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner TEXT,expires INTEGER);
 CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY,owner TEXT,body TEXT);
 CREATE INDEX IF NOT EXISTS owned ON spaces(owner);
 `);
  return local;
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const sessionSeconds=604800;
export const cookieFlags = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.APP_URL?.startsWith("https://") ?? false,
};
export async function signOut() {
  const jar = await cookies();
  db()
    .prepare("DELETE FROM sessions WHERE token=? OR expires<=?")
    .run(hash(jar.get("insight")?.value || ""), Date.now());
  jar.delete("insight");
}
export async function login(id: string) {
  await signOut();
  const raw = randomBytes(32).toString("hex"),
    maxAge = sessionSeconds;
  const saved=db().prepare("INSERT INTO sessions SELECT ?,id,? FROM users WHERE id=?").run(hash(raw),Date.now()+1000*maxAge,id);
  if(!saved.changes)throw Error("Account unavailable.");
  (await cookies()).set("insight", raw, { ...cookieFlags, maxAge });
}
export async function recentSession(owner:string) {
  const raw=(await cookies()).get("insight")?.value;
  return !!raw&&!!db().prepare("SELECT 1 FROM sessions WHERE owner=? AND token=? AND expires>?").get(owner,hash(raw),Date.now()+sessionSeconds*1000-900000);
}
// Caller holds the transaction and has checked ownership.
export function removeWorkspaceData(id:string,owner:string) {
  if(!db().prepare("SELECT 1 FROM spaces WHERE id=? AND owner=?").get(id,owner))return false;
  for(const table of ["autopilot_jobs","autopilot","research_jobs","intelligence","weekly_reports"])
    db().prepare(`DELETE FROM ${table} WHERE space=?`).run(id);
  db().prepare("DELETE FROM spaces WHERE id=? AND owner=?").run(id,owner);
  db().prepare("UPDATE users SET active=coalesce((SELECT id FROM spaces WHERE owner=? ORDER BY rowid LIMIT 1),'') WHERE id=? AND active=?").run(owner,owner,id);
  return true;
}
export async function session(): Promise<Session | null> {
  const raw = (await cookies()).get("insight")?.value;
  if (!raw) return null;
  const row = db()
    .prepare(
      "SELECT id,email,name,active FROM users JOIN sessions ON users.id=sessions.owner WHERE token=? AND expires>?",
    )
    .get(hash(raw), Date.now()) as (User & { active: string }) | undefined;
  if (!row) return null;
  const { active, ...user } = row;
  const spaces = db()
    .prepare("SELECT body FROM spaces WHERE owner=? ORDER BY rowid")
    .all(user.id)
    .map((s) => JSON.parse(String(s.body)) as Space);
  return { user, active, spaces };
}
