/* speed-scripts-v1: moved from src/layouts/Layout.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

(() => {
  /* lead-inline-v1 */
  const KIND = {
    "book-showing-btn": { kicker: "Book a showing", title: "Want to see this home?", sub: "Leave your details and we'll be in touch to confirm a time.", button: "Request a showing", note: "I'd like to arrange a showing for this property.", ask: false, done: "Request sent", doneSub: "We'll be in touch shortly to confirm a time that works for you." },
    "ask-question-btn": { kicker: "Ask a question", title: "Ask about this home", sub: "We'll follow up, usually within a few hours.", button: "Send question", note: "I'm interested in this property and have a question.", ask: true, done: "Question sent", doneSub: "Thanks. We'll get back to you as soon as possible, usually within a few hours." }
  };
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const copy = (el, ref, props) => { if (!el || !ref) return; const cs = getComputedStyle(ref); props.forEach((p) => el.style.setProperty(p, cs.getPropertyValue(p), "important")); };
  const close = () => { document.getElementById("lead-inline")?.remove(); };
  /* card-icons-v1 */
  const SVG = {
    together: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9" r="2.6"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M15.5 14.2c3 .2 5.5 2.6 5.5 5.8"/></svg>',
    "book-showing-btn": '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8.5 14.5l2.2 2.2 4.3-4.3"/></svg>',
    "ask-question-btn": '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 15a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/><path d="M9.6 8.6a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 2-2.4 3.2"/><path d="M12 15h.01"/></svg>'
  };
  const addHead = (root, svg) => {
    if (!root) return;
    const t = root.querySelector(".together__title, .li-title"), s = root.querySelector(".together__sub, .li-sub");
    if (!t || t.closest(".card-head")) return;
    const head = document.createElement("div"); head.className = "card-head"; head.style.cssText = "display:flex;align-items:center;gap:12px;margin-bottom:4px;text-align:left;";
    const ic = document.createElement("div"); ic.innerHTML = svg;
    const ref = document.querySelector("#watch-home-card svg") && document.querySelector("#watch-home-card svg").parentElement;
    if (ref) { /* lead-inline-fast-v1 */ const k = document.documentElement.getAttribute("data-theme") || "x"; const o = ICON[k] || (ICON[k] = grab(ref, ["background-color", "color", "width", "height", "border-radius", "display", "align-items", "justify-content"])); put(ic, o); }
    else { ic.style.cssText = "display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;background:var(--accent,#2f4a66);color: var(--on-accent, #fff);"; }
    ic.style.setProperty("flex", "0 0 auto", "important"); /* card-icons-white */ ic.style.setProperty("color", "#fff", "important"); ic.querySelectorAll("svg, svg *").forEach((n) => { n.style.setProperty("stroke", "#fff", "important"); n.style.setProperty("color", "#fff", "important"); });
    const txt = document.createElement("div"); txt.style.cssText = "min-width:0;";
    t.before(head); head.append(ic, txt); txt.append(t); if (s) { txt.append(s); s.style.setProperty("margin-bottom", "0", "important"); }
    t.style.setProperty("margin-bottom", "2px", "important");
  };
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("#together-btn")) setTimeout(() => addHead(document.getElementById("together-form"), SVG.together), 0); }, false);
  const SNAP = {}, ICON = {};
  const BORD = ["border-top-width", "border-top-style", "border-top-color", "border-right-width", "border-right-style", "border-right-color", "border-bottom-width", "border-bottom-style", "border-bottom-color", "border-left-width", "border-left-style", "border-left-color"];
  const grab = (el, props) => { if (!el) return null; const cs = getComputedStyle(el), o = {}; props.forEach((p) => { o[p] = cs.getPropertyValue(p); }); return o; };
  const put = (el, o) => { if (!el || !o) return; for (const p in o) el.style.setProperty(p, o[p], "important"); };
  const snap = () => {
    const k = document.documentElement.getAttribute("data-theme") || "x"; if (SNAP[k]) return SNAP[k];
    const tc = document.getElementById("together-card"), tn = document.getElementById("together-name"), ts = document.getElementById("together-submit");
    const s = {
      card: grab(tc, ["background-color", ...BORD, "padding-top", "padding-right", "padding-bottom", "padding-left", "color", "font-family"]),
      title: grab(document.querySelector("#together-card .together__title"), ["font-size", "font-weight", "color", "margin-bottom", "line-height"]),
      sub: grab(document.querySelector("#together-card .together__sub"), ["font-size", "color", "line-height", "margin-bottom"]),
      label: grab(tn && tn.parentElement, ["font-size", "font-weight", "color"]),
      input: grab(tn, ["background-color", ...BORD, "padding-left", "padding-right", "font-size", "color", "font-family"]),
      height: grab(tn, ["height"]),
      go: grab(ts, ["background-color", "color", "height", "font-size", "font-weight", "font-family", "border-top-width", "border-top-style", "border-top-color"])
    };
    if (s.card) SNAP[k] = s; return s;
  };
  const style = (card) => { /* lead-inline-fast-v1 */
    const S = snap();
    put(card, S.card);
    card.style.setProperty("border-radius", "6px", "important"); card.style.setProperty("box-sizing", "border-box", "important"); card.style.setProperty("text-align", "left", "important"); card.style.setProperty("display", "block", "important");
    put(card.querySelector(".li-title"), S.title);
    put(card.querySelector(".li-sub"), S.sub);
    card.querySelectorAll("label").forEach((lb) => { put(lb, S.label); lb.style.setProperty("display", "grid", "important"); lb.style.setProperty("gap", "6px", "important"); });
    card.querySelectorAll("input, textarea").forEach((i) => { put(i, S.input); i.style.setProperty("border-radius", "6px", "important"); i.style.setProperty("width", "100%", "important"); i.style.setProperty("box-sizing", "border-box", "important"); if (i.tagName === "INPUT") put(i, S.height); else { i.style.setProperty("padding-top", "10px", "important"); i.style.setProperty("resize", "vertical", "important"); } });
    const go = card.querySelector(".li-go"); put(go, S.go); if (go) { go.style.setProperty("border-radius", "6px", "important"); go.style.setProperty("width", "100%", "important"); go.style.setProperty("cursor", "pointer", "important"); go.style.setProperty("margin-top", "12px", "important"); }
    const grid = card.querySelector(".li-grid"); if (grid) { grid.style.cssText = "display:grid;gap:10px;margin-top:12px;grid-template-columns:" + (matchMedia("(max-width: 520px)").matches ? "1fr" : "1fr 1fr") + ";"; }
    card.querySelectorAll(".li-chips button").forEach((b) => { b.style.cssText = "appearance:none;border:1px solid rgba(16,32,44,.18);border-radius:6px;background:#fff;color:inherit;padding:6px 10px;font:inherit;font-size:.8rem;cursor:pointer;"; });
    const chips = card.querySelector(".li-chips"); if (chips) chips.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;";
    card.querySelectorAll(".li-fine").forEach((f) => { f.style.cssText = "margin-top:10px;font-size:.78rem;opacity:.75;"; });
 };
  const open = (btnId) => {
    const cfg = KIND[btnId]; const existing = document.getElementById("lead-inline");
    if (existing && existing.dataset.kind === btnId) { close(); return; }
    close();
    const engage = document.getElementById("sheet-engage"); const anchor = engage && (engage.querySelector(".panel__quick-actions") || engage.querySelector(".panel__engage-actions")); if (!anchor) return;
    ["watch-home-card", "together-card"].forEach((id) => { const c = document.getElementById(id); if (c) c.hidden = true; });
    document.getElementById("watch-home-btn")?.setAttribute("aria-expanded", "false"); document.getElementById("together-btn")?.setAttribute("aria-expanded", "false");
    const data = window.__leadData() || {};
    const card = document.createElement("div"); card.id = "lead-inline"; card.dataset.kind = btnId; card.dataset.listing = data.listing_id || data.mls_number || "";
    card.innerHTML = `<form novalidate>
      <div class="li-title">${cfg.title}</div><div class="li-sub">${cfg.sub}</div>
      <div class="li-grid">
        <label>Your name<input name="name" autocomplete="name"></label>
        <label>Mobile<input name="phone" type="tel" inputmode="tel" autocomplete="tel"></label>
        <label style="grid-column:1/-1">Email<input name="email" type="email" autocomplete="email"></label>
        ${cfg.ask ? `<label style="grid-column:1/-1">Your question<textarea name="question" rows="3"></textarea></label>` : ""}
      </div>
      ${cfg.ask ? `<div class="li-chips">${["Is this still available?", "What are the monthly costs?", "Any recent updates or work done?"].map((q) => `<button type="button" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>` : ""}
      ${!cfg.ask ? `<div class="li-when"><div class="li-when-label">When suits you? <span>Optional</span></div><div class="li-chips">${["This week", "Weekend", "Weekday evenings", "Flexible"].map((w) => `<button type="button" data-when="${esc(w)}" aria-pressed="false">${esc(w)}</button>`).join("")}</div><input type="hidden" name="when"></div>` : ""}
      <button type="submit" class="li-go">${cfg.button}</button>
      <div class="li-fine li-msg">We'll only use this to reply about this home.</div>
    </form>`;
    anchor.after(card);
    const w = document.getElementById("sheet-cta")?.getBoundingClientRect().width || anchor.getBoundingClientRect().width; if (w > 0) card.style.setProperty("width", w + "px", "important"); /* listing-sheet-cta-v1: size to the new CTA card when present */
    card.style.setProperty("max-width", "100%", "important"); card.style.setProperty("margin", "14px auto 0", "important");
    style(card); addHead(card, SVG[btnId]);
    card.addEventListener("click", (e) => { const q = e.target.closest && e.target.closest("[data-q]"); if (q) { const t = card.querySelector('textarea[name="question"]'); if (t) { t.value = q.dataset.q; t.focus(); } } });
    /* showing-when-v1: optional preferred time; one choice, tap again to clear */
    const paintWhen = () => card.querySelectorAll("[data-when]").forEach((b) => { const on = b.getAttribute("aria-pressed") === "true"; b.style.setProperty("background", on ? "var(--accent, #1f3d5a)" : "#fff", "important"); b.style.setProperty("color", on ? "#fff" : "inherit", "important"); b.style.setProperty("border-color", on ? "var(--accent, #1f3d5a)" : "rgba(16,32,44,.18)", "important"); });
    const whenLabel = card.querySelector(".li-when-label"); if (whenLabel) { whenLabel.style.cssText = "margin-top:14px;font-size:.85rem;font-weight:700;"; const o = whenLabel.querySelector("span"); if (o) o.style.cssText = "font-weight:500;opacity:.6;margin-left:4px;"; }
    card.addEventListener("click", (e) => { const w = e.target.closest && e.target.closest("[data-when]"); if (!w) return; const on = w.getAttribute("aria-pressed") !== "true"; card.querySelectorAll("[data-when]").forEach((b) => b.setAttribute("aria-pressed", String(b === w && on))); const h = card.querySelector('input[name="when"]'); if (h) h.value = on ? w.dataset.when : ""; paintWhen(); });
    card.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault(); const f = e.target; const v = (n) => (f.elements[n] ? f.elements[n].value.trim() : "");
      const name = v("name"), email = v("email"), phone = v("phone"), question = v("question"), when = v("when"); const msg = card.querySelector(".li-msg");
      if (!name || (!email && !phone)) { msg.textContent = "Please add your name and an email or mobile so we can reply."; msg.style.setProperty("color", "#b3261e", "important"); return; }
      if (cfg.ask && !question) { msg.textContent = "Please type your question, or tap one above."; msg.style.setProperty("color", "#b3261e", "important"); return; }
      const go = card.querySelector(".li-go"); go.disabled = true; go.textContent = "Sending...";
      const d = window.__leadData() || {};
      try {
        const r = await fetch("/api/intent-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, phone, source: cfg.kicker, question, preferred_time: when || undefined, message: [cfg.note, when ? `Preferred time: ${when}` : "", question ? `Question: ${question}` : "", d._address || d.address ? `Property: ${d._address || d.address}` : "", d.listing_url ? `Listing: ${d.listing_url}` : ""].filter(Boolean).join("\n"), ...d }) });
        if (!r.ok) throw new Error(String(r.status));
        f.innerHTML = `<div class="li-title">${cfg.done}</div><div class="li-sub">${cfg.doneSub}</div>`; style(card); addHead(card, SVG[btnId]);
      } catch (err) { go.disabled = false; go.textContent = cfg.button; msg.textContent = "That didn't send. Please try again."; msg.style.setProperty("color", "#b3261e", "important"); }
    });
    card.querySelector('input[name="name"]')?.focus({ preventScroll: true });
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("#book-showing-btn, #ask-question-btn");
    // ask-home-v1: on public sites "Ask about this home" opens the chat on this listing; the form stays the fallback
    if (b && b.id === "ask-question-btn" && typeof window.__lfcAsk === "function") { try { if (window.__lfcAsk()) { e.stopPropagation(); e.preventDefault(); return; } } catch (err) { console.error("[ask-home] chat failed, using form:", err); } }
    if (b && b.closest("#sheet-engage") && typeof window.__leadData === "function") { /* lead-inline-safe */ try { open(b.id); if (document.getElementById("lead-inline") || !document.getElementById("lead-inline-was")) { e.stopPropagation(); e.preventDefault(); } } catch (err) { console.error("[lead-inline] failed, using old form:", err); document.getElementById("lead-inline")?.remove(); } return; }
    if (e.target.closest && e.target.closest("#watch-home-btn, #together-btn")) close();
    setTimeout(() => { const c = document.getElementById("lead-inline"); if (!c || typeof window.__leadData !== "function") return; const d = window.__leadData() || {}; const id = d.listing_id || d.mls_number || ""; if (id && c.dataset.listing && id !== c.dataset.listing) close(); }, 120);
  }, true);
})();
