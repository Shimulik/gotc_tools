globalThis.RS = globalThis.RS || {};

(function (RS) {
  "use strict";

  const E = RS.engine;

  const KEY = "research.plans.v1";
  const OPEN_KEY = "research.plans.open.v1";
  const VERSION = 1;

  function canPersist() {
    try {
      localStorage.setItem("__rs__", "1");
      localStorage.removeItem("__rs__");
      return true;
    } catch (e) { return false; }
  }

  function readRaw() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }

  function writeRaw(plans) {
    try { localStorage.setItem(KEY, JSON.stringify(plans)); return true; }
    catch (e) { return false; }
  }

  function packRanks(bag) {
    const out = {};
    Object.keys(bag || {}).forEach((k) => {
      const node = E.resolve(k);
      const r = Math.floor(Number(bag[k]));
      if (node && r > 0) out[node.key] = Math.min(r, node.maxRank);
    });
    return out;
  }

  function packBoosts(boosts) {
    const out = {};
    E.BOOST_GROUPS.forEach((g) => {
      const b = (boosts || {})[g.id];
      if (!b) return;
      const eff = Number(b.eff) || 0, red = Number(b.red) || 0;
      if (eff || red) out[g.id] = { eff: eff, red: red };
    });
    return out;
  }

  function pack(state) {
    return {
      current: packRanks(state.current),
      want: packRanks(state.want),
      boosts: packBoosts(state.boosts)
    };
  }

  function resolve(saved) {
    const missing = [];
    const out = { current: {}, want: {}, boosts: E.emptyBoosts(), missing: missing };

    ["current", "want"].forEach((bag) => {
      const src = (saved && saved[bag]) || {};
      Object.keys(src).forEach((k) => {
        const node = E.resolve(k);
        if (!node) { if (missing.indexOf(k) === -1) missing.push(k); return; }
        const r = Math.floor(Number(src[k]));
        if (r > 0) out[bag][node.key] = Math.min(r, node.maxRank);
      });
    });

    E.BOOST_GROUPS.forEach((g) => {
      const b = ((saved && saved.boosts) || {})[g.id];
      if (!b) return;
      if (isFinite(b.eff)) out.boosts[g.id].eff = Number(b.eff);
      if (isFinite(b.red)) out.boosts[g.id].red = Number(b.red);
    });
    return out;
  }

  function list() { return readRaw().filter(Boolean).slice().reverse(); }

  function save(name, state) {
    const clean = String(name || "").trim();
    if (!clean) return { error: "no-name" };
    const plans = readRaw();
    const plan = Object.assign({
      v: VERSION, id: Date.now(), name: clean, date: new Date().toLocaleDateString()
    }, pack(state));
    plans.push(plan);
    if (!writeRaw(plans)) return { error: "storage-full" };
    return { plan: plan };
  }

  function load(id) {
    const plan = readRaw().find((p) => p && p.id === id);
    if (!plan) return { error: "not-found" };
    const r = resolve(plan);
    r.plan = plan;
    return r;
  }

  function update(id, state, name) {
    const plans = readRaw();
    const p = plans.find((x) => x && x.id === id);
    if (!p) return { error: "not-found" };
    const clean = String(name == null ? "" : name).trim();
    if (clean) p.name = clean;
    Object.assign(p, pack(state));
    p.date = new Date().toLocaleDateString();
    if (!writeRaw(plans)) return { error: "storage-full" };
    return { plan: p };
  }

  function remove(id) { writeRaw(readRaw().filter((p) => p && p.id !== id)); }

  function rename(id, name) {
    const clean = String(name || "").trim();
    if (!clean) return false;
    const plans = readRaw();
    const p = plans.find((x) => x && x.id === id);
    if (!p) return false;
    p.name = clean;
    return writeRaw(plans);
  }

  function byName(name) {
    const clean = String(name || "").trim().toLowerCase();
    if (!clean) return null;
    return readRaw().find((p) => p && String(p.name).trim().toLowerCase() === clean) || null;
  }

  function nodeCount(plan) {
    const seen = {};
    ["current", "want"].forEach((b) => Object.keys((plan && plan[b]) || {}).forEach((k) => { seen[k] = 1; }));
    return Object.keys(seen).length;
  }

  function getOpen() {
    try { const v = Number(localStorage.getItem(OPEN_KEY)); return v > 0 ? v : null; }
    catch (e) { return null; }
  }
  function setOpen(id) {
    try {
      if (id === null) localStorage.removeItem(OPEN_KEY);
      else localStorage.setItem(OPEN_KEY, String(id));
    } catch (e) {  }
  }

  RS.store = {
    KEY, VERSION, canPersist: canPersist(),
    list, save, load, update, remove, rename, byName, nodeCount,
    getOpen, setOpen, pack, resolve
  };
})(globalThis.RS);
