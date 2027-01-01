/* home-finder-v1: the "Find my home" pop-up, for any site. Questions, neighbourhoods (or parks) and homes come from /api/finder.
   Loaded on first use by components/HomeFinder.astro. Answers stay in the browser unless someone asks for email alerts. */
(function () {
  if (window.openHomeFinder) return;
  var d = document.getElementById("home-finder"); if (!d) return;
  var cityKey = d.dataset.city, homeUrl = d.dataset.home, siteQs = new URLSearchParams(location.search).get("siteDomain");
  var $ = function (s) { return d.querySelector(s); }, form = $(".pf-form"), qBox = $(".pf-qs"), go = $(".pf-form > .pf-go"), res = $(".pf-results"), list = $(".pf-list"), h = $("#pf-count"), all = $(".pf-all"), mapBox = $(".pf-map"), full = $(".pf-full"), note = $(".pf-note");
  var C = null, dds = [], last = null, map = null, pins = null, limit = 24, view = null, tags = {}, draws = 0, waiting = [];
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-CA"); }
  function many(n, one, more) { return n.toLocaleString("en-CA") + " " + (n === 1 ? one : more || one + "s"); }
  function field(k) { return form.elements[k]; }
  function answers(over) { var f = new FormData(form), a = { must: f.getAll("must") }; C.questions.forEach(function (q) { if (q.k !== "must") a[q.k] = q.multi ? f.getAll(q.k).filter(Boolean).join() : f.get(q.k) || ""; }); if (a.type === "land") a.beds = ""; for (var k in over || {}) a[k] = over[k]; return a; }

  // ---- which homes fit. A home is [group, price, photo, MLS number, address, beds, baths, brokerage, type, flags, lat, lng]
  function groupFits(g, a) {
    if (a.age && g.age !== a.age) return false;
    if (a.pet && (g.pet === "none" || (a.pet !== "cat" && g.noDogs))) return false;
    return !a.where || a.where.split(",").indexOf(g.ar) > -1;
  }
  var WATER = { d: "ocean", e: "lake" }; // oceanfront and lakefront together mean either one
  function homeFits(x, a) { return (!+a.budget || x[1] <= +a.budget) && (!a.type || x[8] === a.type) && (!+a.beds || x[5] >= +a.beds) && a.must.every(function (m) { return x[9].indexOf(m) > -1 || (WATER[m] && a.must.some(function (o) { return WATER[o] && x[9].indexOf(o) > -1; })); }); }
  function find(over) {
    var a = answers(over), by = C.groups.map(function (g) { return groupFits(g, a) ? { g: g, homes: [] } : null; });
    C.homes.forEach(function (x) { if (by[x[0]] && homeFits(x, a)) by[x[0]].homes.push(x); });
    var fit = by.filter(Boolean); fit.forEach(function (x) { x.homes.sort(function (p, q) { return p[1] - q[1]; }); });
    fit.sort(function (p, q) { return q.homes.length - p.homes.length || p.g.n.localeCompare(q.g.n); });
    return { a: a, now: fit.filter(function (x) { return x.homes.length; }), none: C.kind === "parks" ? fit.filter(function (x) { return !x.homes.length; }) : [], all: fit.length };
  }
  function homesIn(f) { return f.now.reduce(function (t, x) { return t + x.homes.length; }, 0); }
  // kind-labels-v1: counts are named after the type picked ("87 condos"), or "homes" for any type
  function kind(f) { return KIND[(f ? f.a : answers()).type] || "home"; }
  function ON() { return C.one === "island" ? " on " : " in "; }
  function sum(f) { var n = homesIn(f); return n ? many(n, kind(f)) + ON() + many(f.now.length, C.one, C.many) : ""; }
  function label() { var f = find(); go.textContent = sum(f) ? "Show " + sum(f) : C.kind === "parks" ? (f.all ? "No homes for sale now. See " + many(f.all, C.one, C.many) : "No parks fit") : "Nothing fits today. Get an email instead"; loosen(f); }

  // finder-loosen-v1: when nothing fits, show which single answer is in the way and how many homes come back without it
  // finder-next-town-v1: the closest towns with homes that fit every answer (except part of town, which is about this one)
  var around = null, aroundWait = null, asked = 0;
  function nextTowns(a) {
    var my = ++asked;
    if (!around) {
      aroundWait = aroundWait || fetch("/api/finder?near=1&city=" + encodeURIComponent(cityKey) + (siteQs ? "&siteDomain=" + encodeURIComponent(siteQs) : "")).then(function (r) { return r.json(); }).then(function (o) { around = o.ok ? o : { towns: [], homes: [] }; }).catch(function () { aroundWait = null; });
      aroundWait.then(function () { if (around && my === asked && !homesIn(find())) nextTowns(find().a); }); return;
    }
    var old = near.querySelector(".pf-next"); if (old) old.remove();
    var n = around.towns.map(function () { return 0; });
    around.homes.forEach(function (h) { if (homeFits([0, h[1], "", "", "", h[2], 0, "", h[3], h[4]], a)) n[h[0]]++; });
    var list = around.towns.map(function (t, i) { return { t: t, n: n[i] }; }).filter(function (x) { return x.n; }).slice(0, 3); if (!list.length) return;
    var box = el("div", "pf-next"); box.append(el("b", "", "Close by, with everything you picked:"));
    list.forEach(function (x) {
      var u = new URL("/" + x.t.s + "/", location.origin), l = el("a"); u.searchParams.set("finder", "1"); if (siteQs) u.searchParams.set("siteDomain", siteQs);
      ["type", "beds", "budget"].forEach(function (k) { if (a[k]) u.searchParams.set("f_" + k, a[k]); }); if (a.must.length) u.searchParams.set("f_must", a.must.join(""));
      l.href = u.href; l.append(el("span", "", x.t.n), el("small", "", many(x.n, KIND[a.type] || "home"))); box.append(l);
    });
    near.append(box); near.hidden = false;
  }
  var near = null;
  function anyOf(k) { d.querySelector('[name="' + k + '"]').checked = true; } // the first choice is always "Any"
  function placeNear() { if (near) form.hidden ? d.querySelector(".pf-results .pf-alert").before(near) : go.before(near); } // the same suggestions sit under "Nothing fits today" too
  function loosen(f) {
    if (!near) { near = el("div", "pf-near"); near.setAttribute("role", "status"); go.before(near); }
    near.textContent = ""; near.hidden = true; asked++; if (C.kind === "parks" || homesIn(f)) return;
    var a = f.a, tries = [];
    if (+a.beds) tries.push(["Any number of bedrooms", { beds: "" }, function () { anyOf("beds"); }]);
    if (+a.budget) tries.push(["Any price", { budget: "" }, function () { field("budget").value = ""; }]);
    if (a.where) tries.push(["Any " + C.one, { where: "" }, function () { [].forEach.call(field("where").options, function (o) { o.selected = false; }); }]);
    var water = a.must.filter(function (m) { return WATER[m]; }); // oceanfront and lakefront mean either one, so they come off together
    a.must.filter(function (m) { return !WATER[m]; }).map(function (m) { return [m]; }).concat(water.length ? [water] : []).forEach(function (ms) {
      var boxes = ms.map(function (m) { return d.querySelector('[name="must"][value="' + m + '"]'); });
      tries.push(["Without " + boxes.map(function (b) { return b.parentElement.textContent.trim().toLowerCase(); }).join(" or "), { must: a.must.filter(function (m) { return ms.indexOf(m) < 0; }) }, function () { boxes.forEach(function (b) { b.checked = false; }); }]);
    });
    if (a.type) tries.push(["Any kind of home", { type: "" }, function () { anyOf("type"); budgets(); }]);
    tries = tries.map(function (t) { var g = find(t[1]); return { text: t[0], n: homesIn(g), kind: kind(g), go: t[2] }; }).filter(function (t) { return t.n; }).slice(0, 4);
    nextTowns(a);
    if (!tries.length) return;
    near.append(el("b", "", "Change one answer and these come up:"));
    tries.forEach(function (t) { var b = el("button", ""); b.type = "button"; b.append(el("span", "", t.text), el("small", "", many(t.n, t.kind))); b.addEventListener("click", function () { var shown = form.hidden; t.go(); refresh(); if (shown) form.requestSubmit(); else go.focus(); }); near.append(b); });
    var nx = near.querySelector(".pf-next"); if (nx) near.append(nx); // town suggestions always come last
    near.hidden = false;
  }

  // ---- budget steps come from today's asking prices for the kind of home picked: each opens up roughly another sixth of them
  function steps(type) {
    var p = C.homes.filter(function (x) { return !type || x[8] === type; }).map(function (x) { return x[1]; }).sort(function (a, b) { return a - b; }); if (!p.length) return [];
    var up = function (n) { var s = n <= 3e5 ? 25e3 : n <= 1e6 ? 5e4 : 25e4; return Math.ceil(n / s) * s; }, out = [];
    [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 0.95, 1].forEach(function (q) { var v = up(p[Math.ceil(q * p.length) - 1]); if (out.indexOf(v) < 0 && !(q === 1 && out.length && v > out[out.length - 1] * 1.5)) out.push(v); }); return out; // one very dear home would only add a step that means "any price"
  }
  function budgets() {
    var s = field("budget"); if (!s) return; var keep = s.value, v = steps(field("type") ? answers().type : "").map(String); if (keep && v.indexOf(keep) < 0) v.push(keep);
    v.sort(function (a, b) { return a - b; }); while (s.options.length > 1) s.remove(1); v.forEach(function (n) { s.add(new Option("Up to " + money(n), n)); }); s.value = keep;
  }

  // ---- questions
  function build() {
    var two = null;
    C.questions.forEach(function (q) {
      if (q.ui === "select") {
        if (!two) { two = el("div", "pf-two"); qBox.append(two); }
        var box = el("div", "pf-sel"), lab = el("span", "", q.label), s = el("select"); s.multiple = !!q.multi; lab.id = "pf-l-" + q.k; s.name = q.k; s.setAttribute("aria-labelledby", lab.id);
        q.opts.forEach(function (o) { s.add(new Option(o[1], o[0])); }); box.append(lab, s); two.append(box); return;
      }
      var fs = el("fieldset"), w = el("div", "pf-opts"); fs.dataset.q = q.k; fs.append(el("legend", "", q.label), w);
      q.opts.forEach(function (o, i) { var l = el("label"), n = el("input"); n.type = q.ui === "checks" ? "checkbox" : "radio"; n.name = q.k; n.value = o[0]; n.checked = q.ui !== "checks" && !i; l.append(n, el("span", "", o[1])); w.append(l); });
      qBox.append(fs);
    });
    budgets(); [].forEach.call(d.querySelectorAll(".pf-qs .pf-sel"), function (b, n) { dds.push(dropdown(b, n)); });
    note.textContent = C.note; note.hidden = !C.note; mapBox.setAttribute("aria-label", "Map of the " + C.many + " that fit");
  }
  // styled dropdowns with counts; the real <select> stays underneath and holds the answer
  function dropdown(box, n) {
    var sel = box.querySelector("select"), name = box.querySelector("span").id, btn = el("button", "pf-dd"), menu = el("ul", "pf-menu"), at = 0, opts = [], multi = sel.multiple; btn.type = "button"; btn.id = "pf-dd-" + n;
    btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-labelledby", name + " " + btn.id);
    menu.id = "pf-menu-" + n; menu.setAttribute("role", "listbox"); if (multi) { menu.setAttribute("aria-multiselectable", "true"); menu.classList.add("is-multi"); } menu.setAttribute("aria-labelledby", name); menu.tabIndex = -1; menu.hidden = true; btn.setAttribute("aria-controls", menu.id); sel.hidden = true; box.append(btn, menu);
    function draw() {
      if (sel.name === "where") { // most homes first for the answers so far, empty areas last
        var rows = [].slice.call(sel.options, 1).map(function (o) { return { o: o, n: homesIn(find({ where: o.value })) }; });
        rows.sort(function (p, q) { return q.n - p.n || p.o.textContent.localeCompare(q.o.textContent); }); rows.forEach(function (r) { sel.add(r.o); });
      }
      menu.textContent = ""; opts = [].map.call(sel.options, function (o, i) {
        var li = el("li"), over = {}; over[sel.name] = o.value; var c = homesIn(find(over)); li.id = menu.id + "-" + i; li.setAttribute("role", "option"); li.append(el("span", "", o.textContent), el("small", "", many(c, kind())));
        li.classList.toggle("is-none", !c);  li.addEventListener("click", function () { pick(i); }); li.addEventListener("pointermove", function () { mark(i); }); menu.append(li); return li;
      });
      if (multi) { var end = el("li", "pf-done"), ok = el("button", "", "Done"); end.setAttribute("role", "none"); ok.type = "button"; ok.tabIndex = -1; ok.addEventListener("click", function () { close(true); }); end.append(ok); menu.append(end); }
      ticks();
    }
    // several areas can be picked: the menu stays open, and the first option ("Anywhere") clears them
    function chosen() { return [].filter.call(sel.options, function (o) { return o.selected && o.value; }); }
    function ticks() { opts.forEach(function (li, i) { li.setAttribute("aria-selected", String(multi ? (i ? sel.options[i].selected : !chosen().length) : i === sel.selectedIndex)); }); }
    function sync() { var c = multi ? chosen() : []; btn.textContent = multi ? (c.length > 2 ? c.length + " areas picked" : c.map(function (o) { return o.textContent; }).join(", ") || sel.options[0].textContent) : sel.options[sel.selectedIndex].textContent; }
    function mark(i) { at = i; opts.forEach(function (o, j) { o.classList.toggle("is-at", j === i); }); menu.setAttribute("aria-activedescendant", opts[i].id); opts[i].scrollIntoView({ block: "nearest" }); }
    function close(back) { if (menu.hidden) return; menu.hidden = true; btn.setAttribute("aria-expanded", "false"); if (back) btn.focus(); }
    function show() {
      closeAll(); draw(); menu.hidden = false; btn.setAttribute("aria-expanded", "true");
      var b = btn.getBoundingClientRect(); var wide = Math.min(innerWidth - 24, Math.max(b.width, multi ? 330 : 300)); menu.style.left = Math.max(12, multi ? b.right - wide : Math.min(b.left, innerWidth - wide - 12)) + "px"; menu.style.width = wide + "px";
      var below = innerHeight - b.bottom - 14, above = b.top - 14, need = menu.scrollHeight + 2, up = need > below && above > below;
      menu.style.maxHeight = Math.min(need, up ? above : below) + "px"; menu.style.top = up ? "auto" : b.bottom + 6 + "px"; menu.style.bottom = up ? innerHeight - b.top + 6 + "px" : "auto";
      menu.focus({ preventScroll: true }); mark(Math.max(0, sel.selectedIndex));
    }
    function pick(i) {
      if (multi) { if (i) { sel.options[i].selected = !sel.options[i].selected; sel.options[0].selected = false; } else sel.selectedIndex = -1; ticks(); sel.dispatchEvent(new Event("change", { bubbles: true })); return; }
      sel.selectedIndex = i; close(true); sel.dispatchEvent(new Event("change", { bubbles: true })); }
    btn.addEventListener("click", function () { menu.hidden ? show() : close(); });
    btn.addEventListener("keydown", function (e) { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); } });
    menu.addEventListener("keydown", function (e) {
      var k = e.key, end = opts.length - 1; if (k === "Tab") return close(true);
      if (["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "Escape"].indexOf(k) < 0) return; e.preventDefault(); e.stopPropagation();
      if (k === "Escape") close(true); else if (k === "Enter" || k === " ") pick(at); else mark(k === "Home" ? 0 : k === "End" ? end : Math.max(0, Math.min(end, at + (k === "ArrowDown" ? 1 : -1))));
    });
    return { sync: sync, close: close, box: box, isOpen: function () { return !menu.hidden; } };
  }
  function closeAll() { dds.forEach(function (x) { x.close(); }); }
  // finder-clear-v1: old answers would quietly rule homes out, so the button always opens a blank form
  // and the last search is one tap away. It stays in this browser.
  var wipe = $(".pf-clear"), again = $(".pf-last"), saved = "find-my-home:" + cityKey, lastSearch = null;
  try { lastSearch = JSON.parse(localStorage.getItem(saved) || "null"); } catch (err) {}
  function picked() { var a = answers(), o = {}, n = 0; C.questions.forEach(function (q) { var v = q.k === "must" ? a.must.join("") : a[q.k]; if (v) { o[q.k] = v; n++; } }); return n ? o : null; }
  function remember() { var o = C && picked(); if (!o) return; lastSearch = o; try { localStorage.setItem(saved, JSON.stringify(o)); } catch (err) {} }
  function fillIn(get) { // answers by question; anything no longer on the list is skipped
    var n = 0;
    C.questions.forEach(function (q) {
      var v = get(q.k), f = field(q.k); if (!v || !f) return;
      if (q.k === "must") { d.querySelectorAll('[name="must"]').forEach(function (x) { x.checked = v.indexOf(x.value) > -1; if (x.checked) n++; }); return; }
      if (q.multi) { var want = v.split(","); [].forEach.call(f.options, function (o) { o.selected = !!o.value && want.indexOf(o.value) > -1; if (o.selected) n++; }); return; }
      var has = function () { return [].some.call(f.options || f, function (o) { return o.value === v; }); };
      if (q.k === "budget" && +v > 0 && !has()) f.add(new Option("Up to " + money(+v), v));
      if (has()) { f.value = v; n++; }
    });
    budgets(); refresh(); return n;
  }
  function lastLine() {
    var o = lastSearch, words = []; if (!o) return "";
    C.questions.forEach(function (q) {
      var v = o[q.k]; if (!v) return;
      if (q.k === "budget") words.push("up to " + money(+v));
      else if (q.k === "must") q.opts.forEach(function (x) { if (v.indexOf(x[0]) > -1) words.push(x[1].toLowerCase()); });
      else if (q.multi) { var areas = places(v); if (areas) words.push(areas); }
      else { var t = optText(q.k, v); if (t) words.push(q.k === "beds" ? t + " beds" : q.k === "age" ? (v === "yes" ? "55+ park" : "not 55+") : q.k === "pet" ? { cat: "cat", dog: "dog", both: "cat and dog" }[v] : t); }
    });
    return words.join(", ");
  }
  again.addEventListener("click", function () { var o = lastSearch; closeAll(); if (o) fillIn(function (k) { return o[k]; }); go.focus(); });
  d.addEventListener("close", remember);
  function clear() {
    remember();
    var seen = {}; qBox.querySelectorAll("input").forEach(function (n) { n.checked = n.type === "radio" && !seen[n.name]; seen[n.name] = 1; });
    qBox.querySelectorAll("select").forEach(function (s) { if (s.multiple) s.selectedIndex = -1; else s.value = ""; }); budgets(); refresh();
    var line = lastLine(); again.hidden = !line; again.lastElementChild.textContent = line; // stays put while answers are picked, so nothing moves under the cursor
  }
  wipe.addEventListener("click", function () { closeAll(); clear(); var n = qBox.querySelector("input"); if (n) n.focus(); });
  // only must-haves that suit the type picked, in the order that matters for it; one that no longer applies is switched off
  function fitMusts() {
    var fs = d.querySelector('[data-q="must"]'), q = C.questions.find(function (x) { return x.k === "must"; }); if (!fs || !q.by) return;
    var ok = q.by[field("type") ? new FormData(form).get("type") || "" : ""] || "", w = fs.querySelector(".pf-opts");
    fs.querySelectorAll("input").forEach(function (n) { var on = ok.indexOf(n.value) > -1; n.parentElement.hidden = !on; if (!on) n.checked = false; });
    if (fs.dataset.ok !== ok) ok.split("").forEach(function (k) { var n = w.querySelector('[value="' + k + '"]'); if (n) w.append(n.parentElement); }); fs.dataset.ok = ok; fs.hidden = !ok;
  }
  function refresh() { fitMusts(); wipe.hidden = !picked(); var land = field("type") && answers().type === "land", beds = d.querySelector('[data-q="beds"]'); if (beds) beds.hidden = !!land; label(); dds.forEach(function (x) { x.sync(); }); }
  form.addEventListener("change", function (e) { if (e.target.name === "type") budgets(); refresh(); });
  d.addEventListener("pointerdown", function (e) { dds.forEach(function (x) { if (!x.box.contains(e.target)) x.close(); }); });
  d.addEventListener("cancel", function (e) { if (dds.some(function (x) { return x.isOpen(); })) { e.preventDefault(); closeAll(); } });
  d.addEventListener("scroll", closeAll); addEventListener("resize", closeAll);

  // ---- results
  function photo(src, w, hgt) { var pic = el("span", "pf-pic"); if (src) { var im = el("img"); im.alt = ""; im.loading = "lazy"; im.decoding = "async"; im.onerror = function () { im.remove(); }; im.src = window.__optImg ? window.__optImg(src, w, hgt, 68) : src; pic.append(im); } return pic; }
  var KIND = { house: "house", condo: "condo", townhouse: "townhome", mobile: "mobile home", land: "lot" };
  function mix(homes) { var c = {}; homes.forEach(function (x) { c[x[8]] = (c[x[8]] || 0) + 1; }); return Object.keys(c).filter(function (k) { return KIND[k]; }).sort(function (a, b) { return c[b] - c[a]; }).slice(0, 3).map(function (k) { return many(c[k], KIND[k]); }).join(", "); }
  function row(x) {
    var a = el(C.rowLinks ? "a" : "button", "pf-park"), t = el("span", "pf-txt"); if (C.rowLinks) a.href = x.g.href + "#homes-for-sale"; else { a.type = "button"; a.addEventListener("click", function () { showHomes([x]); all.scrollIntoView({ block: "nearest" }); }); }
    t.append(el("strong", "", x.g.n), el("b", "", many(x.homes.length, kind(last)) + (x.homes.length === 1 ? " at " : " from ") + money(x.homes[0][1])), el("small", "", x.g.sub || (last.a.type ? "" : mix(x.homes))));
    a.append(photo(x.g.ph || (x.homes.find(function (o) { return o[2]; }) || [])[2], 320, 240), t); return a;
  }
  function showGroups() {
    var f = last, n = homesIn(f); view = null; drawMap(f); list.textContent = ""; all.hidden = !n; all.classList.remove("is-back"); all.textContent = n === 1 ? "Show the " + kind(f) : "Show all " + many(n, kind(f));
    if (C.kind === "parks" ? !f.all : !n) list.append(el("p", "pf-empty", C.empty));
    f.now.forEach(function (x) { list.append(row(x)); });
    if (f.none.length) {
      var w = el("div", "pf-names"); f.none.forEach(function (x) { var a = el("a", "", x.g.n); a.href = x.g.href; w.append(a); });
      list.append(el("h3", "", (f.now.length ? many(f.none.length, "more " + C.one, "more " + C.many) + (f.none.length === 1 ? " fits" : " fit") + ", with nothing " : "These " + C.many + " fit, with nothing ") + (+f.a.budget ? "in your budget today" : "for sale today")), w);
    }
  }
  function showHomes(xs) {
    var homes = []; xs.forEach(function (x) { x.homes.forEach(function (o) { homes.push([x.g, o]); }); }); homes.sort(function (a, b) { return a[1][1] - b[1][1]; });
    view = homes.map(function (k) { return k[1][3]; }); limit = 24; list.textContent = ""; all.hidden = false; all.classList.add("is-back"); all.textContent = "\u2190 Back to the " + C.many;
    list.append(el("h3", "", xs.length === last.now.length ? (homes.length === 1 ? "1 " + kind(last) : "All " + many(homes.length, kind(last)) + ", lowest price first") : many(homes.length, kind(last)) + ON() + xs.map(function (x) { return x.g.n; }).join(" and ")));
    if (!C.rowLinks && xs.length === 1 && xs[0].g.href) { var about = el("a", "pf-about", "About " + xs[0].g.n + " \u2192"); about.href = xs[0].g.href; list.append(about); }
    var g = el("div", "pf-homes"), more = el("button", "pf-more"); more.type = "button"; list.append(g, more);
    function draw() {
      homes.slice(g.children.length, limit).forEach(function (k) {
        var x = k[1], a = el("a", "pf-home"), t = el("span", "pf-txt"); a.href = homeUrl + "?listing_id=" + encodeURIComponent(x[3]); a.dataset.home = x[3];
        t.append(el("b", "", money(x[1])), el("strong", "", x[4]), el("small", "", [x[5] && x[5] + " bed", x[6] && x[6] + " bath", k[0].n].filter(Boolean).join(" \u00b7 "))); if (x[7]) t.append(el("small", "pf-by", "Courtesy of " + x[7])); a.append(photo(x[2], 480, 360), t); g.append(a);
      });
      var left = homes.length - g.children.length; more.hidden = !left; more.textContent = "Show " + Math.min(24, left) + " more";
    }
    more.addEventListener("click", function () { limit += 24; draw(); }); draw();
    drawHomes(homes, function (id) { // the card for a pin, drawing more of the list if it isn't there yet
      var n = view.indexOf(id); if (n >= limit) { limit = Math.ceil((n + 1) / 24) * 24; draw(); } return g.children[n];
    });
    g.addEventListener("pointerover", function (e) { var a = e.target.closest(".pf-home"); light(a && a.dataset.home); }); g.addEventListener("pointerleave", function () { light(); });
    g.addEventListener("focusin", function (e) { var a = e.target.closest(".pf-home"); light(a && a.dataset.home); });
    if (view.length <= 60) cardsFor(view).catch(function () {}); // get them ready, so a click opens at once
  }
  all.addEventListener("click", function () { if (all.classList.contains("is-back")) showGroups(); else showHomes(last.now); });
  form.addEventListener("submit", function (e) {
    e.preventDefault(); if (!C) return; closeAll(); remember(); var f = last = find();
    h.textContent = C.kind === "parks" && !f.all ? "No parks fit all of that" : sum(f) || (C.kind === "parks" ? "No homes for sale now" : "Nothing fits today");
    showGroups(); alertFor(f); form.hidden = true; res.hidden = false; d.classList.add("is-wide"); d.scrollTop = 0; h.focus(); placeNear(); drawMap(f); // again now that the map has a size
  });

  // ---- map and full screen
  function setFull(on) {
    d.classList.toggle("is-full", on); full.setAttribute("aria-pressed", String(on)); full.textContent = on ? "Exit full screen" : "Full screen";
    if (map && pins && !mapBox.hidden) requestAnimationFrame(function () { map.invalidateSize(); map.fitBounds(pins.getBounds(), { padding: [44, 44], maxZoom: 14, animate: false }); });
  }
  full.addEventListener("click", function () { var on = !d.classList.contains("is-full"); setFull(on); if (on && !all.hidden && !view) showHomes(last.now); d.scrollTop = 0; });
  function withMap(cb) {
    if (!document.getElementById("pf-leaflet")) { var k = el("link"); k.id = "pf-leaflet"; k.rel = "stylesheet"; k.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.append(k); }
    if (window.L && L.map) return cb();
    if (waiting.push(cb) > 1) return; // load it once, however many draws are waiting
    var j = el("script"); j.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; j.onload = function () { waiting.splice(0).forEach(function (f) { f(); }); }; j.onerror = function () { waiting = []; mapBox.hidden = true; }; document.head.append(j);
  }
  // draw(fill): "fill" adds the pins. The newest call wins if the map library is still loading.
  function paint(any, fill) {
    var turn = ++draws; tags = {}; mapBox.hidden = !any; if (!any) return;
    withMap(function () {
      if (turn !== draws || res.hidden) return;
      if (!map) { map = L.map(mapBox, { scrollWheelZoom: false, dragging: !L.Browser.mobile, zoomSnap: 0.25 }); map.attributionControl.setPrefix(false); L.tileLayer(window.__JAWG_TILE_URL__ || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: window.__JAWG_ATTRIBUTION__ || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map); }
      if (pins) pins.remove(); pins = L.featureGroup(); fill();
      pins.addTo(map); map.invalidateSize(); map.fitBounds(pins.getBounds(), { padding: [34, 34], maxZoom: 15, animate: false });
    });
  }
  function short(n) { return n >= 1e6 ? "$" + (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M" : "$" + Math.round(n / 1e3) + "K"; }
  function light(id) { Object.keys(tags).forEach(function (k) { var e = tags[k].getElement(); if (e) e.classList.remove("is-on"); tags[k].setZIndexOffset(0); }); var m = id && tags[id], el2 = m && m.getElement(); if (el2) { el2.classList.add("is-on"); m.setZIndexOffset(1000); } }
  // home-pins-v1: while homes are listed, each one is on the map at its own address. Homes in one building share a pin.
  function drawHomes(homes, cardOf) {
    var spots = {}; homes.forEach(function (k) { var x = k[1], at = x[10] && x[11] ? [x[10], x[11]] : k[0].at; if (!at) return; var s = /^#\S+\s+\d/.test(x[4]) ? x[4].replace(/^#\S+\s+/, "").toLowerCase() : at.map(function (n) { return n.toFixed(4); }).join(); /* units go by their building: the feed gives each a slightly different point */ (spots[s] = spots[s] || { at: at, xs: [] }).xs.push(x); });
    var keys = Object.keys(spots), dots = keys.length > 40; // prices would cover each other
    paint(keys.length, function () {
      keys.forEach(function (k) {
        var xs = spots[k].xs, x = xs[0], one = xs.length === 1, title = one ? money(x[1]) + ", " + x[4] : many(xs.length, kind(last)) + " from " + money(x[1]) + ", " + x[4].replace(/^#\S+\s+/, "");
        var m = L.marker(spots[k].at, { title: title, alt: title, riseOnHover: true, icon: L.divIcon({ className: "pf-tag" + (dots ? " is-dot" : ""), html: "<i>" + (dots ? (one ? "" : xs.length) : one ? short(x[1]) : many(xs.length, kind(last))) + "</i>", iconSize: [0, 0] }) }).bindTooltip(title, { direction: "top", offset: [0, -14] });
        m.on("click", function () {
          var cards = xs.map(function (o) { return cardOf(o[3]); }).filter(Boolean); if (one) return cards[0] && cards[0].click();
          list.querySelectorAll(".pf-home.is-on").forEach(function (c) { c.classList.remove("is-on"); }); cards.forEach(function (c) { c.classList.add("is-on"); }); if (cards[0]) cards[0].scrollIntoView({ block: "center", behavior: "smooth" });
        });
        xs.forEach(function (o) { tags[o[3]] = m; }); pins.addLayer(m);
      });
    });
  }
  function drawMap(f) {
    var spots = {}; f.now.concat(f.none).forEach(function (x) { if (!x.g.at) return; var k = x.g.at.map(function (n) { return n.toFixed(4); }).join(); (spots[k] = spots[k] || []).push(x); }); // places that share a pin are counted together
    var keys = Object.keys(spots);
    paint(keys.length, function () {
      keys.forEach(function (k) {
        var xs = spots[k], here = xs.filter(function (x) { return x.homes.length; }), n = here.reduce(function (t, x) { return t + x.homes.length; }, 0), title = xs.map(function (x) { return x.g.n; }).join(", ") + ": " + (n ? many(n, kind(f)) : "nothing " + (+f.a.budget ? "in your budget" : "for sale") + " today");
        var m = L.marker(xs[0].g.at, { title: title, alt: title, zIndexOffset: n ? 500 : 0, icon: L.divIcon({ className: "pf-pin" + (n ? "" : " is-none"), html: "<span>" + (n || "") + "</span>", iconSize: n ? [36, 36] : [14, 14] }) }).bindTooltip(title, { direction: "top", offset: [0, n ? -18 : -8] });
        m.on("click", function () { if (n) { showHomes(here); all.scrollIntoView({ block: "nearest" }); } else m.openTooltip(); }); pins.addLayer(m);
      });
    });
  }

  // ---- a home opens in the usual pop-up, and Prev and Next step through only the homes in the list it came from.
  // Its Back button brings these results back. On a page with no listing pop-up of its own, the link opens the home page, which picks the same set up again.
  // open-here-v1: every page with the pop-up opens a home right there. A hidden holder keeps the cards it reads from; what's on the page stays as it is.
  function plainCard(l) { // for pages with no listing cards of their own (guides, areas, market intel)
    var c = el("article", "card original-card"), D = c.dataset, id = String(l.id || l.mls_number || l.mls || ""), ad = l.address, lot = Number(l.lot_size_acres) || 0, lotFt = Number(l.lot_size_sqft) || 0;
    if (ad && typeof ad === "object") ad = [ad.unitNumber ? "#" + ad.unitNumber : "", ad.streetNumber, ad.streetName, ad.streetSuffix].filter(Boolean).join(" ");
    var pics = [l.image].concat(Array.isArray(l.images) ? l.images : []).map(function (v) { return typeof v === "string" ? v : (v && (v.highRes || v.mediumRes || v.lowRes || v.url)) || ""; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
    D.itemId = D.cardId = D.listingId = id; D.mls = String(l.mls_number || l.mls || id); D.image = pics[0] || ""; D.images = JSON.stringify(pics); D.floorplans = D.rooms = D.likedTags = "[]";
    D.price = money(Number(l.rawPrice || l.price) || 0); D.rawPrice = String(l.rawPrice || l.price || 0); D.listedAt = String(l.listedAt || l.listed_at || l.created_at || ""); D.address = String(ad || ""); D.beds = String(l.beds || "-"); D.baths = String(l.baths || "-"); D.sqft = l.sqft ? String(Math.round(Number(l.sqft)) || l.sqft) : "";
    D.lotSize = lot >= 0.5 ? +lot.toFixed(2) + " acres" : lotFt ? Math.round(lotFt).toLocaleString() + " sq ft" : ""; D.type = String(l.normalized_type || l.type || "Home"); D.lat = l.lat || ""; D.lng = l.lng || ""; D.city = String(l.normalized_city || l.city || cityKey); D.area = String(l.normalized_area || l.area || "").toLowerCase(); D.decision = ""; D.isFavourite = "false";
    var i = el("img"); i.alt = ""; i.loading = "lazy"; if (pics[0]) i.src = pics[0]; var w = el("div", "card-image-wrap"), b = el("div", "card-body"), bd = el("div", "card-decision-badge"); bd.hidden = true; w.append(i); b.append(el("div", "price", D.price), el("div", "address", D.address), el("div", "meta"));
    if (l.listing_brokerage || l.brokerage) b.append(el("div", "card-brokerage", "Courtesy of " + (l.listing_brokerage || l.brokerage))); c.append(w, b, bd); return c;
  }
  async function ownCards(ids) {
    var have = {}, box = document.getElementById("home-finder-cards"); if (!box) { box = el("div"); box.id = "home-finder-cards"; box.hidden = true; document.body.append(box); }
    box.querySelectorAll("[data-listing-id]").forEach(function (c) { have[c.dataset.listingId] = c; });
    var need = ids.map(String).filter(function (x) { return !have[x]; }), sets = []; for (var i = 0; i < need.length; i += 48) sets.push(need.slice(i, i + 48));
    await Promise.all(sets.map(async function (set) {
      var r = await fetch("/api/home-listings?city=" + encodeURIComponent(cityKey) + "&ids=" + encodeURIComponent(set.join("|")) + "&limit=48&markers=0" + (siteQs ? "&siteDomain=" + encodeURIComponent(siteQs) : "")); if (!r.ok) return;
      ((await r.json()).listings || []).forEach(function (l) { var c = (window.__homepageListingCard || plainCard)(l), x = c && String(c.dataset.listingId || ""); if (x && !have[x]) { have[x] = c; box.append(c); } });
    }));
    return ids.map(function (x) { return have[String(x)]; }).filter(Boolean);
  }
  function cardsFor(ids) { return (window.ensureHomeListingCards || ownCards)(ids); }
  // wait-for-window-v1: the finder can be up before the page has finished arriving, so a click waits for the listing window rather than leaving the page.
  function windowReady() { var t0 = Date.now(); return new Promise(function (ok) { (function look() {
    if (window.openSheet && document.getElementById("preview-sheet")) ok(true);
    else if (Date.now() - t0 > 10000 || (document.readyState === "complete" && !document.getElementById("preview-sheet"))) ok(false); else setTimeout(look, 60);
  })(); }); }
  // open-fast-v1: only the homes near the one on screen are fetched. The rest hold their place with empty tags, so "3 of 577" is right from the start.
  function openHome(ids, id, onClose, copy) {
    ids = ids.map(String); var hold = el("div"), at = Math.max(0, ids.indexOf(String(id))), have = {}, asked = {}; hold.hidden = true; document.body.append(hold);
    var cards = ids.map(function (x) { var t = el("i"); t.dataset.listingId = x; hold.append(t); return t; });
    function near(n) {
      var want = []; for (var k = Math.max(0, n - 10); k < Math.min(ids.length, n + 31); k++) if (!asked[k]) want.push(k);
      if (!want.length) return Promise.resolve(); want.forEach(function (k) { asked[k] = 1; });
      return cardsFor(want.map(function (k) { return ids[k]; })).then(function (got) {
        got.forEach(function (c) { var k = ids.indexOf(String(c.dataset.listingId)); if (k < 0 || have[k]) return; have[k] = 1; if (copy) { c = c.cloneNode(true); c.hidden = false; hold.append(c); } cards[k] = c; }); // copy: right after the page loads it redraws its own list, which would drop these cards
      }, function (err) { want.forEach(function (k) { asked[k] = 0; }); throw err; });
    }
    return Promise.all([near(at), window.__lhLoadModal && window.__lhLoadModal()]).then(function () {
      if (!have[at]) { hold.remove(); return false; }
      // one-window-v1: the listing opens underneath, in the same place, and the results step aside once its photo is there. No fades, so only the contents change.
      var root = document.documentElement, wasOpen = d.open; root.classList.add("pf-swap");
      window.__sheetCardsOverride = cards; window.__sheetCardsNow = true; try { window.openSheet(cards[at]); } finally { window.__sheetCardsNow = false; }
      if (wasOpen) root.classList.add("pf-under");
      return (wasOpen ? photoReady() : Promise.resolve()).then(function () { if (d.open) d.close(); settle(); return watchSheet(); });
    });
    function settle() { var ov = document.getElementById("sheet-overlay"), sh = document.getElementById("preview-sheet"); [ov, sh].forEach(function (x) { if (x) getComputedStyle(x).opacity; }); document.documentElement.classList.remove("pf-swap", "pf-under"); }
    function photoReady() { return new Promise(function (ok) { var t0 = Date.now(); (function look() { var im = document.getElementById("sheet-image"); if ((im && im.complete && im.naturalWidth) || Date.now() - t0 > 500) requestAnimationFrame(function () { requestAnimationFrame(ok); }); else setTimeout(look, 30); })(); }); }
    function watchSheet() {
      var sheet = document.getElementById("preview-sheet"), pos = document.getElementById("sheet-position"), was = false, out = false, back = null; if (!sheet) return true;
      var step = new MutationObserver(function () { var n = parseInt(pos.textContent, 10) - 1; if (n >= 0 && (!asked[Math.min(ids.length - 1, n + 12)] || !asked[Math.max(0, n - 5)])) near(n).catch(function () {}); });
      if (pos) step.observe(pos, { childList: true, characterData: true, subtree: true });
      if (onClose && pos) { back = el("button", "pf-return"); back.type = "button"; back.append("\u2190 ", el("span", "pf-return-long", "Back to " + many(ids.length, kind(last))), el("span", "pf-return-short", "Results")); pos.before(back); back.focus({ preventScroll: true }); back.addEventListener("click", function () { var x = document.getElementById("sheet-close-btn"); out = false; if (x) x.click(); out = false; }); }
      // The X, Escape and the dark area around it leave altogether. The Back button, the browser's or phone's Back, and running out of homes return to the results.
      function leaving(e) { if (!e.isTrusted) return; if (e.type === "keydown" ? e.key === "Escape" : e.target.closest && e.target.closest("#sheet-close-btn, #sheet-overlay")) out = true; }
      document.addEventListener("click", leaving, true); document.addEventListener("keydown", leaving, true);
      var ob = new MutationObserver(check); function check() { if (sheet.classList.contains("open")) was = true; else if (was) { ob.disconnect(); step.disconnect(); window.__sheetCardsOverride = null; hold.remove(); document.removeEventListener("click", leaving, true); document.removeEventListener("keydown", leaving, true); if (back) back.remove(); if (onClose && !out) { document.documentElement.classList.add("pf-swap"); onClose(); settle(); } } }
      ob.observe(sheet, { attributes: true, attributeFilter: ["class"] }); check(); return true;
    }
  }
  list.addEventListener("click", function (e) {
    var a = e.target.closest("a[data-home]"); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return; var ids = view.slice(), y = d.scrollTop;
    function leave() { try { sessionStorage.setItem("pf-set", JSON.stringify({ id: a.dataset.home, ids: ids })); } catch (err) {} location.href = a.href; }
    e.preventDefault(); if (a.hasAttribute("aria-busy")) return; a.setAttribute("aria-busy", "true");
    windowReady().then(function (up) { return up && openHome(ids, a.dataset.home, function () { if (!d.open) { d.showModal(); d.scrollTop = y; } }); }).then(function (ok) { if (!ok) leave(); }).catch(leave).then(function () { a.removeAttribute("aria-busy"); });
  });
  window.resumeHomeFinder = function () {
    try {
      var kept = JSON.parse(sessionStorage.getItem("pf-set") || "null"); if (!kept || new URLSearchParams(location.search).get("listing_id") !== kept.id) return;
      sessionStorage.removeItem("pf-set"); var tries = 0; (function wait() { if (window.openSheet && document.getElementById("preview-sheet")) openHome(kept.ids, kept.id, null, true); else if (++tries < 80) setTimeout(wait, 100); })();
    } catch (err) {}
  };

  // ---- email alerts: the answers become a saved search
  var box = $(".pf-alert"), ask = $(".pf-ask"), af = $("#pf-alert-form"), said = $(".pf-said"), watch = null;
  function optText(k, v) { var q = C.questions.find(function (x) { return x.k === k; }), o = q && q.opts.find(function (x) { return x[0] === v; }); return o ? o[1] : ""; }
  function places(v) { var w = v.split(",").map(function (x) { return optText("where", x); }).filter(Boolean); return w.length > 1 ? w.slice(0, -1).join(", ") + " or " + w[w.length - 1] : w.join(""); }
  function alertFor(f) {
    var a = f.a, parks = C.kind === "parks", cap = +a.budget ? " up to " + money(+a.budget) : "", c = { propertyType: a.type || (parks ? "mobile" : ""), price: +a.budget ? String(+a.budget / 1000) : "" }, name, what;
    box.hidden = !f.all; ask.hidden = false; af.hidden = true; ask.setAttribute("aria-expanded", "false"); said.textContent = ""; if (!f.all) return;
    if (parks) {
      var fit = f.now.concat(f.none).map(function (x) { return x.g; }), pet = { cat: "a cat", dog: "a dog", both: "a cat and a dog" }[a.pet];
      name = (fit.length === 1 ? fit[0].n : (a.age === "yes" ? "55+ parks" : a.age === "no" ? "Parks without a 55+ rule" : "Mobile home parks") + (pet ? " that take " + pet : "") + (a.where ? ", " + places(a.where) : "")) + cap;
      what = "a new home is listed" + cap + " in " + (fit.length === 1 ? fit[0].n : "any of these " + fit.length + " parks"); c.parks = fit.map(function (g) { return g.s; });
    } else {
      var kinds = { house: "Houses", condo: "Condos", townhouse: "Townhomes", mobile: "Mobile homes", land: "Lots and land" }, water = a.must.filter(function (m) { return WATER[m]; }).map(function (m) { return WATER[m]; }), must = a.must.filter(function (m) { return !WATER[m]; }).concat(water.length ? ["water"] : []).map(function (m) { return m === "water" ? water.join(" or ") + " frontage" : { s: "a suite", o: "an ocean view", l: "everything on one level", w: "a shop", h: "a heat pump", a: "air conditioning", f: "a fireplace", u: "underground parking" }[m]; });
      name = (kinds[a.type] || C.noun.replace(/^./, function (x) { return x.toUpperCase(); })) + (+a.beds ? " with " + a.beds + "+ bedrooms" : "") + (must.length ? (+a.beds ? " and " : " with ") + must.join(" and ") : "") + (a.where ? ON() : " in ") + (a.where ? places(a.where) : C.place) + cap;
      what = "a new one is listed that fits: " + name.charAt(0).toLowerCase() + name.slice(1);
      if (+a.beds) c.beds = a.beds; if (a.where) { // drawn areas go by name; the rest by the names the MLS files their homes under
        c.area = []; a.where.split(",").forEach(function (s) { var g = C.groups.find(function (x) { return x.ar === s; }) || {}, more = g.al || []; if (g.href || !more.length) c.area.push(s.replace(/-/g, " ")); c.area = c.area.concat(more); });
      }
      var ft = {}; if (water.length) ft.waterfront = water.map(function (w) { return w + "front"; }); a.must.forEach(function (m) { if (!WATER[m]) ft[{ s: "suite", o: "oceanView", l: "singleLevel", w: "shop", h: "heatPump", a: "ac", f: "fireplace", u: "undergroundParking" }[m]] = true; }); if (a.must.length) c.features = ft;
    }
    var u = new URL(parks ? "/mobile-home-parks-in-nanaimo" : homeUrl, location.origin); u.searchParams.set("finder", "1"); if (siteQs) u.searchParams.set("siteDomain", siteQs);
    C.questions.forEach(function (q) { var v = q.k === "must" ? a.must.join("") : a[q.k]; if (v) u.searchParams.set("f_" + q.k, v); }); c.url = u.href; watch = { name: name, criteria: c };
    ask.textContent = f.now.length ? "Email me when a new one comes up" : "Email me when one comes up";
    $(".pf-what").textContent = "You'll get an email when " + what + ". Reply \"stop\" any time to end the emails.";
  }
  ask.addEventListener("click", function () { ask.hidden = true; ask.setAttribute("aria-expanded", "true"); af.hidden = false; af.elements.name.focus({ preventScroll: true }); af.scrollIntoView({ block: "nearest" }); });
  af.addEventListener("submit", function (e) {
    e.preventDefault(); e.stopPropagation(); var b = af.querySelector(".pf-go"), email = af.elements.email.value.trim(); if (b.disabled) return; b.disabled = true; b.textContent = "Saving..."; said.textContent = "";
    fetch("/api/intent-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: af.elements.name.value.trim(), email: email, source: "saved_search", city: cityKey, slug: "find-my-home", search_name: watch.name, message: watch.name + "\nSaved from Find my home." + (watch.criteria.parks ? " Parks: " + watch.criteria.parks.join(", ") : "") + "\nSearch URL: " + watch.criteria.url, criteria: watch.criteria }) })
      .then(function (r) { if (!r.ok) throw 0; af.hidden = true; said.textContent = "You're set. Alerts will go to " + email + "."; })
      .catch(function () { said.textContent = "That didn't save. Please try again."; })
      .then(function () { b.disabled = false; b.textContent = "Send me alerts"; });
  });

  // ---- open and close
  function toForm() { res.hidden = true; form.hidden = false; placeNear(); d.classList.remove("is-wide"); setFull(false); }
  $(".pf-back").addEventListener("click", toForm);
  d.querySelectorAll("[data-pf-close]").forEach(function (b) { b.addEventListener("click", function () { d.close(); }); });
  d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
  var loading = null;
  function load() {
    if (C) return Promise.resolve(); if (loading) return loading;
    return loading = fetch("/api/finder?city=" + encodeURIComponent(cityKey) + (siteQs ? "&siteDomain=" + encodeURIComponent(siteQs) : "")).then(function (r) { return r.json(); }).then(function (o) { if (!o.ok) throw 0; C = o; build(); refresh(); go.disabled = false; })
      .catch(function () { loading = null; go.textContent = "Couldn't load the homes. Close this and try again."; throw 0; });
  }
  window.openHomeFinder = function (fromLink, start) {
    toForm(); if (!C) { go.disabled = true; go.textContent = "Loading today's homes..."; } if (!d.open) d.showModal();
    return load().then(function () {
      closeAll(); clear();
      if (!fromLink) { // a button on an area, type or collection page starts with that already picked (data-f-where, data-f-type...)
        if (start) fillIn(function (k) { return start["f" + k.charAt(0).toUpperCase() + k.slice(1)]; }); return;
      }
      var qs = new URLSearchParams(location.search); // links in alert emails open the results
      var any = fillIn(function (k) { return qs.get("f_" + k); });
      if (any) { refresh(); form.requestSubmit(); }
    }).catch(function () {});
  };
})();
