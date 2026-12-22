import { parse } from "csv-parse/sync";
import { safeURL, type Observation } from "../research/types.ts";
export function parseFile(name: string, text: string): Observation[] {
  const source = name.trim().slice(0, 120);
  const content = text.trim();
  if (
    !source ||
    !content ||
    content.includes("\0") ||
    Buffer.byteLength(content) > 512000
  )
    throw Error("Choose a non-empty UTF-8 text file up to 500 KB.");
  if (/\.(md|txt)$/i.test(source)) {
    const paragraphs = content.split(/\r?\n\s*\r?\n/).filter(Boolean);
    if (paragraphs.length > 1000 || paragraphs.some((s) => s.length > 24000))
      throw Error("Use at most 1,000 paragraphs of up to 24,000 characters.");
    return paragraphs.map((body, i) => ({
      body,
      title: source + " · paragraph " + (i + 1),
      source,
      url: "",
    }));
  }
  if (!/\.csv$/i.test(source))
    throw Error("Choose a CSV, TXT or Markdown file.");
  let records: Record<string, string>[];
  try {
    records = parse(content, {
      columns: (names: string[]) => names.map((n) => n.trim().toLowerCase()),
      skip_empty_lines: true,
      trim: true,
      bom: true,
      max_record_size: 25000,
    });
  } catch {
    throw Error("Invalid CSV. Check quotes and column counts.");
  }
  if (!records.length || records.length > 1000)
    throw Error("Use 1 to 1,000 data rows.");
  return records.map((row, i) => {
    const body = row.text?.trim();
    if (!body || body.length > 24000)
      throw Error("Check the text column in row " + (i + 2) + ".");
    const ratingText=(row.rating||row.stars||"").trim();
    const rating=ratingText?Number(ratingText):undefined;
    if(rating!==undefined&&(!Number.isFinite(rating)||rating<1||rating>5))throw Error("Rating must be between 1 and 5 in row "+(i+2)+".");
    return {
      body,
      title: row.title || source + " · row " + (i + 2),
      source: (row.source || source).slice(0, 120),
      url: row.url ? safeURL(row.url).href : "",
      published: (row.date || "").slice(0, 60),
      rating,
    };
  });
}
