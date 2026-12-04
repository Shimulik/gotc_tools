globalThis.RS = globalThis.RS || {};

(function (RS) {
  "use strict";

  const E = RS.engine;

  const PARSE = /^(Dragon)?(Marcher|Defender)?(Troop|Infantry|Cavalry|Ranged|Siege)?(Attack|Defense|Health)(Vs[A-Za-z]*)?$/;
  const parsed = {};

  function parse(id) {
    if (parsed[id]) return parsed[id];
    const m = PARSE.exec(id);
    parsed[id] = m
      ? { id: id, ok: true, dragon: !!m[1], role: m[2] || "", unit: m[3] || "",
          metric: m[4], ctx: m[5] || "" }
      : { id: id, ok: false };
    return parsed[id];
  }

  function ctxCovers(general, specific) {
    if (!general) return true;
    if (general === specific) return true;
    return general === "VsPlayer" && /^VsPlayers/.test(specific);
  }

  function covers(have, want) {
    if (have === want) return true;
    const p = parse(have), s = parse(want);
    if (!p.ok || !s.ok) return false;
    if (p.metric !== s.metric) return false;

    if (!s.unit) {
      return !p.unit && p.dragon === s.dragon && p.role === s.role && ctxCovers(p.ctx, s.ctx);
    }
    if (!p.unit) return false;

    if (p.unit !== "Troop" && p.unit !== s.unit) return false;
    if (p.dragon && !s.dragon) return false;
    if (p.role && p.role !== s.role) return false;
    return ctxCovers(p.ctx, s.ctx);
  }

  function ctxLabel(ctx) {
    if (!ctx) return "";
    if (ctx === "VsPlayer") return "vs Player";
    if (ctx === "VsSeatOfPower") return "vs Seat of Power";
    if (ctx === "VsNPCs" || ctx === "VsNPC") return "vs NPCs";
    if (ctx === "VsDragon") return "vs Dragon";
    const t = /^VsPlayers(.+)$/.exec(ctx);
    if (t) return "vs Player " + t[1];
    return ctx.replace(/^Vs/, "vs ").replace(/([a-z])([A-Z])/g, "$1 $2");
  }

  function label(id) {
    const p = parse(id);
    if (!p.ok) return E.statLabelFor(id);
    let base;
    if (!p.unit) {
      base = (p.dragon ? "Dragon " : "") + (p.role ? p.role + " " : "") + p.metric;
    } else {
      base = (p.role ? p.role + " " : "") + p.unit + " " + p.metric;
    }
    if (p.ctx) base += " " + ctxLabel(p.ctx);
    if (p.dragon && p.unit) base += " with Dragon";
    return base;
  }

  function groupOf(id) {
    const p = parse(id);
    if (!p.ok) return "Other";
    if (!p.unit) return p.dragon ? "The dragon itself" : "Other";
    return p.dragon ? "Troops with a dragon" : "Troops";
  }

  const GROUP_ORDER = ["Troops", "Troops with a dragon", "The dragon itself", "Other"];

  const CANDLE = "glassCandle";

  let catalog = null;
  function statCatalog() {
    if (catalog) return catalog;
    const seen = {};
    E.NODES.forEach((n) => {
      if (!n.property || !n.statValues) return;
      n.property.split("+").forEach((p) => { seen[p] = (seen[p] || 0) + 1; });
    });

    const spenders = E.NODES.filter((n) => n.property && n.series[CANDLE].some((v) => v > 0));
    catalog = Object.keys(seen).map((id) => ({
      id: id, label: label(id), group: groupOf(id), nodes: seen[id],
      candle: spenders.some((n) => props(n).some((p) => covers(p, id)))
    })).sort((a, b) =>
      (GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)) ||
      a.label.localeCompare(b.label));
    return catalog;
  }

  const propsOf = {};
  function props(node) {
    if (!propsOf[node.key]) propsOf[node.key] = node.property ? node.property.split("+") : [];
    return propsOf[node.key];
  }

  function weightFor(node, targets) {
    let w = 0;
    const ps = props(node);
    for (let t = 0; t < targets.length; t++) {
      for (let i = 0; i < ps.length; i++) if (covers(ps[i], targets[t])) w += 1;
    }
    return w;
  }

  function gainBetween(node, a, b, targets) {
    const w = weightFor(node, targets);
    if (!w) return 0;
    return (E.statAt(node, b) - E.statAt(node, a)) * node.statScale * w;
  }

  function totalFor(ranks, target) {
    let sum = 0;
    E.NODES.forEach((n) => {
      const r = ranks[n.key] || 0;
      if (r) sum += gainBetween(n, 0, r, [target]);
    });
    return sum;
  }

  const MAX_BUCKETS = 20000;

  function solve(groups, budget) {
    const q = Math.max(1, Math.ceil(budget / MAX_BUCKETS));
    const W = Math.floor(budget / q);
    const bucket = (c) => Math.ceil(c / q - 1e-9);

    let dp = new Float64Array(W + 1);
    const choice = [];

    groups.forEach((g) => {
      const next = dp.slice();
      const pick = new Uint16Array(W + 1);
      g.options.forEach((o, idx) => {
        const cb = bucket(o.cost);
        if (cb > W) return;
        for (let j = cb; j <= W; j++) {
          const v = dp[j - cb] + o.gain;
          if (v > next[j] + 1e-12) { next[j] = v; pick[j] = idx + 1; }
        }
      });
      dp = next;
      choice.push(pick);
    });

    let j = W;
    const best = dp[W];
    for (let k = 0; k <= W; k++) { if (dp[k] >= best - 1e-9) { j = k; break; } }

    const picks = new Array(groups.length).fill(-1);
    for (let g = groups.length - 1; g >= 0; g--) {
      const o = choice[g][j];
      if (o) {
        picks[g] = o - 1;
        j -= bucket(groups[g].options[o - 1].cost);
      }
    }
    return picks;
  }

  function candlesOf(current, want, boosts) {
    const plan = E.plan({ current: current, want: want, boosts: boosts });
    return { plan: plan, candles: plan.grand.items[CANDLE] || 0 };
  }

  function optimize(opts) {
    const targets = (opts.targets || []).filter(Boolean);
    const current = opts.current || {};
    const boosts = opts.boosts || {};
    const budget = Math.max(0, Math.floor(Number(opts.budget) || 0));
    const factor = E.boostFactor(boosts, CANDLE);

    const empty = {
      want: {}, plan: null, rows: [], candles: 0, budget: budget,
      candidates: 0, gains: {}, reason: ""
    };
    if (!targets.length) { empty.reason = "Pick at least one stat."; return empty; }

    const groups = [];
    E.NODES.forEach((node) => {
      const have = E.clampRank(node, current[node.key] || 0);
      if (have >= node.maxRank) return;
      if (!weightFor(node, targets)) return;
      if (gainBetween(node, have, node.maxRank, targets) <= 0) return;

      const series = node.series[CANDLE];
      const spends = series.slice(have).some((v) => v > 0);
      if (!spends && !opts.includeFree) return;

      const options = [];
      for (let r = have + 1; r <= node.maxRank; r++) {
        const need = E.closure(current, { [node.key]: r }).need;
        let cost = 0;
        Object.keys(need).forEach((k) => {
          const n = E.BY_KEY[k];
          const from = E.clampRank(n, current[k] || 0);
          const s = n.series[CANDLE];
          for (let i = from; i < need[k]; i++) cost += s[i];
        });
        options.push({ rank: r, cost: cost * factor, gain: gainBetween(node, have, r, targets) });
      }
      groups.push({ node: node, have: have, options: options });
    });

    empty.candidates = groups.length;
    if (!groups.length) {
      empty.reason = opts.includeFree
        ? "Nothing you can still research raises that stat."
        : "No research that costs candles raises that stat. Tick “Include research that needs no candles” to see the rest.";
      return empty;
    }

    const picks = solve(groups, budget);
    const want = {};
    picks.forEach((p, g) => {
      if (p >= 0) want[groups[g].node.key] = groups[g].options[p].rank;
    });

    let result = candlesOf(current, want, boosts);
    let guard = 400;
    while (result.candles > budget && guard-- > 0) {
      let worst = null;
      Object.keys(want).forEach((k) => {
        const node = E.BY_KEY[k];
        const have = E.clampRank(node, current[k] || 0);
        const lower = want[k] - 1;
        const trial = Object.assign({}, want);
        if (lower <= have) delete trial[k]; else trial[k] = lower;
        const t = candlesOf(current, trial, boosts);
        const saved = result.candles - t.candles;
        if (saved <= 0) return;
        const lost = gainBetween(node, lower <= have ? have : lower, want[k], targets);
        const score = lost / saved;
        if (!worst || score < worst.score) worst = { score: score, trial: trial, result: t };
      });
      if (!worst) break;
      Object.keys(want).forEach((k) => { delete want[k]; });
      Object.assign(want, worst.trial);
      result = worst.result;
    }

    const plan = result.plan;
    const asked = {};
    Object.keys(want).forEach((k) => { asked[k] = true; });

    const rows = plan.rows.map((row) => ({
      node: row.node, from: row.from, to: row.to, cost: row.cost, gate: row.gate,
      asked: !!asked[row.node.key],
      gain: gainBetween(row.node, row.from, row.to, targets),
      candles: row.cost.items[CANDLE] || 0
    }));
    rows.sort((a, b) =>
      (b.asked - a.asked) || (b.gain - a.gain) || a.node.name.localeCompare(b.node.name));

    const after = Object.assign({}, current);
    rows.forEach((r) => { after[r.node.key] = r.to; });
    const gains = {};
    targets.forEach((t) => {
      const now = totalFor(current, t);
      gains[t] = { now: now, add: totalFor(after, t) - now };
    });

    return {
      want: want, plan: plan, rows: rows, gains: gains,
      candles: result.candles, budget: budget, candidates: groups.length, reason: ""
    };
  }

  RS.opt = {
    covers: covers, label: label, statCatalog: statCatalog, groupOf: groupOf,
    gainBetween: gainBetween, optimize: optimize, solve: solve
  };
})(globalThis.RS);
