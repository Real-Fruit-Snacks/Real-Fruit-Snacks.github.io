(() => {
  "use strict";
  const $ = (s, parent = document) => parent.querySelector(s);
  const all = (s, parent = document) => Array.from(parent.querySelectorAll(s));
  const root = document.documentElement;
  const page = $("#page-scroll");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const splitLayout = () => getComputedStyle(directory).getPropertyValue("--split").trim() === "yes";
  const hero = $(".hero");
  const play = $("#play");
  const sceneButtons = all("#scenes [data-cue]");
  const menu = $("#menu");
  const nav = $("#mobile-links");
  const search = $("#tool-search");
  const platform = $("#platform");
  const language = $("#language");
  const preview = $("#preview");
  const directory = $("#directory");
  const viewer = $("#lightbox");
  const image = $("#full-size");
  const copyBox = $("#copy-box");
  let motion = null,
    selected = null,
    compactOpen = false;
  let feedbackTimer,
    clipboardJob = 0;

  function message(text, failed = false) {
    const toast = $("#toast");
    clearTimeout(feedbackTimer);
    toast.className = failed ? "rfs-toast is-warn" : "rfs-toast is-ok";
    toast.hidden = false;
    toast.textContent = text;
    feedbackTimer = setTimeout(() => {
      toast.hidden = true;
    }, 3100);
  }

  function openMenu(open) {
    nav.hidden = !open;
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  }
  menu.addEventListener("click", () => openMenu(nav.hidden));
  nav.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    openMenu(false);
    if (a.hash) $(a.hash)?.focus({ preventScroll: true });
  });
  for (const event of ["click", "focusin"]) {
    document.addEventListener(event, (e) => {
      if (!nav.hidden && !nav.contains(e.target) && !menu.contains(e.target)) openMenu(false);
    });
  }

  const light = () => root.dataset.theme === "light";
  const dayCue = (id) => id === "lx-455" || id === "lx-512";
  function chooseScene(id) {
    const selectedScene = sceneButtons.find((b) => b.dataset.cue === id);
    if (!selectedScene) return;
    const still = selectedScene.dataset.still;
    stopLandscape();
    if (dayCue(id)) $(".sky .only-light").loading = "eager";
    hero.dataset.cue = id;
    $(".sky .photo")?.remove();
    play.hidden = !!still;
    $("#wallpapers").hidden = !still;
    if (still) {
      const photo = new Image();
      photo.className = "photo";
      photo.alt = "";
      photo.addEventListener("error", () => {
        if (!photo.isConnected) return;
        chooseScene(light() ? "lx-512" : "lx-263");
        message("The landscape couldn’t load. Showing the illustration.", true);
      });
      photo.src = still;
      $(".sky").append(photo);
    }
    hero.toggleAttribute("data-day", dayCue(id));
    for (const b of sceneButtons) b.setAttribute("aria-pressed", String(b.dataset.cue === id));
  }
  function stopLandscape() {
    if (motion) {
      motion.remove();
      motion = null;
      $("#play-state").textContent = "Afterglow stopped";
    }
    play.classList.remove("playing");
    play.title = $("span", play).textContent = "Play Afterglow";
  }
  function playLandscape() {
    if (motion) {
      stopLandscape();
      return;
    }
    $("#play-state").textContent = "Loading Afterglow";
    const frame = new Image();
    motion = frame;
    frame.className = "motion";
    frame.alt = "";
    frame.addEventListener("error", () => {
      if (motion !== frame) return;
      stopLandscape();
      message("The animation couldn’t load. Showing the still image.", true);
    });
    frame.addEventListener("load", () => {
      if (motion !== frame) return;
      $("#play-state").textContent = "Playing Afterglow";
      $(".sky").append(frame);
    });
    play.title = $("span", play).textContent = "Stop Afterglow";
    play.classList.add("playing");
    frame.src = "assets/afterglow-" + (hero.hasAttribute("data-day") ? "light" : "dark") + ".svg";
  }
  play.addEventListener("click", playLandscape);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopLandscape();
  });
  reduce.addEventListener("change", stopLandscape);
  new IntersectionObserver(
    ([entry]) => {
      if (entry.intersectionRatio < 0.05) stopLandscape();
    },
    { root: page, threshold: 0.05 },
  ).observe(hero);
  $("#lighting").addEventListener("click", () => openDialog($("#scenes")));
  for (const b of sceneButtons)
    b.addEventListener("click", () => {
      chooseScene(b.dataset.cue);
      $("#scenes").close();
      $("#play-state").textContent = b.textContent.trim() + " selected";
    });

  function showMode() {
    chooseScene(light() ? "lx-512" : "lx-263");
    if (selected) syncImage(selected);
  }
  document.addEventListener("catalogtheme", showMode);

  // Use the same content on both layouts. On a phone the detail belongs below its own row.
  const normalize = (s) =>
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’'_-]/g, " ")
      .trim();
  const rows = all(".tool").map((el) => {
    const heading = $(".tool-face h3", el);
    const button = document.createElement("button");
    button.type = "button";
    const title = heading.textContent;
    const key = el.dataset.repo;
    button.textContent = title;
    heading.replaceChildren(button);
    const hint = $(".tool-face p", el);
    hint.id = key + "-summary";
    button.setAttribute("aria-describedby", hint.id);
    const detail = $(".tool-detail", el);
    detail.id = key + "-details";
    detail.hidden = true;
    button.setAttribute("aria-controls", detail.id);
    const terms = normalize(
      [key, title, hint.textContent, el.dataset.terms, el.dataset.platform, el.dataset.language].join(
        " ",
      ),
    );
    const row = {
      el,
      button,
      key,
      title,
      detail,
      terms,
      shot: $(".sample img", el),
      anchor: $(".sample", el),
    };
    button.addEventListener("click", () => pick(row, !splitLayout() && row === selected && compactOpen));
    button.addEventListener("keydown", (e) => nextRow(e, row));
    $(".copy-link", el).addEventListener("click", () => share(row));
    $(".clone", el).addEventListener("click", () => openCopy(row));
    row.anchor.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      enlarge(row);
    });
    return row;
  });
  function syncImage(row) {
    const src = light()
      ? row.shot.dataset.light
      : row.shot.dataset.light.replace("-light.webp", "-dark.webp");
    if (row.shot.getAttribute("src") !== src) row.shot.src = src;
    row.shot.loading = "eager";
    row.anchor.href = src;
  }
  function display(row, open = true, animate = false) {
    if (row !== selected || (!splitLayout() && !open)) clipboardJob++;
    const split = splitLayout();
    const show = !!row && (split || open);
    const last = selected;
    if (last && (last !== row || split !== directory.classList.contains("split"))) {
      last.detail.hidden = true;
      last.el.append(last.detail);
    }
    directory.classList.toggle("split", split);
    selected = row;
    compactOpen = !!row && open;
    preview.hidden = !(split && row);
    for (const entry of rows) {
      const active = show && entry === row;
      entry.detail.hidden = !active;
      entry.el.classList.toggle("chosen", active);
      entry.button.removeAttribute(split ? "aria-expanded" : "aria-pressed");
      entry.button.setAttribute(split ? "aria-pressed" : "aria-expanded", String(active));
      entry.button.tabIndex = split && !active ? -1 : 0;
    }
    if (!show) return;
    if (split && row.detail.parentElement !== preview) preview.append(row.detail);
    syncImage(row);
    if (animate && last !== row) {
      row.detail.classList.remove("appear");
      void row.detail.offsetWidth;
      row.detail.classList.add("appear");
    }
  }
  function position(row, align) {
    if (!splitLayout() || preview.offsetHeight + 32 > page.clientHeight) {
      row.el.scrollIntoView({ block: align || "nearest", behavior: "instant" });
      return;
    }
    // Leave room for the whole sticky preview even when the chosen row is last.
    const bounds = directory.getBoundingClientRect(),
      item = row.el.getBoundingClientRect();
    const area = page.getBoundingClientRect(),
      top = area.top + 16,
      bottom = area.bottom - 16;
    const min = Math.max(item.bottom - bottom, bounds.top + preview.offsetHeight - bottom);
    const max = Math.min(item.top - top, bounds.bottom - preview.offsetHeight - top);
    const offset = Math.min(max, Math.max(min, align === "start" ? item.top - top : 0));
    if (Math.abs(offset) >= 1) page.scrollBy({ top: offset, behavior: "instant" });
  }
  function writeRoute(hash, replace = false) {
    if (hash !== location.hash) {
      try {
        history[replace ? "replaceState" : "pushState"](null, "", hash);
      } catch {}
    }
  }
  function pick(row, close = false, replace = false) {
    display(row, !close, true);
    writeRoute(close ? "#catalog" : "#tool=" + row.key, replace);
    if (!close) position(row, splitLayout() ? "nearest" : "start");
    else position(row);
  }
  function nextRow(e, row) {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey)
      return;
    e.preventDefault();
    const list = rows.filter((r) => !r.el.hidden);
    const index = list.indexOf(row);
    const target =
      e.key === "Home"
        ? list[0]
        : e.key === "End"
          ? list.at(-1)
          : list[(index + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length];
    if (splitLayout()) pick(target, false, true);
    target.button.focus({ preventScroll: true });
    position(target, "nearest");
  }
  function filter(update = true) {
    const terms = normalize(search.value).split(/\s+/).filter(Boolean);
    const visible = rows.filter((row) => {
      const valid =
        terms.every((term) => row.terms.includes(term)) &&
        (!platform.value || row.el.dataset.platform.split(", ").includes(platform.value)) &&
        (!language.value || row.el.dataset.language.split(", ").includes(language.value));
      row.el.hidden = !valid;
      return valid;
    });
    $("#clear").hidden = !search.value;
    $(".search kbd").hidden = !!search.value;
    for (const field of [platform, language])
      field.parentElement.classList.toggle("filtered", !!field.value);
    $(".count").textContent = visible.length + " of " + rows.length;
    $("#matches").textContent = visible.length === 1 ? "1 tool found" : visible.length + " tools found";
    $("#empty").hidden = !!visible.length;
    directory.hidden = !visible.length;
    const keep = visible.includes(selected);
    display(keep ? selected : visible[0], keep && compactOpen);
    if (update && location.hash !== "#catalog") writeRoute("#catalog", true);
  }
  function reset() {
    search.value = platform.value = language.value = "";
    filter();
    search.focus();
  }
  search.addEventListener("input", () => filter());
  for (const field of [platform, language]) field.addEventListener("change", () => filter());
  $("#clear").addEventListener("click", () => {
    search.value = "";
    filter();
    search.focus();
  });
  $("#reset").addEventListener("click", reset);
  search.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape" && search.value) {
      e.preventDefault();
      search.value = "";
      filter();
    } else if ((e.key === "Enter" || e.key === "ArrowDown") && selected) {
      e.preventDefault();
      if (e.key === "Enter") pick(selected);
      selected.button.focus();
    }
  });
  function reflow() {
    const active = document.activeElement;
    display(selected, compactOpen || !!selected?.detail.contains(active));
    if (active && active !== document.body && active.isConnected && active !== document.activeElement)
      active.focus({ preventScroll: true });
    if (selected && (selected.detail.contains(active) || active === selected.button)) {
      position(selected);
      active.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }

  // Use native modal focus handling. Dismiss on a backdrop click, never on a drag out.
  function openDialog(dialog) {
    openMenu(false);
    clearTimeout(feedbackTimer);
    $("#toast").hidden = true;
    clipboardJob++;
    dialog.showModal();
  }
  for (const dialog of all("dialog")) {
    $(".close", dialog).addEventListener("click", () => dialog.close());
    const outside = (e) => {
      const b = dialog.getBoundingClientRect();
      return (
        e.target === dialog &&
        (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      );
    };
    let pressed = false;
    dialog.addEventListener("pointerdown", (e) => {
      pressed = outside(e);
    });
    dialog.addEventListener("click", (e) => {
      if (pressed && outside(e)) dialog.close();
      pressed = false;
    });
  }

  const zoom = $("#zoom");
  const pan = $(".image-pan");
  function setZoom(large) {
    viewer.classList.toggle("wide", large);
    $("span", zoom).textContent = large ? "Fit image" : "Actual size";
    zoom.setAttribute("aria-label", large ? "Fit image to window" : "Actual size");
    pan.scrollTo(0, 0);
  }
  function measureImage() {
    if (!viewer.open || !image.naturalWidth) return;
    const fits = image.naturalWidth <= innerWidth - 36 && image.naturalHeight <= innerHeight - 136;
    if (fits && viewer.classList.contains("wide")) setZoom(false);
    if (fits && document.activeElement === zoom) $(".close", viewer).focus();
    zoom.hidden = fits;
    pan.tabIndex = viewer.classList.contains("wide") ? 0 : -1;
  }
  function enlarge(row) {
    $("#view-title").textContent = row.title;
    setZoom(false);
    zoom.hidden = true;
    image.alt = row.shot.alt;
    image.src = row.shot.src;
    openDialog(viewer);
    measureImage();
  }
  zoom.addEventListener("click", () => {
    setZoom(!viewer.classList.contains("wide"));
    measureImage();
    if (viewer.classList.contains("wide")) pan.focus();
  });
  image.addEventListener("load", measureImage);
  window.addEventListener("resize", measureImage);
  viewer.addEventListener("close", () => {
    if (!viewer.open) image.removeAttribute("src");
  });

  const code = $("#command"),
    result = $("#copy-result");
  const permalink = (row) => new URL("#tool=" + row.key, location.href).href;
  function selectCode() {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(code);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function showCopyResult(text, failed = false) {
    result.classList.toggle("failed", failed);
    result.textContent = text;
    if (failed) selectCode();
  }
  function openCopy(row, link = false) {
    $("#copy-title").textContent = (link ? "Link to " : "Clone ") + row.title;
    $("#language-name").textContent = link ? "URL" : "Shell";
    $("#copy-help").textContent = link
      ? "This link opens the selected tool in the catalog."
      : "Run this command in a terminal with Git installed.";
    code.replaceChildren();
    function token(name, text) {
      const span = document.createElement("span");
      span.className = "rfs-tok-" + name;
      span.textContent = text;
      code.append(span);
    }
    if (link) token("str", permalink(row));
    else {
      token("fn", "git ");
      token("kw", "clone ");
      token("str", "https://github.com/Real-Fruit-Snacks/" + row.key + ".git");
    }
    showCopyResult("");
    openDialog(copyBox);
    if (link) showCopyResult("Clipboard unavailable. Copy the selected link manually.", true);
  }
  async function share(row) {
    const id = ++clipboardJob;
    try {
      await navigator.clipboard.writeText(permalink(row));
      if (id === clipboardJob) message("Link copied for " + row.title);
    } catch {
      if (id === clipboardJob && selected === row && !row.detail.hidden) openCopy(row, true);
    }
  }
  $("#copy").addEventListener("click", async () => {
    const id = ++clipboardJob;
    showCopyResult("Copying…");
    try {
      await navigator.clipboard.writeText(code.textContent);
      if (id === clipboardJob && copyBox.open) showCopyResult("Copied to clipboard");
    } catch {
      if (id === clipboardJob && copyBox.open)
        showCopyResult("Clipboard unavailable. Copy the selected text manually.", true);
    }
  });
  copyBox.addEventListener("close", () => {
    if (!copyBox.open) clipboardJob++;
  });

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.altKey || e.isComposing || $("dialog[open]")) return;
    if (e.metaKey || e.ctrlKey) {
      if (e.key !== "/" || e.target.closest("input,select,textarea,[contenteditable]")) return;
      e.preventDefault();
      openMenu(false);
      search.focus({ preventScroll: true });
      search.select();
      $("#catalog").scrollIntoView({ block: "start" });
      return;
    }
    // This page scrolls below the fixed header. Before focus enters that region,
    // native page keys would otherwise try to scroll the fixed document.
    if (e.target === document.body || e.target === root || e.target.closest(".mast")) {
      const step = Math.max(80, page.clientHeight - 48);
      const deltas = {
        PageUp: -step,
        PageDown: step,
        Home: -page.scrollHeight,
        End: page.scrollHeight,
        ArrowDown: 48,
        ArrowUp: -48,
      };
      if (e.key === " " && !e.target.closest("button")) deltas[" "] = e.shiftKey ? -step : step;
      if (Object.hasOwn(deltas, e.key) && nav.hidden) {
        e.preventDefault();
        page.scrollBy({ top: deltas[e.key], behavior: "instant" });
        return;
      }
    }
    if (e.key === "Escape" && !nav.hidden) {
      openMenu(false);
      menu.focus();
    }
  });

  const sections = all(".navigation a").map((a) => ({
    link: a,
    mobile: all("a", nav).find((b) => b.hash === a.hash),
    block: $(a.hash),
  }));
  function markSection() {
    const start = page.getBoundingClientRect().top + Math.min(160, page.clientHeight / 3);
    const current = sections.filter((s) => s.block.getBoundingClientRect().top <= start).at(-1);
    for (const section of sections) {
      for (const link of [section.link, section.mobile]) {
        if (section === current) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }
  }
  const resize = new ResizeObserver((entries) => {
    if (splitLayout() !== directory.classList.contains("split")) {
      reflow();
    } else if (entries.some((entry) => entry.target === page)) {
      // Rotation can move a focused action out of view without changing layout.
      const active = document.activeElement;
      if (selected?.detail.contains(active) || active === selected?.button)
        active.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
    if (!menu.offsetWidth && !nav.hidden) openMenu(false);
    preview.classList.toggle("free", preview.offsetHeight + 32 > page.clientHeight);
    markSection();
  });
  for (const el of [preview, page, directory, menu]) resize.observe(el);
  page.addEventListener("scroll", markSection, { passive: true });

  // Preserve old catalog and lighting links without using the fragment as a selector.
  const legacy = new Map([
    ["lx-127", "port-sync"],
    ["lx-263", "screen-mark"],
    ["lx-389", "carify"],
    ["lx-455", "certapi"],
    ["lx-512", "open-file"],
  ]);
  function route(event) {
    const hash = location.hash.slice(1);
    const params = new URLSearchParams(hash);
    const cue = params.get("cue") || (hash.startsWith("lx-") ? hash : "");
    if (cue) chooseScene(cue);
    const name = params.get("tool") || legacy.get(cue) || hash;
    const entry = rows.find((r) => r.key === name);
    if (entry) {
      if (entry.el.hidden) {
        search.value = platform.value = language.value = "";
        filter(false);
      }
      display(entry, true);
      if (event) entry.button.focus({ preventScroll: true });
      position(entry, "start");
    } else if (!hash || hash === "top" || hash === "main-heading" || hash === "lx-001") {
      page.scrollTo({ top: 0, behavior: "instant" });
    } else if (["catalog", "resources", "standards", "repositories"].includes(hash)) {
      if (hash === "catalog" && !splitLayout()) display(selected, false);
      const section = document.getElementById(hash);
      if (event) section.focus({ preventScroll: true });
      section.scrollIntoView({ block: "start", behavior: "instant" });
    } else if (document.getElementById(name)?.closest(".other")) {
      $("#repositories").scrollIntoView({ block: "start", behavior: "instant" });
    }
    markSection();
  }
  window.addEventListener("hashchange", route);

  root.classList.add("ready");
  showMode();
  filter(false);
  route();
})();
