/**
 * Where the demo page's big files (videos, posters, slide deck) are served from, in order:
 *  1. MEDIA_BASE (e.g. https://media.example.com/fieldnote/v5): our own CDN, when set.
 *  2. The GitHub repo, pinned to a git tag, first through jsDelivr (a CDN, but it refuses files
 *     over 20 MB and some types such as .pptx), then GitHub's own raw file server (any size).
 *     A new media version gets a new tag (git tag media-v14 && git push origin media-v14,
 *     then MEDIA_TAG), so a cached old copy is never served for new files.
 *  3. This app's public/ folder, which always keeps a copy.
 * The player moves down the list when a source fails.
 */
const REPO = "thakursameershetty/FieldNote";
const tag = process.env.MEDIA_TAG ?? "media-v13";
const clean = (s: string) => s.replace(/\/+$/, "");
const base = clean(process.env.MEDIA_BASE ?? "");
const github = tag ? [`https://cdn.jsdelivr.net/gh/${REPO}@${tag}/public`, `https://raw.githubusercontent.com/${REPO}/${tag}/public`] : [];

const sources = (path: string) => [base, ...github].filter(Boolean).map((b) => `${b}${path}`).concat(path);

/** The first place to load a file from. */
export const media = (path: string) => sources(path)[0];
/** Where to try next if that fails, in order. */
export const mediaFallbacks = (path: string) => sources(path).slice(1);
