/**
 * Where the demo page's big files (videos, posters, slide deck) are served from, in order:
 *  1. MEDIA_BASE (e.g. https://media.example.com/fieldnote/v5): our own CDN, when set.
 *  2. The GitHub repo through jsDelivr, pinned to a git tag (MEDIA_GITHUB overrides it).
 *     A new media version gets a new tag (git tag media-v14 && git push origin media-v14),
 *     so a cached old copy is never served for new files.
 *  3. This app's public/ folder, which always keeps a copy.
 * The player moves down the list when a source fails.
 */
const GITHUB_DEFAULT = "https://cdn.jsdelivr.net/gh/thakursameershetty/FieldNote@media-v13/public";
const clean = (s: string) => s.replace(/\/+$/, "");
const base = clean(process.env.MEDIA_BASE ?? "");
const github = clean(process.env.MEDIA_GITHUB ?? GITHUB_DEFAULT);

const sources = (path: string) => [base && `${base}${path}`, github && `${github}${path}`, path].filter(Boolean) as string[];

/** The first place to load a file from. */
export const media = (path: string) => sources(path)[0];
/** Where to try next if that fails, in order. */
export const mediaFallbacks = (path: string) => sources(path).slice(1);
