# Maintaining the tool catalog

The [public catalog](https://real-fruit-snacks.github.io/) serves static files from
the root of `main`. The generated [index](../index.html) contains the tools, links
and examples even when JavaScript is disabled. [app.js](../app.js) adds search,
filters, keyboard controls, theme selection and image previews. The browser never
calls the GitHub API to build the list. [theme.js](../theme.js) restores the visitor’s
choice on both the catalog and the [missing-page view](../404.html). On the catalog
it also reserves the finished layout before the first paint, so nothing moves when
the finder starts. If app.js fails or stalls, the plain list returns.

The enhanced finder uses a list and a sticky preview on large screens. On
narrow or short screens, a native picker and Previous and Next buttons step
through the same filtered results. The selected example keeps one set of
links in both layouts. Keep the generated project entries usable without JavaScript.

Both pages carry the same content policy in a meta tag right after the character
set. It allows only files from this site, so inline scripts, inline styles and
outside images do not load. Change it in the generator and the missing-page view
together. Keep theme.js last in the head. With a policy in the page, Chrome waits
for the first blocking script before it requests anything that follows.

## Add or change a project

Use [tools.json](../tools.json) as the source of truth. Place each public name in one
group. Keep the GitHub spelling, including capitalization.

| Group | Where it appears |
| --- | --- |
| `tools` | The finder, repository index and structured list of apps |
| `around` | Resources and the repository index |
| `other` | Names in the repository index, without links or a finder entry |
| `retired` | Archived names in the index, excluded from search and the sitemap |

The generator includes the profile, catalog and shared `.github` repository.
The sitemap contains only project and resource pages on the catalog host.

1. Copy an entry from the appropriate group. For an app, supply a short title,
   description, platform, language, example input and output, search terms and
   alternative text for the preview. Separate multiple platforms or languages
   with a comma and a space.
2. Match the name, project URL and supported platforms to the project's current
   release. Check that the example works with the available build.
3. Use the project's published SVG icon in `assets/tools/<repo>.svg`. Keep the
   organization logo for the site header and footer.
4. Capture the actual interface in both themes with sample data. Keep the task
   visible at phone width. Remove personal paths, account names and private data
   before capture. Save the images as `assets/examples/<repo>-dark.webp` and
   `assets/examples/<repo>-light.webp`. Check that the same description fits both.
   Capture both themes at the same pixel size. The build reads the WebP
   dimensions and gives both URLs a new revision when either image changes.
   Check the full-size view as well as the thumbnail after a refresh.
5. If a project moves or retires, remove unused images and check saved links.
   The finder uses `#tool=<repo>`. Existing lighting links such as
   `#cue=lx-389&tool=carify` still work.

## Generate and verify

Node.js 24.2 or newer runs the generator and the catalog tests without installed packages.
Run these commands from the repository root.

```sh
node scripts/build.mjs
node --check theme.js
node --check app.js
node --test tests/catalog.test.mjs
node scripts/verify-catalog.mjs --check
```

The build writes `index.html` and `sitemap.xml`. The verifier compares both
files to a fresh render. It checks local links, icon names, theme previews and
the manifest. Commit the two generated files with the data and art they use.

The browser tests cover search, filters, saved links, dialogs and the missing
page. They need Playwright, which stays out of the repository.

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.64.1
npx playwright install --only-shell chromium
node --test tests/browser.test.mjs
```

For a public inventory check, use an authenticated GitHub CLI. It leaves forks out.

```sh
node scripts/verify-catalog.mjs --check --github
```

The check compares the full public list in both directions, including archive
status. A new public repository needs an entry even if it has no project page.
Never add private projects. The [catalog workflow](../.github/workflows/check.yml)
runs on pushes to `main`, pull requests and a weekly schedule.
The [link check](../.github/workflows/links.yml) also runs monthly.

## Refresh shared art

Use one release of [rfs-brand](https://github.com/Real-Fruit-Snacks/rfs-brand)
for the styles, fonts, sprite, organization icons and Afterglow landscape.
The current kit uses v3.3.2. Update the asset query in [the generator](../scripts/build.mjs),
the still-image references in [the stylesheet](../styles.css) and the
[missing-page view](../404.html) together when refreshing the kit.
Keep the font license with the fonts. Leave both static views available so the
landscape can stay still until the visitor chooses Play. The illustrated lake
uses six lighting cues. The three additional stills come from the v3.3
[Afterglow collection](https://github.com/Real-Fruit-Snacks/rfs-brand/blob/main/docs/LANDSCAPES.md).
Keep each WebP thumbnail with its 1920 × 1080 scene. The menu loads thumbnails.
Only the selected photo is requested at full size on the catalog page.

The two still views and the header portrait are WebP copies of PNG files in the
brand checkout. Run this from the catalog root with Pillow 13.0.0 to rebuild
them. Compare the ridges with the originals in both themes before lowering the
quality. At 80 the thin contour lines on the far ridges disappear.

```python
from pathlib import Path
from PIL import Image

brand = Path("/path/to/rfs-brand/docs/assets")
for name in ("afterglow-dark-static", "afterglow-light-static"):
    with Image.open(brand / f"{name}.png") as still:
        still.convert("RGB").save(f"assets/{name}.webp", quality=90, method=6)
with Image.open(brand / "rfs-avatar-dark-512.png") as portrait:
    small = portrait.convert("RGBA").resize((128, 128), Image.Resampling.LANCZOS)
    small.save("assets/rfs-avatar-dark-128.webp", quality=90, alpha_quality=90, method=6)
```

For Screen Mark, start the annotation demo in dark mode with the matching
Afterglow photograph. Frame all five geese with the yellow rectangle and point
an arrow to its lower edge. Capture the studio, then switch themes without
reloading to preserve the annotations in the light preview.

The six local WOFF2 files use only the weight ranges declared in
[the font stylesheet](../assets/rfs-fonts.css). Each range has a readable
default for renderers that ignore the requested weight. To refresh the fonts,
start with the original Latin and extended Latin files from the brand release,
then run this optional step from the catalog root with FontTools and Brotli.

```python
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

weights = {
    "big-shoulders-stencil": (700, 850, 900),
    "albert-sans": (400, 520, 700),
    "azeret-mono": (400, 560, 600),
}
for family, limits in weights.items():
    for subset in ("latin", "latin-ext"):
        path = Path("assets/fonts") / f"{family}-{subset}.woff2"
        font = TTFont(path, recalcTimestamp=False)
        instantiateVariableFont(font, {"wght": limits}).save(path)
```

Review the result in all three browser engines before committing the updated
font files. The normal build and tests do not need Python font tooling.

To reproduce the catalog covers, put `cover-art.svg` and `cover-art-light.svg`
from the brand repository's `docs/assets` in a working folder outside this site.
Save the following as `cover.toml` beside the two drawings.

```toml
name = "Tool catalog"
description = "Find local-first tools for desktop, browser and terminal"

[panel]
kind = "art"
file = "cover-art.svg"
file_light = "cover-art-light.svg"
bleed = true
```

Run `python tools/make-cover.py /path/to/cover.toml` from the brand checkout.
Copy both SVG covers, the matching still PNGs and `social-dark.png` to
[docs/assets](assets/). Use that same 1280 × 640 PNG for the GitHub social preview.

## Review the published page

Serve the repository as described in the [README](../README.md). Check the
default dark view, opt-in light view, keyboard focus and reduced motion at
desktop and phone widths. Try a search with no matches, clear it and open an
example. Confirm that the project link, source link and copied command belong
to the same project. A blocked clipboard should leave the text selected.

At 320 and 390 pixels with 200% text, step through all tools with the pointer
over Next. Repeat using the keyboard. Check that the selector, preview,
input and output rows, links and dialog buttons stay in place with both short
and long names. At 980 pixels, type a search, clear it and check both filters
stay on the same row. Follow a saved project link, then use Back and Forward.
Rotate or resize the window with focus on the selector and on a preview link.
Check that the full flock stays visible in the Dawn photo and in the moving
illustration, including the return from the right edge.

After Pages deploys, open the public catalog in a fresh tab. Check a saved link,
the catalog icon, the sitemap and the social preview. Confirm the profile and
[project links](https://rfs.tools/) still lead to the right pages.
