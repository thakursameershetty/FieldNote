/**
 * Where the demo page's big files (videos, posters, slide deck) are served from.
 * MEDIA_BASE (e.g. https://media.example.com/fieldnote/v5) points them at a CDN; without it,
 * they come from this app's public/ folder, which always keeps a copy.
 */
const base = (process.env.MEDIA_BASE ?? "").replace(/\/+$/, "");
export const media = (path: string) => (base ? `${base}${path}` : path);
