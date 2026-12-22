export function hosted() {
  return process.env.INSIGHT_HOSTED === "1";
}
export function signupMode(): "local" | "invite" | "google" {
  const value = process.env.INSIGHT_SIGNUP_MODE;
  if (value === "invite" || value === "google") return value;
  return hosted() ? "google" : "local";
}
export function searchProvider(): "exa" | "reach" | "off" {
  const value = process.env.INSIGHT_SEARCH_PROVIDER;
  if (value === "exa" || value === "reach" || value === "off") return value;
  return hosted() ? process.env.EXA_API_KEY ? "exa" : "off" : "reach";
}
export function googleConfigured() {
  return !!(process.env.APP_URL && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}
export function validateRuntime() {
  if (!hosted()) return;
  const url = URL.parse(process.env.APP_URL ?? "");
  if (!url || url.protocol !== "https:" || url.href !== url.origin + "/" || url.username || url.password)
    throw Error("Hosted mode requires APP_URL set to the public HTTPS origin without a path.");
  if (signupMode() === "google" && !googleConfigured())
    throw Error("Configure Google OAuth or choose invite signup for hosted mode.");
  if (signupMode() === "invite" && (process.env.INSIGHT_INVITE_CODE?.length ?? 0) < 24)
    throw Error("Hosted invite signup requires INSIGHT_INVITE_CODE of at least 24 characters.");
  if (searchProvider() === "reach") throw Error("Hosted mode supports isolated Exa search or direct sources only.");
  if (searchProvider() === "exa" && !process.env.EXA_API_KEY) throw Error("EXA_API_KEY is required for Exa search.");
}
