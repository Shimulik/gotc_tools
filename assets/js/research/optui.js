globalThis.RS = globalThis.RS || {};

(function (RS) {
  "use strict";

  const E = RS.engine;
  const O = RS.opt;
  const STORE_KEY = "gotc.research.opt.v1";

  const state = { targets: [], candles: "", free: false, filter: "" };
  let last = null;
  let timer = null;

  const $ = (id) => document.getElementById(id);
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        targets: state.targets, candles: state.candles, free: state.free
      }));
    } catch (e) {  }
  }

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (!s) return;
      const known = {};
      O.statCatalog().forEach((c) => { known[c.id] = true; });
      if (Array.isArray(s.targets)) state.targets = s.targets.filter((t) => known[t]);
      if (s.candles !== undefined && s.candles !== "") state.candles = String(Number(s.candles) || "");
      state.free = !!s.free;
    } catch (e) {  }
  }

  let listHost = null, chipHost = null, candleNote = null;

  function toggleTarget(id) {
    const at = state.targets.indexOf(id);
    if (at === -1) state.targets.push(id); else state.targets.splice(at, 1);
    save();
    renderChips();
    renderList();
    schedule();
  }

  function renderChips() {
    chipHost.textContent = "";
    if (!state.targets.length) {
      chipHost.appendChild(el("span", "rs-opt-none", "Nothing picked yet"));
      return;
    }
    state.targets.forEach((id) => {
      const b = el("button", "rs-opt-chip", O.label(id));
      b.type = "button";
      b.title = "Remove";
      b.appendChild(el("span", "rs-opt-chip-x", "×"));
      b.addEventListener("click", () => toggleTarget(id));
      chipHost.appendChild(b);
    });
  }

  function renderList() {
    listHost.textContent = "";
    const q = state.filter.trim().toLowerCase();
    let group = null, shown = 0;

    O.statCatalog().forEach((c) => {
      if (!state.free && !c.candle && state.targets.indexOf(c.id) === -1) return;
      if (q && c.label.toLowerCase().indexOf(q) === -1 && c.id.toLowerCase().indexOf(q) === -1) return;
      if (c.group !== group) {
        group = c.group;
        listHost.appendChild(el("h4", "rs-opt-group", group));
      }
      const row = el("label", "rs-opt-stat");
      const box = el("input");
      box.type = "checkbox";
      box.checked = state.targets.indexOf(c.id) !== -1;
      box.addEventListener("change", () => toggleTarget(c.id));
      row.appendChild(box);
      row.appendChild(el("span", null, c.label));
      listHost.appendChild(row);
      shown++;
    });

    if (!shown) listHost.appendChild(el("p", "rs-opt-none", "No stat matches."));
  }

  function noteCandles() {
    const f = E.boostFactor(RS.ui.state.boosts, "glassCandle");
    candleNote.textContent = f === 1
      ? ""
      : "Your Glass Candle boost makes every cost ×" + (Math.round(f * 1000) / 1000) + ".";
  }

  function buildForm() {
    const host = $("rsOptForm");
    host.textContent = "";

    host.appendChild(el("h2", null, "Best plan for a stat"));
    host.appendChild(el("p", "rs-opt-lead",
      "Pick the stats you want to raise and say how many glass candles you have. " +
      "It finds the research that raises them most for that budget."));

    const candles = el("label", "rs-opt-field");
    candles.appendChild(el("span", "rs-opt-label", "Glass Candle Shards you have"));
    const input = el("input");
    input.type = "number";
    input.min = "0";
    input.step = "1";
    input.placeholder = "e.g. 20000";
    input.value = state.candles;
    input.addEventListener("input", () => {
      state.candles = input.value;
      save();
      schedule();
    });
    candles.appendChild(input);
    host.appendChild(candles);
    candleNote = el("p", "rs-opt-note");
    host.appendChild(candleNote);

    const free = el("label", "rs-opt-check");
    const fbox = el("input");
    fbox.type = "checkbox";
    fbox.checked = state.free;
    fbox.addEventListener("change", () => {
      state.free = fbox.checked;
      save();
      renderList();
      schedule();
    });
    free.appendChild(fbox);
    free.appendChild(el("span", null, "Include research that needs no candles"));
    host.appendChild(free);

    host.appendChild(el("h3", null, "Stats"));
    chipHost = el("div", "rs-opt-chips");
    host.appendChild(chipHost);

    const search = el("input", "rs-opt-search");
    search.type = "search";
    search.placeholder = "Find a stat";
    search.setAttribute("aria-label", "Find a stat");
    search.autocomplete = "off";
    search.addEventListener("input", () => { state.filter = search.value; renderList(); });
    host.appendChild(search);

    listHost = el("div", "rs-opt-list");
    host.appendChild(listHost);
    host.appendChild(el("p", "rs-opt-note",
      "A bonus counts for every stat it is a wider case of: Troop Defense also counts for " +
      "Troop Defense with Dragon, but not the other way round, and neither counts for Dragon Defense."));

    renderChips();
    renderList();
    noteCandles();
  }

  function stat(label, value, sub, wide) {
    const box = el("div", "rs-opt-card" + (wide ? " is-wide" : ""));
    box.appendChild(el("span", "rs-opt-card-label", label));
    box.appendChild(el("strong", "rs-opt-card-value", value));
    if (sub) box.appendChild(el("span", "rs-opt-card-sub", sub));
    return box;
  }

  function gainText(targetId, value) {
    const unitPct = isPercent(targetId);
    const v = Math.round(value * 10) / 10;
    return (v > 0 ? "+" : "") + v.toLocaleString() + (unitPct ? "%" : "");
  }

  function isPercent(id) {
    const n = E.NODES.find((x) => x.property && x.property.split("+").indexOf(id) !== -1 && x.statValues);
    return !n || n.statUnit === "%";
  }

  function renderResult(r) {
    const host = $("rsOptOut");
    host.textContent = "";

    if (!state.targets.length) {
      host.appendChild(el("p", "rs-empty", "Pick a stat on the left to see the best plan."));
      return;
    }
    if (r.reason) {
      host.appendChild(el("p", "rs-empty", r.reason));
      return;
    }

    const ui = RS.ui;
    const budget = r.budget;
    const spent = r.candles;

    const cards = el("div", "rs-opt-cards");
    state.targets.forEach((id) => {
      const g = r.gains[id];
      cards.appendChild(stat(O.label(id), gainText(id, g.add),
        "now " + gainText(id, g.now).replace("+", "") + " → " + gainText(id, g.now + g.add).replace("+", "")));
    });
    host.appendChild(cards);

    const meter = el("div", "rs-opt-meter");
    const bar = el("div", "rs-opt-bar");
    const fill = el("span");
    fill.style.width = (budget ? Math.min(100, spent / budget * 100) : 0) + "%";
    bar.appendChild(fill);
    meter.appendChild(bar);
    meter.appendChild(el("span", "rs-opt-meter-text",
      ui.exact(spent) + " of " + ui.exact(budget) + " candles" +
      (budget - spent > 0 ? " · " + ui.exact(budget - spent) + " left over" : "")));
    host.appendChild(meter);

    if (budget - spent > 0 && spent > 0) {
      host.appendChild(el("p", "rs-opt-note",
        "The rest would not buy a further rank, or nothing more raises this stat."));
    }

    const act = el("div", "rs-opt-actions");
    const use = el("button", "btn", "Use as my targets");
    use.type = "button";
    use.title = "Replace the calculator's targets with this plan";
    use.addEventListener("click", () => applyResult(false));
    const add = el("button", "btn ghost", "Add to my targets");
    add.type = "button";
    add.title = "Keep your current targets and raise them to this plan";
    add.addEventListener("click", () => applyResult(true));
    act.appendChild(use);
    act.appendChild(add);
    host.appendChild(act);

    const asked = r.rows.filter((x) => x.asked);
    const pulled = r.rows.filter((x) => !x.asked);

    host.appendChild(el("h3", null, "Research this"));
    const table = el("div", "rs-opt-table");
    const head = el("div", "rs-opt-tr is-head");
    ["Node", "Ranks", "Stat", "Candles"].forEach((t) => head.appendChild(el("span", null, t)));
    table.appendChild(head);
    asked.forEach((x) => table.appendChild(nodeRow(x)));
    host.appendChild(table);

    if (pulled.length) {
      const box = el("details", "rs-opt-fold");
      box.appendChild(el("summary", null,
        "Also needed to unlock them (" + pulled.length + (pulled.length === 1 ? " node)" : " nodes)")));
      const t = el("div", "rs-opt-table");
      pulled.forEach((x) => t.appendChild(nodeRow(x)));
      box.appendChild(t);
      host.appendChild(box);
    }

    const plan = r.plan;
    host.appendChild(el("h3", null, "Everything it costs"));
    const costs = el("div", "rs-opt-costs");
    const D = RS.data;
    D.RESOURCES.forEach((id) => {
      if (plan.grand[id]) costs.appendChild(stat(D.RESOURCE_LABELS[id] || id, ui.num(plan.grand[id]), "", false));
    });
    plan.itemsUsed.forEach((id) => {
      costs.appendChild(stat(E.ITEM_LABEL[id], ui.exact(plan.grand.items[id]), "", false));
    });
    costs.appendChild(stat("Time", ui.dur(plan.time), "base time", false));
    host.appendChild(costs);

    const gateKeys = Object.keys(plan.gates);
    if (gateKeys.length) {
      const gates = el("div", "rs-opt-gates");
      gates.appendChild(el("h3", null, "You will also need"));
      gateKeys.forEach((slot) => {
        const g = plan.gates[slot];
        const line = el("div", "rs-opt-gate");
        line.appendChild(el("strong", null, (RS.trees.GATE_LABELS[slot] || slot) + " " + g.level));
        line.appendChild(el("span", null, "for " + g.node.name));
        gates.appendChild(line);
      });
      host.appendChild(gates);
    }
  }

  function nodeRow(x) {
    const ui = RS.ui;
    const row = el("div", "rs-opt-tr");
    const name = el("span", "rs-opt-node");
    name.appendChild(el("strong", null, x.node.name));
    const tree = E.TREE_BY_ID[x.node.tree];
    name.appendChild(el("small", null, tree ? tree.label : ""));
    row.appendChild(name);
    row.appendChild(el("span", "rs-opt-num", x.from + " → " + x.to));
    row.appendChild(el("span", "rs-opt-num", x.gain ? "+" + (Math.round(x.gain * 10) / 10).toLocaleString() : "–"));
    row.appendChild(el("span", "rs-opt-num", x.candles ? ui.exact(x.candles) : "free"));
    return row;
  }

  function applyResult(merge) {
    if (!last || last.reason) return;
    RS.ui.setTargets(last.want, merge);
    RS.ui.view("calc");
    MS.shell.toast(merge ? "Added to your targets." : "Targets set to this plan.");
  }

  function run() {
    timer = null;
    noteCandles();
    const budget = Number(state.candles);
    if (!state.targets.length || state.candles === "" || !(budget >= 0)) {
      last = null;
      const host = $("rsOptOut");
      host.textContent = "";
      host.appendChild(el("p", "rs-empty", state.targets.length
        ? "Enter how many Glass Candle Shards you have."
        : "Pick a stat on the left to see the best plan."));
      return;
    }
    last = O.optimize({
      targets: state.targets, budget: budget, current: RS.ui.state.current,
      boosts: RS.ui.state.boosts, includeFree: state.free
    });
    renderResult(last);
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, 120);
  }

  let ready = false;
  function show() {
    if (!ready) return;
    noteCandles();
    run();
  }

  function init() {
    load();
    buildForm();
    ready = true;
    run();
  }

  RS.optui = { init: init, show: show };
})(globalThis.RS);
