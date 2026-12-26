# Real-Fruit-Snacks.github.io

Leads visitors from real-fruit-snacks.github.io to rfs.tools

The tool catalog lives at [rfs.tools](https://rfs.tools/), in
[its own repository](https://github.com/Real-Fruit-Snacks/rfs.tools).
Project pages such as [Screen Mark](https://real-fruit-snacks.github.io/screen-mark/)
keep this address. Each one is published from its own repository.

- [index.html](index.html) opens rfs.tools. With JavaScript it keeps the rest of
  the link, so `#tool=open-file` still opens Open File. Without it, the page
  refreshes to the front page of rfs.tools.
- [404.html](404.html) shows for an address that no project uses. It suggests the
  closest name from the [project list](https://rfs.tools/tools.json) of rfs.tools.
- [robots.txt](robots.txt) covers the project pages too and names the
  [sitemap](https://rfs.tools/sitemap.xml) that lists them.

## Check a change

Run `node --test tests/pages.test.mjs` with Node.js 24. No packages are needed.
The script in index.html is allowed by its hash. If you edit it, the test
prints the new one.

Add or change a project in the rfs.tools repository, not here.
[Report a broken link](https://github.com/Real-Fruit-Snacks/rfs.tools/issues) there as well.

## License

[MIT](LICENSE), artwork included. The RFS name and logo are not covered.
