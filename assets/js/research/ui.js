

globalThis.RS = globalThis.RS || {};

(function (RS) {
  "use strict";

  const E = RS.engine;
  const T = RS.trees;
  const D = RS.data;
  const STORE_KEY = "gotc.research.v2";
  const SVG_NS = "http://www.w3.org/2000/svg";

  
  const RADIUS = 30;
  const COL_GAP = 168;
  const ROW_GAP = 112;
  const PAD_X = 84;
  const PAD_TOP = 48;
  const PAD_BOTTOM = 70;

  const state = {
    current: {},        
    want: {},           
    tree: (E.BY_TREE[0] || {}).id || "",
    selected: "",
    multi: {},          
    query: "",
    boosts: E.emptyBoosts(),   
    onlyPlanned: false,


    editMode: "have",
    
    view: "calc",
    keysOpen: true
  };



  let graph = { nodes: {}, edges: [] };
  let inspector = null;




  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        current: state.current, want: state.want, tree: state.tree,
        editMode: state.editMode, boosts: state.boosts,
        view: state.view, keysOpen: state.keysOpen
      }));
    } catch (e) {  }
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object") return;


      ["current", "want"].forEach((bag) => {
        Object.keys(saved[bag] || {}).forEach((key) => {
          const node = E.resolve(key);
          if (node) state[bag][node.key] = saved[bag][key];
        });
      });
      if (E.TREE_BY_ID[saved.tree]) state.tree = saved.tree;
      if (saved.editMode === "want") state.editMode = "want";
      if (saved.view === "opt") state.view = "opt";
      if (saved.keysOpen === false) state.keysOpen = false;
      E.BOOST_GROUPS.forEach((g) => {
        const b = (saved.boosts || {})[g.id];
        if (!b) return;
        if (isFinite(b.eff)) state.boosts[g.id].eff = Number(b.eff);
        if (isFinite(b.red)) state.boosts[g.id].red = Number(b.red);
      });
    } catch (e) {  }
  }




  function num(v) {
    const n = Math.round(Number(v) || 0);
    if (n >= 1e9) return (n / 1e9).toFixed(n >= 1e10 ? 0 : 2) + "B";
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 2) + "M";
    if (n >= 1e4) return (n / 1e3).toFixed(0) + "K";
    return n.toLocaleString();
  }

  function exact(v) {
    return Math.round(Number(v) || 0).toLocaleString();
  }

  function dur(seconds) {
    let s = Math.round(Number(seconds) || 0);
    if (s <= 0) return "-";
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    const parts = [];
    if (d) parts.push(d + "d");
    if (h) parts.push(h + "h");
    if (m && !d) parts.push(m + "m");
    if (!d && !h && !m) parts.push(s + "s");
    return parts.join(" ");
  }

  
  function statText(node, value) {
    const v = value * node.statScale;
    if (!node.statUnit) return exact(v);
    return (Math.round(v * 1000) / 1000) + node.statUnit;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svg(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach((k) => node.setAttribute(k, attrs[k]));
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function $(id) { return document.getElementById(id); }

  
  function wrapName(name, width) {
    const words = String(name).split(" ");
    const lines = [""];
    words.forEach((w) => {
      const last = lines.length - 1;
      if (lines[last] && (lines[last] + " " + w).length > width && lines.length < 2) {
        lines.push(w);
      } else {
        lines[last] = lines[last] ? lines[last] + " " + w : w;
      }
    });
    if (lines[lines.length - 1].length > width + 3) {
      lines[lines.length - 1] = lines[lines.length - 1].slice(0, width + 1) + "…";
    }
    return lines;
  }

  function haveOf(node) { return state.current[node.key] || 0; }
  function wantOf(node) { return state.want[node.key] || 0; }




  function computePlan() {
    return E.plan({
      current: state.current, want: state.want, boosts: state.boosts
    });
  }




  function renderTrees(result) {
    const host = $("rsTrees");
    host.textContent = "";

    const touched = {};
    (result ? result.rows : []).forEach((r) => {
      touched[r.node.tree] = (touched[r.node.tree] || 0) + 1;
    });

    T.CATEGORIES.forEach((cat) => {
      const trees = E.BY_TREE.filter((t) => t.category === cat.id);
      if (!trees.length) return;

      host.appendChild(el("h3", "rs-tree-cat", cat.label));
      const list = el("div", "rs-tree-list");
      trees.forEach((tree) => {
        const b = el("button", "rs-tree-btn");
        b.type = "button";
        b.dataset.tree = tree.id;
        b.setAttribute("aria-pressed", String(tree.id === state.tree));
        b.appendChild(el("span", "tree-name", tree.short));



        const planned = touched[tree.id] || 0;
        const open = tree.nodes.filter((n) => haveOf(n) < n.maxRank).length;
        const tag = el("span", "rs-tree-count", open);
        tag.title = open + " of " + tree.nodes.length + " nodes not maxed" +
          (planned ? " · " + planned + " in your plan" : "");
        tag.classList.toggle("is-planned", planned > 0);
        b.appendChild(tag);

        b.addEventListener("click", () => { setTreeMenu(false); openTree(tree.id); });
        list.appendChild(b);
      });
      host.appendChild(list);
    });
  }

  
  function setTreeMenu(open) {
    const menu = $("rsTrees"), btn = $("rsTreeBtn");
    if (!menu || !btn) return;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  }

  function openTree(id, selectKey) {
    state.tree = id;
    state.multi = {};
    if (selectKey) state.selected = selectKey;
    else if (state.selected && (E.BY_KEY[state.selected] || {}).tree !== id) state.selected = "";
    save();
    renderAll();
    if (selectKey && graph.nodes[selectKey]) {
      graph.nodes[selectKey].g.scrollIntoView({ block: "center", inline: "center" });
    }
  }






  function edgePath(a, b, blocked) {
    const x1 = a.x, y1 = a.y + RADIUS;
    const x2 = b.x, y2 = b.y - RADIUS;
    const mid = (y1 + y2) / 2;
    const bow = blocked ? 58 : 0;
    return "M" + x1 + "," + y1 +
      " C" + (x1 + bow) + "," + mid + " " + (x2 + bow) + "," + mid + " " + x2 + "," + y2;
  }

  function buildGraph(tree) {
    const host = $("rsGraph");
    host.textContent = "";
    graph = { nodes: {}, edges: [] };

    const rows = [];
    tree.nodes.forEach((n) => { if (rows.indexOf(n.row) === -1) rows.push(n.row); });
    rows.sort((a, b) => a - b);
    const rowIndex = {}; rows.forEach((r, i) => { rowIndex[r] = i; });
    const laneIndex = {}; tree.lanes.forEach((c, i) => { laneIndex[c] = i; });

    const width = PAD_X * 2 + (tree.lanes.length - 1) * COL_GAP;
    const height = PAD_TOP + (rows.length - 1) * ROW_GAP + PAD_BOTTOM;

    const place = {};
    tree.nodes.forEach((n) => {
      place[n.key] = {
        node: n,
        x: PAD_X + laneIndex[n.col] * COL_GAP,
        y: PAD_TOP + rowIndex[n.row] * ROW_GAP,
        row: rowIndex[n.row],
        lane: laneIndex[n.col]
      };
    });

    const root = svg("svg", {
      viewBox: "0 0 " + width + " " + height,
      class: "rs-graph-svg", role: "group", "aria-label": tree.label + " research tree"
    });
    root.style.width = width + "px";

    const edgeLayer = svg("g", { class: "graph-edges" });
    const nodeLayer = svg("g", { class: "graph-nodes" });
    root.appendChild(edgeLayer);
    root.appendChild(nodeLayer);



    const external = {};
    tree.nodes.forEach((n) => {
      E.reqsFor(n.key).forEach((r) => {
        const from = place[r.node];
        const to = place[n.key];
        if (!from) { external[n.key] = true; return; }

        const blocked = from.lane === to.lane && tree.nodes.some((o) => {
          const p = place[o.key];
          return p.lane === from.lane && p.row > from.row && p.row < to.row;
        });
        const path = svg("path", { class: "rs-graph-edge", d: edgePath(from, to, blocked) });
        edgeLayer.appendChild(path);

        let label = null;
        if (r.rank > 1) {
          const lx = (from.x + to.x) / 2 + (blocked ? 43 : 0);
          const ly = (from.y + RADIUS + to.y - RADIUS) / 2;
          label = svg("g", { class: "rs-graph-edge-label", transform: "translate(" + lx + "," + ly + ")" });
          label.appendChild(svg("circle", { r: 11 }));
          label.appendChild(svg("text", { y: 4 }, r.rank));
          edgeLayer.appendChild(label);
        }
        graph.edges.push({ from: r.node, to: n.key, rank: r.rank, path: path, label: label });
      });
    });

    tree.nodes.forEach((n) => {
      const p = place[n.key];
      const g = svg("g", {
        class: "rs-gnode", transform: "translate(" + p.x + "," + p.y + ")",
        tabindex: "0", role: "button", "data-key": n.key
      });

      g.appendChild(svg("title", {}, n.name + (n.statLabel ? " — " + n.statLabel : "")));
      g.appendChild(svg("circle", { class: "rs-gn-base", r: RADIUS }));
      g.appendChild(svg("circle", {
        class: "rs-gn-track", r: RADIUS - 4, pathLength: 100,
        "stroke-dasharray": "100 0", transform: "rotate(-90)"
      }));
      const wantArc = svg("circle", {
        class: "rs-gn-want", r: RADIUS - 4, pathLength: 100, transform: "rotate(-90)"
      });
      const haveArc = svg("circle", {
        class: "rs-gn-have", r: RADIUS - 4, pathLength: 100, transform: "rotate(-90)"
      });
      g.appendChild(wantArc);
      g.appendChild(haveArc);

      const rank = svg("text", { class: "rs-gn-rank", y: -1 });
      const target = svg("text", { class: "rs-gn-target", y: 13 });
      g.appendChild(rank);
      g.appendChild(target);

      if (external[n.key]) {
        const badge = svg("g", { class: "rs-gn-external", transform: "translate(" + (RADIUS - 6) + "," + (-RADIUS + 4) + ")" });
        badge.appendChild(svg("title", {}, "Also needs nodes in other trees"));
        badge.appendChild(svg("circle", { r: 8 }));
        badge.appendChild(svg("text", { y: 3.5 }, "⇡"));
        g.appendChild(badge);
      }

      const label = svg("text", { class: "rs-gn-name", y: RADIUS + 16 });
      wrapName(n.name, 17).forEach((line, i) => {
        label.appendChild(svg("tspan", { x: 0, dy: i === 0 ? 0 : 13 }, line));
      });
      g.appendChild(label);



      g.addEventListener("click", (e) => {
        if (e.shiftKey) {
          e.preventDefault();
          adjust(n, e.altKey ? (e.ctrlKey ? "zero" : "down") : (e.ctrlKey ? "max" : "up"));
        } else if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          toggleMulti(n.key);
        } else {
          selectNode(n.key);
        }
      });
      g.addEventListener("contextmenu", (e) => {
        if (!e.shiftKey) return;
        e.preventDefault();
        adjust(n, e.ctrlKey ? "zero" : "down");
      });
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectNode(n.key); }
        else if (e.key === "+" || e.key === "=") { e.preventDefault(); adjust(n, "up"); }
        else if (e.key === "-" || e.key === "_") { e.preventDefault(); adjust(n, "down"); }
      });

      nodeLayer.appendChild(g);
      graph.nodes[n.key] = { g: g, node: n, haveArc: haveArc, wantArc: wantArc, rank: rank, target: target };
    });

    bindMarquee(root);
    host.appendChild(root);
  }

  
  function refreshGraph(result) {
    const inPlan = {};
    result.rows.forEach((r) => { inPlan[r.node.key] = r; });

    const q = state.query.trim().toLowerCase();

    Object.keys(graph.nodes).forEach((key) => {
      const item = graph.nodes[key];
      const n = item.node;
      const have = haveOf(n);
      const row = inPlan[key];
      const pct = (v) => Math.max(0, Math.min(100, (v / n.maxRank) * 100));



      item.haveArc.setAttribute("stroke-dasharray", pct(have) + " " + (100 - pct(have)));
      if (row) {
        item.wantArc.setAttribute("stroke-dasharray",
          (pct(row.to) - pct(row.from)) + " " + (100 - (pct(row.to) - pct(row.from))));
        item.wantArc.setAttribute("stroke-dashoffset", String(-pct(row.from)));
      } else {
        item.wantArc.setAttribute("stroke-dasharray", "0 100");
      }

      item.rank.textContent = have + "/" + n.maxRank;
      item.target.textContent = row ? "→ " + row.to : "";

      item.g.classList.toggle("is-asked", !!row && row.asked);
      item.g.classList.toggle("is-pulled", !!row && !row.asked);
      item.g.classList.toggle("is-done", have >= n.maxRank);
      item.g.classList.toggle("is-selected", key === state.selected && !hasMulti());
      item.g.classList.toggle("is-multi", !!state.multi[key]);

      let dim = false;
      if (q && n.haystack.indexOf(q) === -1) dim = true;
      if (state.onlyPlanned && !row) dim = true;
      item.g.classList.toggle("is-dim", dim);
    });

    graph.edges.forEach((e) => {
      const target = inPlan[e.to];
      const from = E.BY_KEY[e.from];
      const met = haveOf(from) >= e.rank;
      e.path.classList.toggle("is-hot", !!target);
      e.path.classList.toggle("is-met", !target && met && haveOf(E.BY_KEY[e.to]) > 0);
      if (e.label) e.label.classList.toggle("is-hot", !!target);
    });
  }




  function selectNode(key) {
    state.selected = key;
    state.multi = {};
    renderInspector();
    refreshGraph(computePlan());
    
    if (window.matchMedia("(max-width: 1100px)").matches) {
      $("rsInspector").scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }




  function hasMulti() { return Object.keys(state.multi).length > 0; }

  function multiNodes() {
    return Object.keys(state.multi).map((k) => E.BY_KEY[k]).filter(Boolean);
  }

  function setMulti(keys) {
    state.multi = {};
    keys.forEach((k) => { state.multi[k] = true; });
    renderInspector();
    refreshGraph(computePlan());
  }

  function toggleMulti(key) {
    const keys = Object.keys(state.multi);
    
    if (!keys.length && state.selected && state.selected !== key) keys.push(state.selected);
    const at = keys.indexOf(key);
    if (at === -1) keys.push(key); else keys.splice(at, 1);
    setMulti(keys);
  }

  
  function statLine(node, have, want) {
    if (!node.statLabel) return "";
    if (!node.statValues) return node.statLabel;
    const from = E.statAt(node, have);
    const to = E.statAt(node, Math.max(want, have));
    if (to === from) return node.statLabel + "  " + statText(node, from);
    return node.statLabel + "  " + statText(node, from) + " → " + statText(node, to);
  }

  function setRank(node, bag, raw) {
    const v = E.clampRank(node, raw);
    if (v === 0) delete state[bag][node.key];
    else state[bag][node.key] = v;



    if (bag === "current" && wantOf(node) < v) delete state.want[node.key];
    save();
  }

  
  function modeBag() { return state.editMode === "want" ? "want" : "current"; }



  function adjust(node, op) {
    
    const targets = state.multi[node.key] ? multiNodes() : [node];
    targets.forEach((t) => {
      const have = haveOf(t);
      const want = wantOf(t);
      if (modeBag() === "current") {
        const next = { up: have + 1, down: have - 1, max: t.maxRank, zero: 0 }[op];
        setRank(t, "current", next);
      } else {
        const base = Math.max(want, have);
        let next = { up: base + 1, down: want - 1, max: t.maxRank, zero: 0 }[op];
        if (next <= have) next = 0;
        setRank(t, "want", next);
      }
    });
    refreshAll({ inspector: true });
  }



  function fulfilRequirements(nodes) {
    nodes = Array.isArray(nodes) ? nodes : [nodes];
    const bag = modeBag();
    const ask = {};
    nodes.forEach((n) => { ask[n.key] = 1; });
    const closed = E.closure({}, ask);
    let moved = 0;
    Object.keys(closed.need).forEach((key) => {
      if (ask[key]) return;       
      const other = E.BY_KEY[key];
      const target = closed.need[key];
      const level = bag === "current" ? haveOf(other) : Math.max(wantOf(other), haveOf(other));
      if (level >= target) return;
      setRank(other, bag, target);
      moved += 1;
    });

    refreshAll({ inspector: true });
    if (inspector) {
      const where = bag === "current" ? "Have" : "Want";
      const what = nodes.length === 1 ? nodes[0].name : nodes.length + " nodes";
      inspector.cost.textContent = moved
        ? "Moved " + moved + (moved === 1 ? " prerequisite" : " prerequisites") + " to the ranks " +
          what + " need" + (nodes.length === 1 ? "s" : "") + " (" + where + ")."
        : "Every prerequisite is already at the rank it needs.";
      inspector.cost.title = inspector.cost.textContent;
    }
  }

  
  function setMany(bag, value) {
    multiNodes().forEach((n) => {
      let v = E.clampRank(n, value);
      if (bag === "want" && v <= haveOf(n)) v = 0;   
      setRank(n, bag, v);
    });
    refreshAll({ inspector: true });
  }

  
  function renderBulk(host) {
    const nodes = multiNodes();
    host.classList.remove("is-empty");

    const head = el("div", "rs-insp-head");
    head.appendChild(el("h2", null, nodes.length + (nodes.length === 1 ? " node picked" : " nodes picked")));
    const close = el("button", "rs-insp-close", "×");
    close.type = "button";
    close.title = "Drop the pick";
    close.setAttribute("aria-label", "Drop the pick");
    close.addEventListener("click", () => {
      state.multi = {};
      renderInspector();
      refreshGraph(computePlan());
    });
    head.appendChild(close);
    host.appendChild(head);
    host.appendChild(el("div", "rs-insp-sub", "Set them all at once"));

    const stat = el("div", "rs-insp-stat");
    host.appendChild(stat);

    const fields = el("div", "rs-insp-bulk");
    const inputs = {};
    [["current", "Have"], ["want", "Want"]].forEach((pair) => {
      const row = el("div", "rs-bulk-row");
      const wrap = el("label", "rs-rank");
      wrap.appendChild(el("span", "rs-rank-label", pair[1]));
      const input = el("input", "rs-rank-input");
      input.type = "number";
      input.min = "0";
      input.step = "1";
      input.setAttribute("aria-label", pair[1] + " rank for every picked node");
      const apply = () => {
        if (input.value === "") return;
        setMany(pair[0], Number(input.value));
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); });
      inputs[pair[0]] = input;
      wrap.appendChild(input);
      row.appendChild(wrap);
      const set = el("button", "rs-rank-max", "Set " + pair[1]);
      set.type = "button";
      set.title = "Set " + pair[1] + " on every picked node (capped at each node's max)";
      set.addEventListener("click", apply);
      row.appendChild(set);
      fields.appendChild(row);
    });
    host.appendChild(fields);

    const actions = el("div", "rs-insp-actions");
    const more = (label, title, handler) => {
      const b = el("button", "rs-rank-max", label);
      b.type = "button";
      b.title = title;
      b.addEventListener("click", handler);
      actions.appendChild(b);
      return b;
    };
    more("Max targets", "Target each picked node's highest rank", () => setMany("want", Infinity));
    more("Clear targets", "Clear every picked node's target", () => setMany("want", 0));
    more("Fulfil requirements", "Move all their prerequisites to the ranks they need " +
      "(Have or Want, per the edit mode)", () => fulfilRequirements(multiNodes())).classList.add("is-wide");
    host.appendChild(actions);

    const needs = el("div", "rs-insp-needs");
    needs.appendChild(el("span", "rs-insp-label", "Picked"));
    const list = el("div", "rs-insp-reqs");
    nodes.forEach((n) => {
      const b = el("button", "rs-insp-req", n.name);
      b.type = "button";
      b.title = "Take it out of the pick";
      b.addEventListener("click", () => toggleMulti(n.key));
      list.appendChild(b);
    });
    needs.appendChild(list);
    host.appendChild(needs);

    const cost = el("div", "rs-insp-cost");
    host.appendChild(cost);
    inspector = { bulk: true, stat: stat, cost: cost, inputs: inputs };
    updateInspector();
  }

  
  function bindMarquee(root) {
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest(".rs-gnode")) return;
      e.preventDefault();
      const x0 = e.clientX, y0 = e.clientY;
      const additive = e.ctrlKey || e.shiftKey || e.metaKey;
      const box = el("div", "rs-marquee");
      let dragged = false;

      const move = (m) => {
        const dx = m.clientX - x0, dy = m.clientY - y0;
        if (!dragged && Math.abs(dx) + Math.abs(dy) < 5) return;
        dragged = true;
        if (!box.parentNode) document.body.appendChild(box);
        box.style.left = Math.min(x0, m.clientX) + "px";
        box.style.top = Math.min(y0, m.clientY) + "px";
        box.style.width = Math.abs(dx) + "px";
        box.style.height = Math.abs(dy) + "px";
      };
      const up = (u) => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        if (box.parentNode) box.parentNode.removeChild(box);
        if (!dragged) {                       
          if (!additive && hasMulti()) setMulti([]);
          return;
        }
        const l = Math.min(x0, u.clientX), r = Math.max(x0, u.clientX);
        const t = Math.min(y0, u.clientY), b = Math.max(y0, u.clientY);
        const picked = additive ? Object.keys(state.multi) : [];
        Object.keys(graph.nodes).forEach((key) => {
          const item = graph.nodes[key];
          if (item.g.classList.contains("is-dim")) return;
          const c = item.g.querySelector(".rs-gn-base").getBoundingClientRect();
          const cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2;
          if (cx >= l && cx <= r && cy >= t && cy <= b && picked.indexOf(key) === -1) picked.push(key);
        });
        setMulti(picked);
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
    });
  }



  function renderInspector() {
    const host = $("rsInspector");
    host.textContent = "";
    inspector = null;

    if (hasMulti()) { renderBulk(host); appendKeys(host); return; }

    const node = state.selected ? E.BY_KEY[state.selected] : null;
    if (!node) {
      host.classList.add("is-empty");
      host.appendChild(el("p", "rs-insp-hint",
        "Select a node to edit it. Numbers on lines are the prerequisite rank needed."));
      appendKeys(host);
      return;
    }
    host.classList.remove("is-empty");

    const head = el("div", "rs-insp-head");
    head.appendChild(el("h2", null, node.name));
    const close = el("button", "rs-insp-close", "\u00d7");
    close.type = "button";
    close.title = "Close";
    close.setAttribute("aria-label", "Close inspector");
    close.addEventListener("click", () => {
      state.selected = "";
      renderInspector();
      refreshGraph(computePlan());
    });
    head.appendChild(close);
    host.appendChild(head);

    const tree = E.TREE_BY_ID[node.tree];
    host.appendChild(el("div", "rs-insp-sub",
      "Max rank " + node.maxRank + (tree ? " \u00b7 " + tree.label : "")));

    const stat = el("div", "rs-insp-stat");
    host.appendChild(stat);

    const fields = el("div", "rs-insp-fields");
    const inputs = {};
    [["current", "Have"], ["want", "Want"]].forEach((pair) => {
      const wrap = el("label", "rs-rank");
      wrap.appendChild(el("span", "rs-rank-label", pair[1]));
      const input = el("input", "rs-rank-input");
      input.type = "number";
      input.min = "0";
      input.max = String(node.maxRank);
      input.step = "1";
      input.value = String(state[pair[0]][node.key] || 0);
      input.setAttribute("aria-label", pair[1] + " rank of " + node.name);
      input.addEventListener("input", () => {
        setRank(node, pair[0], input.value);
        refreshAll({ inspector: true });
      });
      inputs[pair[0]] = input;
      wrap.appendChild(input);
      fields.appendChild(wrap);
    });
    host.appendChild(fields);

    const actions = el("div", "rs-insp-actions");
    const button = (label, title, handler) => {
      const b = el("button", "rs-rank-max", label);
      b.type = "button";
      b.title = title;
      b.addEventListener("click", handler);
      actions.appendChild(b);
      return b;
    };

    button("Max target", "Target this node's highest rank", () => {
      state.want[node.key] = node.maxRank;
      save();
      refreshAll({ inspector: true });
    });
    button("Clear target", "Clear this node's target", () => {
      delete state.want[node.key];
      save();
      refreshAll({ inspector: true });
    });

    const reqs = E.reqsFor(node.key);
    const fulfil = button("Fulfil requirements",
      "Move every prerequisite, all the way up the chain, to the rank this node needs. " +
      "Changes Have or Want depending on the edit mode.",
      () => fulfilRequirements(node));
    fulfil.classList.add("is-wide");
    fulfil.disabled = reqs.length === 0;
    host.appendChild(actions);

    const needs = el("div", "rs-insp-needs");
    if (reqs.length) {
      needs.appendChild(el("span", "rs-insp-label", "Needs"));
      const list = el("div", "rs-insp-reqs");
      reqs.forEach((r) => {
        const other = E.BY_KEY[r.node];
        const b = el("button", "rs-insp-req", other.name + " \u00b7 rank " + r.rank);
        b.type = "button";
        b.title = other.tree === node.tree ? "Select it" : "Open it in " + E.TREE_BY_ID[other.tree].label;
        if (other.tree !== node.tree) b.classList.add("is-elsewhere");
        b.addEventListener("click", () => {
          if (other.tree === state.tree) selectNode(other.key);
          else openTree(other.tree, other.key);
        });
        list.appendChild(b);
      });
      needs.appendChild(list);
    } else {
      needs.classList.add("is-none");
      needs.appendChild(el("span", null, "Needs nothing \u2014 this node opens from the start."));
    }
    host.appendChild(needs);

    const cost = el("div", "rs-insp-cost");
    host.appendChild(cost);
    appendKeys(host);

    inspector = { node: node, stat: stat, cost: cost, inputs: inputs };
    updateInspector();
  }



  function appendKeys(host) {
    const keys = el("details", "rs-keys");
    keys.open = state.keysOpen;
    keys.appendChild(el("summary", null, "Shortcuts"));
    keys.appendChild(el("div", "rs-keys-list"));
    keys.addEventListener("toggle", () => {
      if (state.keysOpen === keys.open) return;
      state.keysOpen = keys.open;
      save();
    });
    host.appendChild(keys);
    updateModeHint();
  }

  
  function updateInspector() {
    if (!inspector) return;

    if (inspector.bulk) {
      const nodes = multiNodes();
      const span = (fn) => {
        const vals = nodes.map(fn);
        const lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
        return lo === hi ? String(lo) : lo + "–" + hi;
      };
      inspector.stat.textContent = "Have " + span(haveOf) + " · Want " + span(wantOf) +
        "  (ranges when they differ)";
      [["current", haveOf], ["want", wantOf]].forEach((pair) => {
        const input = inspector.inputs[pair[0]];
        const vals = nodes.map(pair[1]);
        const same = vals.every((v) => v === vals[0]);
        input.placeholder = same ? "" : "mixed";
        if (input !== document.activeElement) {
          input.value = same ? String(vals[0]) : "";
        }
      });
      const c = E.blank();
      let any = false;
      nodes.forEach((n) => {
        if (wantOf(n) > haveOf(n)) { any = true; E.addInto(c, E.nodeCost(n, haveOf(n), wantOf(n))); }
      });
      const t = any ? "Picked nodes alone: " + dur(c.time) + " base time (the plan has the full cost)." : "";
      inspector.cost.textContent = t;
      inspector.cost.title = t;
      return;
    }

    const node = inspector.node;
    const have = haveOf(node);
    const want = wantOf(node);

    inspector.stat.textContent = statLine(node, have, want);



    [["current", have], ["want", want]].forEach((pair) => {
      const input = inspector.inputs[pair[0]];
      if (input !== document.activeElement) input.value = String(pair[1]);
    });

    let text = "";
    if (want > have) {
      const c = E.applyBoosts(E.nodeCost(node, have, want), state.boosts);
      const bits = [];
      D.RESOURCES.forEach((id) => { if (c[id]) bits.push((D.RESOURCE_LABELS[id] || id) + " " + num(c[id])); });
      E.ITEM_IDS.forEach((id) => { if (c.items[id]) bits.push(E.ITEM_LABEL[id] + " " + exact(c.items[id])); });
      text = "This node alone, rank " + have + " \u2192 " + want + ": " +
        (bits.join(" \u00b7 ") || "free") + " \u00b7 " + dur(c.time);
    }
    inspector.cost.textContent = text;
    inspector.cost.title = text;
  }




  const RESOURCE_ROWS = D.RESOURCES.map((id) => ({
    id: id, label: D.RESOURCE_LABELS[id] || id
  }));

  function statRow(label, value, title) {
    const row = el("div", "rs-sum-row");
    row.appendChild(el("span", "rs-sum-label", label));
    const v = el("span", "rs-sum-value", value);
    if (title) v.title = title;
    row.appendChild(v);
    return row;
  }

  
  function baseNote(base, boosted) {
    return Math.round(base) === Math.round(boosted) ? "" : "  (" + exact(base) + " before boosts)";
  }




  const boostOut = {};   

  function showFactor(id) {
    const f = E.boostFactor(state.boosts, id);
    boostOut[id].textContent = f === 1 ? "" : "×" + (Math.round(f * 1000) / 1000);
  }

  function buildBoosts() {
    const host = $("rsBoosts");
    if (!host) return;
    host.textContent = "";
    const grid = el("div", "rs-boost-grid");

    E.BOOST_GROUPS.forEach((g) => {
      const card = el("div", "rs-boost-card");
      const name = el("div", "rs-boost-name");
      name.title = g.note;
      name.appendChild(el("span", null, g.label));
      boostOut[g.id] = el("span", "rs-boost-out");
      name.appendChild(boostOut[g.id]);
      card.appendChild(name);
      const inputs = el("div", "rs-boost-inputs");
      card.appendChild(inputs);
      ["eff", "red"].forEach((kind) => {
        const field = el("label", "rs-boost-field");
        const input = el("input");
        input.type = "number";
        input.step = "1";
        input.placeholder = kind === "eff" ? "Efficiency %" : "Reduction %";
        input.min = kind === "red" ? "0" : "";
        input.max = kind === "red" ? "100" : "";
        input.value = state.boosts[g.id][kind] ? String(state.boosts[g.id][kind]) : "";
        input.setAttribute("aria-label", g.label + (kind === "eff" ? " efficiency %" : " reduction %"));
        input.addEventListener("input", () => {
          const v = Number(input.value);
          state.boosts[g.id][kind] = isFinite(v) ? v : 0;
          save();
          showFactor(g.id);
          refreshAll({ inspector: true });
          if (state.view === "opt" && RS.optui) RS.optui.show();
        });
        field.appendChild(input);
        inputs.appendChild(field);
      });
      grid.appendChild(card);
      showFactor(g.id);
    });
    host.appendChild(grid);
    host.appendChild(el("p", "rs-boost-help",
      "Efficiency: cost ÷ (1 + e).  Reduction: cost × (1 − r).  Both on one row multiply."));
  }

  function renderSummary(result) {
    const host = $("rsSummary");
    host.textContent = "";

    if (!result.rows.length) {
      host.appendChild(el("p", "rs-empty", "Set a Want above your Have on any node to see its cost."));
      return;
    }

    const res = el("section", "rs-sum-block");
    res.appendChild(el("h3", null, "Resources"));
    RESOURCE_ROWS.forEach((r) => {
      if (!result.grand[r.id]) return;
      res.appendChild(statRow(r.label, num(result.grand[r.id]),
        exact(result.grand[r.id]) + baseNote(result.baseGrand[r.id], result.grand[r.id])));
    });
    host.appendChild(res);

    if (result.itemsUsed.length) {
      const items = el("section", "rs-sum-block");
      items.appendChild(el("h3", null, "Items"));
      result.itemsUsed.forEach((id) => {
        items.appendChild(statRow(E.ITEM_LABEL[id], exact(result.grand.items[id]),
          exact(result.grand.items[id]) +
          baseNote(result.baseGrand.items[id], result.grand.items[id])));
      });
      host.appendChild(items);
    }

    const effort = el("section", "rs-sum-block");
    effort.appendChild(el("h3", null, "Effort"));
    effort.appendChild(statRow("Nodes", result.grand.nodes));
    effort.appendChild(statRow("Ranks", result.grand.ranks));
    effort.appendChild(statRow("Power", num(result.grand.power), exact(result.grand.power)));
    effort.appendChild(statRow("Time", dur(result.time)));
    host.appendChild(effort);



    const gateKeys = Object.keys(result.gates);
    if (gateKeys.length) {
      const gates = el("section", "rs-sum-block is-warn");
      gates.appendChild(el("h3", null, "You will also need"));
      gateKeys.forEach((slot) => {
        const g = result.gates[slot];
        const row = el("div", "rs-sum-gate");
        row.appendChild(el("strong", null, (T.GATE_LABELS[slot] || slot) + " " + g.level));
        row.appendChild(el("span", "rs-sum-gate-why", "for " + g.node.name));
        gates.appendChild(row);
      });
      host.appendChild(gates);
    }

    if (result.byTree.length > 1) {
      const split = el("section", "rs-sum-block");
      split.appendChild(el("h3", null, "By tree"));
      result.byTree.forEach((t) => {
        const r = t.cost;
        split.appendChild(statRow(t.label,
          num(r.wood + r.stone + r.iron + r.food) + " res · " +
          r.ranks + (r.ranks === 1 ? " rank" : " ranks")));
      });
      host.appendChild(split);
    }



    if (result.added.length) {
      const treeIndex = {};
      E.BY_TREE.forEach((t, i) => { treeIndex[t.id] = i; });
      const ordered = result.added.slice().sort((x, y) =>
        (treeIndex[x.node.tree] - treeIndex[y.node.tree]) ||
        (x.node.row - y.node.row) || (x.node.col - y.node.col));

      const box = el("details", "rs-sum-block rs-sum-fold");
      box.open = ordered.length <= 6;
      box.appendChild(el("summary", null,
        "Pulled in as prerequisites (" + ordered.length +
        (ordered.length === 1 ? " node)" : " nodes)")));

      let lastTree = null;
      ordered.forEach((row) => {
        if (row.node.tree !== lastTree) {
          lastTree = row.node.tree;
          const tree = E.TREE_BY_ID[row.node.tree];
          box.appendChild(el("div", "rs-sum-group", tree ? tree.label : row.node.tree));
        }
        const line = statRow(row.node.name, row.from + " → " + row.to);
        line.classList.add("is-link");
        line.title = "Needed for " + row.requiredBy
          .map((k) => (E.BY_KEY[k] || {}).name || k).join(", ");
        line.addEventListener("click", () => {
          if (row.node.tree === state.tree) selectNode(row.node.key);
          else openTree(row.node.tree, row.node.key);
        });
        box.appendChild(line);
      });
      host.appendChild(box);
    }



    if (result.stats.length) {
      const groups = {};
      result.stats.forEach((s) => {
        const v = Math.round(s.delta * s.scale * 1000) / 1000;
        const id = v + "|" + (s.unit || "");
        if (!groups[id]) groups[id] = { value: v, unit: s.unit || "", labels: [] };
        groups[id].labels.push(s.label);
      });
      const list = Object.keys(groups).map((k) => groups[k])
        .sort((x, y) => y.value - x.value);

      const box = el("details", "rs-sum-block rs-sum-fold");
      box.open = result.stats.length <= 6;
      box.appendChild(el("summary", null,
        "Stat gain (" + result.stats.length + (result.stats.length === 1 ? " stat)" : " stats)")));
      list.forEach((g) => {
        const row = el("div", "rs-sum-stat");
        row.appendChild(el("span", "rs-sum-value", "+" + exact(g.value) + g.unit));
        row.appendChild(el("span", "rs-sum-label", g.labels.sort().join(", ")));
        box.appendChild(row);
      });
      host.appendChild(box);
    }

    if (result.overflowed) {
      host.appendChild(el("p", "rs-sum-note is-bad",
        "The prerequisite walk hit its guard - the game's prerequisite data loops."));
    }
  }




  
  function renderAll() {
    const tree = E.TREE_BY_ID[state.tree];
    if (!tree) return;

    $("rsTreeName").textContent = tree.label;
    $("rsTreeMeta").textContent = tree.nodes.length + " nodes";

    buildGraph(tree);
    renderInspector();
    refreshAll({});
  }

  
  function refreshAll(opts) {
    const result = computePlan();
    refreshGraph(result);
    renderSummary(result);
    renderTrees(result);
    if (opts && opts.inspector) updateInspector();
  }

  
  function updateModeHint() {
    const what = state.editMode === "want" ? "Want" : "Have";
    const list = document.querySelector(".rs-keys-list");
    if (list) {
      list.textContent = "";
      [
        [["Shift", "click"], "+1 " + what],
        [["Shift", "Alt", "click"], "\u22121 " + what],
        [["Ctrl", "Shift", "click"], "max"],
        [["Ctrl", "Shift", "Alt", "click"], "zero"],
        [["Ctrl", "click"], "pick several"],
        [["drag"], "box-pick"]
      ].forEach((row) => {
        const item = el("div", "rs-keys-row");
        const combo = el("span", "rs-keys-combo");
        row[0].forEach((k) => combo.appendChild(el("kbd", null, k)));
        item.appendChild(combo);
        item.appendChild(el("span", "rs-keys-does", row[1]));
        list.appendChild(item);
      });
    }
    [["have", "rsMode-have"], ["want", "rsMode-want"]].forEach((pair) => {
      const b = $(pair[1]);
      if (b) b.setAttribute("aria-pressed", String(state.editMode === pair[0]));
    });
    document.body.classList.toggle("rs-mode-want", state.editMode === "want");

    const which = state.editMode === "want" ? "Want" : "Have";
    const max = $("rsFillMax"), zero = $("rsFillZero");
    if (max) max.title = "Set " + which + " to the top rank on every node of this branch";
    if (zero) zero.title = "Clear " + which + " on every node of this branch";
  }



  function fillBranch(op) {
    const tree = E.TREE_BY_ID[state.tree];
    if (!tree) return;
    const bag = modeBag();
    if (op === "zero") {
      const set = tree.nodes.filter((n) => (state[bag][n.key] || 0) > 0).length;
      if (set > 5 && !window.confirm("Clear " + (bag === "current" ? "Have" : "Want") +
        " on " + set + " nodes of " + tree.label + "?")) return;
    }
    tree.nodes.forEach((n) => {
      let v = op === "max" ? n.maxRank : 0;
      if (bag === "want" && v <= haveOf(n)) v = 0;
      setRank(n, bag, v);
    });
    refreshAll({ inspector: true });
  }

  
  function setView(view) {
    state.view = view === "opt" ? "opt" : "calc";
    const panel = $("app-research");
    if (panel) panel.dataset.view = state.view;
    [["calc", "rsView-calc"], ["opt", "rsView-opt"]].forEach((pair) => {
      const b = $(pair[1]);
      if (b) b.setAttribute("aria-pressed", String(state.view === pair[0]));
    });
    setTreeMenu(false);
    save();
    if (state.view === "opt" && RS.optui) RS.optui.show();
  }

  function bindControls() {
    setView(state.view);
    ["calc", "opt"].forEach((v) => {
      $("rsView-" + v).addEventListener("click", () => setView(v));
    });

    $("rsFillMax").addEventListener("click", () => fillBranch("max"));
    $("rsFillZero").addEventListener("click", () => fillBranch("zero"));
    $("rsPickAll").addEventListener("click", () => {
      const tree = E.TREE_BY_ID[state.tree];
      if (tree) setMulti(tree.nodes.map((n) => n.key));
    });

    $("rsTreeBtn").addEventListener("click", () => setTreeMenu($("rsTrees").hidden));
    document.addEventListener("click", (e) => {
      const menu = $("rsTrees");
      if (!menu || menu.hidden) return;
      if (menu.contains(e.target) || $("rsTreeBtn").contains(e.target)) return;
      setTreeMenu(false);
    });
    document.addEventListener("keydown", (e) => {
      const menu = $("rsTrees");
      if (e.key !== "Escape" || !menu || menu.hidden) return;
      setTreeMenu(false);
      $("rsTreeBtn").focus();
    });

    ["have", "want"].forEach((mode) => {
      $("rsMode-" + mode).addEventListener("click", () => {
        state.editMode = mode;
        save();
        updateModeHint();
      });
    });

    const search = $("rsSearch");
    search.addEventListener("input", () => {
      state.query = search.value;
      refreshGraph(computePlan());
    });

    $("rsOnlyPlanned").addEventListener("change", (e) => {
      state.onlyPlanned = e.target.checked;
      refreshGraph(computePlan());
    });

    $("rsClearWant").addEventListener("click", () => {
      state.want = {};
      save();
      renderInspector();
      refreshAll({});
    });

    $("rsClearAll").addEventListener("click", () => {
      if (!window.confirm("Clear both your current ranks and your targets?")) return;
      state.current = {};
      state.want = {};
      save();
      renderInspector();
      refreshAll({});
    });
  }



  function applyPlan(r) {
    state.current = Object.assign({}, r.current);
    state.want = Object.assign({}, r.want);
    state.boosts = E.emptyBoosts();
    E.BOOST_GROUPS.forEach((g) => {
      const b = (r.boosts || {})[g.id];
      if (b) { state.boosts[g.id].eff = Number(b.eff) || 0; state.boosts[g.id].red = Number(b.red) || 0; }
    });
    state.multi = {};
    save();
    buildBoosts();
    renderAll();
  }



  function setTargets(want, merge) {
    if (!merge) state.want = {};
    Object.keys(want).forEach((key) => {
      const node = E.BY_KEY[key];
      if (!node) return;
      const next = E.clampRank(node, want[key]);
      if (next <= haveOf(node)) return;
      if (!merge || next > wantOf(node)) state.want[key] = next;
    });
    state.multi = {};
    save();
    renderInspector();
    refreshAll({ inspector: true });
  }

  function init() {
    load();
    buildBoosts();
    bindControls();
    renderAll();
  }

  RS.ui = {
    init: init, apply: applyPlan, state: state, refresh: refreshAll, open: openTree,
    select: selectNode, view: setView, setTargets: setTargets, num: num, exact: exact, dur: dur
  };
})(globalThis.RS);
