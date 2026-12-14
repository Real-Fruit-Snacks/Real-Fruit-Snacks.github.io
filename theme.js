// Read the saved choice before first paint on the catalog and missing-page view.
(() => {
  "use strict";
  const root = document.documentElement;
  try {
    const theme = localStorage.getItem("rfs-theme") || localStorage.getItem("color-scheme");
    if (theme === "light") {
      document.documentElement.dataset.theme = "light";
      document.querySelector('meta[name="theme-color"]').content = "#f5f7f9";
    }
  } catch {}
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const theme = document.querySelector("#theme");
      const reduce = matchMedia("(prefers-reduced-motion: reduce)");
      const light = () => root.dataset.theme === "light";
      let appearance = null;
      function showMode() {
        const label = light() ? "Switch to dark theme" : "Switch to light theme";
        theme.title = label;
        theme.setAttribute("aria-label", label);
        document.querySelector('meta[name="theme-color"]').content = light() ? "#F5F7F9" : "#050507";
      }
      let requestedTheme = root.dataset.theme;
      function toggleTheme() {
        requestedTheme = requestedTheme === "light" ? "dark" : "light";
        const next = requestedTheme;
        function update() {
          root.dataset.theme = next;
          try {
            localStorage.setItem("rfs-theme", next);
          } catch {}
          showMode();
          document.dispatchEvent(new Event("catalogtheme"));
        }
        if (!document.startViewTransition || reduce.matches) return update();
        if (appearance) appearance.skipTransition();
        const r = theme.getBoundingClientRect(),
          x = r.left + r.width / 2,
          y = r.top + r.height / 2;
        const far = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 2;
        const transition = document.startViewTransition(update);
        appearance = transition;
        transition.ready
          .then(() => {
            root.animate(
              {
                clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`],
              },
              {
                duration: 460,
                easing: "cubic-bezier(.16,1,.3,1)",
                pseudoElement: "::view-transition-new(root)",
              },
            );
          })
          .catch(() => {
            /* An interrupted reveal still applies the requested theme. */
          });
        transition.finished.finally(() => {
          if (appearance === transition) appearance = null;
        });
      }
      theme.addEventListener("click", toggleTheme);

      theme.hidden = false;
      showMode();
    },
    { once: true },
  );
})();
