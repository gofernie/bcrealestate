(() => {
  const saveBtn = document.getElementById("saveHomepageHero");
  if (!saveBtn || document.getElementById("hero-help")) return;
  const siteId = (location.pathname.match(/\/admin\/sites\/([0-9a-f-]{36})/i) || [])[1];
  const LABEL = { visit: "every visit", hour: "every hour", day: "every day", week: "every week" };
  const isTick = (el) => el && el.type === "checkbox" && /in rotation/i.test(el.closest("label")?.textContent || "");
  const ticks = () => [...document.querySelectorAll('input[type="checkbox"]')].filter(isTick);

  const box = document.createElement("div");
  box.id = "hero-help";
  box.style.cssText = "margin:12px 0;padding:12px 14px;border-radius:12px;background:#f3f6f9;border:1px solid rgba(31,58,90,.18)";
  box.innerHTML = `
    <div data-sum style="font-weight:700;font-size:.95rem;color:#181614"></div>
    <div style="font-size:.82rem;color:rgba(24,22,20,.65);margin-top:4px">Tick the photos you want on the homepage. One ticked means it always shows. Several ticked take turns. Changes save on their own.</div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px">
      <label style="font-size:.85rem;font-weight:600">Change photo
        <select data-rot style="margin-left:6px;padding:6px 10px;border-radius:10px;border:1px solid rgba(24,22,20,.22);font:inherit;background:#fff">
          <option value="visit">Every visit</option>
          <option value="hour">Every hour</option>
          <option value="day">Every day</option>
          <option value="week">Every week</option>
        </select>
      </label>
      <span data-rs style="font-size:.8rem;color:#1f6b3a;font-weight:600"></span>
    </div>`;

  const place = () => {
    const first = ticks()[0];
    const tile = first?.closest("div");
    let grid = tile;
    while (grid && grid.parentElement && grid.parentElement.querySelectorAll('input[type="checkbox"]').length === grid.querySelectorAll('input[type="checkbox"]').length) grid = grid.parentElement;
    const target = grid?.parentElement ? grid : saveBtn.parentElement;
    if (box.parentElement !== target.parentElement || box.nextElementSibling !== target) target.before(box);
  };

  const rot = box.querySelector("[data-rot]");
  const rs = box.querySelector("[data-rs]");
  const sum = box.querySelector("[data-sum]");
  const update = () => {
    const n = ticks().filter((t) => t.checked).length;
    const mode = LABEL[rot.value] || "every day";
    const text = n === 0 ? "No photos ticked: the homepage uses the default town photos."
      : n === 1 ? "1 photo ticked: it always shows."
      : `${n} photos ticked: they take turns, changing ${mode}.`;
    if (sum.textContent !== text) sum.textContent = text;
  };

  let saveT = 0;
  document.addEventListener("change", (e) => {
    if (!isTick(e.target)) return;
    update();
    clearTimeout(saveT);
    saveT = setTimeout(() => saveBtn.click(), 700);
  });

  rot.addEventListener("change", async () => {
    update();
    rs.style.color = "#1f6b3a";
    rs.textContent = "Saving\u2026";
    try {
      const r = await fetch("/api/admin/site-hero-rotation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ siteId, mode: rot.value }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
      rs.textContent = "Saved \u2713";
    } catch (err) { rs.style.color = "#a33"; rs.textContent = String(err.message || err); }
  });

  if (siteId) fetch(`/api/admin/site-hero-rotation?siteId=${siteId}`).then((r) => r.json()).then((d) => { if (d.mode) rot.value = d.mode; else if (d.error) { rs.style.color = "#a33"; rs.textContent = d.error; } update(); }).catch(() => {});
  rot.value = "day";
  place();
  update();
  let queued = false;
  new MutationObserver((muts) => { if (queued || muts.every((m) => box.contains(m.target) || m.target === box)) return; queued = true; requestAnimationFrame(() => { queued = false; place(); update(); }); }).observe(document.body, { childList: true, subtree: true });
})();