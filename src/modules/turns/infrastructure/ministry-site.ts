/** Reads the bulletins from the public site of the Ministry of Transport: it has no API, so its pages are parsed. */
import { load, type CheerioAPI } from "cheerio";
import type { RawBulletin } from "../domain/cargo-restriction";

const ORIGIN = "https://mintransporte.gov.co";
const TIMEOUT_MS = 20_000;
/** The largest bulletin so far weighs under 4 MB. */
const MAX_BYTES = 10 * 1024 * 1024;
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; cargo-restrictions/1.0)", Accept: "text/html" };

const BLOCKS = "p, div, li, h1, h2, h3, h4, h5, h6";

/** Text with one line per paragraph. Inline tags add nothing: the site splits even numbers with them. */
function linesOf($: CheerioAPI, element: Parameters<CheerioAPI>[0]): string {
  const copy = $(element).clone();
  copy.find("br").replaceWith("\n");
  copy.find(BLOCKS).append("\n");
  return copy
    .text()
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** The list that follows a heading, wherever the page nests both. */
function roadsAfter($: CheerioAPI, heading: RegExp): string[] {
  const title = $("h2, h3, h4, p, td, div")
    .filter((_, el) => heading.test($(el).text().replace(/\s+/g, " ").trim()))
    .last();
  if (title.length === 0) return [];
  const all = $("*");
  const from = all.index(title);
  const first = $("ol, ul").filter((_, el) => all.index(el) > from).first();
  // A long list may come cut in several <ol>, all inside the same cell.
  const cell = first.closest("td");
  return (cell.length > 0 ? cell : first)
    .find("li")
    .filter((_, li) => $(li).find("li").length === 0)
    .map((_, li) => $(li).text().replace(/\s+/g, " ").trim().replace(/\.$/, ""))
    .get()
    .filter(Boolean);
}

export function parseBulletinPage(html: string): RawBulletin {
  const $ = load(html);
  $("script, style").remove();
  const rows = $("tr")
    .map((_, tr) => {
      const cells = $(tr).children("td, th");
      if (cells.length !== 3) return null;
      const [day, date, schedule] = cells.get().map((cell) => linesOf($, cell));
      if (/^fecha$/i.test(date)) return null;
      return { day: day.replace(/\n/g, " "), date: date.replace(/\n/g, " "), schedule };
    })
    .get();
  return { rows, roads: roadsAfter($, /^v[ií]as a restringir ?:?$/i), exemptRoads: roadsAfter($, /^v[ií]as con excepci[oó]n de restricci[oó]n ?:?$/i) };
}

async function get(url: string, redirect: RequestRedirect): Promise<Response> {
  return fetch(url, { redirect, headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
}

export interface Publication {
  id: number;
  url: string;
  slug: string;
}

/** The site redirects a publication number to its address, or to an error page when there is none. */
export async function findPublication(id: number): Promise<Publication | null> {
  const response = await get(`${ORIGIN}/loader.php?lServicio=Publicaciones&id=${id}`, "manual");
  await response.body?.cancel();
  const location = response.headers.get("location") ?? "";
  if (location.startsWith(`${ORIGIN}/error.php`)) return null;
  const match = /^https:\/\/mintransporte\.gov\.co\/publicaciones\/(\d+)\/([^/?#]+)\/?$/.exec(location);
  if (!match || Number(match[1]) !== id) throw new Error(`unexpected answer for publication ${id}: ${response.status} ${location.slice(0, 200)}`);
  return { id, url: location, slug: match[2] };
}

export async function readPublication({ url }: Pick<Publication, "url">): Promise<RawBulletin> {
  const response = await get(url, "error");
  if (!response.ok) throw new Error(`the bulletin answered ${response.status}: ${url}`);
  const html = await response.text();
  if (html.length > MAX_BYTES) throw new Error(`the bulletin is too large: ${url}`);
  return parseBulletinPage(html);
}
