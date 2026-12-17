"use server";
import { randomUUID, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { db, login, session, signOut } from "./store";
import { trial, phases, type Space } from "./model";

const text = z.string().trim().min(1).max(100);
const url = z.union([
  z.literal(""),
  z
    .string()
    .url()
    .regex(/^https?:\/\//i)
    .max(500),
]);
const derive = promisify(scrypt);
export async function authenticate(mode: string, form: FormData) {
  const email = z.string().trim().email().max(254).safeParse(form.get("email"));
  const password = z.string().min(10).max(128).safeParse(form.get("password"));
  if (!email.success || !password.success)
    return "Enter a valid email and a password of 10–128 characters.";
  const address = email.data.toLowerCase();
  const user = db()
    .prepare("SELECT id,secret FROM users WHERE email=?")
    .get(address);
  const salt =
    mode === "register"
      ? randomBytes(16).toString("hex")
      : String(user?.secret || "").split(":")[0];
  const key = (await derive(password.data, salt, 64)) as Buffer;
  if (mode === "register") {
    const name = text.safeParse(form.get("name"));
    if (!name.success) return "Enter your name.";
    const id = randomUUID();
    const row = db()
      .prepare(
        "INSERT OR IGNORE INTO users(id,email,name,secret) VALUES(?,?,?,?)",
      )
      .run(id, address, name.data, salt + ":" + key.toString("hex"));
    if (!row.changes)
      return "This email already has an account. Sign in instead.";
    await login(id);
  } else {
    if (
      !user?.secret ||
      !timingSafeEqual(
        key,
        Buffer.from(String(user.secret).split(":")[1], "hex"),
      )
    )
      return "Incorrect email or password.";
    await login(String(user.id));
  }
  return "";
}
export async function logout() {
  await signOut();
}
export async function change(action: string, id: string, input: unknown) {
  const s = await session();
  if (!s) return { error: "Session expired. Reload to sign in." };
  const owner = s.user.id;
  const space = s.spaces.find((w) => w.id === id);
  const profile = z.object({
    name: text,
    industry: text,
    url,
    goal: text,
    metric: text,
  });
  const invalid = {
    error: "Check the fields and use a complete http or https website URL.",
  };
  if (action === "name") {
    const name = text.safeParse(input);
    if (!name.success) return invalid;
    db().prepare("UPDATE users SET name=? WHERE id=?").run(name.data, owner);
  } else if (action === "create" || action === "demo") {
    const details = profile.safeParse(action === "demo" ? trial : input);
    if (!details.success) return invalid;
    const fresh: Space = {
      ...details.data,
      rivals: [],
      trial: false,
      stages: [],
      ...(action === "demo" ? trial : {}),
      id: randomUUID(),
    };
    if (action === "demo" && s.spaces.some((w) => w.trial))
      return { error: "Sample workspace already exists." };
    db()
      .prepare("INSERT INTO spaces VALUES(?,?,?)")
      .run(fresh.id, owner, JSON.stringify(fresh));
    db().prepare("UPDATE users SET active=? WHERE id=?").run(fresh.id, owner);
  } else {
    if (!space) return { error: "Workspace unavailable." };
    if (action === "switch")
      db().prepare("UPDATE users SET active=? WHERE id=?").run(id, owner);
    else {
      if (action === "edit" && !space.trial) {
        const p = profile.safeParse(input);
        if (!p.success) return invalid;
        Object.assign(space, p.data);
      } else if (action === "rivals") {
        const p = z
          .array(z.object({ name: text, url, notes: z.string().max(500) }))
          .max(100)
          .safeParse(input);
        if (!p.success) return invalid;
        space.rivals = p.data;
      } else if (action === "stages" && space.trial) {
        const p = z
          .array(z.string().refine((x) => phases.includes(x)))
          .length(trial.stages.length)
          .safeParse(input);
        if (!p.success) return invalid;
        space.stages = p.data;
      } else return invalid;
      db()
        .prepare("UPDATE spaces SET body=? WHERE owner=? AND id=?")
        .run(JSON.stringify(space), owner, id);
    }
  }
  return { data: await session() };
}
