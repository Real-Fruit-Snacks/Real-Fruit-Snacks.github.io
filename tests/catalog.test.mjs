import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, buildSitemap, repositoryNames, validate, previewDimensions, HOST } from "../scripts/build.mjs";
import { compareInventory } from "../scripts/verify-catalog.mjs";

const source = JSON.parse(readFileSync(new URL("../tools.json", import.meta.url), "utf8"));
const inventory = repositoryNames(source).map((name) => ({
  name,
  archived: source.retired.includes(name),
}));

test("every public name appears exactly once, without private projects and forks", () => {
  compareInventory(source, [...inventory, { name: "private-example", private: true }]);
  compareInventory(source, [...inventory, { name: "forked-example", archived: true, fork: true }]);
  assert.throws(() => compareInventory(source, inventory.slice(1)), /Missing from the public account/);
  assert.throws(
    () => compareInventory(source, [...inventory, { name: "new-app", archived: false }]),
    /Missing from the catalog · new-app/,
  );
  const copy = structuredClone(source);
  copy.other.push(copy.tools[0].repo.toUpperCase());
  assert.throws(() => validate(copy), /Duplicate repository/);
});

test("the inventory flags projects that become private or are archived", () => {
  for (const field of ["private", "archived"]) {
    const repos = structuredClone(inventory);
    repos[0][field] = true;
    assert.throws(
      () => compareInventory(source, repos),
      /Missing from the public account|Archive status differs/,
    );
  }
});

test("all project pages have a local example and usable links without JavaScript", () => {
  const html = render(source);
  for (const item of source.tools) {
    assert.ok(html.includes(`id="${item.repo}" class="tool"`));
    assert.ok(html.includes(`src="assets/tools/${item.repo}.svg"`));
    assert.ok(html.includes(`href="${item.site}"`));
    assert.ok(html.includes(`href="https://github.com/Real-Fruit-Snacks/${item.repo}"`));
    for (const mode of ["dark", "light"])
      assert.ok(html.includes(`assets/examples/${item.repo}-${mode}.webp`));
  }
});

test("names without guides stay out of the finder and off the sitemap", () => {
  const data = structuredClone(source);
  data.other.push("listed-name");
  const html = render(data);
  assert.match(html, /<li id="listed-name">listed-name<\/li>/);
  assert.doesNotMatch(html, /data-repo="listed-name"/);
  assert.doesNotMatch(buildSitemap(data), /listed-name/);
});

test("missing pages keep their links and artwork at any path depth", () => {
  const page = readFileSync(new URL("../404.html", import.meta.url), "utf8");
  const html = render(source);
  assert.match(page, /name="robots" content="noindex"/);
  for (const [, path] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const url = new URL(path, HOST + "old/project/page");
    assert.equal(url.origin, new URL(HOST).origin);
    if (url.pathname === "/") {
      if (url.hash) assert.ok(html.includes('id="' + url.hash.slice(1) + '"'));
    } else {
      const file = new URL(".." + url.pathname, import.meta.url);
      assert.ok(readFileSync(file).length);
    }
  }
});

test("both pages start with the same policy and need no inline code", () => {
  const pages = [render(source), readFileSync(new URL("../404.html", import.meta.url), "utf8")];
  const policies = pages.map(
    (html) => html.match(/<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1],
  );
  assert.match(policies[0] ?? "", /^default-src 'none'; script-src 'self'; style-src 'self';/);
  assert.equal(policies[1], policies[0]);
  assert.doesNotMatch(policies[0], /unsafe|https?:|\*/);
  for (const html of pages) {
    // Structured data is not code, so the policy leaves it alone.
    assert.doesNotMatch(html, /<script(?![^>]*(?: src=|application\/ld\+json))/);
    assert.doesNotMatch(html, /<style|<[^>]+ (?:style|on\w+)=/);
    // With a policy in the page, Chrome requests nothing past the first blocking script until it has run.
    const head = html.slice(0, html.indexOf("</head>"));
    assert.doesNotMatch(head.slice(head.search(/<script src="\/?theme\.js/)), /<link|<script defer/);
  }
});

test("the sitemap includes only addresses on the catalog host", () => {
  const wanted = [
    HOST,
    ...[...source.tools, ...source.around].map((t) => t.site).filter((url) => url.startsWith(HOST)),
  ];
  const actual = [...buildSitemap(source).matchAll(/<loc>(.+?)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(actual, wanted);
  assert.equal(new Set(actual).size, actual.length);
});

test("text renders as text in both HTML and structured data", () => {
  const data = structuredClone(source);
  const label = 'A & B </script><b>"quoted"</b>';
  data.tools[0].title = label;
  const html = render(data);
  assert.ok(html.includes("A &amp; B &lt;/script&gt;&lt;b&gt;&quot;quoted&quot;&lt;/b&gt;"));
  const schema = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]);
  assert.equal(schema.mainEntity.itemListElement[0].name, label);
});

test("invalid paths, project addresses and filters cannot enter a build", () => {
  for (const entry of [
    { repo: ".." },
    { repo: "a/b" },
    { site: "https://example.org/" },
    { in: "" },
    { platform: "Browser,Windows" },
    { language: "Go, Go" },
    { preview: null },
    { unused: "obsolete" },
  ]) {
    const data = structuredClone(source);
    Object.assign(data.tools[0], entry);
    assert.throws(() => render(data));
    assert.throws(() => buildSitemap(data));
  }
});

test("each still is paired with its own thumbnail, separate from the six lighting cues", () => {
  const html = render(source);
  const cues = [...html.matchAll(/<button [^>]*data-cue="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(cues).size, cues.length);
  assert.equal(cues.filter((id) => id.startsWith("lx-")).length, 6);
  const cache = html.match(/assets\/rfs-components\.css(\?v=\d+\.\d+\.\d+)/)[1];
  for (const file of ["afterglow", "stillwater", "alpine-day"]) {
    assert.ok(cues.includes(file));
    assert.ok(html.includes(`data-still="assets/landscapes/${file}.webp${cache}"`));
    assert.ok(html.includes(`src="assets/landscapes/${file}-thumb.webp${cache}"`));
    assert.ok(!html.includes(`src="assets/landscapes/${file}.webp`));
  }
});

test("the compact picker shares the selected preview and versioned assets", () => {
  const html = render(source);
  const cache = html.match(/assets\/rfs-components\.css(\?v=\d+\.\d+\.\d+)/)[1];
  assert.match(html, /<select id="tool-picker"[^>]*aria-controls="preview"/);
  for (const button of ["previous", "next"]) {
    assert.ok(html.includes('id="' + button + '" aria-label='));
  }
  assert.equal(html.match(/id="preview"/g).length, 1);
  for (const mode of ["dark", "light"]) {
    assert.ok(html.includes('data-' + mode + '="assets/afterglow-' + mode + '.svg' + cache + '"'));
  }
  const missing = readFileSync(new URL("../404.html", import.meta.url), "utf8");
  for (const path of ["assets/rfs-components.css", "styles.css"]) {
    assert.ok(missing.includes(path + cache));
  }
});

test("each preview has a shared revision, a full-size link and matching dimensions", () => {
  const html = render(source);
  for (const { repo } of source.tools) {
    const base = "assets/examples/" + repo + "-";
    const dark = readFileSync(new URL("../" + base + "dark.webp", import.meta.url));
    const light = readFileSync(new URL("../" + base + "light.webp", import.meta.url));
    const version = "?v=" + createHash("sha256").update(dark).update(light).digest("hex").slice(0, 12);
    const [width, height] = previewDimensions(dark, repo);
    assert.deepEqual(previewDimensions(light, repo), [width, height]);
    assert.ok(html.includes('href="' + base + 'dark.webp' + version + '"'));
    const img = html.split("\n").find((line) => line.includes('src="' + base + 'dark.webp' + version + '"'));
    assert.ok(img?.includes('width="' + width + '" height="' + height + '"'), repo);
    assert.ok(img.includes('data-light="' + base + 'light.webp' + version + '"'), repo);
  }
});

test("the screenshot reader handles extended, lossy and lossless WebP headers", () => {
  const header = Buffer.alloc(30);
  header.write("RIFF");
  header.writeUInt32LE(header.length - 8, 4);
  header.write("WEBPVP8X", 8);
  header.writeUInt32LE(10, 16);
  header.writeUIntLE(1199, 24, 3);
  header.writeUIntLE(799, 27, 3);
  assert.deepEqual(previewDimensions(header), [1200, 800]);
  header[20] = 2;
  assert.throws(() => previewDimensions(header), /still WebP/);
  header.write("VP8 ", 12);
  header.writeUIntBE(0x9d012a, 23, 3);
  header.writeUInt16LE(1144, 26);
  header.writeUInt16LE(543, 28);
  assert.deepEqual(previewDimensions(header), [1144, 543]);
  header.write("VP8L", 12);
  header[20] = 0x2f;
  header.writeUInt32LE((997 << 14) | 1239, 21);
  assert.deepEqual(previewDimensions(header), [1240, 998]);
  assert.throws(() => previewDimensions(header.subarray(0, 24)), /still WebP/);
  header.write("JPEG", 8);
  assert.throws(() => previewDimensions(header), /still WebP/);
});

test("the first view and the stylesheet load light artwork", () => {
  const file = (path) => path.replace(/^\//, "").replace(/\?.*$/, "");
  const size = (path) => readFileSync(new URL("../" + file(path), import.meta.url)).length;
  const html = render(source);
  // Lazy images wait until they are near the view.
  const eager = [...html.matchAll(/<img (?![^>]*loading="lazy")[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(eager.some((path) => path.includes("afterglow-dark-static")));
  const total = [...new Set(eager)].reduce((sum, path) => sum + size(path), 0);
  assert.ok(total <= 200_000, `The first view loads ${total} bytes of images`);
  const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  for (const [, path] of styles.matchAll(/url\("([^"]+)"\)/g)) assert.ok(size(path) <= 200_000, path);
  // Both pages share one portrait.
  const portrait = eager.find((path) => path.includes("rfs-avatar"));
  const missing = readFileSync(new URL("../404.html", import.meta.url), "utf8");
  assert.ok(size(portrait) <= 10_000, portrait);
  assert.ok(missing.includes(`src="/${portrait}"`));
});

test("the build and the verifier also run from a linked folder", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "catalog-"));
  const link = join(folder, "scripts");
  symlinkSync(fileURLToPath(new URL("../scripts", import.meta.url)), link, "junction");
  t.after(() => {
    unlinkSync(link);
    rmdirSync(folder);
  });
  // An unknown option stops both before they read or write a file.
  for (const script of ["build.mjs", "verify-catalog.mjs"]) {
    const { status, stderr } = spawnSync(process.execPath, [join(link, script), "--unknown"], { encoding: "utf8" });
    assert.match(stderr, /Usage/, script);
    assert.equal(status, 2, script);
  }
});
