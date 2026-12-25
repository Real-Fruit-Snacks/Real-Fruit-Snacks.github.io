# Real-Fruit-Snacks tool catalog

Find local-first tools for desktop, browser and terminal

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: light)" srcset="docs/assets/cover-light.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/cover-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/cover-light.svg">
  <img src="docs/assets/cover-dark.svg" alt="Tool catalog beside the sunrise over an alpine lake" width="100%">
</picture>

[Browse tools](https://real-fruit-snacks.github.io/#catalog) · [Repository index](https://real-fruit-snacks.github.io/#repositories) · [Brand manual](https://real-fruit-snacks.github.io/rfs-brand/)

## Find a project

- Press `Ctrl` + `/` and type a task, or filter by platform and language.
- Choose a tool to see an example, its inputs and its outputs.
  On narrow screens, use the picker or step through matches with the arrow buttons.
- Open the project page for downloads or a browser app.
- Copy a direct link to a tool or its Git clone command.

For example, [Screen Mark](https://real-fruit-snacks.github.io/#tool=screen-mark)
turns a selected window or region into an annotated image.

## Run locally

From the repository root, serve the checked-in files with Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local catalog](http://127.0.0.1:8000/). No build or package install is required.
Filters run in the browser. Project links take you to the individual sites.

## Update the catalog

Edit [tools.json](tools.json), then rebuild and check the site with Node.js 24.2 or newer.

```sh
node scripts/build.mjs
node --test tests/catalog.test.mjs
node scripts/verify-catalog.mjs --check
```

See the [maintenance guide](docs/CATALOG.md) for artwork, inventory checks and publishing.
[Report a broken link](https://github.com/Real-Fruit-Snacks/Real-Fruit-Snacks.github.io/issues) in this repository.

## License

The bundled fonts use the [SIL Open Font License](assets/fonts/OFL.txt).
This site has no separate code license. Each linked project has its own terms.
