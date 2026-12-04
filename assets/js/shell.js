

globalThis.MS = globalThis.MS || {};

(function (MS) {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const TOOL_KEY  = "site.tool.v1";
  const THEME_KEY = "site.theme.v1";


  const LEGACY_THEME_KEY = "pathfinder.settings.v1";

  const TOOLS = ["path", "march", "research"];




  const MODULES = {
    path:     ["pf/data.js?v=4bbf9c5a", "pf/optimizer.js?v=68a86ad5", "pf/solver.js?v=b17c36b4", "pf/format.js?v=853feda5",
               "pf/store.js?v=ccf9a299", "pf/share.js?v=692df07b", "pf/ui.js?v=4adab581"],
    march:    ["march/data.js?v=2f0b9c00", "march/engine.js?v=5e8f15f5", "march/store.js?v=e1e135ea",
               "march/share.js?v=7b9aa0d9", "march/ui.js?v=5d230de0"],
    research: ["research/data.js?v=0d6b4dad", "research/trees.js?v=cad6a74e", "research/engine.js?v=9349e1ff",
               "research/optimize.js?v=4c639b3c", "research/store.js?v=b94b3082", "research/share.js?v=285a0ea0",
               "research/ui.js?v=3f084e83", "research/optui.js?v=327689e9", "research/plans.js?v=ad1e14ea"]
  };



  const LABEL = { path: "the Path Finder", march: "March Size", research: "the Research Calculator" };



  const INIT = {
    march:    () => MS.ui.init(),
    research: () => { RS.ui.init(); RS.optui.init(); RS.plans.init(); }
  };

  

  let toastTimer = null;
  function toast(message) {
    const node = $("toast");
    if (!node) return;
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("show"), 2200);
  }






  const ICON_SUN =
    '<svg class="ic" viewBox="0 0 20 20" aria-hidden="true">'
    + '<circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" stroke-width="1.7"/>'
    + '<path d="M10 1.8v2.2M10 16v2.2M1.8 10h2.2M16 10h2.2'
    + 'M4.2 4.2l1.6 1.6M14.2 14.2l1.6 1.6M4.2 15.8l1.6-1.6M14.2 5.8l1.6-1.6" '
    + 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const ICON_MOON =
    '<svg class="ic" viewBox="0 0 20 20" aria-hidden="true">'
    + '<path d="M16.6 12.3A7.2 7.2 0 0 1 7.7 3.4a7.3 7.3 0 1 0 8.9 8.9Z" fill="none" '
    + 'stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';

  let theme = "dark";

  function savedTheme() {
    try {
      const t = localStorage.getItem(THEME_KEY);
      if (t === "light" || t === "dark") return t;
      const old = JSON.parse(localStorage.getItem(LEGACY_THEME_KEY));
      if (old && (old.theme === "light" || old.theme === "dark")) return old.theme;
    } catch (e) {  }
    return "dark";
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", theme);


    $("themeBtn").innerHTML = theme === "dark" ? ICON_SUN : ICON_MOON;
  }

  function bindTheme() {
    theme = savedTheme();
    applyTheme();


    try {
      if (localStorage.getItem(THEME_KEY) !== theme) localStorage.setItem(THEME_KEY, theme);
    } catch (e) {  }

    $("themeBtn").addEventListener("click", () => {
      theme = theme === "dark" ? "light" : "dark";
      applyTheme();
      try { localStorage.setItem(THEME_KEY, theme); } catch (e) {  }
    });
  }






  const pending = {};
  let loadingCount = 0;

  function loadingBar(delta) {
    loadingCount += delta;
    const bar = $("loadingBar");
    if (bar) bar.hidden = loadingCount <= 0;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const tag = document.createElement("script");


      tag.async = false;
      tag.src = "assets/js/" + src;
      tag.onload = resolve;
      tag.onerror = () => reject(new Error("could not load " + src));
      document.head.appendChild(tag);
    });
  }

  function ensure(tool) {
    if (pending[tool]) return pending[tool];
    const srcs = MODULES[tool];
    if (!srcs) return Promise.resolve();

    loadingBar(+1);
    pending[tool] = Promise.all(srcs.map(loadScript))
      .then(() => { if (INIT[tool]) INIT[tool](); })
      .then(() => { loadingBar(-1); })
      .catch((err) => {
        loadingBar(-1);


        pending[tool] = null;
        toast("Could not load " + LABEL[tool] + " — check your connection and try again.");
        throw err;
      });
    return pending[tool];
  }

  

  let active = null;

  function showTool(which, remember) {
    const tool = TOOLS.indexOf(which) === -1 ? TOOLS[0] : which;
    if (tool === active) return;
    active = tool;

    TOOLS.forEach((t) => {
      const tab = $("tool-" + t);
      const panel = $("app-" + t);
      const on = t === tool;
      if (tab) {
        tab.classList.toggle("active", on);
        tab.setAttribute("aria-selected", on);
        tab.tabIndex = on ? 0 : -1;
      }
      if (panel) panel.hidden = !on;
    });

    document.body.dataset.tool = tool;



    if (drawerOpen()) {
      document.querySelectorAll(".tool-panel").forEach((p) => { p.inert = false; });
      const panel = $("app-" + tool);
      if (panel) panel.inert = true;
    }
    if (remember) { try { localStorage.setItem(TOOL_KEY, tool); } catch (e) {  } }



    ensure(tool).catch(() => {});
  }

  function savedTool() {
    try {
      const t = localStorage.getItem(TOOL_KEY);
      return TOOLS.indexOf(t) === -1 ? TOOLS[0] : t;
    } catch (e) { return TOOLS[0]; }
  }






  function activePanel() {
    return $("app-" + active) || document.querySelector(".tool-panel:not([hidden])");
  }

  function drawerOpen() { return !$("settingsDrawer").hidden; }

  function openDrawer() {
    if (drawerOpen()) return;
    const drawer = $("settingsDrawer");

    drawer.hidden = false;
    $("drawerScrim").hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    $("settingsBtn").setAttribute("aria-expanded", "true");



    void drawer.offsetWidth;
    document.body.classList.add("drawer-open");

    const panel = activePanel();
    if (panel) panel.inert = true;
    $("drawerClose").focus();
  }

  function closeDrawer() {
    if (!drawerOpen()) return;
    const drawer = $("settingsDrawer");

    document.body.classList.remove("drawer-open");
    drawer.setAttribute("aria-hidden", "true");
    $("settingsBtn").setAttribute("aria-expanded", "false");


    document.querySelectorAll(".tool-panel").forEach((p) => { p.inert = false; });

    
    const finish = () => { drawer.hidden = true; $("drawerScrim").hidden = true; };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) finish();
    else setTimeout(finish, 200);

    $("settingsBtn").focus();
  }

  function bindChrome() {
    $("settingsBtn").addEventListener("click", () => {
      drawerOpen() ? closeDrawer() : openDrawer();
    });
    $("drawerClose").addEventListener("click", closeDrawer);
    $("drawerScrim").addEventListener("click", closeDrawer);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawerOpen()) closeDrawer();
    });

    const help = $("helpDialog");
    $("helpBtn").addEventListener("click", () => help.showModal());
    $("helpClose").addEventListener("click", () => help.close());
    help.addEventListener("click", (e) => { if (e.target === help) help.close(); });
  }

  

  function init() {
    bindTheme();

    const tabs = TOOLS.map((t) => $("tool-" + t));
    tabs.forEach((tab, i) => {
      if (!tab) return;
      tab.addEventListener("click", () => showTool(TOOLS[i], true));
      tab.addEventListener("keydown", (e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = (i + step + TOOLS.length) % TOOLS.length;
        showTool(TOOLS[next], true);
        tabs[next].focus();
      });
    });

    showTool(savedTool(), false);
    bindChrome();
  }

  MS.shell = { init, toast, showTool };
})(globalThis.MS);
