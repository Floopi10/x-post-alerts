import { ItemView, Notice, Plugin, PluginSettingTab, Setting, TFile, WorkspaceLeaf, normalizePath, requestUrl, type App } from "obsidian";
import { ago, brief, diff, entry, insert, link, parseHandle, parseWords, readProfile, wanted, type Post, type Track } from "./posts";

const VIEW = "x-post-alerts";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

type Item = Post & { read?: boolean };
interface Mirror { tweet?: { text?: string; author?: { name?: string }; media?: { videos?: unknown[]; photos?: { url?: string }[] }; quote?: { text?: string; author?: { screen_name?: string } } } }
interface Data { authors: string[]; minutes: number; folder: string; save: boolean; images: boolean; popup: boolean; reposts: boolean; words: string; tracks: Record<string, Track>; feed: Item[] }
const DEFAULTS: Data = { authors: [], minutes: 5, folder: "X Alerts", save: true, images: true, popup: true, reposts: false, words: "", tracks: {}, feed: [] };

export default class XPostAlerts extends Plugin {
  data: Data = structuredClone(DEFAULTS);
  checking = false;
  nextAt = 0;
  private slow = 1; // grows when X pushes back
  private gone = false;
  private badge!: HTMLElement;

  async onload() {
    this.data = { ...structuredClone(DEFAULTS), ...((await this.loadData()) as Partial<Data> | null) };
    this.registerView(VIEW, (l) => new FeedView(l, this));
    this.addRibbonIcon("bell-ring", "X Post Alerts", () => void this.open());
    this.addCommand({ id: "open", name: "Open the feed", callback: () => void this.open() });
    this.addCommand({ id: "check", name: "Check now", callback: () => void this.check() });
    this.addSettingTab(new Tab(this.app, this));
    this.badge = this.addStatusBarItem();
    this.badge.addClass("xa-badge", "mod-clickable");
    this.badge.onclick = () => void this.open();
    this.refresh();
    this.app.workspace.onLayoutReady(() => { this.nextAt = Date.now() + 5000; });
    this.registerInterval(window.setInterval(() => { if (this.nextAt && Date.now() >= this.nextAt) void this.check(); else this.views().forEach((v) => v.tick()); }, 15000));
  }
  onunload() { this.gone = true; }
  save() { return this.saveData(this.data); }
  private views() { return this.app.workspace.getLeavesOfType(VIEW).map((l) => l.view).filter((v): v is FeedView => v instanceof FeedView); }
  refresh() {
    const n = this.data.feed.filter((p) => !p.read).length;
    this.badge.setText(n ? `X: ${n} new` : "");
    this.views().forEach((v) => v.draw());
  }
  async open() {
    const ws = this.app.workspace; let l: WorkspaceLeaf | null = ws.getLeavesOfType(VIEW)[0] ?? null;
    if (!l) { l = ws.getRightLeaf(false); await l?.setViewState({ type: VIEW, active: true }); }
    if (l) await ws.revealLeaf(l);
  }

  async add(input: string): Promise<boolean> {
    const h = parseHandle(input);
    if (!h) { new Notice("That doesn't look like an X handle."); return false; }
    if (this.data.authors.some((a) => a.toLowerCase() === h.toLowerCase())) { new Notice(`You already follow @${h} here.`); return true; }
    this.data.authors.push(h);
    await this.save(); this.refresh();
    const t = await this.look(h);
    new Notice(t.error ? `@${h}: ${t.error}` : `Watching @${h}. New posts will show up here.`);
    this.refresh();
    return true;
  }
  async remove(h: string) {
    this.data.authors = this.data.authors.filter((a) => a !== h);
    delete this.data.tracks[h.toLowerCase()];
    await this.save(); this.refresh();
  }

  async check() {
    if (this.checking) return;
    this.checking = true; this.refresh();
    let limited = false;
    try {
      for (const [i, h] of [...this.data.authors].entries()) {
        if (this.gone) return;
        if (i) await sleep(2500 + Math.random() * 2500);
        const t = await this.look(h);
        if (t.error === LIMITED) { limited = true; break; } // stop knocking, try again later
      }
    } finally {
      this.slow = limited ? Math.min(this.slow * 2, 8) : 1;
      this.nextAt = Date.now() + Math.max(1, this.data.minutes) * 6e4 * this.slow * (0.9 + Math.random() * 0.2);
      this.checking = false;
      if (!this.gone) this.refresh();
    }
  }

  // One look at one author: fetch the public page, compare with last time, deliver what is new.
  async look(h: string): Promise<Track> {
    const key = h.toLowerCase(), old = this.data.tracks[key];
    let page: Post[] = [], error = "";
    try {
      const r = await requestUrl({ url: `https://x.com/${h}`, headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, throw: false });
      if (r.status === 429 || r.status === 403) error = LIMITED;
      else if (r.status === 404) error = "no such account";
      else if (r.status !== 200) error = `X answered ${r.status}`;
      else {
        page = readProfile(new DOMParser().parseFromString(r.text, "text/html"), h);
        if (!page.length) error = "no public posts on the page";
      }
    } catch { error = "no connection"; }
    const base = old?.last ? old : undefined;
    if (error) return (this.data.tracks[key] = { last: old?.last ?? "", seen: old?.seen ?? [], error, checked: Date.now() });
    const { fresh, next } = diff(base, page);
    for (const p of fresh) {
      if (p.repostedBy && !this.data.reposts) continue;
      const full = await this.complete(p);
      if (!wanted(full, { reposts: this.data.reposts, words: parseWords(this.data.words) })) continue;
      await this.deliver(full, h);
    }
    this.data.tracks[key] = { ...next, checked: Date.now() };
    await this.save();
    return this.data.tracks[key];
  }

  // The page cuts long posts. fxtwitter.com, a free public mirror, has the full text and media.
  private async complete(p: Post): Promise<Post> {
    try {
      const r = await requestUrl({ url: `https://api.fxtwitter.com/i/status/${p.id}`, throw: false }), t = r.status === 200 ? (r.json as Mirror).tweet : undefined;
      if (!t) return p;
      const out: Post = { ...p, name: t.author?.name || p.name, text: t.text || p.text, video: !!t.media?.videos?.length };
      const photos = (t.media?.photos ?? []).map((x) => x.url ?? "").filter((u) => /^https:\/\/pbs\.twimg\.com\//.test(u));
      if (photos.length) out.photos = photos;
      if (t.quote?.text) out.quote = { handle: t.quote.author?.screen_name ?? "", text: t.quote.text };
      return out;
    } catch { return p; }
  }

  private async deliver(found: Post, author: string) {
    const p = found.repostedBy ? { ...found, at: Date.now() } : found; // a repost is news now, not when the original came out
    this.data.feed = [{ ...p }, ...this.data.feed.filter((x) => x.id !== p.id)].sort((a, b) => b.at - a.at).slice(0, 200);
    if (this.data.save) try { await this.write(p, author); } catch (e) { console.error("X Post Alerts", e); new Notice(`Couldn't save a post by @${author}.`); }
    if (this.data.popup) {
      const n = new Notification(p.repostedBy ? `@${author} reposted @${p.handle}` : `${p.name} (@${p.handle})`, { body: brief(p.text || "(no text)", 180) });
      n.onclick = () => { window.open(link(p)); this.mark(p.id); };
    }
    this.refresh();
  }
  private async write(p: Post, author: string) {
    const dir = normalizePath(this.data.folder), path = `${dir}/@${author}.md`, text = entry(p, this.data.images);
    let cur = "";
    for (const part of dir.split("/")) { cur = cur ? `${cur}/${part}` : part; if (!this.app.vault.getAbstractFileByPath(cur)) await this.app.vault.createFolder(cur); }
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) await this.app.vault.process(f, (s) => insert(s, text));
    else await this.app.vault.create(path, insert(`# @${author}\n\nPosts from https://x.com/${author}, newest first.`, text));
  }
  mark(id?: string) { this.data.feed.forEach((p) => { if (!id || p.id === id) p.read = true; }); void this.save(); this.refresh(); }
}
const LIMITED = "X asked to slow down, will retry later";

class FeedView extends ItemView {
  private status!: HTMLElement; private list!: HTMLElement; private chips!: HTMLElement;
  constructor(l: WorkspaceLeaf, private p: XPostAlerts) { super(l); }
  getViewType() { return VIEW; }
  getDisplayText() { return "X Post Alerts"; }
  getIcon() { return "bell-ring"; }
  async onOpen() {
    const el = this.contentEl; el.empty(); el.addClass("xa-root");
    const form = el.createEl("form", { cls: "xa-add" }), inp = form.createEl("input", { type: "text", placeholder: "@handle or profile link" });
    form.createEl("button", { text: "Watch", cls: "mod-cta", attr: { type: "submit" } });
    form.onsubmit = async (e) => { e.preventDefault(); const v = inp.value; if (v.trim() && (await this.p.add(v))) inp.value = ""; };
    this.chips = el.createDiv({ cls: "xa-chips" });
    const bar = el.createDiv({ cls: "xa-bar" });
    this.status = bar.createDiv({ cls: "xa-status" });
    bar.createEl("button", { text: "Check now" }).onclick = () => void this.p.check();
    bar.createEl("button", { text: "Mark all read" }).onclick = () => this.p.mark();
    this.list = el.createDiv();
    this.draw();
  }
  tick() {
    if (!this.status) return;
    const d = this.p.data;
    this.status.setText(this.p.checking ? "Checking…" : !d.authors.length ? "" : this.p.nextAt ? `Next check in ${Math.max(1, Math.ceil((this.p.nextAt - Date.now()) / 6e4))} min` : "");
    this.list.querySelectorAll<HTMLElement>("[data-at]").forEach((e) => e.setText(ago(Number(e.dataset.at))));
  }
  draw() {
    if (!this.list) return;
    const d = this.p.data;
    this.chips.empty();
    for (const h of d.authors) {
      const err = d.tracks[h.toLowerCase()]?.error, c = this.chips.createDiv({ cls: `xa-chip${err ? " is-bad" : ""}`, attr: err ? { "aria-label": err } : {} });
      c.createSpan({ text: `@${h}` });
      c.createEl("button", { text: "×", attr: { "aria-label": `Stop watching @${h}` } }).onclick = () => void this.p.remove(h);
    }
    this.list.empty();
    if (!d.feed.length) this.list.createEl("p", { cls: "xa-empty", text: d.authors.length ? "Nothing new yet. The next post will land here." : "Add someone whose posts you don't want to miss." });
    for (const p of d.feed) {
      const it = this.list.createDiv({ cls: `xa-post${p.read ? "" : " is-new"}` }), top = it.createDiv({ cls: "xa-top" });
      top.createSpan({ cls: "xa-name", text: p.repostedBy ? `@${p.repostedBy} reposted @${p.handle}` : p.name });
      top.createSpan({ cls: "xa-time", text: ago(p.at), attr: { "data-at": String(p.at) } });
      it.createDiv({ cls: "xa-text", text: brief(p.text || "(no text)", 280) });
      const act = it.createDiv({ cls: "xa-act" });
      const go = (text: string, url: string) => { const a = act.createEl("a", { text, href: url }); a.onclick = () => this.p.mark(p.id); };
      go("Open", link(p)); go("Reply", `https://x.com/intent/post?in_reply_to=${p.id}`); go("Quote", `https://x.com/intent/post?url=${encodeURIComponent(link(p))}`);
    }
    this.tick();
  }
}

class Tab extends PluginSettingTab {
  constructor(app: App, private p: XPostAlerts) { super(app, p); }
  display() {
    const el = this.containerEl, d = this.p.data, save = () => this.p.save(); el.empty();
    new Setting(el).setName("Check every, minutes").setDesc("1 is the minimum. With more than ten authors, use 5 or more.").addText((t) => t.setValue(String(d.minutes)).onChange(async (v) => { d.minutes = Math.max(1, parseInt(v, 10) || DEFAULTS.minutes); this.p.nextAt = Math.min(this.p.nextAt || Infinity, Date.now() + d.minutes * 6e4); await save(); }));
    new Setting(el).setName("System notifications").setDesc("Click one to open the post.").addToggle((t) => t.setValue(d.popup).onChange(async (v) => { d.popup = v; await save(); }));
    new Setting(el).setName("Only posts with these words").setDesc("Separate with commas. Leave empty to get everything.").addText((t) => t.setValue(d.words).onChange(async (v) => { d.words = v; await save(); }));
    new Setting(el).setName("Include reposts").addToggle((t) => t.setValue(d.reposts).onChange(async (v) => { d.reposts = v; await save(); }));
    new Setting(el).setName("Save posts to notes").setDesc("One note per author, newest post first.").addToggle((t) => t.setValue(d.save).onChange(async (v) => { d.save = v; await save(); }));
    new Setting(el).setName("Folder").addText((t) => t.setValue(d.folder).onChange(async (v) => { d.folder = v.trim() || DEFAULTS.folder; await save(); }));
    new Setting(el).setName("Show images in notes").setDesc("Loaded from X, not stored in your vault.").addToggle((t) => t.setValue(d.images).onChange(async (v) => { d.images = v; await save(); }));
  }
}
