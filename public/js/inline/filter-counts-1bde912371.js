/* speed-scripts-v1: moved from src/layouts/Layout.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

(() => {
  /* filter-counts-v2 */
  const range = (v) => {
    v = String(v || "");
    let m = v.match(/^under-(\d+)$/); if (m) return [0, +m[1] * 1000];
    m = v.match(/^(\d+)-plus$/); if (m) return [+m[1] * 1000, Infinity];
    m = v.match(/^(\d+)-(\d+)$/); if (m) return [+m[1] * 1000, +m[2] * 1000];
    return null;
  };
  const DIMS = { type: "type-filter-select", price: "price-filter-select", beds: "beds-filter-select", baths: "baths-filter-select" };
  const test = (dim, val, f) => {
    if (!val || val === "all" || val === "any") return true;
    if (dim === "type") return f[3] === val;
    if (dim === "price") { const r = range(val); return !r || (f[0] >= r[0] && f[0] <= r[1]); }
    if (dim === "beds") return +val >= 4 ? f[1] >= +val : f[1] === +val;
    if (dim === "baths") return f[2] >= +val;
    return true;
  };
  const nrm = (s) => String(s || "").replace(/\u2713/g, "").toLowerCase().replace(/^(feru|fe|se|sw|pq|na|ob|sk|co|pa|vi|cr|cv|du|isl|gi)(\s*-\s*|\s+)/, "").replace(/-(neighbourhood|neighborhood|area)$/, "").replace(/[0-9]+/g, " ").replace(/[^a-z]+/g, " ").trim();
  const raw = () => (Array.isArray(window.__filterFacts) ? window.__filterFacts : []);
  const pickedAreas = () => new URLSearchParams(location.search).getAll("area").flatMap((v) => v.split(",")).map(nrm).filter((v) => v && v !== "all" && v !== "all neighbourhoods");
  const currentVals = () => { const c = {}; for (const [dim, cls] of Object.entries(DIMS)) { const s = document.querySelector("select." + cls); c[dim] = s ? s.value : "all"; } return c; };
  const update = () => {
    if (!raw().length) return;
    const picked = pickedAreas();
    const facts = picked.length ? raw().filter((f) => picked.includes(nrm(f[4]))) : raw();
    const current = currentVals();
    for (const [dim, cls] of Object.entries(DIMS)) {
      const s = document.querySelector("select." + cls); const dd = s && (document.querySelector(".filter-dd--" + dim) || s.nextElementSibling); /* type-count-v1: by name, since the lists get moved and the next one over may be another filter's */
      if (!dd || !dd.classList.contains("filter-dd")) continue;
      if (dim === "type" && s.hasAttribute("data-type-nav")) continue; // a type page only has its own type loaded, so the others would all say 0
      const base = facts.filter((f) => Object.keys(DIMS).every((d) => d === dim || test(d, current[d], f)));
      dd.querySelectorAll(".filter-dd__option[data-value]").forEach((opt) => {
        const n = base.filter((f) => test(dim, opt.dataset.value, f)).length;
        let el = opt.querySelector(".filter-dd__count");
        if (!el) { el = document.createElement("span"); el.className = "filter-dd__count"; const check = opt.querySelector(".filter-dd__check"); opt.insertBefore(el, check || null); }
        el.textContent = String(n);
        opt.classList.toggle("is-empty", n === 0);
      });
    }
  };
  const updateAreas = () => {
    if (!raw().length) return;
    const current = currentVals();
    const base = raw().filter((f) => Object.keys(DIMS).every((d) => test(d, current[d], f)));
    const allOpt = [...document.querySelectorAll("button, li, label, a, div, [role=option]")].find((e) => nrm(e.dataset.areaLabel || e.textContent) === "all neighbourhoods" && e.children.length <= 3 && e.parentElement && e.parentElement.children.length > 2);
    if (!allOpt) return;
    [...allOpt.parentElement.children].forEach((opt) => {
      let el = opt.querySelector(".filter-dd__count");
      if (!opt.dataset.areaLabel) opt.dataset.areaLabel = (opt.textContent || "").replace(el ? el.textContent : "", "").trim();
      const key = nrm(opt.dataset.areaLabel);
      if (!key) return;
      const n = key === "all neighbourhoods" ? base.length : base.filter((f) => nrm(f[4]) === key).length;
      if (!el) { el = document.createElement("span"); el.className = "filter-dd__count"; opt.appendChild(el); }
      opt.classList.add("area-count-opt");
      el.textContent = String(n);
      opt.classList.toggle("is-empty", n === 0);
    });
  };
  /* area-pill-v1 */
  const markArea = () => {
    const lab = [...document.querySelectorAll("span, div, label, strong, small, p, b")].find((e) => !e.children.length && e.textContent.trim() === "Area" && e.nextElementSibling);
    if (!lab) return;
    const val = lab.nextElementSibling;
    const txt = (val.textContent || "").trim().toLowerCase();
    const on = pickedAreas().length > 0 || (txt && !/^all\s*neigh/.test(txt));
    /* area-pill-v2 */
    const props = ["background-color", "color", "border-radius", "padding", "margin", "position", "top", "font-weight", "font-size", "line-height", "display"];
    if (on) {
      const ref = [...document.querySelectorAll(".filter-dd__value")].find((e) => { const bg = getComputedStyle(e).backgroundColor; return bg && bg !== "transparent" && !/rgba\(0, 0, 0, 0\)/.test(bg); });
      if (ref) { const cs = getComputedStyle(ref); props.forEach((k) => val.style.setProperty(k, cs.getPropertyValue(k), "important")); val.style.setProperty("width", "auto", "important"); val.style.setProperty("max-width", "100%", "important"); val.classList.remove("area-pill-on"); val.dataset.pillCopied = "1"; }
      else {
        /* area-pill-accent-v1 */
        val.classList.add("area-pill-on");
        const btn = [...document.querySelectorAll("button, a")].find((b) => b.textContent.trim() === "List");
        const m = btn && getComputedStyle(btn).backgroundColor.match(/\d+(\.\d+)?/g);
        if (m && m.length >= 3) { const [r, g, b] = m.map(Number); val.style.setProperty("background", `rgba(${r}, ${g}, ${b}, 0.12)`, "important"); val.style.setProperty("color", `rgb(${r}, ${g}, ${b})`, "important"); }
      }
    } else {
      val.classList.remove("area-pill-on");
      props.concat(["width", "max-width", "background"]).forEach((k) => val.style.removeProperty(k)); delete val.dataset.pillCopied;
    }
  };
  if (!document.getElementById("area-pill-css")) { const st = document.createElement("style"); st.id = "area-pill-css"; st.textContent = ".area-pill-on{display:inline-block !important;width:auto !important;background:#e3efed !important;color:#2b6664 !important;font-weight:700 !important;border-radius:999px !important;padding:2px 8px !important;margin:-2px 0 -2px -8px !important;position:relative !important;top:4px !important;}"; document.head.appendChild(st); }
  /* see-above-count-v1 */
  window.__seeAboveLabel = (ceil, label, budget) => {
    const picked = pickedAreas(); const cur = currentVals();
    const n = raw().filter((f) => (!picked.length || picked.includes(nrm(f[4]))) && f[0] > Number(ceil) && ["type", "beds", "baths"].every((d) => test(d, cur[d], f))).length;
    return n > 6 ? `See the 6 closest of ${n} ${label} above ${budget}` : n > 0 ? `See ${n} more ${label} above ${budget}` : `See ${label} above ${budget}`;
  };  /* filter-title-font-v1 */
  const matchTitles = () => {
    const ref = document.querySelector(".filter-dd__option");
    if (!ref) return;
    const cs = getComputedStyle(ref);
    const titles = [...document.querySelectorAll(".filter-dd__label")];
    const areaLab = [...document.querySelectorAll("span, div, label, strong, small, p, b")].find((e) => !e.children.length && e.textContent.trim() === "Area" && e.nextElementSibling);
    if (areaLab) titles.push(areaLab);
    titles.forEach((t) => { t.style.setProperty("font-family", cs.fontFamily, "important"); t.style.setProperty("font-size", cs.fontSize, "important"); t.style.setProperty("font-weight", "700", "important"); t.style.setProperty("letter-spacing", cs.letterSpacing, "important"); }); /* pill-square-v2 */ document.querySelectorAll(".filter-dd__value, .filter-dd__value *, [data-pill-copied], .area-pill-on").forEach((v) => v.style.setProperty("border-radius", "6px", "important"));
  };
  /* area-align-v1 */
  const alignArea = () => {
    const pl = document.querySelector(".filter-dd--price .filter-dd__label"), pv = document.querySelector(".filter-dd--price .filter-dd__value");
    const al = [...document.querySelectorAll("span, div, label, strong, small, p, b")].find((e) => !e.children.length && e.textContent.trim() === "Area" && e.nextElementSibling);
    if (!pl || !pv || !al) return;
    const av = al.nextElementSibling;
    al.style.transform = ""; av.style.transform = "";
    const mid = (r) => r.top + r.height / 2;
    const dl = mid(pl.getBoundingClientRect()) - mid(al.getBoundingClientRect());
    const dv = mid(pv.getBoundingClientRect()) - mid(av.getBoundingClientRect());
    if (Math.abs(dl) < 20) al.style.transform = `translateY(${dl.toFixed(1)}px)`;
    if (Math.abs(dv) < 20) av.style.transform = `translateY(${dv.toFixed(1)}px)`;
  };
  const tagMore = () => { /* more-filters-wrap-v3 */ const b = document.querySelector(".type-more-filters-toggle"); const box = b && b.closest(".intent-controls"); if (!b || !box) return; ["grid-column", "justify-self", "margin-left", "flex", "width"].forEach((k) => b.style.removeProperty(k)); const over = b.getBoundingClientRect().right > box.getBoundingClientRect().right + 1; if (over) { b.style.setProperty("grid-column", "1 / -1", "important"); b.style.setProperty("justify-self", "end", "important"); b.style.setProperty("width", "auto", "important"); } };
  /* hero-counts-v1 */
  const heroTest = (dim, v, f) => {
    if (!v) return true;
    if (dim === "type") { if (v === "house") return f[3] === "house" && !f[5]; if (v === "land") return !!f[5]; if (v === "townhouse") return f[3] === "townhouse" || f[3] === "townhome"; return f[3] === v; }
    if (dim === "maxPrice") { const b = heroBands()[v]; return !b || (f[0] >= b[0] * 1000 && f[0] <= b[1] * 1000); } /* hero-band-edge */
    if (dim === "beds") return f[1] >= +v;
    if (dim === "baths") return f[2] >= +v;
    return true;
  };
  const heroUpdate = () => {
    const form = document.getElementById("home-hero-search"); const all = window.__heroFacts;
    if (!form || !Array.isArray(all) || !all.length) return;
    const slug = (v) => String(v || "").trim().toLowerCase().replace(/[\s-]+/g, "-"); const pickedS = [...form.querySelectorAll('input[name="area"]:checked')].map((i) => slug(i.value)); /* hero-area-polygons */
    const known = window.__heroSlugs || []; const areaHit = (f, raw) => { const s = slug(raw); if (String(f[4]).startsWith("|") && known.includes(s)) return String(f[4]).includes("|" + s + "|"); return String(f[6] || f[4] || "").includes(String(raw || "").trim().toLowerCase()); }; /* hero-area-counts-v1 */
    const pickedRaw = [...form.querySelectorAll('input[name="area"]:checked')].map((i) => i.value);
    const facts = pickedRaw.length ? all.filter((f) => pickedRaw.some((v) => areaHit(f, v))) : all;
    const dims = ["type", "maxPrice", "beds", "baths"]; const cur = {};
    dims.forEach((d) => { const s = form.querySelector(`select[name="${d}"]`); cur[d] = s ? s.value : ""; });
    const baseA = all.filter((f) => dims.every((k) => heroTest(k, cur[k], f)));
    form.querySelectorAll('input[name="area"]').forEach((inp) => { const lab = inp.closest("label"); const cnt = lab && lab.querySelector(".area-multiselect__count"); if (!cnt) return; const n = baseA.filter((f) => areaHit(f, inp.value)).length; cnt.textContent = String(n); lab.classList.toggle("is-empty", n === 0); });
    const allBtn = form.querySelector("[data-area-clear]"); if (allBtn) { let ac = allBtn.querySelector(".area-multiselect__count"); if (!ac) { ac = document.createElement("span"); ac.className = "area-multiselect__count"; allBtn.insertBefore(ac, allBtn.querySelector(".area-multiselect__check")); } ac.textContent = String(baseA.length); }
    dims.forEach((d) => {
      const s = form.querySelector(`select[name="${d}"]`); const dd = s && s.parentElement.querySelector(".hero-single-dropdown"); if (!dd) return;
      const base = facts.filter((f) => dims.every((k) => k === d || heroTest(k, cur[k], f)));
      dd.querySelectorAll(".hero-single-dropdown__option").forEach((opt) => {
        const n = base.filter((f) => heroTest(d, opt.dataset.value || "", f)).length;
        let el = opt.querySelector(".hero-dd-count");
        if (!el) { el = document.createElement("span"); el.className = "hero-dd-count"; opt.insertBefore(el, opt.querySelector(".hero-single-dropdown__check")); }
        el.textContent = String(n); opt.classList.toggle("is-empty", n === 0); /* hero-old-counts-off */ [...opt.children].forEach((ch) => { if (ch !== el && !ch.classList.contains("hero-single-dropdown__check") && /^\s*[\d,]+\s*$/.test(ch.textContent || "")) ch.style.display = "none"; });
      });
    });
  };
  if (!document.getElementById("hero-count-css")) { const st = document.createElement("style"); st.id = "hero-count-css"; st.textContent = ".hero-single-dropdown__option{display:flex !important;align-items:center !important;}.hero-single-dropdown__option > span:first-child{flex:1 1 auto;text-align:left;}.hero-dd-count{margin-left:auto;min-width:3ch;padding:0 12px 0 14px;text-align:right;color:#8a9199;font-size:.82em;font-weight:600;font-variant-numeric:tabular-nums;}.hero-single-dropdown__check{flex:0 0 16px;width:16px;text-align:right;}.hero-single-dropdown__option.is-empty,.area-multiselect__option.is-empty{opacity:.45;}"; document.head.appendChild(st); }
  /* hero-price-bands-v1 */
  const heroBands = () => {
    const s = document.querySelector('#home-hero-search select[name="maxPrice"]'); const map = {};
    if (!s) return map;
    const nums = [...s.options].map((o) => o.value).filter((v) => /^\d+$/.test(v)).map(Number);
    [...s.options].forEach((o) => { const v = o.value; if (/^\d+$/.test(v)) { const k = nums.indexOf(+v); map[v] = [k > 0 ? nums[k - 1] : 0, +v]; } else if (/^over-(\d+)$/.test(v)) { map[v] = [+v.replace("over-", ""), Infinity]; } });
    return map;
  };
  const fmtK = (k) => (k >= 1000 ? (k / 1000).toFixed(2).replace(/\.?0+$/, "") + "M" : k + "k");
  const relabelHeroPrice = () => {
    const s = document.querySelector('#home-hero-search select[name="maxPrice"]'); if (!s) return;
    const map = heroBands(); const dd = s.parentElement.querySelector(".hero-single-dropdown");
    [...s.options].forEach((o) => {
      const b = map[o.value]; if (!b) return;
      const label = b[1] === Infinity ? `${fmtK(b[0])}+` : b[0] ? `${fmtK(b[0])}\u2013${fmtK(b[1])}` : `Under ${fmtK(b[1])}`;
      o.textContent = label;
      const co = dd && dd.querySelector(`.hero-single-dropdown__option[data-value="${o.value}"] > span:first-child`); if (co) co.textContent = label;
      if (o.selected && dd) { const sum = dd.querySelector(".hero-single-dropdown__summary"); if (sum) sum.textContent = label; }
    });
  };
  const setHeroMin = (v) => { const f = document.getElementById("home-hero-search"); const mi = f && f.querySelector('input[name="minPrice"]'); const b = heroBands()[v]; if (mi && b && b[1] !== Infinity) mi.value = b[0] ? String(b[0]) : ""; if (mi && !v) mi.value = ""; };
  document.addEventListener("click", (e) => { const opt = e.target.closest && e.target.closest(".hero-single-dropdown__option"); if (!opt) return; const s = opt.closest(".hero-single-dropdown") && opt.closest(".hero-single-dropdown").parentElement.querySelector('select[name="maxPrice"]'); if (s) setHeroMin(opt.dataset.value || ""); }, true);
  document.addEventListener("change", (e) => { if (e.target && e.target.name === "maxPrice") setHeroMin(e.target.value); }, true);
  /* hero-band-fetch-v1: make the homepage list honour the band's minimum */
  if (!window.__bandFetch) { window.__bandFetch = true; const of = window.fetch.bind(window);
    window.fetch = function (input, init) {
      try {
        const u = typeof input === "string" ? input : input && input.url;
        const s = document.querySelector('#home-hero-search select[name="maxPrice"]');
        if (u && s && u.includes("/api/home-listings")) {
          const url = new URL(u, location.origin); const mx = url.searchParams.get("maxPrice"); const b = heroBands()[s.value];
          if (mx && !url.searchParams.get("minPrice") && b && b[0] > 0 && b[1] !== Infinity) {
            url.searchParams.set("minPrice", String(Number(mx) > 10000 ? b[0] * 1000 : b[0]));
            input = typeof input === "string" ? url.pathname + url.search : new Request(url.toString(), input);
            const page = new URL(location.href); if (!page.searchParams.get("minPrice")) { page.searchParams.set("minPrice", String(b[0])); history.replaceState(history.state, "", page.pathname + page.search + page.hash); }
          }
        }
      } catch (e) {}
      return of(input, init);
    };
  }
  /* together-place-v1 */
  const placeTogether = () => {
    const t = document.getElementById("together"); const b = document.getElementById("together-btn");
    const qa = b && b.closest(".panel__quick-actions"); if (!t || !qa) return;
    if (qa.nextElementSibling !== t) qa.after(t);
    const w = document.getElementById("sheet-cta")?.getBoundingClientRect().width || qa.getBoundingClientRect().width; /* listing-sheet-cta-v1 */
    if (w > 0) { t.style.setProperty("width", w + "px", "important"); t.style.setProperty("max-width", "100%", "important"); }
    /* one-gap-v1: same gap as arrange() in IntentModalController, or the tabs below bounce on every click */ t.style.setProperty("margin", document.getElementById("together-card")?.hidden ? "0" : "14px auto 0", "important"); t.style.setProperty("display", "block", "important");
    const c = document.getElementById("together-card"); if (c) { c.style.setProperty("width", "100%", "important"); c.style.setProperty("box-sizing", "border-box", "important"); c.style.setProperty("margin", "0", "important"); }
    /* watch-place-v1 */
    const host = qa.parentElement; const head = [...host.querySelectorAll("*")].find((e) => !e.children.length && /^watch this home\??$/i.test(e.textContent.trim()));
    if (head) {
      let wrap = head; while (wrap.parentElement && wrap.parentElement !== host) wrap = wrap.parentElement;
      if (wrap.parentElement === host && wrap !== qa && !wrap.contains(qa)) {
        /* together-order-v1 */ if (t.nextElementSibling !== wrap) t.after(wrap);
        if (w > 0) { wrap.style.setProperty("width", w + "px", "important"); wrap.style.setProperty("max-width", "100%", "important"); }
        wrap.style.setProperty("margin", document.getElementById("watch-home-card")?.hidden ? "0" : "14px auto 0", "important"); wrap.style.setProperty("box-sizing", "border-box", "important");
        [...wrap.children].forEach((ch) => { ch.style.setProperty("max-width", "100%", "important"); });
        const card = wrap.querySelector("form, div"); if (card && wrap.children.length === 1) { card.style.setProperty("width", "100%", "important"); card.style.setProperty("box-sizing", "border-box", "important"); card.style.setProperty("margin", "0", "important"); }
      }
    }
  };
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest(".panel__quick-actions")) { placeTogether(); setTimeout(placeTogether, 30); setTimeout(placeTogether, 150); } }, true);
  const run = () => { update(); updateAreas(); markArea(); matchTitles(); tagMore(); relabelHeroPrice(); heroUpdate(); placeTogether(); requestAnimationFrame(alignArea); };
  window.addEventListener("resize", () => requestAnimationFrame(() => { tagMore(); alignArea(); }));
  const soon = () => { setTimeout(run, 80); setTimeout(run, 400); };
  document.addEventListener("change", soon);
  document.addEventListener("click", soon);
  window.addEventListener("load", () => { run(); setTimeout(run, 800); });
})();
