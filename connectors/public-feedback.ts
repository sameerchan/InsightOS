import { createHash } from "node:crypto";
import { document, elements, children, hasClass, textOf } from "./html.ts";
import { fetchHTML } from "./pages.ts";
import { safeURL, type Observation } from "../research/types.ts";

export const normalizeName = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}]/gu, "");
const clean = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const brandMatch = (value: unknown, brand: string) =>
  normalizeName(clean(value)) === normalizeName(brand);
// App stores often append a product description to the actual brand name.
export function brandedTitle(title: string, brand: string) {
  if (brandMatch(title, brand)) return true;
  const name = brand.trim().toLowerCase();
  const value = title.trim().toLowerCase();
  return !!name && value.startsWith(name) && /^[\s:–—-]/u.test(value.slice(name.length)) &&
    !/\b(?:drivers?|dasher|merchants?|partners?|sellers?|couriers?|business manager|store manager|employee portal|admin console)\b/i.test(value.slice(name.length));
}
function brandedPublisher(publisher: string, brand: string) {
  const suffix = normalizeName(publisher).slice(normalizeName(brand).length);
  return normalizeName(publisher).startsWith(normalizeName(brand)) &&
    /^(?:inc|incorporated|llc|ltd|limited|corp|corporation|company|co|gmbh|sa|ag|plc)?$/.test(suffix);
}
const redact = (text: string) =>
  text
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[email]")
    .replace(/\b(?:\+?\d[\d ()-]{8,}\d)\b/g, "[number]");
type AppEntry = {
  trackId?: unknown;
  trackName?: unknown;
  sellerName?: unknown;
  artistName?: unknown;
  sellerUrl?: unknown;
  trackViewUrl?: unknown;
};
type AppleReview = {
  id?: { label?: string };
  title?: { label?: string };
  content?: { label?: string };
  updated?: { label?: string };
  "im:rating"?: { label?: string };
};
function rating(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : undefined;
}

export function matchApps(
  entries: AppEntry[],
  brand: string,
  website = "",
): Observation[] {
  const host = website ? new URL(website).hostname.replace(/^www\./, "") : "";
  const name = normalizeName(brand);
  return entries
    .flatMap((app) => {
      const id = Number(app.trackId),
        title = clean(app.trackName),
        seller = clean(app.sellerName) || clean(app.artistName);
      if (!Number.isSafeInteger(id) || id <= 0 || !title || !name) return [];
      let official = "";
      try {
        official = safeURL(clean(app.sellerUrl)).origin;
      } catch {}
      const sellerMatch = brandedPublisher(seller, brand);
      const siteMatch =
        !!host &&
        !!official &&
        new URL(official).hostname.replace(/^www\./, "") === host;
      // Match title and publisher or owner-provided website; avoid lookalike apps.
      if (
        !brandedTitle(title, brand)
      )
        return [];
      if (!sellerMatch && !siteMatch) return [];
      return [
        {
          url: "https://apps.apple.com/us/app/id" + id,
          title,
          body: JSON.stringify({ id, seller, official }),
          source: "US App Store app lookup",
        },
      ];
    })
    .slice(0, 3);
}
// Only the public, rendered review cards are collected; no private endpoint or author data.
export function extractGooglePlayReviews(url: URL, html: string, brand: string): Observation[] {
  if (url.hostname !== "play.google.com" || url.pathname !== "/store/apps/details" || !/^[a-z0-9][a-z0-9_.]+$/i.test(url.searchParams.get("id") ?? "")) return [];
  const doc=document(html);
  const title=textOf(elements(doc,e=>e.name==="h1",1)[0]).trim();
  const publisher=textOf(elements(doc,e=>e.name==="a"&&/\/store\/apps\/(?:dev|developer)\?id=/.test(e.attribs.href??""),1)[0]).trim();
  if (!brandedTitle(title, brand) || !brandedPublisher(publisher, brand)) return [];
  const rows: Observation[] = [];
  for (const header of elements(doc,e=>e.name==="header"&&"data-review-id" in e.attribs,30)) {
    const id=header.attribs["data-review-id"]??"";
    const body=redact(textOf(children(header.parent??undefined,e=>hasClass(e,"h3YV2d"))[0]).trim());
    const stars=rating(elements(header,e=>(e.attribs["aria-label"]??"").includes("stars out of five stars"),1)[0]?.attribs["aria-label"]?.match(/Rated ([1-5]) stars/i)?.[1]);
    const dateLabel=textOf(elements(header,e=>hasClass(e,"bp9Aid"),1)[0]).trim();
    const date = Date.parse(dateLabel + " UTC");
    if (!/^[a-z0-9-]{8,80}$/i.test(id) || body.length < 3 || !stars) continue;
    const reviewUrl = new URL(url);
    reviewUrl.searchParams.set("reviewId", id);
    rows.push({url: reviewUrl.href, title: "Google Play review", body, source: "Public review · Google Play US listing (selected)", published: Number.isFinite(date) ? new Date(date).toISOString().slice(0,10) : "", rating: stars});
  }
  return rows;
}
async function appleJSON(url: URL) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(18000),
  });
  if (!response.ok) throw Error("App Store returned HTTP " + response.status);
  if (!response.body) throw Error("No App Store response");
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > 4_000_000) throw Error("App Store response exceeds 4 MB");
      chunks.push(next.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export async function lookupApps(target: string) {
  const { name, website } = JSON.parse(target) as {
    name: string;
    website?: string;
  };
  const url = new URL("https://itunes.apple.com/search");
  url.search = new URLSearchParams({
    term: name,
    country: "us",
    entity: "software",
    limit: "30",
  }).toString();
  const data = await appleJSON(url);
  const apps = matchApps(
    Array.isArray(data.results) ? data.results : [],
    name,
    website,
  );
  return apps;
}
export function decodeAppleReviews(
  entries: AppleReview[],
  id: number,
  country = "us",
): Observation[] {
  return entries
    .flatMap((entry) => {
      const key = clean(entry.id?.label),
        body = redact(clean(entry.content?.label));
      if (!/^\d+$/.test(key) || body.length < 3) return [];
      return [
        {
          url:
            "https://apps.apple.com/" + country + "/app/id" +
            id +
            "?see-all=reviews&reviewId=" +
            key,
          title: clean(entry.title?.label) || "App Store review",
          body,
          source: "Public review · " + country.toUpperCase() + " App Store recent feed",
          published: clean(entry.updated?.label).slice(0, 60),
          rating: rating(entry["im:rating"]?.label),
        },
      ];
    })
    .slice(0, 50);
}
export async function appleReviews(target: string) {
  if (!/^\d{1,15}$/.test(target))
    throw Error("Invalid App Store application ID");
  const id = Number(target);
  async function recent(country: string) {
    const data = await appleJSON(new URL(`https://itunes.apple.com/${country}/rss/customerreviews/page=1/id=${id}/sortby=mostrecent/json`));
    return decodeAppleReviews(Array.isArray(data.feed?.entry) ? data.feed.entry : [], id, country);
  }
  const rows = await recent("us");
  if (rows.length) return rows;
  // Empty US data is a coverage gap. Other public storefronts are separately attributed.
  const alternate: Observation[] = [];
  for (const country of ["gb", "ca", "au"]) {
    try {
      alternate.push(...await recent(country));
    } catch (e) {
      if (/HTTP (?:403|429)/i.test(String(e))) break;
    }
    if (alternate.length >= 30) break;
  }
  if (alternate.length) return alternate.slice(0, 50);
  const listing = await fetchHTML(
    "https://apps.apple.com/us/app/id" + id + "?see-all=reviews",
  );
  if (
    listing.url.hostname !== "apps.apple.com" ||
    !listing.url.pathname.endsWith("/id" + id)
  )
    throw Error("App Store listing identity did not match");
  return extractAppleListing(listing.url, listing.html);
}

// Public listing cards are already rendered in the page. Their order can be featured rather than recent.
export function extractAppleListing(url: URL, html: string): Observation[] {
  const doc=document(html),
    rows: Observation[] = [];
  for (const header of elements(doc,e=>hasClass(e,"review-header"),30)) {
    const card=header.parent?.parent??undefined;
    const content=children(card,e=>hasClass(e,"content")).flatMap(e=>children(e,c=>hasClass(c,"truncate-wrapper")))[0];
    if(!content)continue;
    const body=redact(textOf(content,e=>["button","script","style"].includes(e.name)).replace(/\s+/g," ").trim());
    if (body.length < 15) continue;
    const date=elements(card,e=>e.name==="time"&&"datetime" in e.attribs,1)[0]?.attribs.datetime??"";
    const titleContainer=elements(card,e=>hasClass(e,"title-and-rating-container"),1)[0];
    const title=textOf(elements(titleContainer,e=>hasClass(e,"multiline-clamp"),1)[0]).trim();
    const key = createHash("sha256")
      .update(body + date)
      .digest("hex")
      .slice(0, 16);
    rows.push({
      url: url.href + "#review-" + key,
      title: title || "App Store review",
      body,
      source: "Public review · US App Store listing (featured order possible)",
      published: date,
      rating: rating(elements(card,e=>(e.attribs["aria-label"]??"").includes("out of 5"),1)[0]?.attribs["aria-label"]?.match(/([1-5](?:\.\d+)?)\s+out of 5/i)?.[1]),
    });
  }
  return rows;
}
type ObjectNode = Record<string, unknown>;
function asObject(value: unknown): ObjectNode | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as ObjectNode)
    : undefined;
}
function hasType(node: ObjectNode, type: string) {
  return [node["@type"]]
    .flat()
    .some(
      (x) =>
        x === type ||
        x === "https://schema.org/" + type ||
        x === "http://schema.org/" + type,
    );
}
export function extractPublicReviews(
  url: URL,
  html: string,
  brand: string,
): Observation[] {
  const doc=document(html),
    rows: Observation[] = [];
  const visit = (item: unknown, depth = 0, parentMatch = false) => {
    if (depth > 12 || rows.length >= 50) return;
    if (Array.isArray(item)) {
      for (const child of item.slice(0, 200))
        visit(child, depth + 1, parentMatch);
      return;
    }
    const obj = asObject(item);
    if (!obj) return;
    if (hasType(obj, "Review")) {
      const subject = asObject(obj.itemReviewed);
      // An explicitly different reviewed entity overrides the containing page.
      const matches = obj.itemReviewed
        ? brandMatch(subject?.name ?? obj.itemReviewed, brand)
        : parentMatch;
      const body = redact(clean(obj.reviewBody));
      if (matches && body.length >= 15) {
        const date = clean(obj.datePublished).slice(0, 60);
        const key = createHash("sha256")
          .update(body + date)
          .digest("hex")
          .slice(0, 16);
        rows.push({
          url: url.href + "#review-" + key,
          title: clean(obj.name) || "Public review",
          source: "Public structured review · " + url.hostname,
          body,
          published: date,
          rating: rating(asObject(obj.reviewRating)?.ratingValue),
        });
      }
      return;
    }
    for (const [key, value] of Object.entries(obj)) {
      if (key === "review")
        visit(value, depth + 1, brandMatch(obj.name, brand));
      else if (
        key === "@graph" ||
        key === "mainEntity" ||
        key === "itemListElement" ||
        key === "item"
      )
        visit(value, depth + 1, false);
    }
  };
  for (const script of elements(doc,e=>e.name==="script"&&e.attribs.type==="application/ld+json",30)) {
    try {
      visit(JSON.parse(textOf(script)));
    } catch {}
  }
  return rows;
}
export async function structuredReviews(target: string) {
  const data = JSON.parse(target) as { url: string; name: string };
  const { url, html } = await fetchHTML(data.url);
  if (url.hostname === "play.google.com")
    return extractGooglePlayReviews(url, html, data.name);
  return extractPublicReviews(url, html, data.name);
}
export function pageRole(url: URL, label = "") {
  const path = url.pathname.toLowerCase().replace(/\/$/, ""),
    value = path + " " + label;
  if (/\b(?:blog|partners?|affiliate|careers?|jobs?|ambassador|privacy|terms|press|login|signup|sign-up|compare|alternatives)\b/i.test(path)) return "";
  if (/\b(pricing|plans?|subscription|fees|rates|menu)\b/i.test(value)) return "pricing";
  if (/\b(features|products?|services|solutions|collections?|catalog|shop)\b/i.test(value)) return "features";
  return "";
}
export function extractSiteLinks(url: URL, html: string) {
  const doc=document(html);
  const found = new Map<string, { score: number; row: Observation }>();
  for (const link of elements(doc,e=>e.name==="a"&&"href" in e.attribs)) {
    const label=textOf(link).trim().replace(/\s+/g," ");
    try {
      const u = safeURL(new URL(link.attribs.href, url).href);
      if (
        u.hostname.replace(/^www\./, "") !== url.hostname.replace(/^www\./, "")
      )
        continue;
      const category = pageRole(u, label);
      if (!category || u.pathname === "/") continue;
      const score = (pageRole(u) === category ? 4 : 0) + (u.pathname.split("/").filter(Boolean).length === 1 ? 2 : 0) + (label.toLowerCase() === category ? 2 : 0);
      if ((found.get(category)?.score ?? -1) >= score) continue;
      u.search = "";
      found.set(category, {score, row: {
        url: u.href,
        title: label || category,
        body: category,
        source: "Public website navigation",
      }});
    } catch {}
  }
  return [...found.values()].map((v) => v.row);
}
export async function siteLinks(target: string) {
  const {url, html} = await fetchHTML(target);
  return extractSiteLinks(url, html);
}
