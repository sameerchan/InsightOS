import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { cookies } from "next/headers";
import type { User, Space, Session } from "./model";

let local: DatabaseSync;
export function db() {
  if (local) return local;
  mkdirSync(".data", { recursive: true });
  local = new DatabaseSync(
    ".data/" +
      (process.env.INSIGHT_TEST === "1" ? "test" : "insight") +
      ".sqlite",
  );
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
    maxAge = 604800;
  db()
    .prepare("INSERT INTO sessions VALUES(?,?,?)")
    .run(hash(raw), id, Date.now() + 1000 * maxAge);
  (await cookies()).set("insight", raw, { ...cookieFlags, maxAge });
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
