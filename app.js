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
  const picker = $("#picker");
  const chooser = $("#tool-picker");
  const playLabel = RFS.reserveLabel($("#play span"), "Stop Afterglow");
  const directory = $("#directory");
  const viewer = $("#lightbox");
  const image = $("#full-size");
  const copyBox = $("#copy-box");
  let motion = null,
    selected = null;
  let feedbackTimer,
    clipboardJob = 0;

  function message(text, failed = false) {
    const toast = $("#toast");
    clearTimeout(feedbackTimer);
    toast.className = failed ? "rfs-toast is-warn" : "rfs-toast is-ok";
    toast.hidden = false;
    toastText.textContent = text;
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
    play.title = playLabel.textContent = "Play Afterglow";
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
    play.title = playLabel.textContent = "Stop Afterglow";
    play.classList.add("playing");
    frame.src = hero.hasAttribute("data-day") ? play.dataset.light : play.dataset.dark;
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
  $("#lighting").addEventListener("click", (e) => openDialog($("#scenes"), e.currentTarget));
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

  // Both layouts use the same preview and the same filtered tool order.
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
      hint,
      detail,
      terms,
      shot: $(".sample img", el),
      anchor: $(".sample", el),
    };
    row.shot.style.setProperty("--ratio", row.shot.getAttribute("width") / row.shot.getAttribute("height"));
    button.addEventListener("click", () => pick(row));
    button.addEventListener("keydown", (e) => nextRow(e, row));
    $(".copy-link", el).addEventListener("click", () => share(row));
    $(".clone", el).addEventListener("click", () => openCopy(row));
    row.anchor.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      enlarge(row);
    });
    preview.append(detail);
    return row;
  });

  // Every changing field measures its own alternatives, even with large browser text.
  // The hidden measurements have no selectable text and no accessible names.
  const titles = rows.map((r) => r.title);
  const copiedLink = (title) => "Link copied for " + title;
  const toastText = RFS.reserveLabel($("#toast"), ...titles.map(copiedLink));
  const pickedName = RFS.reserveLabel($(".current-tool span"), ...titles);
  const summary = RFS.reserveLabel($(".tool-summary"), ...rows.map((r) => r.hint.textContent));
  const count = RFS.reserveLabel($(".count"));
  for (const field of [".tool-title h3", ".example div:first-child dd", ".example div:last-child dd"]) {
    const cells = rows.map((r) => $(field, r.detail));
    const values = cells.map((cell) => cell.textContent);
    for (const cell of cells) RFS.reserveLabel(cell, ...values);
  }
  // Keep platform and language in one flowing line when space permits.
  const metadata = rows.map((r) => $(".tool-title p", r.detail));
  const variants = metadata.map((el) => el.textContent);
  for (const el of metadata) {
    const children = [...el.childNodes];
    RFS.reserveLabel(el, ...variants).replaceChildren(...children);
  }

  function syncImage(row) {
    const src = light()
      ? row.shot.dataset.light
      : row.shot.dataset.light.replace("-light.webp", "-dark.webp");
    if (row.shot.getAttribute("src") !== src) row.shot.src = src;
    row.shot.loading = "eager";
    row.anchor.href = src;
  }
  function display(row, animate = false) {
    const last = selected;
    if (last !== row) clipboardJob++;
    selected = row;
    const split = splitLayout();
    directory.classList.toggle("split", split);
    $(".tools").hidden = !split;
    picker.hidden = split;
    preview.hidden = !row;
    for (const entry of rows) {
      const active = entry === row;
      entry.detail.hidden = !active;
      entry.el.classList.toggle("chosen", active);
      entry.button.setAttribute("aria-pressed", String(active));
      entry.button.tabIndex = active ? 0 : -1;
    }
    if (!row) return;
    chooser.value = row.key;
    pickedName.textContent = row.title;
    summary.textContent = row.hint.textContent;
    $(".current-tool img").src = $(".tool-face img", row.el).src;
    syncImage(row);
    if (animate && last !== row) {
      row.detail.classList.remove("appear");
      void row.detail.offsetWidth;
      row.detail.classList.add("appear");
    }
  }
  function position(row, align) {
    if (!splitLayout() || preview.offsetHeight + 32 > page.clientHeight) {
      const target = splitLayout() ? row.el : picker;
      target.scrollIntoView({ block: align || "nearest", behavior: "instant" });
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
  function pick(row, replace = false) {
    display(row, true);
    writeRoute("#tool=" + row.key, replace);
    if (splitLayout()) position(row, "nearest");
    else $("#matches").textContent = row.title + ", " + (chooser.selectedIndex + 1) + " of " + chooser.length;
  }
  chooser.addEventListener("change", () => pick(rows.find((r) => r.key === chooser.value)));
  for (const [id, step] of [["#previous", -1], ["#next", 1]]) {
    $(id).addEventListener("click", () => {
      const list = rows.filter((r) => !r.el.hidden);
      pick(list[(list.indexOf(selected) + step + list.length) % list.length]);
    });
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
    pick(target, true);
    target.button.focus({ preventScroll: true });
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
    count.textContent = visible.length + " of " + rows.length;
    $("#matches").textContent = visible.length === 1 ? "1 tool found" : visible.length + " tools found";
    $("#empty").hidden = !!visible.length;
    directory.hidden = !visible.length;
    chooser.replaceChildren(...visible.map((r) => new Option(r.title, r.key)));
    $("#previous").disabled = $("#next").disabled = visible.length <= 1;
    display(visible.includes(selected) ? selected : visible[0]);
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
      const target = splitLayout() ? selected.button : chooser;
      target.focus({ preventScroll: true });
      position(selected, "start");
    }
  });
  function reflow() {
    const active = document.activeElement;
    const fromList = selected && (active === selected.button || picker.contains(active));
    display(selected);
    if (!selected || (!fromList && !selected.detail.contains(active))) return;
    const target = fromList ? (splitLayout() ? selected.button : chooser) : active;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest", behavior: "instant" });
  }

  // Use native modal focus handling. Dismiss on a backdrop click, never on a drag out.
  function openDialog(dialog, trigger) {
    openMenu(false);
    clearTimeout(feedbackTimer);
    $("#toast").hidden = true;
    clipboardJob++;
    // Pointer clicks may leave focus on the page in WebKit. Give the native dialog a return target.
    trigger.focus({ preventScroll: true });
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
  const zoomLabel = RFS.reserveLabel($("#zoom span"), "Fit image");
  const viewTitle = RFS.reserveLabel($("#view-title"), ...titles);
  function setZoom(large) {
    viewer.classList.toggle("wide", large);
    zoomLabel.textContent = large ? "Fit image" : "Actual size";
    zoom.setAttribute("aria-label", large ? "Fit image to window" : "Actual size");
    pan.scrollTo(0, 0);
  }
  function measureImage() {
    if (!viewer.open || !image.naturalWidth) return;
    const fits = image.naturalWidth <= pan.clientWidth && image.naturalHeight <= pan.clientHeight;
    if (fits && viewer.classList.contains("wide")) setZoom(false);
    if (fits && document.activeElement === zoom) $(".close", viewer).focus();
    zoom.hidden = fits;
    pan.tabIndex = viewer.classList.contains("wide") ? 0 : -1;
  }
  function enlarge(row) {
    viewTitle.textContent = row.title;
    setZoom(false);
    zoom.hidden = true;
    image.alt = row.shot.alt;
    image.src = row.shot.src;
    openDialog(viewer, row.anchor);
    measureImage();
  }
  zoom.addEventListener("click", () => {
    setZoom(!viewer.classList.contains("wide"));
    measureImage();
    if (viewer.classList.contains("wide")) pan.focus({ preventScroll: true });
  });
  image.addEventListener("load", measureImage);
  new ResizeObserver(measureImage).observe(pan);
  viewer.addEventListener("close", () => {
    if (!viewer.open) image.removeAttribute("src");
  });

  const permalink = (row) => new URL("#tool=" + row.key, location.href).href;
  const repository = (row) => "https://github.com/Real-Fruit-Snacks/" + row.key + ".git";
  const copyTitle = RFS.reserveLabel(
    $("#copy-title"),
    ...titles.flatMap((t) => ["Clone " + t, "Link to " + t]),
  );
  const linkHelp = "This link opens the selected tool in the catalog.";
  const copyHelp = RFS.reserveLabel($("#copy-help"), linkHelp);
  const fallback = "Clipboard unavailable. Copy the selected text manually.";
  const code = RFS.reserveLabel(
    $("#command"),
    ...rows.flatMap((r) => [permalink(r), "git clone " + repository(r)]),
  );
  const result = RFS.reserveLabel($("#copy-result"), fallback, "Copied to clipboard", "Copying…");
  function selectCode() {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(code);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function showCopyResult(text, failed = false) {
    $("#copy-result").classList.toggle("failed", failed);
    result.textContent = text;
    if (failed) selectCode();
  }
  function openCopy(row, link = false) {
    copyTitle.textContent = (link ? "Link to " : "Clone ") + row.title;
    $("#language-name").textContent = link ? "URL" : "Shell";
    copyHelp.textContent = link ? linkHelp : "Run this command in a terminal with Git installed.";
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
      token("str", repository(row));
    }
    showCopyResult("");
    openDialog(copyBox, $(link ? ".copy-link" : ".clone", row.detail));
    if (link) showCopyResult(fallback, true);
  }
  async function share(row) {
    const id = ++clipboardJob;
    try {
      await navigator.clipboard.writeText(permalink(row));
      if (id === clipboardJob) message(copiedLink(row.title));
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
        showCopyResult(fallback, true);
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
      if (selected?.detail.contains(active) || active === selected?.button || picker.contains(active))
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
      display(entry);
      if (event) (splitLayout() ? entry.button : chooser).focus({ preventScroll: true });
      position(entry, "start");
    } else if (!hash || hash === "top" || hash === "main-heading" || hash === "lx-001") {
      page.scrollTo({ top: 0, behavior: "instant" });
    } else if (["catalog", "resources", "standards", "repositories"].includes(hash)) {
      const section = document.getElementById(hash);
      if (event) section.focus({ preventScroll: true });
      section.scrollIntoView({ block: "start", behavior: "instant" });
    } else if (document.getElementById(name)?.closest(".other")) {
      $("#repositories").scrollIntoView({ block: "start", behavior: "instant" });
    }
    markSection();
  }
  window.addEventListener("hashchange", route);

  root.classList.add("enhanced", "ready");
  showMode();
  filter(false);
  route();
})();
