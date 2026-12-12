import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { ago, diff, entry, insert, parseHandle, readProfile, timeOf, wanted, type Post } from "../src/posts.ts";

const id = (n: number) => String(2131000000000000000n + BigInt(n));
const art = (h: string, n: number, text: string, extra = "") => `<article><a href="/${h}">x</a><a href="/${h}/status/${id(n)}">1h</a><div dir="auto" lang="en"><span>${text}</span><button>Show more</button></div>${extra}</article>`;
const page = (html: string) => parseHTML(`<html><body>${html}</body></html>`).document as unknown as Document;
const post = (n: number, x: Partial<Post> = {}): Post => ({ id: id(n), handle: "ann", name: "Ann", text: "hi", at: 0, ...x });

test("reads own posts, reposts and skips quoted ones", () => {
  const quote = `<div data-slot="embedded-tweet-frame"><a href="/bob/status/${id(1)}"></a><article><a href="/bob/status/${id(1)}">2d</a><div lang="en">quoted</div></article></div>`;
  const ps = readProfile(page(art("Ann", 5, "first line", quote) + art("bob", 2, "shared") + art("Ann", 5, "dup")), "ann");
  assert.deepEqual(ps.map((p) => [p.handle, p.text, p.repostedBy]), [["Ann", "first line", undefined], ["bob", "shared", "ann"]]);
  assert.equal(ps[0].at, timeOf(id(5)));
});

test("first look sets the starting point and stays silent", () => {
  const r = diff(undefined, [post(3), post(9)]);
  assert.equal(r.fresh.length, 0);
  assert.equal(r.next.last, id(9));
});

test("then only newer posts count, oldest first; an old post pinned later is not news", () => {
  const t = diff(undefined, [post(3), post(9)]).next;
  const r = diff(t, [post(1), post(12), post(11), post(9), post(4, { handle: "bob", repostedBy: "ann" })]);
  assert.deepEqual(r.fresh.map((p) => p.id), [id(4), id(11), id(12)]);
  assert.equal(diff(r.next, [post(12), post(11)]).fresh.length, 0, "never twice");
  assert.equal(diff(r.next, [post(9)]).next.last, id(12), "a deleted post doesn't move the mark back");
});

test("filters", () => {
  assert.equal(wanted(post(1, { repostedBy: "x" }), { reposts: false, words: [] }), false);
  assert.equal(wanted(post(1, { text: "New Claude release" }), { reposts: false, words: ["claude"] }), true);
  assert.equal(wanted(post(1), { reposts: false, words: ["claude"] }), false);
});

test("handles", () => {
  assert.deepEqual(["@ann", "https://x.com/ann?s=20", "x.com/ann/status/1", "two words here", "", "a-b"].map(parseHandle), ["ann", "ann", "ann", "two", "", ""]);
  assert.equal(ago(0, 90 * 6e4), "2h");
});

test("notes: newest first, the user's intro stays, post text can't break the note", () => {
  const a = entry(post(1, { text: "# not a heading\n[[link]] #tag" }), false);
  assert.ok(!/^# /m.test(a) && !a.includes("[[") && a.includes("\\#tag"));
  const n = insert(insert("# @ann\n\nmy own words", a), entry(post(2, { text: "second", at: 6e4 }), false));
  assert.ok(n.startsWith("# @ann\n\nmy own words") && n.indexOf("second") < n.indexOf("not a heading"));
});
