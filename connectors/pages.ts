import { load } from "cheerio";
import { lookup } from "node:dns/promises";
import { get as http } from "node:http";
import { get as https } from "node:https";
import ipaddr from "ipaddr.js";
import { safeURL, type Observation } from "../research/types.ts";

export function isPublic(ip: string) {
  const addr = ipaddr.process(ip);
  return (
    addr.range() === "unicast" &&
    (addr.kind() === "ipv4" || (addr.toByteArray()[0] & 224) === 32)
  );
}
// Resolve each redirect independently and pin the checked address to the socket.
export async function fetchHTML(
  value: string,
  hops = 0,
): Promise<{ url: URL; html: string }> {
  const url = safeURL(value);
  if (hops > 4) throw Error("Too many redirects.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || !host.includes("."))
    throw Error("Only public websites are supported.");
  const addresses = await lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => !isPublic(a.address)))
    throw Error("Non-public network address blocked.");
  const target = addresses.find((a) => a.family === 4) || addresses[0];
  return new Promise((resolve, reject) => {
    const get = url.protocol === "https:" ? https : http;
    const req = get(
      url,
      {
        agent: false,
        family: target.family,
        lookup: (_h, _o, cb) => cb(null, target.address, target.family),
        signal: AbortSignal.timeout(12000),
        headers: {
          Accept: "text/html,text/plain",
          "User-Agent": "InsightOS/0.2 (public page monitor)",
        },
      },
      (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.destroy();
          try {
            resolve(
              fetchHTML(new URL(res.headers.location, url).href, hops + 1),
            );
          } catch (e) {
            reject(e);
          }
          return;
        }
        if (
          code !== 200 ||
          !/^text\/(html|plain)\b/i.test(res.headers["content-type"] || "")
        ) {
          res.destroy();
          reject(
            Error("HTTP " + code + " · expected a public text or HTML page."),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (b: Buffer) => {
          size += b.length;
          if (size > 4000000) res.destroy(Error("Page exceeds 4 MB."));
          else chunks.push(b);
        });
        res.on("end", () =>
          resolve({ url, html: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    req.on("error", reject);
  });
}
export function extract(url: URL, html: string): Observation {
  const $ = load(html);
  const title = $("title").first().text().trim() || url.hostname;
  const description = $('meta[name="description"]').attr("content") || "";
  $(
    "script,style,noscript,template,svg,nav,footer,form,iframe,[hidden]",
  ).remove();
  $("p,br,h1,h2,h3,h4,li,div,tr,article,section").each((_, el) => {
    $(el).after("\n");
  });
  const lines = [$("main").length ? $("main").text() : $("body").text()]
    .join("")
    .split("\n")
    .map((v) => v.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (
    lines.join(" ").length < 35 ||
    /just a moment|access denied|verify you are human/i.test(title)
  )
    throw Error("No readable public content. Try importing the text.");
  return {
    url: url.href,
    title,
    source: "Public page",
    body: [title, description, ...lines].join("\n"),
  };
}
export async function page(target: string) {
  const { url, html } = await fetchHTML(target);
  return [extract(url, html)];
}
