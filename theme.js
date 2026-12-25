// Read the saved choice before first paint on the catalog and missing-page view.
(() => {
  "use strict";
  const root = document.documentElement;
  try {
    const theme = localStorage.getItem("rfs-theme") || localStorage.getItem("color-scheme");
    if (theme === "light") {
      document.documentElement.dataset.theme = "light";
      document.querySelector('meta[name="theme-color"]').content = "#f5f7f9";
      document.querySelector('meta[name="color-scheme"]').content = "light";
    }
  } catch {}
  // Give the catalog its final layout before the first paint. Deferred scripts have run when the
  // document is loaded, so return to the plain list if app.js failed by then or takes too long.
  if ("finder" in document.currentScript.dataset) {
    root.classList.add("enhanced");
    const check = () => root.classList.toggle("enhanced", root.classList.contains("ready"));
    document.addEventListener("DOMContentLoaded", check, { once: true });
    setTimeout(check, 3000);
  }
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const theme = document.querySelector("#theme");
      const reduce = matchMedia("(prefers-reduced-motion: reduce)");
      const light = () => root.dataset.theme === "light";
      let changing = false;
      function showMode() {
        const label = light() ? "Switch to dark theme" : "Switch to light theme";
        document.querySelector('meta[name="color-scheme"]').content = root.dataset.theme;
        theme.title = label;
        theme.setAttribute("aria-label", label);
        document.querySelector('meta[name="theme-color"]').content = light() ? "#F5F7F9" : "#050507";
      }
      let requestedTheme = root.dataset.theme;
      async function toggleTheme() {
        requestedTheme = requestedTheme === "light" ? "dark" : "light";
        if (changing) return;
        changing = true;
        try {
          // One reveal at a time. Fold repeated clicks into the latest choice.
          while (root.dataset.theme !== requestedTheme) {
            const next = requestedTheme;
            const update = () => {
              root.dataset.theme = next;
              try {
                localStorage.setItem("rfs-theme", next);
              } catch {}
              showMode();
              document.dispatchEvent(new Event("catalogtheme"));
            };
            if (!document.startViewTransition || reduce.matches || document.hidden) {
              update();
              break;
            }
            const r = theme.getBoundingClientRect();
            const x = r.left + r.width / 2, y = r.top + r.height / 2;
            const far = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 2;
            try {
              const transition = document.startViewTransition(update);
              transition.ready.then(() => {
                root.animate(
                  { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
                  { duration: 460, easing: "cubic-bezier(.16,1,.3,1)", pseudoElement: "::view-transition-new(root)" },
                );
              }).catch(() => { /* Hidden tabs skip the animation. */ });
              await transition.finished;
            } catch {
              update();
            }
          }
        } finally {
          changing = false;
        }
      }
      theme.addEventListener("click", toggleTheme);

      theme.hidden = false;
      showMode();
    },
    { once: true },
  );
})();
