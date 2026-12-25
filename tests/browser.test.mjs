// Run from the repository root with Playwright. No server, public site or live clipboard required.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, describe, test } from "node:test";
import { chromium } from "playwright";
import { HOST } from "../scripts/build.mjs";

const { tools } = JSON.parse(await readFile("tools.json", "utf8"));
const origin = new URL(HOST).origin;
const wide = { width: 1440, height: 900 };
const narrow = { width: 390, height: 844 };
let browser;

before(async () => {
  browser = await chromium.launch();
});
after(async () => browser?.close());

// Serve the checked-in files at the public address. Any error, missing file,
// outside request or content policy message fails the test that caused it.
async function open(t, viewport, { path = "/", clipboard = "works", javaScriptEnabled = true, waitUntil, prepare } = {}) {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce", javaScriptEnabled });
  // Every check reads the page at once. This limit only decides how long a busy machine may take to get there.
  page.setDefaultTimeout(120_000);
  const failures = [];
  t.after(async () => {
    await page.close();
    assert.deepEqual(failures, []);
  });
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) failures.push(message.text());
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const file = resolve("." + (url.pathname === "/" ? "/index.html" : url.pathname));
    if (url.origin !== origin || !file.startsWith(process.cwd() + sep)) {
      failures.push(url.href);
      return route.abort();
    }
    try {
      await route.fulfill({ path: file });
    } catch {
      failures.push(url.pathname);
      await route.abort();
    }
  });
  await page.addInitScript((mode) => {
    const writeText = async (text) => {
      if (mode === "blocked") throw new Error("Blocked");
      window.copied = text;
    };
    Object.defineProperty(navigator, "clipboard", { value: { writeText } });

    // Messages hide and the plain list returns after about three seconds. A busy machine can miss
    // that moment, so hold every timer of a second or more. A test can run the held ones itself.
    const { setTimeout } = window;
    window.heldTimers = [];
    window.setTimeout = (run, ms, ...rest) => {
      if (ms < 1000 || ms === undefined) return setTimeout(run, ms, ...rest);
      window.heldTimers.push({ run, ms });
      return 0;
    };
  }, clipboard);
  await prepare?.(page);
  await page.goto(origin + path, { waitUntil });
  return page;
}

const listed = (page) =>
  page.locator(".tool").evaluateAll((all) => all.filter((el) => !el.hidden).map((el) => el.dataset.repo));
const focused = (locator) => locator.evaluate((el) => el === document.activeElement);
const selection = (page) => page.evaluate(() => getSelection().toString().trim());

async function expectTool(page, tool) {
  const preview = page.locator("#preview");
  const detail = preview.locator(".tool-detail:visible");
  assert.equal(await detail.count(), 1);
  assert.equal(await detail.getAttribute("id"), tool.repo + "-details");
  assert.equal(await page.locator("#tool-picker").inputValue(), tool.repo);
  assert.equal(await page.locator(".tool.chosen").getAttribute("data-repo"), tool.repo);
  const links = await detail.locator(".tool-links a").evaluateAll((all) => all.map((a) => a.href));
  assert.deepEqual(links, [tool.site, "https://github.com/Real-Fruit-Snacks/" + tool.repo]);
}

describe("catalog", { concurrency: 4 }, () => {
  test("Search ignores case and punctuation, and recovers from no matches", async (t) => {
    const page = await open(t, wide);
    const search = page.locator("#tool-search");
    const total = tools.length;
    assert.equal(await page.locator(".count").textContent(), `${total} of ${total}`);

    for (const [text, repo] of [["CHESS", "open-file"], ["pwn term", "pwn-term"], ["backup-opener", "privacynotes-backup-opener"]]) {
      await search.fill(text);
      assert.deepEqual(await listed(page), [repo], text);
      assert.equal(await page.locator(".count").textContent(), `1 of ${total}`);
      assert.equal(await page.locator("#matches").textContent(), "1 tool found");
      await expectTool(page, tools.find((tool) => tool.repo === repo));
    }
    await page.keyboard.press("Escape");
    assert.equal(await search.inputValue(), "");
    assert.equal((await listed(page)).length, total);

    await search.fill("nothing matches this");
    assert.ok(await page.locator("#empty").isVisible());
    assert.ok(!(await page.locator("#directory").isVisible()));
    assert.equal(await page.locator("#matches").textContent(), "0 tools found");
    await page.locator("#reset").click();
    assert.equal((await listed(page)).length, total);
    assert.ok(await focused(search));

    await search.fill("chess");
    await page.locator("#clear").click();
    assert.equal((await listed(page)).length, total);
    assert.ok(await focused(search));
  });

  test("Filters show exactly the tools that list each platform and language", async (t) => {
    const page = await open(t, wide);
    const has = (tool, key, value) => !value || tool[key].split(", ").includes(value);
    const values = {};
    for (const key of ["platform", "language"]) {
      const field = page.locator("#" + key);
      values[key] = await field.locator("option").evaluateAll((all) => all.map((o) => o.value));
      assert.ok(values[key].length > 2);
      for (const value of values[key]) {
        await field.selectOption(value);
        assert.deepEqual(await listed(page), tools.filter((tool) => has(tool, key, value)).map((tool) => tool.repo), value);
      }
      await field.selectOption("");
    }
    // Both filters and the search apply together.
    const [, platform] = values.platform;
    const [, language] = values.language;
    await page.locator("#platform").selectOption(platform);
    await page.locator("#language").selectOption(language);
    const both = tools.filter((tool) => has(tool, "platform", platform) && has(tool, "language", language));
    assert.deepEqual(await listed(page), both.map((tool) => tool.repo));
    assert.equal(new URL(page.url()).hash, "#catalog");
  });

  for (const [name, viewport] of [["wide", wide], ["narrow", narrow]]) {
    test(`Direct links open every tool in the ${name} layout`, async (t) => {
      const page = await open(t, viewport, { path: "/#tool=" + tools.at(-1).repo });
      await expectTool(page, tools.at(-1));
      assert.equal(await page.locator(".tools").isVisible(), name === "wide");
      assert.equal(await page.locator("#picker").isVisible(), name === "narrow");
      for (const tool of tools) {
        await page.evaluate((hash) => (location.hash = hash), "tool=" + tool.repo);
        await page.waitForFunction((repo) => document.querySelector(".chosen")?.dataset.repo === repo, tool.repo);
        await expectTool(page, tool);
      }
      await page.goBack();
      await page.waitForFunction((repo) => document.querySelector(".chosen")?.dataset.repo === repo, tools.at(-2).repo);
      await expectTool(page, tools.at(-2));

      // A saved link wins over a filter that would hide its tool.
      await page.locator("#tool-search").fill("chess");
      await page.evaluate(() => (location.hash = "tool=carify"));
      await page.waitForFunction(() => document.querySelector(".chosen")?.dataset.repo === "carify");
      assert.equal(await page.locator("#tool-search").inputValue(), "");
      assert.equal((await listed(page)).length, tools.length);
      assert.ok(await page.evaluate(() => {
        const region = document.querySelector("#page-scroll");
        return region.scrollWidth <= region.clientWidth;
      }));
    });
  }

  test("Older links still open their tool and landscape", async (t) => {
    const page = await open(t, wide, { path: "/#cue=lx-389&tool=carify" });
    const cue = () => page.locator("#top").getAttribute("data-cue");
    await expectTool(page, tools.find((tool) => tool.repo === "carify"));
    assert.equal(await cue(), "lx-389");
    await page.evaluate(() => (location.hash = "lx-512"));
    await page.waitForFunction(() => document.querySelector(".chosen")?.dataset.repo === "open-file");
    assert.equal(await cue(), "lx-512");
  });

  test("The keyboard reaches search, the list and the selected tool", async (t) => {
    const page = await open(t, wide);
    const row = (tool) => page.locator(`[data-repo="${tool.repo}"] .tool-face button`);
    await page.keyboard.press("Control+/");
    assert.ok(await focused(page.locator("#tool-search")));
    await page.keyboard.press("Enter");
    assert.ok(await focused(row(tools[0])));
    for (const [key, tool] of [["ArrowDown", tools[1]], ["End", tools.at(-1)], ["ArrowDown", tools[0]], ["ArrowUp", tools.at(-1)], ["Home", tools[0]]]) {
      await page.keyboard.press(key);
      assert.ok(await focused(row(tool)), key + " to " + tool.repo);
      await expectTool(page, tool);
      assert.equal(new URL(page.url()).hash, "#tool=" + tool.repo);
    }
  });

  test("The picker steps through the matches and wraps around", async (t) => {
    const page = await open(t, narrow);
    await page.locator("#platform").selectOption("Browser");
    const matches = tools.filter((tool) => tool.platform.split(", ").includes("Browser"));
    assert.ok(matches.length > 1);
    await page.locator("#previous").click();
    await expectTool(page, matches.at(-1));
    await page.locator("#next").click();
    await expectTool(page, matches[0]);
    await page.locator("#tool-picker").selectOption(matches[1].repo);
    await expectTool(page, matches[1]);
    assert.ok((await page.locator(".current-tool").innerText()).includes(matches[1].title));
  });

  test("The example opens at full size and gives the focus back", async (t) => {
    const page = await open(t, wide);
    const sample = page.locator("#preview .sample:visible");
    const dialog = page.locator("#lightbox");
    const image = page.locator("#full-size");
    for (const theme of ["dark", "light"]) {
      if (theme === "light") await page.locator("#theme").click();
      await sample.click();
      await image.evaluate((img) => img.decode());
      const { pathname } = new URL(await image.evaluate((img) => img.src));
      assert.equal(pathname, `/assets/examples/${tools[0].repo}-${theme}.webp`);
      assert.equal(await image.getAttribute("alt"), tools[0].preview);
      const zoom = page.locator("#zoom");
      if (await zoom.isVisible()) {
        await zoom.click();
        assert.ok(await image.evaluate((img) => img.clientWidth === img.naturalWidth));
        await zoom.click();
      }
      await page.keyboard.press("Escape");
      assert.ok(!(await dialog.isVisible()));
      assert.ok(await focused(sample));
    }
  });

  test("A click outside closes a dialog, a drag that ends outside does not", async (t) => {
    const page = await open(t, wide);
    const dialog = page.locator("#copy-box");
    await page.locator("#preview .clone:visible").click();
    const box = await dialog.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    assert.ok(await dialog.isVisible());
    await page.mouse.click(5, 5);
    assert.ok(!(await dialog.isVisible()));
  });

  test("Clone and link buttons copy the selected tool", async (t) => {
    const page = await open(t, wide, { path: "/#tool=port-sync" });
    const command = "git clone https://github.com/Real-Fruit-Snacks/port-sync.git";
    await page.locator("#preview .copy-link:visible").click();
    await page.locator("#toast").waitFor();
    assert.equal(await page.evaluate(() => window.copied), HOST + "#tool=port-sync");
    await page.evaluate(() => window.heldTimers.splice(0).forEach(({ run }) => run()));
    assert.ok(await page.locator("#toast").isHidden(), "The message stays");
    await page.locator("#preview .clone:visible").click();
    assert.equal(await page.locator("#command").textContent(), command);
    await page.locator("#copy").click();
    await page.waitForFunction(() => window.copied?.startsWith("git clone"));
    assert.equal(await page.evaluate(() => window.copied), command);
    assert.ok((await page.locator("#copy-result").innerText()).includes("Copied to clipboard"));
  });

  test("A blocked clipboard leaves the text selected", async (t) => {
    const page = await open(t, narrow, { path: "/#tool=port-sync", clipboard: "blocked" });
    const result = page.locator("#copy-result.failed");
    await page.locator("#preview .copy-link:visible").click();
    await result.waitFor();
    assert.equal(await selection(page), HOST + "#tool=port-sync");
    await page.locator("#copy-box .close").click();
    await page.locator("#preview .clone:visible").click();
    await page.locator("#copy").click();
    await result.waitFor();
    assert.equal(await selection(page), "git clone https://github.com/Real-Fruit-Snacks/port-sync.git");
  });

  test("The theme carries over to the examples, a reload and the missing page", async (t) => {
    const page = await open(t, wide);
    const state = () =>
      page.evaluate(() => [document.documentElement.dataset.theme, document.querySelector('meta[name="color-scheme"]').content]);
    assert.deepEqual(await state(), ["dark", "dark"]);
    await page.locator("#theme").click();
    assert.deepEqual(await state(), ["light", "light"]);
    const shot = page.locator("#preview .sample:visible img");
    assert.match(await shot.getAttribute("src"), /-light\.webp/);
    assert.ok(await page.locator(".sky .only-light").isVisible());
    await page.reload();
    assert.deepEqual(await state(), ["light", "light"]);
    assert.match(await shot.getAttribute("src"), /-light\.webp/);
    await page.goto(origin + "/404.html");
    assert.deepEqual(await state(), ["light", "light"]);
    await page.locator("#theme").click();
    assert.deepEqual(await state(), ["dark", "dark"]);
  });

  test("A landscape that fails to load falls back to the illustration", async (t) => {
    const page = await open(t, wide);
    await page.route("**/assets/landscapes/stillwater.webp*", (route) => route.abort());
    const choose = async (cue) => {
      await page.locator("#lighting").click();
      await page.locator(`#scenes [data-cue="${cue}"]`).click();
    };
    await choose("alpine-day");
    await page.locator(".sky .photo").evaluate((img) => img.decode());
    assert.ok(await page.locator("#wallpapers").isVisible());
    await choose("stillwater");
    await page.locator("#toast.is-warn").waitFor();
    assert.equal(await page.locator(".sky .photo").count(), 0);
    assert.equal(await page.locator("#top").getAttribute("data-cue"), "lx-263");
  });

  test("The phone menu closes with Escape and after a choice", async (t) => {
    const page = await open(t, narrow);
    const menu = page.locator("#menu");
    const links = page.locator("#mobile-links");
    await menu.click();
    assert.equal(await menu.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Escape");
    assert.ok(!(await links.isVisible()));
    assert.ok(await focused(menu));
    await menu.click();
    await links.locator('a[href="#resources"]').click();
    assert.ok(!(await links.isVisible()));
    assert.ok(await focused(page.locator("#resources")));
  });

  for (const viewport of [wide, { width: 820, height: 1180 }, narrow]) {
    test(`A slow script moves nothing after the first paint at ${viewport.width} px`, async (t) => {
      let release;
      const held = new Promise((done) => (release = done));
      const page = await open(t, viewport, {
        waitUntil: "commit",
        prepare: async (page) => {
          await page.addInitScript(() => {
            window.shifts = [];
            const add = (entries) => window.shifts.push(...entries.map((entry) => entry.value));
            const observer = new PerformanceObserver((list) => add(list.getEntries()));
            observer.observe({ type: "layout-shift", buffered: true });
            // The second frame starts after the first one is laid out and has reported its shifts.
            window.settle = async () => {
              for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done));
              add(observer.takeRecords());
            };
          });
          await page.route("**/app.js*", async (route) => {
            await held;
            await route.fallback();
          });
        },
      });
      // Late web fonts move text as well. Let them settle, then count only what the script moves.
      // Ask each font: in Firefox document.fonts.ready also waits for the script held here.
      await page.waitForFunction(() => {
        const fonts = [...document.fonts].map((font) => font.status);
        const painted = performance.getEntriesByName("first-contentful-paint").length;
        return painted && fonts.includes("loaded") && !fonts.includes("loading");
      });
      await page.evaluate(async () => {
        await window.settle();
        window.shifts.length = 0;
      });
      release();
      await page.waitForSelector("html.ready");
      const shift = await page.evaluate(async () => {
        await document.querySelector("#preview .tool-detail:not([hidden]) .sample img").decode();
        await window.settle();
        return window.shifts.reduce((sum, value) => sum + value, 0);
      });
      assert.ok(shift < 0.01, `Layout shift ${shift}`);
    });
  }

  test("A stalled script leaves the plain list until it arrives", async (t) => {
    let release;
    const held = new Promise((done) => (release = done));
    const page = await open(t, narrow, {
      waitUntil: "commit",
      prepare: (page) => page.route("**/app.js*", async (route) => {
        await held;
        await route.fallback();
      }),
    });
    // Catch the reserved layout first. Before theme.js runs there is no .enhanced either.
    await page.waitForSelector("html.enhanced");
    const delays = await page.evaluate(() =>
      window.heldTimers.splice(0).map(({ run, ms }) => {
        run();
        return ms;
      }),
    );
    assert.equal(delays.length, 1);
    assert.ok(delays[0] <= 5000, `The plain list returns after ${delays[0]} ms`);
    await page.waitForSelector("html:not(.enhanced)");
    await page.locator(`.tool a[href="${tools[0].site}"]`).waitFor();
    release();
    await page.waitForSelector("html.enhanced.ready");
    await expectTool(page, tools[0]);
  });

  test("The plain list appears when the script cannot load", async (t) => {
    const page = await open(t, wide, {
      prepare: (page) => page.route("**/app.js*", (route) => route.abort()),
    });
    await page.waitForSelector("html:not(.enhanced)");
    for (const tool of tools) {
      assert.ok(await page.locator(`[id="${tool.repo}"] a[href="${tool.site}"]`).isVisible());
    }
  });

  test("Both pages refuse scripts and images from elsewhere", async (t) => {
    const page = await open(t, narrow);
    for (const path of ["/", "/404.html"]) {
      await page.goto(origin + path);
      page.removeAllListeners("console");
      const blocked = await page.evaluate(async () => {
        const refused = [];
        document.addEventListener("securitypolicyviolation", (e) => refused.push(e.effectiveDirective));
        const inline = document.createElement("script");
        inline.textContent = "window.injected = true";
        const image = new Image();
        image.src = "https://example.com/pixel.png";
        document.body.append(inline, image);
        await new Promise((done) => image.addEventListener("error", done));
        return { refused: refused.sort(), injected: "injected" in window };
      });
      assert.deepEqual(blocked, { refused: ["img-src", "script-src-elem"], injected: false }, path);
    }
  });

  test("Every tool stays usable without scripts", async (t) => {
    const page = await open(t, narrow, { javaScriptEnabled: false });
    assert.equal(await page.locator(".js:visible").count(), 0);
    for (const tool of tools) {
      const entry = page.locator(`[id="${tool.repo}"]`);
      assert.ok(await entry.locator(`a[href="${tool.site}"]`).isVisible());
      assert.ok(await entry.locator(".sample").isVisible());
    }
    await page.goto(origin + "/404.html");
    await page.locator(".hero a").first().click();
    assert.equal(page.url(), HOST + "#catalog");
  });
});
