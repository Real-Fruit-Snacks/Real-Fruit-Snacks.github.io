// Local checks need only Node. The optional inventory check uses the public GitHub endpoint.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSitemap, render, repositoryNames, HOST } from "./build.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(resolve(root, file), "utf8");

export function compareInventory(data, repos) {
  const expected = new Set(repositoryNames(data));
  const actual = new Map(repos.filter((r) => !r.private).map((r) => [r.name, r.archived]));
  const problems = [];
  for (const name of expected) {
    if (!actual.has(name)) problems.push("Missing from the public account · " + name);
    else if (actual.get(name) !== data.retired.includes(name)) {
      problems.push("Archive status differs · " + name);
    }
  }
  for (const name of actual.keys()) {
    if (!expected.has(name)) problems.push("Missing from the catalog · " + name);
  }
  if (problems.length) throw Error(problems.join("\n[x] "));
}

function publicRepos() {
  const output = execFileSync(
    "gh",
    [
      "api",
      "--paginate",
      "users/Real-Fruit-Snacks/repos?type=owner&per_page=100",
      "--jq",
      ".[] | [.name, .archived, .private] | @tsv",
    ],
    { encoding: "utf8" },
  );
  return output
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const [name, archived, hidden] = line.split("\t");
      if (!name || !["true", "false"].includes(archived) || hidden !== "false") {
        throw Error("Expected public repository names and archive status from GitHub");
      }
      return { name, archived: archived === "true" };
    });
}

function checkFiles(data, html) {
  const paths = new Set([
    "assets/fonts/OFL.txt",
    "docs/assets/cover-dark.png",
    "docs/assets/cover-light.png",
    "docs/assets/cover-dark.svg",
    "docs/assets/cover-light.svg",
    "docs/assets/social-dark.png",
    "assets/afterglow-dark.svg",
    "assets/afterglow-light.svg",
  ]);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  if (ids.length !== new Set(ids).size) throw Error("Duplicate element ID");
  const sprite = read("assets/rfs-icons.svg");
  for (const [, attr, url] of html.matchAll(/\b(href|src|data-light|data-dark|data-still)="([^"]+)"/g)) {
    if (url.startsWith("https://")) {
      if (attr !== "href") throw Error("External asset · " + url);
      continue;
    }
    const [file, id] = url.replace(/\?v=(?:\d+\.\d+\.\d+|[a-f0-9]{12})$/, "").split("#");
    if (file) paths.add(file);
    if (!file && !ids.includes(id)) throw Error("Missing section " + url);
    if (file && id && !sprite.includes('id="' + id + '"')) throw Error("Missing icon " + id);
  }
  for (const entry of JSON.parse(read("manifest.webmanifest")).icons) paths.add(entry.src);
  for (const [, font] of read("assets/rfs-fonts.css").matchAll(/url\("([^"]+)"\)/g))
    paths.add("assets/" + font);
  for (const file of paths) {
    if (
      !/^[\w.-]+(?:\/[\w.-]+)*$/.test(file) ||
      file.includes("..") ||
      !statSync(resolve(root, file)).size
    ) {
      throw Error("Invalid or empty file · " + file);
    }
  }
  for (const folder of ["assets/examples", "assets/tools"]) {
    for (const item of readdirSync(resolve(root, folder))) {
      if (!paths.has(folder + "/" + item)) throw Error("Unused catalog asset · " + folder + "/" + item);
    }
  }
  for (const t of data.tools) {
    const image = (theme) =>
      readFileSync(resolve(root, "assets/examples/" + t.repo + "-" + theme + ".webp"));
    if (image("dark").equals(image("light"))) throw Error("Identical theme previews · " + t.repo);
  }
  if (!read("robots.txt").includes("Sitemap: " + HOST + "sitemap.xml"))
    throw Error("Missing sitemap reference");
  return paths.size;
}

function verify(github) {
  const data = JSON.parse(read("tools.json"));
  const html = render(data);
  for (const [file, expected] of [
    ["index.html", html],
    ["sitemap.xml", buildSitemap(data)],
  ]) {
    if (read(file) !== expected) throw Error("Run node scripts/build.mjs to update " + file);
  }
  const count = checkFiles(data, html);
  console.log(
    `[ok] Catalog · ${data.tools.length} tools · ${data.around.length} resources · ${count} local files`,
  );
  if (github) {
    compareInventory(data, publicRepos());
    console.log(
      `[ok] Verified ${repositoryNames(data).length} public repositories and their archive status`,
    );
  }
}

// Node resolves links in the module address, so resolve them in the command as well.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const usage = "node scripts/verify-catalog.mjs [--check] [--github]";
  if (args.some((arg) => !["--check", "--github", "--help", "-h"].includes(arg))) {
    console.error("[x] Usage · " + usage);
    process.exitCode = 2;
  } else if (args.includes("--help") || args.includes("-h")) {
    console.log("[i] " + usage);
  } else {
    try {
      verify(args.includes("--github"));
    } catch (error) {
      console.error("[x] " + error.message);
      process.exitCode = 1;
    }
  }
}
