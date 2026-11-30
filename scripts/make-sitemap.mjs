// Writes sitemap.xml for real-fruit-snacks.github.io from tools.json: the catalog itself,
// every active tool's project page, and every supporting site served on this host.
// verify-catalog.mjs --check fails if the committed sitemap.xml is out of date.
//
//   node scripts/make-sitemap.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const HOST = "https://real-fruit-snacks.github.io/";

export function buildSitemap(data) {
  const urls = [HOST];
  for (const t of [...data.tools, ...data.around]) {
    if (t.site && t.site.startsWith(HOST) && !urls.includes(t.site)) urls.push(t.site);
  }
  const body = urls.map((u) => `  <url><loc>${u}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const data = JSON.parse(readFileSync(join(ROOT, "tools.json"), "utf8"));
  const xml = buildSitemap(data);
  writeFileSync(join(ROOT, "sitemap.xml"), xml);
  console.log(`wrote sitemap.xml (${xml.match(/<loc>/g).length} URLs)`);
}
