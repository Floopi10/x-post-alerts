// Reading and comparing posts. No Obsidian here, so it can be tested on its own.

export interface Post {
  id: string;
  handle: string; // as X spells it
  name: string;
  text: string;
  at: number; // ms
  repostedBy?: string;
  quote?: { handle: string; text: string };
  photos?: string[];
  video?: boolean;
}

export const timeOf = (id: string) => Number((BigInt(id) >> 22n) + 1288834974657n); // the id itself holds the time
const newer = (a: string, b: string) => (a.length === b.length ? a > b : a.length > b.length);

// A signed-out profile page carries the pinned post and about five latest ones in its HTML.
// It has no test ids, so this leans on what is hard to change: status links and text language tags.
export function readProfile(doc: Document, handle: string): Post[] {
  const me = handle.toLowerCase(), out: Post[] = [];
  for (const a of Array.from(doc.querySelectorAll("article"))) {
    if (a.parentElement?.closest("article")) continue; // a quoted post inside another one
    const mine = (sel: string) => Array.from(a.querySelectorAll(sel)).filter((e) => e.closest("article") === a && !e.closest('[data-slot="embedded-tweet-frame"]'));
    const m = mine('a[href*="/status/"]').map((l) => (l.getAttribute("href") ?? "").match(/^(?:https:\/\/x\.com)?\/(\w+)\/status\/(\d+)$/)).find((x) => x);
    if (!m || out.some((p) => p.id === m[2])) continue;
    const body = mine('[data-testid="tweetText"], div[lang]')[0]?.cloneNode(true) as Element | undefined;
    body?.querySelectorAll("button").forEach((b) => b.remove()); // "Show more"
    const post: Post = { id: m[2], handle: m[1], name: m[1], text: (body?.textContent ?? "").trim(), at: timeOf(m[2]) };
    if (m[1].toLowerCase() !== me) post.repostedBy = handle;
    out.push(post);
  }
  return out;
}

export interface Track { last: string; seen: string[]; error?: string; checked?: number }

// Splits a fresh page into what is new. The first look at an author only sets the starting point.
export function diff(track: Track | undefined, page: Post[]): { fresh: Post[]; next: Track } {
  const own = page.filter((p) => !p.repostedBy), ids = page.map((p) => p.id);
  const top = own.reduce((a, p) => (newer(p.id, a) ? p.id : a), track?.last ?? "0");
  const next: Track = { last: top, seen: [...new Set([...ids, ...(track?.seen ?? [])])].slice(0, 200) };
  if (!track) return { fresh: [], next };
  const seen = new Set(track.seen);
  // A repost keeps the original's old id, so for reposts "not seen before" is the only test.
  // Own posts must also be newer than the last one: a freshly pinned old post is not news.
  const fresh = page.filter((p) => !seen.has(p.id) && (p.repostedBy || newer(p.id, track.last)));
  return { fresh: fresh.sort((a, b) => (newer(a.id, b.id) ? 1 : -1)), next };
}

export const wanted = (p: Post, o: { reposts: boolean; words: string[] }) =>
  (o.reposts || !p.repostedBy) && (!o.words.length || o.words.some((w) => `${p.text} ${p.quote?.text ?? ""}`.toLowerCase().includes(w)));

export const parseHandle = (s: string) => {
  const h = s.trim().replace(/^(https?:\/\/)?(www\.)?(x|twitter)\.com\//i, "").replace(/^@/, "").split(/[/?\s]/)[0];
  return /^\w{1,15}$/.test(h) ? h : "";
};
export const parseWords = (s: string) => s.split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
export const link = (p: Post) => `https://x.com/${p.handle}/status/${p.id}`;
export const brief = (s: string, n: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };

const pad = (n: number) => String(n).padStart(2, "0");
export const stamp = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const ago = (ms: number, now = Date.now()) => { const m = Math.max(0, Math.round((now - ms) / 6e4)); return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };

// Post text goes into the note as quoted lines, so nothing in it can become a heading, a tag or a wikilink block.
const quoted = (s: string, mark: string) => s.replace(/\[\[/g, "[ [").replace(/(^|\s)#(?=\w)/g, "$1\\#").split("\n").map((l) => `${mark} ${l}`.trimEnd()).join("\n");
export function entry(p: Post, images: boolean): string {
  const head = `## ${stamp(p.at)}${p.repostedBy ? ` · reposted @${p.handle}` : ""}`;
  const parts = [head, "", quoted(p.text || "(no text)", ">")];
  if (p.quote) parts.push(">", quoted(`@${p.quote.handle}: ${p.quote.text}`, "> >"));
  if (images) for (const u of p.photos ?? []) parts.push("", `![](${u})`);
  parts.push("", `[Open on X](${link(p)})${p.video ? " · video" : ""}`, "");
  return parts.join("\n");
}
// Newest entry goes first, under whatever the user wrote at the top of the note.
export function insert(note: string, e: string): string {
  const at = note.search(/^## \d{4}-\d{2}-\d{2} \d{2}:\d{2}/m);
  return at < 0 ? `${note.trimEnd()}\n\n${e}` : `${note.slice(0, at)}${e}\n${note.slice(at)}`;
}
