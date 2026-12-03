globalThis.RS = globalThis.RS || {};

(function (RS) {
  "use strict";

  const S = RS.store;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toast = (m) => MS.shell.toast(m);

  let openId = null;

  let renamingId = null;

  function openPlan() {
    return openId === null ? null : S.list().find((p) => p.id === openId) || null;
  }

  function setOpen(id, name) {
    openId = id;
    S.setOpen(id);
    if (name !== undefined) $("rsSaveName").value = name;
    syncBar();
    renderSaved();
  }

  function syncBar() {
    const open = openPlan();
    if (!open && openId !== null) { openId = null; S.setOpen(null); }

    $("rsUpdateBtn").hidden = !open;
    $("rsSaveBtn").textContent = open ? "Save as new" : "Save";
    $("rsOpenPlan").hidden = !open;
    $("rsSaveHint").hidden = !open;
    $("rsPlansBtn").textContent = open ? "Plan: " + open.name : "Saved plans";
    $("rsPlansBtn").title = open ? "Saved plans — editing “" + open.name + "”" : "Saved plans";

    if (open) {
      $("rsOpenPlan").textContent = "Editing “" + open.name + "”";
      $("rsUpdateBtn").title = "Overwrite “" + open.name + "” with what you have here";
      $("rsSaveHint").textContent =
        "Update overwrites “" + open.name + "”, including its name if you change it above. "
        + "Save as new leaves it alone and stores a second plan.";
    }
  }

  function renderSaved() {
    const box = $("rsSaved");
    const plans = S.list();
    if (!plans.length) {
      box.innerHTML = '<p class="empty-note">No saved plans yet. Name one above and it&rsquo;ll appear here.</p>';
      return;
    }
    box.innerHTML = plans.map((p) => {
      if (p.id === renamingId) {
        return '<div class="saved renaming">'
          + '<input type="text" class="rename-input" data-renameinput="' + p.id + '" value="' + esc(p.name)
          + '" spellcheck="false" aria-label="Rename this plan">'
          + '<button type="button" class="btn primary tiny" data-renamesave="' + p.id + '">Rename</button>'
          + '<button type="button" class="btn ghost tiny" data-renamecancel="1">Cancel</button></div>';
      }
      const open = p.id === openId;
      const n = S.nodeCount(p);
      return '<div class="saved' + (open ? " is-open" : "") + '"><div class="saved-main">'
        + '<div class="saved-name">' + esc(p.name) + (open ? ' <span class="open-tag">open</span>' : "") + "</div>"
        + '<div class="saved-meta">' + n + " node" + (n === 1 ? "" : "s") + " · saved " + esc(p.date) + "</div></div>"
        + '<button type="button" class="btn tiny" data-load="' + p.id + '">Load</button>'
        + '<button type="button" class="btn ghost tiny" data-rename="' + p.id + '">Rename</button>'
        + '<button type="button" class="btn ghost tiny danger" data-del="' + p.id + '">Delete</button></div>';
    }).join("");

    if (renamingId !== null) {
      const input = box.querySelector("[data-renameinput]");
      if (input) { input.focus(); input.select(); }
    }
  }

  function writeFailed(error) {
    if (!error) return false;
    toast(error === "storage-full"
      ? "Could not save: this browser's storage is full or blocked"
      : error === "no-name" ? "Give the plan a name first" : "That plan could not be saved");
    return true;
  }

  function loadPlan(id) {
    const r = S.load(id);
    if (r.error) { toast("That plan could not be opened"); return; }
    RS.ui.apply(r);
    setOpen(id, r.plan.name);
    toast(r.missing.length
      ? "Loaded. " + r.missing.length + " node" + (r.missing.length > 1 ? "s are" : " is") + " no longer in the game"
      : "Plan loaded");
  }

  function commitRename(id) {
    const input = $("rsSaved").querySelector('[data-renameinput="' + id + '"]');
    if (!input) return;
    const name = input.value.trim();
    if (!name) { toast("A plan needs a name"); input.focus(); return; }
    const clash = S.byName(name);
    if (clash && clash.id !== id) {
      toast("Another plan is already called “" + clash.name + "”");
      input.focus(); input.select(); return;
    }
    if (!S.rename(id, name)) { toast("That plan could not be renamed"); return; }
    renamingId = null;
    if (openId === id) $("rsSaveName").value = name;
    syncBar(); renderSaved();
    toast("Renamed to “" + name + "”");
  }

  function bindPlans() {
    const dlg = $("rsPlans");
    $("rsPlansBtn").addEventListener("click", () => { renamingId = null; renderSaved(); dlg.showModal(); });
    $("rsPlansClose").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

    $("rsSaveBtn").addEventListener("click", () => {
      const name = $("rsSaveName").value.trim();
      if (!name) { toast("Give the plan a name first"); $("rsSaveName").focus(); return; }
      const clash = S.byName(name);
      if (clash && !confirm("A plan called “" + clash.name + "” already exists. Save another with the same name?")) return;
      const r = S.save(name, RS.ui.state);
      if (writeFailed(r.error)) return;
      setOpen(r.plan.id, r.plan.name);
      toast("Plan saved");
    });

    $("rsUpdateBtn").addEventListener("click", () => {
      const open = openPlan();
      if (!open) { syncBar(); renderSaved(); toast("That plan is no longer there"); return; }
      const name = $("rsSaveName").value.trim();
      const renaming = name && name !== open.name;
      if (renaming) {
        const clash = S.byName(name);
        if (clash && clash.id !== open.id) { toast("Another plan is already called “" + clash.name + "”"); return; }
      }
      const r = S.update(open.id, RS.ui.state, name);
      if (writeFailed(r.error)) return;
      setOpen(open.id, r.plan.name);
      toast(renaming ? "Updated and renamed to “" + r.plan.name + "”" : "“" + r.plan.name + "” updated");
    });

    $("rsSaveName").addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      (openId !== null ? $("rsUpdateBtn") : $("rsSaveBtn")).click();
    });

    $("rsSaved").addEventListener("click", (e) => {
      const load = e.target.closest("[data-load]");
      if (load) { renamingId = null; loadPlan(Number(load.dataset.load)); return; }
      const rename = e.target.closest("[data-rename]");
      if (rename) { renamingId = Number(rename.dataset.rename); renderSaved(); return; }
      const rs = e.target.closest("[data-renamesave]");
      if (rs) { commitRename(Number(rs.dataset.renamesave)); return; }
      if (e.target.closest("[data-renamecancel]")) { renamingId = null; renderSaved(); return; }
      const del = e.target.closest("[data-del]");
      if (del) {
        const id = Number(del.dataset.del);
        const plan = S.list().find((p) => p.id === id);
        if (plan && !confirm("Delete “" + plan.name + "”? This cannot be undone.")) return;
        S.remove(id);
        renamingId = null;
        if (openId === id) { openId = null; S.setOpen(null); }
        syncBar(); renderSaved();
        toast("Plan deleted");
      }
    });

    $("rsSaved").addEventListener("keydown", (e) => {
      const input = e.target.closest("[data-renameinput]");
      if (!input) return;
      if (e.key === "Enter")  { e.preventDefault(); commitRename(Number(input.dataset.renameinput)); }
      if (e.key === "Escape") { e.preventDefault(); renamingId = null; renderSaved(); }
    });
  }

  function shareNote(text, kind) {
    const el = $("rsShareMsg");
    el.textContent = text || "";
    el.className = "hint" + (kind ? " " + kind : "");
  }

  async function refreshCode() {
    try {
      const code = await RS.share.encode(RS.ui.state, $("rsSaveName").value.trim());
      $("rsShareOut").value = code;
      $("rsShareSize").textContent = code.length + " characters";
    } catch (e) {
      $("rsShareOut").value = "";
      $("rsShareSize").textContent = "";
      shareNote("Could not build a code: " + e.message, "bad");
    }
  }

  async function openShare() {
    $("rsShareIn").value = "";
    shareNote("");
    await refreshCode();
    $("rsShare").showModal();
  }

  function applyShared(r) {
    RS.ui.apply(r);
    const notes = [];
    if (r.missing.length) {
      notes.push(r.missing.length + " node" + (r.missing.length > 1 ? "s are" : " is")
        + " not in this version: " + r.missing.slice(0, 5).join(", ") + (r.missing.length > 5 ? "…" : ""));
    }
    if (r.unknownBoosts.length) notes.push("unknown boost" + (r.unknownBoosts.length > 1 ? "s" : "") + ": " + r.unknownBoosts.join(", "));
    if (notes.length) shareNote("Loaded, but " + notes.join("; ") + ".", "warn");
    else shareNote("Loaded.", "good");

    setOpen(null, r.name || "");
  }

  function bindShare() {
    $("shareBtn").addEventListener("click", () => {
      if (document.body.dataset.tool === "research") openShare();
    });
    $("rsShareClose").addEventListener("click", () => $("rsShare").close());
    $("rsShare").addEventListener("click", (e) => { if (e.target === $("rsShare")) $("rsShare").close(); });

    $("rsShareCopy").addEventListener("click", () => {
      const code = $("rsShareOut").value;
      if (!code) return;
      const done = () => toast("Code copied");
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(code).then(done, done);
      else {
        $("rsShareOut").select();
        try { document.execCommand("copy"); done(); } catch (e) { toast("Copy failed"); }
      }
    });

    $("rsShareApply").addEventListener("click", async () => {
      let r;
      try { r = await RS.share.decode($("rsShareIn").value); }
      catch (e) { shareNote(e.message, "bad"); return; }
      applyShared(r);
      await refreshCode();
      toast("Plan loaded");
    });

    $("rsShareClear").addEventListener("click", () => { $("rsShareIn").value = ""; shareNote(""); });
  }

  function init() {
    openId = S.getOpen();
    bindPlans();
    bindShare();
    syncBar();
    renderSaved();
  }

  RS.plans = { init };
})(globalThis.RS);
