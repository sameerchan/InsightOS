"use server";
import { randomUUID, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { db, login, session, signOut, recentSession, removeWorkspaceData } from "./store";
import { trial, phases, type Space } from "./model";
import { changeExperiment } from "./experiment-actions";
import { getState } from "../intelligence/store";
import { transaction } from "../research/storage";
import { headers } from "next/headers";
import { hosted, signupMode } from "../runtime/config";
import { allow, validOrigin } from "../runtime/guard";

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
  if(mode!=="register"&&mode!=="login")return "Invalid sign-in request.";
  const requestHeaders=await headers();
  if(hosted()&&!validOrigin(requestHeaders))return "Request origin mismatch.";
  const email = z.string().trim().email().max(254).safeParse(form.get("email"));
  const password = z.string().min(10).max(128).safeParse(form.get("password"));
  if (!email.success || !password.success)
    return "Enter a valid email and a password of 10–128 characters.";
  const address = email.data.toLowerCase();
  const ip=hosted()?requestHeaders.get("x-forwarded-for")?.split(",")[0].trim()||"unknown":"local";
  const permit=transaction(db(),()=>allow(db(),"auth-ip:"+ip,60,600000)&&allow(db(),"auth-address:"+address,8,900000));
  if(!permit)return "Too many sign-in attempts. Try again later.";
  if(mode==="register") {
    if(signupMode()==="google")return "Create an account using Google sign-in.";
    if(signupMode()==="invite"){
      const supplied=typeof form.get("invite")==="string"?String(form.get("invite")):"";
      const expected=process.env.INSIGHT_INVITE_CODE??"";
      const left=Buffer.from(supplied),right=Buffer.from(expected);
      if(!right.length||left.length!==right.length||!timingSafeEqual(left,right))return "Registration is unavailable. Check the invite code.";
    }
    if(!allow(db(),"register-ip:"+ip,10,3600000))return "Too many registration attempts. Try again later.";
  }
  const user = db()
    .prepare("SELECT id,secret FROM users WHERE email=?")
    .get(address);
  const salt =
    mode === "register"
      ? randomBytes(16).toString("hex")
      : String(user?.secret || "00000000000000000000000000000000:").split(":")[0];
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
      return "Unable to register. Try signing in or check your details.";
    await login(id);
  } else {
    const stored=Buffer.from(String(user?.secret??":").split(":")[1]??"","hex");
    if (!user||stored.length!==key.length||!timingSafeEqual(key,stored))
      return "Incorrect email or password.";
    await login(String(user.id));
  }
  return "";
}
export async function logout() {
  if(hosted()&&!validOrigin(await headers()))return;
  await signOut();
}
export async function change(action: string, id: string, input: unknown) {
  if(hosted()&&!validOrigin(await headers()))return {error:"Request origin mismatch."};
  const s = await session();
  if (!s) return { error: "Session expired. Reload to sign in." };
  const owner = s.user.id;
  if(!allow(db(),"workspace-write:"+owner,100,300000))return {error:"Too many changes. Try again shortly."};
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
  if(action==="delete_account") {
    if(typeof input!=="string"||input!==s.user.email)return {error:"Enter your exact account email to confirm deletion."};
    if(!await recentSession(owner))return {error:"Sign out and sign in again to confirm account deletion."};
    transaction(db(),()=>{
      const spaces=db().prepare("SELECT id FROM spaces WHERE owner=?").all(owner);
      for(const row of spaces)removeWorkspaceData(String(row.id),owner);
      db().prepare("DELETE FROM sessions WHERE owner=?").run(owner);
      db().prepare("DELETE FROM users WHERE id=?").run(owner);
    });
    await signOut();
    return {data:null};
  } else if(action==="delete_workspace") {
    if(!space||input!==space.name)return {error:"Enter the exact workspace name to confirm deletion."};
    const removed=transaction(db(),()=>{
      const row=db().prepare("SELECT body FROM spaces WHERE id=? AND owner=?").get(id,owner);
      return !!row&&JSON.parse(String(row.body)).name===input&&removeWorkspaceData(id,owner);
    });
    if(!removed)return {error:"Workspace changed. Refresh before deleting."};
  } else if (action === "name") {
    const name = text.safeParse(input);
    if (!name.success) return invalid;
    db().prepare("UPDATE users SET name=? WHERE id=?").run(name.data, owner);
  } else if (
    action === "create" ||
    action === "demo" ||
    action === "auto_create"
  ) {
    const incoming =
      action === "auto_create"
        ? z
            .object({
              name: text,
              url,
              industry: z.string().trim().max(100).optional(),
            })
            .safeParse(input)
        : undefined;
    if (incoming && !incoming.success) return invalid;
    const defaults = incoming?.success
      ? {
          ...incoming.data,
          industry: incoming.data.industry || "General business",
          goal: "Improve customer experience",
          metric: "Customer satisfaction",
        }
      : input;
    const details = profile.safeParse(action === "demo" ? trial : defaults);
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
    const created=transaction(db(), () => {
      if(!db().prepare("SELECT 1 FROM users WHERE id=?").get(owner))return false;
      const count=Number(db().prepare("SELECT count(*) n FROM spaces WHERE owner=?").get(owner)?.n);
      if(count>=10)return false;
      if(action==="demo"&&db().prepare("SELECT 1 FROM spaces WHERE owner=? AND json_extract(body,'$.trial')=1").get(owner))return false;
      db()
        .prepare("INSERT INTO spaces VALUES(?,?,?)")
        .run(fresh.id, owner, JSON.stringify(fresh));
      db().prepare("UPDATE users SET active=? WHERE id=?").run(fresh.id, owner);
      if (action === "auto_create")
        db().prepare("INSERT INTO autopilot(space) VALUES(?)").run(fresh.id);
      return true;
    });
    if(!created)return {error:"Workspace limit reached or sample workspace already exists."};
  } else {
    if (!space) return { error: "Workspace unavailable." };
    if (action === "switch")
      db().prepare("UPDATE users SET active=? WHERE id=?").run(id, owner);
    else {
      const before = JSON.stringify(space);
      const failure = transaction(db(), () => {
        if (action === "experiment") {
          const error = changeExperiment(space, input, () =>
            getState(db(), space),
          );
          if (error) return { error };
        } else if (action === "edit" && !space.trial) {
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
        const saved = db()
          .prepare("UPDATE spaces SET body=? WHERE owner=? AND id=? AND body=?")
          .run(JSON.stringify(space), owner, id, before);
        if (!saved.changes)
          return { error: "Workspace changed. Reload and try again." };
      });
      if (failure) return failure;
    }
  }
  return { data: await session() };
}
