import { statSync } from "node:fs";
import path from "node:path";

/**
 * Where the demo page's big files (videos, posters, slide deck) are served from, in order.
 * The player (and each poster) moves down the list when a source fails.
 *
 *  1. Our own CDN (MEDIA_BASE, e.g. https://media.example.com/fieldnote/v12): the fastest.
 *  2. The GitHub repo, pinned to a git tag (MEDIA_TAG), so pushes to main never change what
 *     viewers get: jsDelivr, a CDN, for files it accepts (up to 20 MB, not .pptx), then
 *     GitHub's own raw file server. Raw is slow for a long video, so the main demo video
 *     skips GitHub and goes straight to this app's copy.
 *  3. This app's public/ folder, which always keeps a copy.
 *
 * New media: commit it, tag the commit (git tag media-v15 && git push origin media-v15),
 * and set MEDIA_TAG (or change the default below). A changed video also gets a new file
 * name, so an older copy left on the CDN is never played by mistake.
 */
const REPO = "thakursameershetty/FieldNote";
const tag = process.env.MEDIA_TAG ?? "media-v14";
const clean = (s: string) => s.replace(/\/+$/, "");
const base = clean(process.env.MEDIA_BASE ?? "");

/** jsDelivr refuses files over 20 MB and some types (.pptx); skip it for those. */
function jsDelivrServes(file: string) {
  if (file.endsWith(".pptx")) return false;
  try {
    return statSync(path.join(process.cwd(), "public", file)).size <= 20 * 1024 * 1024;
  } catch {
    return true;
  }
}

function sources(file: string) {
  const list: string[] = [];
  if (base) list.push(`${base}${file}`);
  if (tag) {
    const jsd = jsDelivrServes(file);
    if (jsd) list.push(`https://cdn.jsdelivr.net/gh/${REPO}@${tag}/public${file}`);
    // A video too big for jsDelivr would crawl from raw: this app's copy is faster.
    if (jsd || !file.endsWith(".mp4")) list.push(`https://raw.githubusercontent.com/${REPO}/${tag}/public${file}`);
  }
  list.push(file);
  return list;
}

/** The first place to load a file from. */
export const media = (file: string) => sources(file)[0];
/** Where to try next if that fails, in order. */
export const mediaFallbacks = (file: string) => sources(file).slice(1);
