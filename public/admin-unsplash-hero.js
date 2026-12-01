(() => {
  const input = document.querySelector('input[placeholder^="https://images.unsplash.com"]');
  if (!input || document.getElementById("ux-hero")) return;
  const scope = input.closest("section, fieldset, form, .card") || document;
  const addBtn = [...scope.querySelectorAll("button")].find((b) => /^\s*add image\s*$/i.test(b.textContent));
  if (!addBtn) return;
  const anchor = (document.getElementById("uploadHomepageHero") || input).parentElement;
  const marketSel = [...document.querySelectorAll("select")].filter((s) => s.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
  const market = () => (marketSel?.selectedOptions[0]?.textContent || "").split(/\s+[\u2014\u2013-]\s+/)[0].trim();

  const box = document.createElement("div");
  box.id = "ux-hero";
  box.style.cssText = "margin:10px 0 14px;padding:12px 14px;border:1px solid rgba(24,22,20,.12);border-radius:12px;background:#fff";
  box.innerHTML = `
    <div style="font-size:.78rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:rgba(24,22,20,.6);margin-bottom:8px">Find a photo on Unsplash</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <input type="text" data-q style="flex:1 1 200px;min-width:0;padding:8px 10px;border-radius:10px;border:1px solid rgba(24,22,20,.22);font:inherit" placeholder="Search, e.g. Nanaimo harbour" />
      <button type="button" data-go style="padding:8px 14px;border-radius:999px;border:1px solid rgba(24,22,20,.22);background:#fff;font:inherit;font-weight:600;cursor:pointer">Search Unsplash</button>
    </div>
    <div data-status style="font-size:.8rem;color:rgba(24,22,20,.6);margin-top:6px;min-height:1em"></div>
    <div data-grid style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-top:8px"></div>
    <button type="button" data-more hidden style="margin-top:10px;padding:6px 12px;border-radius:999px;border:1px solid rgba(24,22,20,.22);background:#fff;font:inherit;font-size:.8rem;font-weight:600;cursor:pointer">More photos</button>`;
  anchor.after(box);

  const q = (s) => box.querySelector(s);
  const status = q("[data-status]"), grid = q("[data-grid]"), more = q("[data-more]"), field = q("[data-q]");
  let state = { q: "", page: 1, total: 1 };
  field.value = market();
  marketSel?.addEventListener("change", () => { field.value = market(); });

  const add = (ph, tile) => {
    input.value = `${ph.raw}&w=2400&q=80&fit=max`;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    addBtn.click();
    if (ph.download) fetch("/api/admin/social-unsplash", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ download: ph.download }) }).catch(() => {});
    tile.style.outline = "3px solid #1f6b3a";
    tile.querySelector("[data-tick]").hidden = false;
    status.textContent = `Added photo by ${ph.name}. Click "Save hero images" to keep it.`;
  };

  const render = (list) => list.forEach((ph) => {
    const t = document.createElement("button");
    t.type = "button";
    t.title = `Photo by ${ph.name} on Unsplash. Click to add.`;
    t.style.cssText = `position:relative;aspect-ratio:3/2;border:0;padding:0;border-radius:8px;cursor:pointer;background:#ddd center/cover no-repeat url("${ph.thumb}")`;
    const tick = document.createElement("span");
    tick.dataset.tick = "";
    tick.hidden = true;
    tick.textContent = "\u2713 Added";
    tick.style.cssText = "position:absolute;left:6px;bottom:6px;background:#1f6b3a;color:#fff;font-size:.7rem;font-weight:700;padding:2px 6px;border-radius:999px";
    t.appendChild(tick);
    t.addEventListener("click", () => add(ph, t));
    grid.appendChild(t);
  });

  const fetchPage = async (query, page) => {
    const r = await fetch(`/api/admin/social-unsplash?o=landscape&q=${encodeURIComponent(query)}&page=${page}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
    return d;
  };
  const search = async () => {
    const query = field.value.trim() || market() || "british columbia";
    status.textContent = "Searching\u2026";
    grid.textContent = "";
    more.hidden = true;
    try {
      const d = await fetchPage(query, 1);
      state = { q: query, page: 1, total: d.totalPages || 1 };
      render(d.results || []);
      status.textContent = (d.results || []).length ? "Click a photo to add it to the hero images." : "No photos found. Try other words.";
      more.hidden = state.page >= state.total;
    } catch (e) { status.textContent = String(e.message || e); }
  };
  q("[data-go]").addEventListener("click", search);
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); search(); } });
  more.addEventListener("click", async () => {
    status.textContent = "Loading more\u2026";
    try {
      const d = await fetchPage(state.q, state.page + 1);
      state.page += 1;
      render(d.results || []);
      status.textContent = "";
      more.hidden = state.page >= state.total;
    } catch (e) { status.textContent = String(e.message || e); }
  });
})();