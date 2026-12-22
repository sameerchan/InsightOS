import { document, elements, textOf } from "./html.ts";
import { lookup } from "node:dns/promises";
import { get as http } from "node:http";
import { get as https } from "node:https";
import ipaddr from "ipaddr.js";
import { safeURL, productOfferPrefix, type ProductOffer, type Observation } from "../research/types.ts";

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
  const doc=document(html);
  const title=textOf(elements(doc,e=>e.name==="title",1)[0]).trim()||url.hostname;
  const description=elements(doc,e=>e.name==="meta"&&e.attribs.name==="description",1)[0]?.attribs.content||"";
  const offers: ProductOffer[] = [];
  function visit(value: unknown, depth=0) {
    if(depth>12||offers.length>=12||!value||typeof value!=="object")return;
    if(Array.isArray(value)){value.slice(0,100).forEach(v=>visit(v,depth+1));return;}
    const node=value as Record<string,unknown>;
    if([node["@type"]].flat().some(t=>t==="Product"||t==="https://schema.org/Product")&&typeof node.name==="string") {
      for(const offer of [node.offers].flat().slice(0,12)) {
        if(!offer||typeof offer!=="object")continue;
        const o=offer as Record<string,unknown>;
        const currency=String(o.priceCurrency??""), amount=String(o.price??o.lowPrice??""), highAmount=o.highPrice==null?undefined:String(o.highPrice);
        if(!/^[A-Z]{3}$/.test(currency)||!/^\d+(?:\.\d+)?$/.test(amount)||(highAmount&&!/^\d+(?:\.\d+)?$/.test(highAmount)))continue;
        const entry={name:node.name.replace(/\s+/g," ").slice(0,200),currency,amount,highAmount,availability:typeof o.availability==="string"?o.availability.split("/").at(-1):undefined};
        if(!offers.some(existing=>JSON.stringify(existing)===JSON.stringify(entry)))offers.push(entry);
        if(offers.length>=12)break;
      }
    }
    for(const key of ["@graph","mainEntity","itemListElement","item","hasVariant"])visit(node[key],depth+1);
  }
  for(const script of elements(doc,e=>e.name==="script"&&e.attribs.type==="application/ld+json",30)){
    try{visit(JSON.parse(textOf(script)));}catch{}
  }
  const skip=new Set(["script","style","noscript","template","svg","nav","footer","form","iframe"]);
  const main=elements(doc,e=>e.name==="main",1)[0]??elements(doc,e=>e.name==="body",1)[0]??doc;
  const lines = textOf(main,e=>skip.has(e.name)||"hidden" in e.attribs,true)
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
    body: [title, description, ...offers.map(o=>productOfferPrefix+JSON.stringify(o)), ...lines].join("\n"),
  };
}
export async function page(target: string) {
  const { url, html } = await fetchHTML(target);
  return [extract(url, html)];
}
