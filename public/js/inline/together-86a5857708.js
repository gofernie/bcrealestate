/* speed-scripts-v1: moved from src/components/IntentModalController.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

(() => {
  if (window.__togetherInit) return;
  window.__togetherInit = true;

  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const txt = (id) => ($(id)?.textContent || "").trim();
  const currentId = () => (typeof window.__modalListingId === "function" ? window.__modalListingId() : "");
  const memberId = () => {
    let m = store.get("together_member", "");
    if (!m) {
      m = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(16) + Math.random().toString(16).slice(2);
      store.set("together_member", m);
    }
    return m;
  };
  const pair = () => store.get("together_pair", null);
  const localList = () =>
    Object.entries(store.get("together_local", {})).map(([listing_id, v]) => ({
      listing_id, decision: v.d, address: v.a, price: v.p, page_path: v.u,
    }));

  async function api(action, extra) {
    const r = await fetch("/api/together", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, member: memberId(), ...extra }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || "Something went wrong.");
    return j;
  }

  function toast(html, ms) {
    let t = $("together-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "together-toast";
      t.setAttribute("role", "status");
      document.body.appendChild(t);
    }
    t.innerHTML = html;
    t.classList.add("is-on");
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("is-on"), ms || 4000);
  }

  function render() {
    const btn = $("together-btn");
    if (!btn) return;
    const label = btn.querySelector(".together__label");
    const p = pair();
    $("together-form").hidden = !!p; const tb = $("together-back"), prev = store.get("together_prev"); if (tb) { tb.hidden = !!p || !prev; tb.textContent = prev ? "Back to search with " + (prev.partner_name || "your partner") : ""; }
    $("together-linked").hidden = !p;
    if (!p) { label.textContent = "Search together"; return; }
    const who = p.partner_name || "your partner";
    if (p.status === "invited") {
      label.textContent = "Invited " + who;
      $("together-status").textContent = "Waiting for " + who + " to open the invite. Keep rating homes. Your Loves count.";
    } else {
      label.textContent = "Matches with " + who + (p.count ? " (" + p.count + ")" : "");
      $("together-status").textContent = "Searching with " + who + ". Homes you both love show up here.";
    }
  }

  async function loadMatches() {
    const p = pair();
    if (!p) return;
    const list = $("together-matches");
    try {
      const j = await api("status", { code: p.code });
      const matches = j.matches || [];
      store.set("together_pair", { ...p, ...j.pair, count: matches.filter((m) => m.kind === "match").length });
      list.innerHTML = matches.length
        ? matches.map((m) =>
            '<li><span class="together__kind ' + (m.kind === "match" ? "match" : "maybe") + '">' +
            (m.kind === "match" ? "Both love" : "Maybe") + "</span>" +
            '<a href="' + esc(m.listing_url) + '">' + esc(m.address || m.listing_id) + "</a>" +
            (m.price ? '<span class="together__price">$' + Number(m.price).toLocaleString("en-CA") + "</span>" : "") +
            "</li>").join("")
        : '<li class="together__empty">No matches yet. Keep rating homes.</li>';
    } catch (e) {
      if (/expired|Not linked/i.test(e.message)) store.del("together_pair");
    }
    render();
  }

  async function joinFromUrl() {
    const params = new URLSearchParams(location.search);
    const code = params.get("together");
    if (!code) return;
    params.delete("together");
    const qs = params.toString();
    history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
    try {
      const j = await api("join", { code, reactions: localList() });
      store.set("together_pair", j.pair);
      render();
      if (j.pair.side === "b") {
        toast("<b>You're searching with " + esc(j.pair.partner_name) + "</b><br>Rate homes with Love, Like or Nope. When you both love one, you'll both get a text.", 7000);
      }
    } catch (e) {
      toast(esc(e.message), 5000);
    }
  }

  const decisionOf = (t) => {
    t = String(t || "").toLowerCase();
    if (/nope|not for me|pass/.test(t)) return "pass";
    if (/love/.test(t)) return "love";
    if (/like|kinda|maybe/.test(t)) return "maybe";
    return null;
  };

  document.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;

    if (t.closest("#together-back")) { const prev = store.get("together_prev"); if (prev) store.set("together_pair", prev); store.del("together_prev"); render(); loadMatches(); return; }
    if (t.closest("#together-new")) { store.set("together_prev", pair()); store.del("together_pair"); $("together-matches").innerHTML = ""; render(); return; }
    if (t.closest("#together-btn")) {
      const card = $("together-card");
      card.hidden = !card.hidden;
      $("together-btn").setAttribute("aria-expanded", String(!card.hidden));
      if (!card.hidden) {
        if (pair()) loadMatches();
        else $("together-name")?.focus({ preventScroll: true });
      }
      return;
    }

    const b = t.closest("#preview-sheet .listing-reaction-actions button, #preview-sheet .decision-btn");
    if (!b) return;
    const d = decisionOf(b.textContent);
    if (!d) return;
    setTimeout(async () => {
      const id = currentId();
      if (!id) return;
      const entry = { d, a: txt("sheet-address"), p: txt("sheet-price"), u: location.pathname };
      const loc = store.get("together_local", {});
      loc[id] = entry;
      const keys = Object.keys(loc);
      if (keys.length > 300) delete loc[keys[0]];
      store.set("together_local", loc);

      const p = pair();
      if (!p) return;
      try {
        const j = await api("react", { code: p.code, listing_id: id, decision: d, address: entry.a, price: entry.p, page_path: entry.u });
        if (j.isNewMatch) {
          toast('<span class="together__heart">❤️</span><b>It\'s a match!</b><br>You and ' + esc(p.partner_name || "your partner") + " both loved this home.", 6000);
          store.set("together_pair", { ...p, count: (p.count || 0) + 1 });
          render();
        }
      } catch (err) {
        if (/Not linked/.test(err.message)) { store.del("together_pair"); render(); }
      }
    }, 60);
  });

  document.addEventListener("submit", async (e) => {
    if (!(e.target instanceof Element) || e.target.id !== "together-form") return;
    e.preventDefault();
    const msg = $("together-msg"), sub = $("together-submit");
    sub.disabled = true;
    sub.textContent = "Sending…";
    try {
      const j = await api("invite", {
        name: $("together-name").value,
        my_phone: $("together-me").value,
        partner_name: $("together-their-name").value,
        partner_phone: $("together-them").value,
        listing_id: currentId(),
        address: txt("sheet-address"),
        price: txt("sheet-price"),
        page_path: location.pathname,
        reactions: localList(),
      });
      store.set("together_pair", j.pair);
      render();
      toast("<b>Invite sent to " + esc(j.pair.partner_name) + "</b><br>We'll text you both when you match.", 5000);
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      sub.disabled = false;
      sub.textContent = "Send invite";
    }
  });

  function init() { render(); joinFromUrl(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
