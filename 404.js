// Suggest the project page that an address like /Screen_Mrk/ was meant for.
(() => {
  "use strict";
  const list = "https://rfs.tools/tools.json";

  // The project pages on this address save the visitor’s theme.
  try {
    if (localStorage.getItem("rfs-theme") === "light") document.documentElement.dataset.theme = "light";
  } catch {
    // Without storage the page stays dark.
  }

  const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

  // Count the letters to add, remove or change to turn one name into the other.
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
      }
      row = next;
    }
    return row.at(-1);
  }

  function closest(asked, projects) {
    let best = null;
    let least = Math.min(2, asked.length / 3);
    for (const project of projects) {
      const name = plain(project.repo);
      // Part of a name, such as /privacynotes/, counts as one mistake.
      const mistakes = asked.length > 3 && name.startsWith(asked) ? 1 : distance(asked, name);
      if (mistakes <= least && (!best || mistakes < least)) {
        best = project;
        least = mistakes;
      }
    }
    return best;
  }

  async function suggest() {
    try {
      const asked = plain(decodeURIComponent(location.pathname.split("/")[1]));
      if (!asked) return;
      const { tools, resources } = await (await fetch(list)).json();
      const project = closest(asked, [...tools, ...resources.map((repo) => ({ repo, title: repo }))]);
      if (!project) return;
      const link = document.createElement("a");
      link.href = "/" + project.repo + "/";
      link.textContent = project.title;
      document.querySelector("#guess").append("Did you mean ", link, "?");
    } catch {
      // The page is complete without a suggestion.
    }
  }
  document.addEventListener("DOMContentLoaded", suggest);
})();
