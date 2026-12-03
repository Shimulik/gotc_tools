globalThis.RS = globalThis.RS || {};

(function (RS) {
  "use strict";

  const PREFIX     = "RSP1.";
  const PREFIX_ZIP = "RSP1Z.";

  function toB64url(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromB64url(text) {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  const canZip   = typeof CompressionStream !== "undefined";
  const canUnzip = typeof DecompressionStream !== "undefined";

  async function through(stream, bytes) {
    const piped = new Blob([bytes]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(piped).arrayBuffer());
  }

  function pack(state, name) {
    const p = RS.store.pack(state);
    return {
      v: 1,
      n: name || "",
      c: Object.keys(p.current).map((k) => [k, p.current[k]]),
      w: Object.keys(p.want).map((k) => [k, p.want[k]]),
      b: Object.keys(p.boosts).map((g) => [g, p.boosts[g].eff, p.boosts[g].red])
    };
  }

  function unpack(payload) {
    const bag = (rows) => {
      const o = {};
      (Array.isArray(rows) ? rows : []).forEach((r) => {
        if (Array.isArray(r) && r.length >= 2) o[String(r[0])] = r[1];
      });
      return o;
    };
    const boosts = {};
    const unknownBoosts = [];
    const groups = new Set(RS.engine.BOOST_GROUPS.map((g) => g.id));
    (Array.isArray(payload.b) ? payload.b : []).forEach((r) => {
      if (!Array.isArray(r)) return;
      if (groups.has(String(r[0]))) boosts[String(r[0])] = { eff: r[1], red: r[2] };
      else unknownBoosts.push(String(r[0]));
    });

    const r = RS.store.resolve({ current: bag(payload.c), want: bag(payload.w), boosts: boosts });
    r.name = String(payload.n || "");
    r.unknownBoosts = unknownBoosts;
    return r;
  }

  async function encode(state, name) {
    const bytes = new TextEncoder().encode(JSON.stringify(pack(state, name)));
    if (canZip) {
      try {
        const zipped = await through(new CompressionStream("deflate"), bytes);
        if (zipped.length < bytes.length) return PREFIX_ZIP + toB64url(zipped);
      } catch (e) {  }
    }
    return PREFIX + toB64url(bytes);
  }

  async function decode(raw) {
    const code = String(raw || "").trim().replace(/\s+/g, "");
    if (!code) throw new Error("Paste a code first.");

    let body, zipped;
    if (code.indexOf(PREFIX_ZIP) === 0)  { body = code.slice(PREFIX_ZIP.length); zipped = true; }
    else if (code.indexOf(PREFIX) === 0) { body = code.slice(PREFIX.length);     zipped = false; }
    else throw new Error("That doesn't look like a research plan code. They start with RSP1.");

    if (zipped && !canUnzip) {
      throw new Error("This browser can't read compressed codes. Open it in a newer browser.");
    }

    let payload;
    try {
      let bytes = fromB64url(body);
      if (zipped) bytes = await through(new DecompressionStream("deflate"), bytes);
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      throw new Error("That code is damaged. It may have been cut short when copied.");
    }
    if (!payload || typeof payload !== "object") throw new Error("That code is empty.");
    if (Number(payload.v) > 1) {
      throw new Error("That code was made by a newer version. Reload the page and try again.");
    }
    return unpack(payload);
  }

  RS.share = { encode, decode, canZip };
})(globalThis.RS);
