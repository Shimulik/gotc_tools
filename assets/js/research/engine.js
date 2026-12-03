globalThis.RS = globalThis.RS || {};

(function (RS) {
  "use strict";

  const D = RS.data;
  const T = RS.trees;

  function decodeSeries(col, ranks) {
    const out = new Array(ranks).fill(0);
    if (!col) return out;

    let at = 0;
    const tokens = String(col).split(",");
    for (let t = 0; t < tokens.length && at < ranks; t++) {
      const token = tokens[t];
      const star = token.indexOf("*");
      const value = Number(star === -1 ? token : token.slice(0, star));
      const run = star === -1 ? 1 : Number(token.slice(star + 1));
      if (!isFinite(value) || !isFinite(run)) continue;
      for (let r = 0; r < run && at < ranks; r++) out[at++] = value;
    }
    return out;
  }

  function shortKey(key) {
    return key.replace(/^dragonresearch_[a-z0-9]+_/, "").replace(/^research_/, "");
  }

  function splitKey(short) {
    const m = /^(.*)_(\d+)$/.exec(short);
    if (!m) return { stem: short, tier: 1 };
    return { stem: m[1], tier: Number(m[2]) };
  }

  function titleCase(s) {
    return String(s).replace(/_/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
  }

  function spaceCamel(s) {
    return String(s)
      .replace(/_/g, " ")
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/\bVs\b/g, "vs")
      .replace(/\bSOP\b/g, "SOP")
      .trim();
  }

  function statLabelFor(property) {
    if (property) {

      const names = property.split("+").map(
        (p) => T.PROPERTY_LABELS[p] || spaceCamel(p));
      if (names.length <= 2) return names.join(" + ");
      return names[0] + " + " + (names.length - 1) + " more";
    }
    return "";
  }

  const ITEM_IDS = D.ITEMS.map((m) => m.id);
  const ITEM_LABEL = {};
  D.ITEMS.forEach((m) => { ITEM_LABEL[m.id] = T.ITEM_LABELS[m.id] || m.label; });

  const GATE_SLOTS = ["maester", "dragonPit", "dragon"];

  const NODES = D.NODES.map((row) => {
    const key = row[0], name = row[1], tree = row[2];
    const gridRow = row[3], gridCol = row[4], ranks = row[5];
    const rawReqs = row[6], rawGates = row[7] || [], rawStat = row[8];
    const cols = row[9] || [];

    const short = shortKey(key);
    const shape = splitKey(short);
    const structured = !!tree;

    const series = {};
    D.FIELDS.forEach((field, i) => {
      series[field] = decodeSeries(cols[i], ranks);
    });

    const gates = {};
    GATE_SLOTS.forEach((slot, i) => {
      gates[slot] = decodeSeries(rawGates[i], ranks);
    });

    const property = rawStat ? rawStat[0] : "";
    const statValues = rawStat ? decodeSeries(rawStat[1], ranks) : null;

    const statLabel = statLabelFor(property);

    const fractional = !!statValues && statValues.some((v) => v && v !== Math.round(v));
    const firstProperty = property.split("+")[0];
    const unit = T.PROPERTY_UNITS[firstProperty] !== undefined
      ? T.PROPERTY_UNITS[firstProperty]
      : (fractional ? "%" : "");

    const usesItems = ITEM_IDS.filter((id) => series[id] && series[id].some((v) => v > 0));

    return {
      key: key,
      short: short,

      name: name,
      stem: shape.stem,
      stemLabel: titleCase(shape.stem),
      tier: shape.tier,
      tree: tree || "unplaced",
      structured: structured,
      row: gridRow,
      col: gridCol,
      maxRank: ranks,
      series: series,
      gates: gates,
      hasGate: GATE_SLOTS.some((slot) => gates[slot].some((v) => v > 0)),
      usesItems: usesItems,
      property: property,
      statLabel: statLabel,
      statValues: statValues,
      statUnit: unit,
      statScale: unit === "%" ? 100 : 1,
      rawReqs: rawReqs || null,
      haystack: (name + " " + short + " " + statLabel).toLowerCase()
    };
  });

  const BY_KEY = {};
  NODES.forEach((n) => { BY_KEY[n.key] = n; });

  const BY_SHORT = {};
  NODES.forEach((n) => { if (!BY_SHORT[n.short]) BY_SHORT[n.short] = n; });

  function resolve(ref) {
    return BY_KEY[ref] || BY_SHORT[ref] || null;
  }

  const TREE_DEFS = D.TREES;

  const BY_TREE = TREE_DEFS.map((tree) => {
    const nodes = NODES.filter((n) => n.tree === tree.id);
    const structured = nodes.length > 0 && nodes.every((n) => n.structured);

    const groups = [];
    const index = {};
    nodes.forEach((n) => {
      const id = structured ? "row" + n.row : n.stem;
      if (!index[id]) {
        index[id] = {
          id: id,
          label: structured ? "" : titleCase(n.stem),
          row: n.row,
          nodes: []
        };
        groups.push(index[id]);
      }
      index[id].nodes.push(n);
    });

    if (structured) {
      groups.sort((a, b) => a.row - b.row);
      groups.forEach((g) => g.nodes.sort((a, b) => a.col - b.col));
    } else {
      groups.forEach((g) => g.nodes.sort((a, b) => a.tier - b.tier));
    }

    const lanes = [];
    nodes.forEach((n) => { if (lanes.indexOf(n.col) === -1) lanes.push(n.col); });
    lanes.sort((a, b) => a - b);

    return {
      id: tree.id,
      label: tree.label,
      short: tree.short || tree.label,
      category: tree.category,
      note: tree.note || "",
      structured: structured,
      lanes: lanes,
      nodes: nodes,
      groups: groups
    };
  }).filter((t) => t.nodes.length);

  const TREE_BY_ID = {};
  BY_TREE.forEach((t) => { TREE_BY_ID[t.id] = t; });

  function reqsFor(key) {
    const node = BY_KEY[key];
    if (!node) return [];

    if (node.rawReqs) {
      return node.rawReqs.map((r) => {
        const other = resolve(r[0]);
        return other
          ? { node: other.key, rank: Math.min(r[1], other.maxRank) }
          : null;
      }).filter(Boolean);
    }

    return [];
  }

  function blank() {
    const out = {
      wood: 0, stone: 0, iron: 0, food: 0,
      time: 0, power: 0, items: {}, ranks: 0, nodes: 0
    };
    ITEM_IDS.forEach((id) => { out.items[id] = 0; });
    return out;
  }

  function addInto(target, other) {
    target.wood += other.wood;
    target.stone += other.stone;
    target.iron += other.iron;
    target.food += other.food;
    target.time += other.time;
    target.power += other.power;
    target.ranks += other.ranks;
    ITEM_IDS.forEach((id) => { target.items[id] += other.items[id]; });
    return target;
  }

  const BOOST_GROUPS = [
    { id: "basic", label: "Resources", note: "food, wood, stone, iron",
      fields: ["wood", "stone", "iron", "food"] }
  ].concat(["frag", "paleSteel", "redGold", "dragonI", "dragonII", "dragonIII", "glassCandle"].map((id) => {
    return { id: id, label: ITEM_LABEL[id] || id, note: ITEM_LABEL[id] || id, fields: [id] };
  }));

  const RESOURCE_SET = { wood: 1, stone: 1, iron: 1, food: 1 };

  function emptyBoosts() {
    const out = {};
    BOOST_GROUPS.forEach((g) => { out[g.id] = { eff: 0, red: 0 }; });
    return out;
  }

  function boostFactor(boosts, groupId) {
    const b = (boosts && boosts[groupId]) || {};
    let e = Number(b.eff), r = Number(b.red);
    if (!isFinite(e) || e <= -100) e = 0;
    if (!isFinite(r) || r < 0) r = 0;
    if (r > 100) r = 100;
    return (1 - r / 100) / (1 + e / 100);
  }

  function applyBoosts(cost, boosts) {
    const out = blank();
    Object.keys(cost).forEach((k) => { if (k !== "items") out[k] = cost[k]; });
    ITEM_IDS.forEach((id) => { out.items[id] = cost.items[id]; });
    BOOST_GROUPS.forEach((g) => {
      const f = boostFactor(boosts, g.id);
      if (f === 1) return;
      g.fields.forEach((id) => {
        if (RESOURCE_SET[id]) out[id] = Math.round(cost[id] * f);
        else out.items[id] = Math.round(cost.items[id] * f);
      });
    });
    return out;
  }

  function clampRank(node, value) {
    const n = Math.round(Number(value));
    if (!isFinite(n) || n < 0) return 0;
    return n > node.maxRank ? node.maxRank : n;
  }

  function nodeCost(node, from, to) {
    const out = blank();
    if (!node) return out;

    const a = clampRank(node, from);
    const b = clampRank(node, to);
    if (b <= a) return out;

    const s = node.series;
    for (let i = a; i < b; i++) {
      out.wood += s.wood[i];
      out.stone += s.stone[i];
      out.iron += s.iron[i];
      out.food += s.food[i];
      out.time += s.time[i];
      out.power += s.power[i];
      for (let m = 0; m < ITEM_IDS.length; m++) {
        out.items[ITEM_IDS[m]] += s[ITEM_IDS[m]][i];
      }
    }
    out.ranks = b - a;
    out.nodes = 1;
    return out;
  }

  function gateFor(node, from, to) {
    const out = {};
    GATE_SLOTS.forEach((slot) => {
      const series = node.gates[slot];
      let worst = 0;
      for (let i = from; i < to && i < series.length; i++) {
        if (series[i] > worst) worst = series[i];
      }
      if (worst > 0) out[slot] = worst;
    });
    return Object.keys(out).length ? out : null;
  }

  function statAt(node, rank) {
    if (!node.statValues || rank <= 0) return 0;
    return node.statValues[Math.min(rank, node.statValues.length) - 1] || 0;
  }

  function closure(current, want) {
    const need = {};
    const reasons = {};
    const queue = [];

    const have = (key) => {
      const node = BY_KEY[key];
      return node ? clampRank(node, (current || {})[key] || 0) : 0;
    };

    Object.keys(want || {}).forEach((key) => {
      const node = BY_KEY[key];
      if (!node) return;
      const target = clampRank(node, want[key]);
      if (target > have(key)) { need[key] = target; queue.push(key); }
    });

    let guard = NODES.length * 8;
    while (queue.length && guard-- > 0) {
      const key = queue.shift();
      const reqs = reqsFor(key);
      for (let i = 0; i < reqs.length; i++) {
        const req = reqs[i];
        const at = Math.max(have(req.node), need[req.node] || 0);
        if (at >= req.rank) continue;
        need[req.node] = req.rank;
        if (!reasons[req.node]) reasons[req.node] = [];
        if (reasons[req.node].indexOf(key) === -1) reasons[req.node].push(key);
        queue.push(req.node);
      }
    }

    return {
      need: need, reasons: reasons,
      overflowed: queue.length > 0
    };
  }

  function plan(state) {
    const current = state.current || {};
    const want = state.want || {};

    const closed = closure(current, want);
    const grand = blank();
    const baseGrand = blank();
    const rows = [];
    const byTree = {};
    const gates = {};
    const stats = {};

    Object.keys(closed.need).forEach((key) => {
      const node = BY_KEY[key];
      const from = clampRank(node, current[key] || 0);
      const to = clampRank(node, closed.need[key]);
      if (to <= from) return;

      const baseCost = nodeCost(node, from, to);
      const cost = applyBoosts(baseCost, state.boosts);
      addInto(baseGrand, baseCost);
      const gate = gateFor(node, from, to);
      const asked = want[key] !== undefined && clampRank(node, want[key]) > from;

      rows.push({
        node: node, from: from, to: to, cost: cost, gate: gate,
        asked: asked,
        requiredBy: closed.reasons[key] || []
      });

      addInto(grand, cost);
      grand.nodes += 1;

      if (!byTree[node.tree]) {
        const tree = TREE_BY_ID[node.tree];
        byTree[node.tree] = {
          id: node.tree, label: tree ? tree.label : node.tree, cost: blank()
        };
      }
      addInto(byTree[node.tree].cost, cost);
      byTree[node.tree].cost.nodes += 1;

      if (gate) {
        Object.keys(gate).forEach((slot) => {
          if (!gates[slot] || gate[slot] > gates[slot].level) {
            gates[slot] = { level: gate[slot], node: node };
          }
        });
      }

      if (node.statLabel && node.statValues) {
        const delta = statAt(node, to) - statAt(node, from);
        if (delta) {
          const id = node.statLabel;
          if (!stats[id]) {
            stats[id] = { label: id, unit: node.statUnit, scale: node.statScale, delta: 0 };
          }
          stats[id].delta += delta;
        }
      }
    });

    rows.sort((a, b) => {
      const sa = a.cost.wood + a.cost.stone + a.cost.iron + a.cost.food;
      const sb = b.cost.wood + b.cost.stone + b.cost.iron + b.cost.food;
      if (sb !== sa) return sb - sa;
      return a.node.name.localeCompare(b.node.name);
    });

    const statList = Object.keys(stats).map((k) => stats[k]);
    statList.sort((a, b) => a.label.localeCompare(b.label));

    return {
      rows: rows,
      grand: grand,
      baseGrand: baseGrand,
      byTree: BY_TREE.map((t) => byTree[t.id]).filter(Boolean),

      added: rows.filter((r) => !r.asked),
      gates: gates,
      stats: statList,
      itemsUsed: ITEM_IDS.filter((id) => grand.items[id] > 0),
      time: grand.time,
      overflowed: closed.overflowed,

      allStructured: rows.length > 0 && rows.every((r) => r.node.structured)
    };
  }

  RS.engine = {
    NODES, BY_KEY, BY_TREE, TREE_BY_ID, ITEM_IDS, ITEM_LABEL, GATE_SLOTS,
    addInto, BOOST_GROUPS, emptyBoosts, boostFactor, applyBoosts,
    decodeSeries, shortKey, splitKey, statLabelFor, resolve,
    reqsFor, nodeCost, gateFor, statAt, closure, plan, clampRank, blank
  };
})(globalThis.RS);
