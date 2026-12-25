// Pages serves static HTML. Generate a complete, navigable catalog even without JavaScript.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HOST = "https://real-fruit-snacks.github.io/";
export const infrastructure = [".github", "Real-Fruit-Snacks", "Real-Fruit-Snacks.github.io"];

export function repositoryNames(data) {
  return [
    ...infrastructure,
    ...data.tools.map((t) => t.repo),
    ...data.around.map((t) => t.repo),
    ...data.other,
    ...data.retired,
  ];
}

// Reject bad destinations before writing either public file. No HTML in data fields.
export function validate(data) {
  for (const key of ["tools", "around", "other", "retired"]) {
    if (!Array.isArray(data[key])) throw Error("Expected an array in " + key);
  }
  if (!data.tools.length) throw Error("The finder needs at least one tool");
  const names = new Set();
  for (const name of repositoryNames(data)) {
    if (typeof name !== "string" || !/^[a-z0-9_.-]{1,100}$/i.test(name) || /^\.+$/.test(name)) {
      throw Error("Invalid repository name");
    }
    if (names.has(name.toLowerCase())) throw Error("Duplicate repository " + name);
    names.add(name.toLowerCase());
  }
  function fields(item, required) {
    for (const key of required) {
      if (typeof item[key] !== "string" || !item[key].trim() || /[\x00-\x1f]/.test(item[key])) {
        throw Error("Missing or invalid " + key + " for " + item.repo);
      }
    }
    const extra = Object.keys(item).filter((k) => !required.includes(k));
    if (extra.length) throw Error("Unexpected field in " + item.repo + " · " + extra.join(", "));
    const expected = item.repo === "rfs.tools" ? "https://rfs.tools/" : HOST + item.repo + "/";
    if (item.site !== expected) throw Error("Check the project URL for " + item.repo);
  }
  const shared = ["repo", "site", "title", "description"];
  for (const t of data.tools) {
    fields(t, [...shared, "in", "out", "platform", "language", "preview", "keywords"]);
    for (const key of ["platform", "language"]) {
      const values = t[key].split(", ");
      if (
        values.some((v) => !v || v !== v.trim() || v.includes(",")) ||
        new Set(values).size !== values.length
      ) {
        throw Error("Use distinct comma-separated values for " + t.repo + " " + key);
      }
    }
  }
  for (const t of data.around) fields(t, shared);
}

export function buildSitemap(data) {
  validate(data);
  const urls = [
    HOST,
    ...[...data.tools, ...data.around].map((t) => t.site).filter((url) => url.startsWith(HOST)),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${url}</loc></url>`).join("\n")}
</urlset>
`;
}

const root = fileURLToPath(new URL("../", import.meta.url));
const owner = "https://github.com/Real-Fruit-Snacks";
const summary = "Find local-first tools for desktop, browser and terminal";
const description =
  "Explore Real-Fruit-Snacks software by platform and language. Preview the apps, see example inputs and outputs, and open project guides and source code.";
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) =>
  `<svg class="rfs-icon" width="20" height="20" aria-hidden="true"><use href="assets/rfs-icons.svg#rfs-i-${n}"></use></svg>`;
const link = (url, label, classes = "") =>
  `<a class="${classes}" href="${escape(url)}">${escape(label)} ${icon("arrow-up-right")}</a>`;
const avatar = (size) =>
  `<img alt="" width="${size}" height="${size}" src="assets/rfs-avatar-dark-128.webp">`;
const cache = "?v=3.3.2";
const stills = [
  ["afterglow", "Dawn"],
  ["stillwater", "Steel"],
  ["alpine-day", "Day"],
].map(([file, label]) =>
  `<button type="button" data-cue="${file}" data-still="assets/landscapes/${file}.webp${cache}" aria-pressed="false"><img class="view-swatch" loading="lazy" alt="" src="assets/landscapes/${file}-thumb.webp${cache}">${label}${icon("check")}</button>`,
).join("\n          ");
const sceneNames = [
  "Blackout",
  "Glacial Steel",
  "Beacon Horizon",
  "Maritime Flame",
  "Warm Frost",
  "Alabaster Day",
];
const cues = ["001", "127", "263", "389", "455", "512"]
  .map(
    (n, i) =>
      `<button type="button" data-cue="lx-${n}" aria-pressed="${i === 2}"><span class="view-swatch" aria-hidden="true"></span>${sceneNames[i]}${icon("check")}</button>`,
  )
  .join("\n          ");

function options(tools, key) {
  return [...new Set(tools.flatMap((t) => t[key].split(", ")))]
    .sort((a, b) => a.localeCompare(b, "en"))
    .map((value) => `<option>${escape(value)}</option>`)
    .join("");
}

// Read the canvas dimensions directly from the WebP header. No browser or image library needed.
export function previewDimensions(image, file) {
  const type = image.toString("ascii", 12, 16);
  if (
    image.length >= 30 &&
    image.toString("ascii", 0, 4) === "RIFF" &&
    image.readUInt32LE(4) === image.length - 8 &&
    image.toString("ascii", 8, 12) === "WEBP"
  ) {
    if (type === "VP8X" && !(image[20] & 2)) {
      return [1 + image.readUIntLE(24, 3), 1 + image.readUIntLE(27, 3)];
    }
    if (type === "VP8L" && image[20] === 0x2f) {
      const dimensions = image.readUInt32LE(21);
      return [1 + (dimensions & 0x3fff), 1 + ((dimensions >>> 14) & 0x3fff)];
    }
    if (type === "VP8 " && image.readUIntBE(23, 3) === 0x9d012a) {
      return [image.readUInt16LE(26) & 0x3fff, image.readUInt16LE(28) & 0x3fff];
    }
  }
  throw Error("Expected a still WebP preview · " + file);
}

function previewPair(repo) {
  // Switching themes changes the filename and keeps the same revision for both previews.
  const hash = createHash("sha256");
  const [dark, light] = ["dark", "light"].map((theme) => {
    const file = `assets/examples/${repo}-${theme}.webp`;
    const image = readFileSync(resolve(root, file));
    hash.update(image);
    return previewDimensions(image, file);
  });
  const [width, height] = dark;
  if (!width || !height || width !== light[0] || height !== light[1]) {
    throw Error("Match the two screenshot sizes · " + repo);
  }
  return { width, height, revision: "?v=" + hash.digest("hex").slice(0, 12) };
}

function toolRow(t) {
  const preview = previewPair(t.repo);
  const name = escape(t.title),
    key = escape(t.repo);
  return `<li id="${key}" class="tool" data-repo="${key}" data-platform="${escape(t.platform)}" data-language="${escape(t.language)}" data-terms="${escape(t.keywords)}">
          <div class="tool-face">
            <img src="assets/tools/${key}.svg" width="48" height="48" alt="">
            <div><h3>${name}</h3><p>${escape(t.description)}</p></div>
            ${icon("chevron-right")}
          </div>
          <div class="tool-detail">
            <header class="tool-title">
              <div>
                <h3>${name}</h3>
                <p><span>${escape(t.platform)}</span> · <span class="language">${escape(t.language)}</span></p>
              </div>
              <button type="button" class="rfs-btn rfs-btn-ghost copy-link js" aria-label="Copy link to ${name}" title="Copy link to ${name}">${icon("link")}<span>Copy link</span></button>
            </header>
            <a class="sample" href="assets/examples/${key}-dark.webp${preview.revision}" aria-label="Enlarge ${name} example">
              <img width="${preview.width}" height="${preview.height}" alt="${escape(t.preview)}" loading="lazy" decoding="async" src="assets/examples/${key}-dark.webp${preview.revision}" data-light="assets/examples/${key}-light.webp${preview.revision}">
              <span class="enlarge" aria-hidden="true">${icon("search")}</span>
            </a>
            <dl class="example">
              <div><dt>Input</dt><dd>${escape(t.in)}</dd></div>
              <div><dt>Output</dt><dd>${escape(t.out)}</dd></div>
            </dl>
            <div class="tool-links">
              ${link(t.site, ["identity-gen", "open-file"].includes(t.repo) ? "Open app" : "Project page", "rfs-btn rfs-btn-beacon")}
              ${link(owner + "/" + t.repo, "Source", "rfs-btn rfs-btn-outline")}
              <button type="button" class="rfs-btn rfs-btn-ghost clone js" aria-label="Clone ${name}">${icon("terminal")} Clone</button>
            </div>
          </div>
        </li>`;
}

function resource(t) {
  const artwork = t.repo === "rfs-themes"
    ? '<img src="assets/rfs-themes.svg" alt="" width="44" height="44">'
    : icon(t.repo === "rfs-brand" ? "book" : "globe");
  return `<li>
          <a href="${escape(t.site)}">
            <span class="resource-icon">${artwork}</span>
            <div><h3>${escape(t.title)} ${icon("arrow-up-right")}</h3><p>${escape(t.description)}</p></div>
          </a>
        </li>`;
}

export function render(data) {
  validate(data);
  const named = data.tools;
  const other = [...data.other, ...data.retired].sort();
  const schema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Real-Fruit-Snacks tool catalog",
    url: HOST,
    description,
    image: HOST + "docs/assets/social-dark.png" + cache,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: named.length,
      itemListElement: named.map((t, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: t.title,
        description: t.description,
        url: t.site,
      })),
    },
  };
  return `<!doctype html>
<!-- Generated by scripts/build.mjs from tools.json. -->
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; manifest-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark">
  <meta name="theme-color" content="#050507">
  <title>Real-Fruit-Snacks — ${summary}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${HOST}">
  <link rel="icon" href="favicon.ico" sizes="16x16 32x32 48x48">
  <link rel="icon" href="favicon-16.png" type="image/png" sizes="16x16">
  <link rel="icon" href="favicon-32.png" type="image/png" sizes="32x32">
  <link rel="icon" href="favicon-48.png" type="image/png" sizes="48x48">
  <link rel="icon" href="icon.svg" type="image/svg+xml" sizes="any">
  <link rel="apple-touch-icon" href="apple-touch-icon.png">
  <link rel="manifest" href="manifest.webmanifest">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${HOST}">
  <meta property="og:site_name" content="Real-Fruit-Snacks">
  <meta property="og:title" content="Real-Fruit-Snacks tool catalog">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${HOST}docs/assets/social-dark.png${cache}">
  <meta property="og:image:alt" content="The tool catalog beside a sunrise over a lake and steel blue mountains.">
  <meta property="og:image:width" content="1280">
  <meta property="og:image:height" content="640">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="Real-Fruit-Snacks tool catalog">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${HOST}docs/assets/social-dark.png${cache}">
  <meta name="twitter:image:alt" content="The tool catalog beside a sunrise over a mountain lake.">
  <!-- rfs:jsonld -->
  <script type="application/ld+json">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>
  <!-- /rfs:jsonld -->
  <link rel="preload" href="assets/afterglow-dark-static.webp${cache}" as="image" fetchpriority="high">
  <link rel="preload" href="assets/fonts/big-shoulders-stencil-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="assets/fonts/albert-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="assets/rfs-fonts.css">
  <link rel="stylesheet" href="assets/rfs.css${cache}">
  <link rel="stylesheet" href="assets/rfs-components.css${cache}">
  <link rel="stylesheet" href="styles.css${cache}">
  <script defer src="assets/rfs-motion.js${cache}"></script>
  <script defer src="app.js${cache}"></script>
  <script src="theme.js${cache}" data-finder></script>
</head>
<body class="rfs-shell">
  <a class="skip" href="#catalog">Skip to tools</a>
  <header class="rfs-shell-header">
    <div class="wrap mast">
      <a class="brand" href="#top">${avatar(38)}<span>Real-Fruit-Snacks</span></a>
      <nav class="navigation" aria-label="Main">
        <a href="#catalog">Tools</a>
        <a href="#resources">Resources</a>
        <a href="#standards">About</a>
      </nav>
      <div class="actions">
        ${link(owner, "GitHub", "github")}
        <button type="button" id="theme" hidden class="rfs-btn rfs-btn-ghost" aria-label="Switch to light theme">${icon("sun")}${icon("moon")}</button>
        <button type="button" id="menu" class="rfs-btn rfs-btn-ghost js" aria-controls="mobile-links" aria-expanded="false" aria-label="Open navigation">${icon("menu")}${icon("close")}</button>
      </div>
    </div>
    <nav id="mobile-links" aria-label="Mobile" hidden>
      <a href="#catalog">Tools</a><a href="#resources">Resources</a><a href="#standards">About</a>${link(owner, "GitHub")}
    </nav>
  </header>
  <div class="rfs-scroll-region" id="page-scroll">
    <main tabindex="0" aria-label="Tool catalog">
      <section class="hero" id="top" aria-labelledby="main-heading" tabindex="-1" data-cue="lx-263">
        <div class="sky" aria-hidden="true">
          <img width="1600" height="800" fetchpriority="high" class="only-dark" alt="" src="assets/afterglow-dark-static.webp${cache}">
          <img width="1600" height="800" loading="lazy" class="only-light" alt="" src="assets/afterglow-light-static.webp${cache}">
        </div>
        <div class="wrap hero-content">
          <div class="intro">
            <p class="eyebrow">Built local-first</p>
            <h1 id="main-heading" tabindex="-1">Tool catalog</h1>
            <p class="lead">Mark up a screenshot, study a chess position or see what’s filling a drive. Find tools for your desktop, browser or terminal.</p>
            <div class="hero-links">
              <a class="rfs-btn rfs-btn-beacon" id="primaryAction" href="#catalog">Explore ${named.length} tools ${icon("arrow-right")}</a>
              <a class="rfs-btn rfs-btn-outline" href="#repositories">All repositories</a>
            </div>
          </div>
          <div class="landscape js" role="group" aria-label="Afterglow landscape">
            <button type="button" id="play" title="Play Afterglow" data-dark="assets/afterglow-dark.svg${cache}" data-light="assets/afterglow-light.svg${cache}">${icon("play")}${icon("pause")}<span>Play Afterglow</span></button>
            <a id="wallpapers" hidden title="Browse wallpapers" href="${HOST}rfs-brand/#library"><span>Wallpapers</span> ${icon("arrow-up-right")}</a>
            <button type="button" id="lighting" aria-haspopup="dialog" aria-label="Choose a landscape" title="Choose a landscape">${icon("sliders")}</button>
          </div>
          <p class="sr" id="play-state" role="status"></p>
        </div>
      </section>
      <section class="wrap section" aria-labelledby="tools-heading" id="catalog" tabindex="-1">
        <div class="finder">
          <div class="section-title">
            <h2 id="tools-heading">Find a tool</h2>
            <span class="count js" aria-hidden="true">${named.length} of ${named.length}</span>
          </div>
          <div class="filters js" role="search" aria-label="Filter tools">
            <div class="search">
              ${icon("search")}
              <input type="search" id="tool-search" aria-label="Search tools" placeholder="Search tools" autocomplete="off" maxlength="120" aria-keyshortcuts="Control+/ Meta+/">
              <kbd aria-hidden="true">Ctrl /</kbd>
              <button aria-label="Clear search" type="button" id="clear" hidden>${icon("close")}</button>
            </div>
            <label class="select"><span class="sr">Filter by platform</span><select id="platform"><option value="">All platforms</option>${options(named, "platform")}</select>${icon("chevron-down")}</label>
            <label class="select"><span class="sr">Filter by language</span><select id="language"><option value="">All languages</option>${options(named, "language")}</select>${icon("chevron-down")}</label>
          </div>
        </div>
        <p role="status" id="matches" class="sr"></p>
        <p class="sr js" id="tool-help">Choose a project to see an example and links. Use the up and down arrows to move through tools.</p>
        <div id="directory">
          <ul class="tools" aria-label="Tools" aria-describedby="tool-help">
        ${named.map(toolRow).join("\n        ")}
          </ul>
          <div id="picker" class="js" role="group" aria-label="Browse tools" hidden>
            <button type="button" class="rfs-btn" id="previous" aria-label="Previous tool" title="Previous tool">${icon("arrow-left")}</button>
            <label class="current-tool">
              <img alt="" width="36" height="36">
              <span aria-hidden="true"></span>${icon("chevron-down")}
              <select id="tool-picker" aria-label="Choose a tool" aria-controls="preview"></select>
            </label>
            <button type="button" class="rfs-btn" id="next" aria-label="Next tool" title="Next tool">${icon("arrow-right")}</button>
            <p class="tool-summary"></p>
          </div>
          <aside id="preview" aria-label="Selected tool" hidden></aside>
        </div>
        <div id="empty" hidden>
          ${icon("search")}<h3>No matching tools</h3>
          <p>Try a different name or remove a filter.</p>
          <button type="button" id="reset" class="rfs-btn rfs-btn-outline">Clear all filters</button>
        </div>
      </section>
      <section class="wrap section" aria-labelledby="resources-heading" id="resources" tabindex="-1">
        <h2 id="resources-heading">More from RFS</h2>
        <ul class="resources">
        ${data.around.map(resource).join("\n        ")}
        </ul>
      </section>
      <section class="wrap section" id="standards" aria-labelledby="principles" tabindex="-1">
        <p class="eyebrow">About the projects</p>
        <h2 id="principles">What local-first means here</h2>
        <div class="principles">
          <article>${icon("cpu")}<h3>Work on your device</h3><p>These tools run in your browser, terminal or desktop. Online services such as GitHub and Amazon may require their own accounts.</p></article>
          <article>${icon("shield-check")}<h3>Choose what connects</h3><p>The catalog filters run in this tab. The site has no analytics or sign-in. Check each project’s guide for the services it uses.</p></article>
          <article>${icon("file-code")}<h3>Inspect the source</h3><p>Open a project’s repository to read the code, review changes and find setup instructions. Use the project page for current downloads.</p></article>
        </div>
      </section>
      <section class="wrap section" id="repositories" tabindex="-1" aria-labelledby="repos-heading">
        <div class="section-title">
          <h2 id="repos-heading">Repository index</h2>
          ${link(owner + "?tab=repositories", "View on GitHub", "text-link")}
        </div>
        <div class="repo-group">
          <h3>Tools and resources</h3>
          <ul class="repos">
            ${[...named, ...data.around]
              .map((t) => t.repo)
              .concat(infrastructure)
              .sort((a, b) => a.localeCompare(b, "en"))
              .map((name) => `<li>${link(owner + "/" + name, name)}</li>`)
              .join("\n            ")}
          </ul>
        </div>
        ${
          other.length
            ? `<div class="repo-group">
          <h3>Other public repositories</h3>
          <ul class="repos other">
            ${other.map((name) => `<li id="${escape(name)}">${escape(name)}</li>`).join("\n            ")}
          </ul>
        </div>`
            : ""
        }
      </section>
    </main>
    <footer class="wrap">
      <a class="brand" href="#top">${avatar(32)}Real-Fruit-Snacks</a>
      <a href="${owner}/Real-Fruit-Snacks.github.io">Catalog source</a>
      <a href="${owner}/Real-Fruit-Snacks.github.io/issues">Report an issue</a>
      <a href="#top">Back to top ${icon("arrow-right")}</a>
    </footer>
  </div>

  <dialog class="rfs-dialog" id="lightbox" aria-labelledby="view-title">
    <div class="dialog-bar">
      <h2 id="view-title">Example</h2>
      <button type="button" class="rfs-btn rfs-btn-outline" id="zoom" aria-label="Actual size">${icon("search")} <span>Actual size</span></button>
      <button type="button" class="rfs-btn rfs-btn-ghost close" autofocus aria-label="Close preview">${icon("close")}</button>
    </div>
    <div class="image-pan" tabindex="0" role="region" aria-label="Project image">
      <img alt="" id="full-size">
    </div>
  </dialog>

  <dialog class="rfs-dialog" id="copy-box" aria-labelledby="copy-title">
    <div class="dialog-bar">
      <h2 id="copy-title">Clone</h2>
      <button class="rfs-btn rfs-btn-ghost close" type="button" aria-label="Close" autofocus>${icon("close")}</button>
    </div>
    <div class="dialog-body">
      <p id="copy-help">Run this command in a terminal with Git installed.</p>
      <div class="rfs-code-card">
        <div class="rfs-code-head"><span id="language-name">Shell</span><button class="rfs-btn rfs-btn-ghost" id="copy" type="button">${icon("copy")} Copy</button></div>
        <pre tabindex="0" aria-describedby="copy-help"><code id="command"></code></pre>
      </div>
      <p class="status" id="copy-result" role="status"></p>
    </div>
  </dialog>

  <dialog class="rfs-dialog" id="scenes" aria-labelledby="scene-title">
    <div class="dialog-bar">
      <h2 id="scene-title">Choose a landscape</h2>
      <button type="button" class="rfs-btn rfs-btn-ghost close" autofocus aria-label="Close landscape options">${icon("close")}</button>
    </div>
    <div class="dialog-body">
      <p>This changes the lake scene only. The catalog keeps its current theme.</p>
      <h3 id="still-heading">Still landscapes</h3>
      <div class="looks photos" role="group" aria-labelledby="still-heading">
          ${stills}
      </div>
      <h3 id="illustration-heading">Afterglow illustration</h3>
      <div class="looks" role="group" aria-labelledby="illustration-heading">
          ${cues}
      </div>
    </div>
  </dialog>
  <div id="toast" role="status" class="rfs-toast is-ok" hidden></div>
</body>
</html>
`;
}

// Node resolves links in the module address, so resolve them in the command as well.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some((n) => !["--help", "-h"].includes(n))) {
    console.error("[x] Usage · node scripts/build.mjs");
    process.exitCode = 2;
  } else if (args.length) {
    console.log(
      "[i] Run node scripts/build.mjs to regenerate index.html and sitemap.xml from tools.json.",
    );
  } else {
    try {
      const data = JSON.parse(readFileSync(resolve(root, "tools.json"), "utf8"));
      const html = render(data);
      const sitemap = buildSitemap(data);
      writeFileSync(resolve(root, "index.html"), html);
      writeFileSync(resolve(root, "sitemap.xml"), sitemap);
      console.log("[ok] Built index.html and sitemap.xml from tools.json");
    } catch (error) {
      console.error("[x] Catalog build failed.", error.message);
      process.exitCode = 1;
    }
  }
}
