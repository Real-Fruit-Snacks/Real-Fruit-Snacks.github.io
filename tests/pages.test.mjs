import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const home = "https://rfs.tools/";
const index = read("index.html");
const missing = read("404.html");

test("the front page leads to rfs.tools with and without JavaScript", () => {
  assert.ok(index.includes(`<link rel="canonical" href="${home}">`));
  assert.ok(index.includes(`<noscript><meta http-equiv="refresh" content="0; url=${home}"></noscript>`));
  assert.ok(index.includes(`<a href="${home}">`));
  const [, script] = index.match(/<script>([^]*?)<\/script>/);
  const hash = createHash("sha256").update(script).digest("base64");
  assert.ok(index.includes(`script-src 'sha256-${hash}'`), "Use sha256-" + hash);
  for (const [search, fragment] of [["", ""], ["", "#tool=open-file"], ["?from=a&b=c", "#catalog"], ["?//example.org", ""]]) {
    const opened = [];
    runInNewContext(script, { location: { search, hash: fragment, replace: (url) => opened.push(url) } });
    assert.deepEqual(opened, [home + search + fragment]);
    assert.equal(new URL(opened[0]).origin, new URL(home).origin);
  }
});

test("links go to rfs.tools or to files in this repository", () => {
  for (const [, url] of (index + missing).matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (url.startsWith("/")) assert.ok(existsSync(new URL(".." + url, import.meta.url)), url);
    else assert.equal(new URL(url).origin, new URL(home).origin);
  }
  assert.match(read("robots.txt"), /^Sitemap: https:\/\/rfs\.tools\/sitemap\.xml$/m);
});

async function suggestion(pathname, fetch, theme) {
  const added = [];
  const dataset = {};
  let ready;
  runInNewContext(read("404.js"), {
    location: { pathname },
    fetch,
    localStorage: { getItem: (key) => (key === "rfs-theme" ? theme : null) },
    document: {
      documentElement: { dataset },
      addEventListener: (type, run) => (ready = run),
      createElement: () => ({}),
      querySelector: () => ({ append: (...parts) => added.push(...parts) }),
    },
  });
  await ready();
  assert.equal(dataset.theme, theme);
  return added[1]?.href;
}

test("a mistyped address suggests the project it was meant for", async () => {
  const names = ["screen-mark", "carify", "certapi", "port-sync", "pwn-term", "privacynotes-backup-opener"];
  const list = { tools: names.map((repo) => ({ repo, title: repo })), resources: ["rfs-brand", "rfs-themes"] };
  const fetch = async (url) => {
    assert.equal(url, home + "tools.json");
    return { json: async () => list };
  };
  for (const [path, expected] of [
    ["/Screen_Mark/", "/screen-mark/"],
    ["/scren-mark", "/screen-mark/"],
    ["/carfy/docs/page.html", "/carify/"],
    ["/certap%69x/", "/certapi/"],
    ["/privacynotes/", "/privacynotes-backup-opener/"],
    ["/rfs-theme/", "/rfs-themes/"],
    ["/pwn-shop/", undefined],
    ["/docs/CATALOG.md", undefined],
    ["/a/", undefined],
    ["/%/", undefined],
    ["//", undefined],
  ]) {
    assert.equal(await suggestion(path, fetch), expected, path);
  }
  assert.equal(await suggestion("/carfy/", async () => Promise.reject(new Error("Offline"))), undefined);
  assert.equal(await suggestion("/carfy/", fetch, "light"), "/carify/");
  assert.ok(missing.includes(`connect-src ${new URL(home).origin};`));
});
