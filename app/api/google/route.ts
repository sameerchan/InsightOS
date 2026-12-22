import { OAuth2Client } from "google-auth-library";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { db, login, cookieFlags } from "../../store";
import { hosted, signupMode } from "../../../runtime/config";
import { allow } from "../../../runtime/guard";
export async function GET(req: NextRequest) {
  const { APP_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!APP_URL || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET)
    return new Response("Google sign-in is unavailable", { status: 404 });
  const ip=hosted()?req.headers.get("x-forwarded-for")?.split(",")[0].trim()||"unknown":"local";
  if(!allow(db(),"google-signin:"+ip,60,600000))return new Response("Too many sign-in requests.",{status:429});
  const oauth = new OAuth2Client(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    new URL("/api/google", APP_URL).href,
  );
  const jar = await cookies(),
    params = req.nextUrl.searchParams;
  if (!params.has("code") && !params.has("error")) {
    const state = randomUUID();
    jar.set("google-state", state, { ...cookieFlags, maxAge: 600 });
    return NextResponse.redirect(
      oauth.generateAuthUrl({
        scope: ["openid", "profile", "email"],
        state,
        prompt: "select_account",
      }),
    );
  }
  const state = jar.get("google-state")?.value;
  jar.delete("google-state");
  const failure = NextResponse.redirect(new URL("/?auth=error", APP_URL));
  if (!state || state !== params.get("state") || !params.get("code"))
    return failure;
  try {
    const { tokens } = await oauth.getToken(params.get("code")!);
    const info = (
      await oauth.verifyIdToken({
        idToken: tokens.id_token!,
        audience: GOOGLE_CLIENT_ID,
      })
    ).getPayload();
    if (!info?.email_verified || !info.email || !info.sub) return failure;
    if(signupMode()==="invite"&&!db().prepare("SELECT id FROM users WHERE google=?").get(info.sub))return failure;
    db()
      .prepare(
        "INSERT OR IGNORE INTO users(id,email,name,google) VALUES(?,?,?,?)",
      )
      .run(
        randomUUID(),
        info.email.toLowerCase(),
        info.name || info.email,
        info.sub,
      );
    const row = db()
      .prepare("SELECT id FROM users WHERE google=?")
      .get(info.sub);
    if (!row) return failure;
    await login(String(row.id));
    return NextResponse.redirect(APP_URL);
  } catch {
    return failure;
  }
}
