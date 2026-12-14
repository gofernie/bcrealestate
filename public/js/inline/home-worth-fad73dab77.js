/* speed-scripts-v1: moved from src/components/HomeWorthCta.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

(function () {
  function init() {
    document.querySelectorAll("[data-hw-city]").forEach(function (cta) {
      if (cta.dataset.hwBound) return; cta.dataset.hwBound = "1";
      var city = cta.getAttribute("data-hw-city");
      var dlg = cta.nextElementSibling; while (dlg && !dlg.matches("[data-hw-modal]")) dlg = dlg.nextElementSibling;
      if (!dlg) return;
      // home-worth-v7: sit right under the popular-searches strip (built at runtime by Layout), matching its width
      (function place(tries) {
        var strip = document.querySelector(".hero-collections-strip");
        if (!strip) {
          // no popular-searches strip (yet): line up with the search form meanwhile
          var form = document.getElementById("home-hero-search");
          if (!cta.hasAttribute("data-hw-stay") && form && cta.parentElement) { var fr = form.getBoundingClientRect(), pr = cta.parentElement.getBoundingClientRect(); if (fr.width > 200) { cta.style.width = fr.width + "px"; cta.style.marginLeft = (fr.left - pr.left) + "px"; } }
          if (tries < 40 && form) { setTimeout(function () { place(tries + 1); }, 150); return; } /* hw-fast-v1: only the homepage (which has the search form) gets a strip; elsewhere show right away */ /* keep waiting (hidden) for the strip; only show in place if it never comes */
          cta.classList.add("hw-cta--ready"); document.documentElement.classList.add("hc-placed"); return; // no strip on this page: show it where it was rendered
        }
        if (cta.hasAttribute("data-hw-stay")) { cta.classList.add("hw-cta--ready"); document.documentElement.classList.add("hc-placed"); return; } /* home-worth-v9: stays below the listings */ if (strip.nextElementSibling !== cta) strip.after(cta);
        cta.classList.add("hw-cta--top", "hw-cta--ready"); document.documentElement.classList.add("hc-placed"); /* hc-cls-v1: strip + this box are both in place, show the page below the hero */
        var fit = function () { cta.style.width = strip.style.width || ""; cta.style.marginLeft = strip.style.marginLeft || ""; };
        fit(); setTimeout(fit, 400); addEventListener("resize", function () { setTimeout(fit, 60); });
      })(0);
      var body = dlg.querySelector("[data-hw-body]");
      var st = { home: null, mls: "", address: "", opts: null, est: null, inputs: {}, hw: null };
      try { st.hw = sessionStorage.getItem("hw_id") || null; } catch (e) {} // home-worth-funnel v2: survives reloads
      var keepHw = function (id) { if (!id) return; st.hw = id; try { sessionStorage.setItem("hw_id", id); } catch (e) {} }; // home-worth-funnel v1: hw = saved (partial) lead id
      var sid = function () { try { var v = localStorage.getItem("intent_session_id") || sessionStorage.getItem("intent_session_id") || ""; return String(v).replace(/^"|"$/g, "").slice(0, 80); } catch (e) { return ""; } };
      var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
      var money = function (v) { return "$" + Math.round(Number(v) || 0).toLocaleString("en-CA"); };
      var mon = function (m) { return m ? new Date(m + "-15T12:00:00").toLocaleDateString("en-CA", { month: "long", year: "numeric" }) : ""; };
      var api = function (q) { return fetch("/api/home-worth?city=" + encodeURIComponent(city) + "&" + q).then(function (r) { return r.json(); }); };
      var track = function (ev) { try { window.fathom && window.fathom.trackEvent && window.fathom.trackEvent(ev); } catch (e) {} };

      // hw-roll-v1: cycle the placeholder through example streets from this page's listings (falls back to the plain prompt)
      (function () {
        var el = cta.querySelector("[data-hw-roll]"), inp = cta.querySelector("[data-hw-qa]");
        if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        var list = ["Enter your address"];
        var build = function () { // listing cards can render after this runs, so it retries until it finds some
        var seen = {}, streets = [];
        document.querySelectorAll(".address, .card-address, [data-address]").forEach(function (n) {
          var a = (n.getAttribute("data-address") || n.textContent || "").split(",")[0].trim().replace(/^[#\w-]*\s*-\s*/, "");
          var m = a.match(/^\d+[A-Za-z]?\s+(.{4,32})$/); if (!m) return;
          var st = m[1].replace(/\b([A-Z])([A-Z]+)\b/g, function (_x, f, r) { return f + r.toLowerCase(); });
          if (!seen[st] && streets.length < 6) { seen[st] = 1; streets.push(st); }
        });
        list = ["Enter your address"].concat(streets.map(function (st) { return "e.g. " + (100 + Math.floor(Math.random() * 4800)) + " " + st; }));
        };
        var i = 0, timer = null;
        var tick = function () {
          if (list.length < 2) { build(); if (list.length < 2) return; }
          if (document.hidden || document.activeElement === inp || inp.value) return;
          el.classList.add("out");
          setTimeout(function () {
            i = (i + 1) % list.length; el.textContent = list[i];
            el.classList.remove("out"); el.classList.add("in");
            void el.offsetWidth; el.classList.remove("in");
          }, 380);
        };
        var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { if (!timer) timer = setInterval(tick, 2800); } else { clearInterval(timer); timer = null; } }); });
        io.observe(cta);
      })();
      // hw-qsuggest-v1: suggest addresses as they type in the on-page box; picking one opens the estimate
      (function () {
        var inp = cta.querySelector("[data-hw-qa]"), ul = cta.querySelector("[data-hw-qs]"), t = null, items = [], on = -1, seq = 0;
        if (!inp || !ul) return;
        var hide = function () { ul.hidden = true; on = -1; };
        var pick = function (x) {
          hide(); inp.value = x.address; st.est = null; st.address = x.address; st.mls = x.mls || "";
          stepAddress(); dlg.showModal(); track("home worth open"); lookup();
        };
        var mark = function () { ul.querySelectorAll(".hw-qs-i").forEach(function (li, i) { li.classList.toggle("on", i === on); }); };
        inp.addEventListener("input", function () {
          st.mls = ""; clearTimeout(t);
          var q = inp.value.trim();
          if (q.length < 3) { hide(); return; }
          t = setTimeout(function () {
            var my = ++seq;
            api("suggest=" + encodeURIComponent(q)).then(function (j) {
              if (my !== seq) return;
              items = (j.items || []).slice(0, 6); on = -1;
              ul.innerHTML = items.map(function (x, i) {
                var stat = []; String(x.status || "").split(" · ").forEach(function (p) { if (p && stat.indexOf(p) < 0) stat.push(p); });
                var sub = [[x.area, x.city].filter(Boolean).join(", ")].concat(stat).concat(x.mlsNo ? ["MLS® " + x.mlsNo] : []).filter(Boolean).join(" · ");
                return '<button type="button" role="option" class="hw-qs-i" data-i="' + i + '"><b>' + esc(x.address) + "</b>" + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</button>";
              }).join("");
              ul.hidden = !items.length;
              ul.querySelectorAll(".hw-qs-i").forEach(function (b) { b.addEventListener("mousedown", function (e) { e.preventDefault(); pick(items[+b.dataset.i]); }); });
            }).catch(hide);
          }, 220);
        });
        inp.addEventListener("keydown", function (e) {
          if (ul.hidden || !items.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); on = (on + 1) % items.length; mark(); }
          else if (e.key === "ArrowUp") { e.preventDefault(); on = (on - 1 + items.length) % items.length; mark(); }
          else if (e.key === "Enter" && on >= 0) { e.preventDefault(); pick(items[on]); }
          else if (e.key === "Escape") hide();
        });
        inp.addEventListener("blur", function () { setTimeout(hide, 150); });
      })();
      cta.querySelector("[data-hw-quick]").addEventListener("submit", function (ev) { // hw-aware-v1: inline address box
        ev.preventDefault();
        var typed = (cta.querySelector("[data-hw-qa]").value || "").trim();
        if (typed && (!st.est || typed !== st.address)) { st.est = null; st.mls = ""; st.address = typed; stepAddress(); dlg.showModal(); track("home worth open"); lookup(); return; }
        if (st.est) stepResult(st.est); else stepAddress(); dlg.showModal(); track("home worth open"); // home-worth-v3: reopening keeps their result
      });
      dlg.querySelector("[data-hw-close]").addEventListener("click", function () { dlg.close(); });
      dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });

      function stepAddress(err) {
        body.innerHTML = '<h3>What’s your home worth?</h3><p class="hw-sub">Start with your address.</p>' + (err ? '<p class="hw-err">' + esc(err) + "</p>" : "") +
          '<div class="hw-sug"><label>Address<input type="text" data-a autocomplete="off" placeholder="e.g. 123 Hammond Bay Rd" value="' + esc(st.address) + '" /></label><ul data-s hidden></ul></div>' +
          '<button type="button" class="hw-btn" data-go>Continue →</button>';
        var inp = body.querySelector("[data-a]"), ul = body.querySelector("[data-s]"), t = null;
        inp.focus();
        inp.addEventListener("input", function () {
          st.mls = ""; st.address = inp.value; clearTimeout(t);
          if (inp.value.trim().length < 3) { ul.hidden = true; return; }
          t = setTimeout(function () { api("suggest=" + encodeURIComponent(inp.value.trim())).then(function (j) {
            var items = (j.items || []).slice(0, 6);
            ul.innerHTML = items.map(function (x, i) { return '<li data-i="' + i + '">' + esc(x.address) + (x.area ? "<small>" + esc(x.area) + "</small>" : "") + "</li>"; }).join("");
            ul.hidden = !items.length;
            ul.querySelectorAll("li").forEach(function (li) { li.onclick = function () { var x = items[+li.dataset.i]; inp.value = x.address; st.address = x.address; st.mls = x.mls || ""; ul.hidden = true; lookup(); }; });
          }); }, 250);
        });
        inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); ul.hidden = true; lookup(); } });
        body.querySelector("[data-go]").onclick = lookup;
      }

      function lookup() {
        st.address = (body.querySelector("[data-a]") || {}).value || st.address;
        if (!st.address.trim()) return;
        var b = body.querySelector("[data-go]"); if (b) { b.disabled = true; b.textContent = "Looking it up…"; }
        api((st.mls ? "mls=" + encodeURIComponent(st.mls) + "&" : "") + "address=" + encodeURIComponent(st.address.trim()) + (st.hw ? "&hw=" + encodeURIComponent(st.hw) : "") + "&sid=" + encodeURIComponent(sid())).then(function (j) {
          keepHw(j.hwId);
          st.opts = { updates: j.updates || {}, ratings: j.ratings || {} };
          if (j.matches && j.matches.length) return stepPick(j.matches);
          if (j.error) return stepAddress(j.error);
          st.home = j.home || null; stepDetails();
        }).catch(function () { stepAddress("Couldn’t look that up. Try again."); });
      }

      function stepPick(matches) {
        body.innerHTML = "<h3>Which one is yours?</h3><div class=\"hw-comps\">" + matches.map(function (m, i) { return '<button type="button" class="hw-comp" style="text-align:left;background:#fff;cursor:pointer" data-i="' + i + '"><b>' + esc(m.address || "") + "</b><span>" + esc([m.area, m.type].filter(Boolean).join(" · ")) + "</span></button>"; }).join("") + "</div>";
        body.querySelectorAll("[data-i]").forEach(function (b) { b.onclick = function () { var m = matches[+b.dataset.i]; st.mls = m.mls || ""; st.address = m.address || st.address; lookup(); }; });
      }

      function stepDetails() {
        var h = st.home || {};
        var types = [["house", "House"], ["townhouse", "Townhouse"], ["condo", "Condo / apartment"], ["mobile", "Mobile / manufactured"]];
        var fam = h.family || "house";
        body.innerHTML = "<h3>" + esc((h.address || st.address).split(",")[0]) + "</h3><p class=\"hw-sub\">" + (st.home ? "Here’s what the records show. Fix anything that’s changed." : "We don’t have this one on file, so tell us a bit about it.") + "</p>" +
          '<label>Type<select data-f="type">' + types.map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === fam ? " selected" : "") + ">" + t[1] + "</option>"; }).join("") + "</select></label>" +
          '<div class="hw-grid"><label>Finished sq ft<input type="number" inputmode="numeric" data-f="sqft" value="' + esc(h.sqft || "") + '" /></label><label>Year built<input type="number" inputmode="numeric" data-f="year" value="' + esc(h.year || "") + '" /></label>' +
          '<label>Bedrooms<input type="number" inputmode="numeric" data-f="beds" value="' + esc(h.beds || "") + '" /></label><label>Bathrooms<input type="number" inputmode="decimal" step="0.5" data-f="baths" value="' + esc(h.baths || "") + '" /></label></div>' +
          (h.lastSoldMonth ? '<p class="hw-sub" style="margin:0 0 14px">Last sold <strong>' + esc(mon(h.lastSoldMonth)) + "</strong>. If that’s when you bought it, the next step asks what you’ve done since.</p>"
            : '<label>Year you bought it<input type="number" inputmode="numeric" data-f="boughtYear" placeholder="e.g. 2017" /></label>') +
          '<p class="hw-err" data-e hidden></p><div class="hw-row"><button type="button" class="hw-link" data-back>← Address</button><button type="button" class="hw-btn" data-go>Next →</button></div>';
        body.querySelector("[data-back]").onclick = function () { stepAddress(); };
        body.querySelector("[data-go]").onclick = function () {
          body.querySelectorAll("[data-f]").forEach(function (i) { st.inputs[i.dataset.f] = i.value; });
          var e = body.querySelector("[data-e]");
          if (!Number(st.inputs.sqft)) { e.textContent = "Add the finished square footage (a close guess is fine)."; e.hidden = false; return; }
          var b = this; b.disabled = true; b.textContent = "Working it out\u2026";
          post({}).then(function (j) {
            b.disabled = false; b.textContent = "See my estimate \u2192";
            keepHw(j.hwId);
            if (j.error) { if (j.error === "fewComps") return stepResult(null); e.textContent = j.message || j.error; e.hidden = false; return; }
            st.est = j; track("home worth estimate"); stepResult(j);
          }).catch(function () { b.disabled = false; b.textContent = "See my estimate \u2192"; });
        };
      }

      function post(extra) {
        var p = Object.assign({ city: city, mls: st.mls, address: st.address, hw: st.hw, sid: sid() }, st.inputs, extra);
        return fetch("/api/home-worth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) }).then(function (r) { return r.json(); });
      }

      function stepResult(j) {
        var street = esc(st.address.split(",")[0]);
        var u = st.opts.updates || {}, rt = st.opts.ratings || {};
        var h = st.home || {}, yr = h.lastSoldMonth ? h.lastSoldMonth.slice(0, 4) : st.inputs.boughtYear || "";
        var top = j ? '<div class="hw-val"><span>' + street + " is likely worth</span><strong class=\"hw-range\">" + money(j.lo) + " \u2013 " + money(j.hi) + "</strong><p class=\"hw-nudge\">That\u2019s a wide range because it\u2019s worked out from sales data alone. No one has seen your home. <b>Tell me what you\u2019ve done and I\u2019ll text you a tighter estimate \u2193</b></p></div>" + // home-worth-cellgate v1: range only until they leave a cell
          '<p class="hw-q">Recent sales it\u2019s based on</p><div class="hw-comps">' + (j.comps || []).map(function (c) {
            return '<div class="hw-comp"><b>' + esc(c.address) + "</b><span>" + esc(["Sold " + mon(c.soldMonth), c.soldPrice ? money(c.soldPrice) : "", c.beds ? c.beds + " bd" : "", c.sqft ? Math.round(Number(c.sqft)).toLocaleString("en-CA") + " sq ft" : "", c.year ? "built " + c.year : "", c.distKm != null ? c.distKm + " km away" : c.area].filter(Boolean).join(" \u00b7 ")) + "</span></div>";
          }).join("") + "</div>" +
          ((j.actives || []).length ? '<p class="hw-q">For sale near you now</p><div class="hw-comps">' + j.actives.map(function (a) {
            return '<a class="hw-comp hw-act" href="/' + encodeURIComponent(city) + '/listing/' + encodeURIComponent(a.mls) + '" target="_blank" rel="noopener">' + (a.image ? '<img src="' + esc(a.image) + '" alt="" loading="lazy" />' : "") + "<div><b>" + esc(a.address) + " \u00b7 " + money(a.price) + "</b><span>" + esc([a.beds ? a.beds + " bd" : "", a.sqft ? Math.round(Number(a.sqft)).toLocaleString("en-CA") + " sq ft" : "", a.year ? "built " + a.year : "", a.area].filter(Boolean).join(" \u00b7 ")) + "</span></div></a>";
          }).join("") + "</div>" : "") +
          '<p class="hw-fine" style="margin:-6px 0 16px">House numbers and sold prices come with your full report.</p>'
          : "<h3>We\u2019ll need a closer look</h3><p class=\"hw-sub\">There aren\u2019t enough recent sales close to " + street + " for a reliable instant number. Tell us a bit more and we\u2019ll prepare one by hand.</p>";
        body.innerHTML = top + '<div class="hw-gate" data-g>' +
          '<p class="hw-q" style="font-size:1rem;margin-bottom:4px">Done anything since you bought' + (yr ? " in " + esc(yr) : "") + "?</p>" +
          '<p class="hw-sub" style="margin:0 0 12px">Tick what you\u2019ve changed and the calculator will adjust for it, then I\u2019ll text you the updated estimate' + (h.lastSoldMonth ? ", plus what you paid in " + esc(yr) + " and what that\u2019s worth today" : "") + ". It\u2019s still numbers only: nobody reviews your home, photos or condition.</p>" +
          '<div class="hw-checks">' + Object.keys(u).map(function (k) { return '<label><input type="checkbox" value="' + k + '" data-u /> ' + esc(u[k].label) + "</label>"; }).join("") + "</div>" +
          '<p class="hw-q">Compared with similar homes nearby, yours is <b class="hw-feel-v" data-feel-v>about average</b></p>' +
          '<div class="hw-feel"><input type="range" min="-2" max="2" step="1" value="0" data-feel aria-label="Compared with similar homes nearby" /><div class="hw-feel-l"><span>Below</span><span>Average</span><span>Above</span></div></div>' +
          '<label>Anything else? <span style="font-weight:400;color:#6b7676">(optional)</span><textarea rows="2" data-n placeholder="e.g. finished the basement, new hot water tank"></textarea></label>' +
          '<p class="hw-err" data-e hidden></p><button type="button" class="hw-btn" data-go style="width:100%">Get my updated estimate \u2192</button></div>' +
          '<div class="hw-warn"><b>Numbers only, not a review of your home.</b> This estimate is calculated by computer from recent sales and your answers. No one has looked at your home, its photos or its condition, so it can be well off. It is not an appraisal or a REALTOR\u00ae\u2019s opinion of value; don\u2019t rely on it to buy, sell, borrow or insure. <b>An independent, in-person review is the only way to get an accurate value.</b></div><p class="hw-fine"><button type="button" class="hw-link" data-again>Try another address</button></p>';
        // home-worth-v3: actives open in the site's own listing sheet (same as the homepage cards); new tab only as a fallback
        body.querySelectorAll(".hw-act").forEach(function (el) {
          el.addEventListener("click", function (ev) {
            if (typeof window.ensureHomeListingCard !== "function" || typeof window.openSheet !== "function") return;
            ev.preventDefault();
            var mls = decodeURIComponent(el.getAttribute("href").split("/").pop());
            el.style.opacity = ".6";
            Promise.resolve(window.ensureHomeListingCard(mls)).then(function (card) {
              el.style.opacity = "";
              if (!card) { window.open(el.href, "_blank"); return; }
              dlg.close(); window.openSheet(card);
              // home-worth-v4: when the listing sheet closes (X, overlay, back button), bring the estimate back
              var sh = document.getElementById("preview-sheet");
              if (sh) {
                var seen = false, mo = new MutationObserver(function () {
                  var open = sh.classList.contains("open");
                  if (open) { seen = true; return; }
                  if (seen) { mo.disconnect(); if (!dlg.open) { stepResult(st.est); dlg.showModal(); } }
                });
                mo.observe(sh, { attributes: true, attributeFilter: ["class"] });
                if (sh.classList.contains("open")) seen = true;
              }
            }).catch(function () { el.style.opacity = ""; window.open(el.href, "_blank"); });
          });
        });
        var fl = body.querySelector("[data-feel]"), FL = { "-2": "well below average", "-1": "below average", "0": "about average", "1": "above average", "2": "well above average" };
        if (fl) fl.oninput = function () { body.querySelector("[data-feel-v]").textContent = FL[fl.value]; };
        var again = body.querySelector("[data-again]"); if (again) again.onclick = function () { st.est = null; st.mls = ""; st.address = ""; st.inputs = {}; st.hw = null; try { sessionStorage.removeItem("hw_id"); } catch (e) {} stepAddress(); };
        // home-worth-cellgate v1: step 1 = what they've done (no contact info), step 2 = first name + cell, then an optional email for the full report
        body.querySelector("[data-go]").onclick = function () {
          var c = {
            updates: Array.prototype.map.call(body.querySelectorAll("[data-u]:checked"), function (x) { return x.value; }),
            feel: Number(body.querySelector("[data-feel]").value),
            notes: body.querySelector("[data-n]").value,
          };
          track("home worth updates");
          var g = body.querySelector("[data-g]");
          g.innerHTML = '<p class="hw-q" style="font-size:1.05rem;margin:0 0 4px">Where should I text your updated estimate?</p>' +
            '<p class="hw-sub" style="margin:0 0 12px">I\u2019ll text you personally, usually within the hour. No spam, no robo-calls.</p>' +
            '<div class="hw-grid"><label>First name<input type="text" data-c="name" autocomplete="given-name" /></label><label>Cell<input type="tel" data-c="phone" autocomplete="tel" inputmode="tel" placeholder="250 555 0123" /></label></div>' +
            '<p class="hw-err" data-e hidden></p><button type="button" class="hw-btn" data-send style="width:100%">Text me my number</button>' +
            '<p class="hw-fine" style="margin:8px 0 0">By sending, you agree I can text you about your home\u2019s value.</p>';
          var nm = g.querySelector('[data-c="name"]'); if (nm) nm.focus();
          g.querySelector("[data-send]").onclick = function () {
            g.querySelectorAll("[data-c]").forEach(function (i) { c[i.dataset.c] = i.value.trim(); });
            var e = g.querySelector("[data-e]"), digits = (c.phone || "").replace(/\D/g, "");
            if (!c.name) { e.textContent = "Add your first name."; e.hidden = false; return; }
            if (digits.length < 10 || digits.length > 11) { e.textContent = "Add your cell number, with the area code."; e.hidden = false; return; }
            var btn = this; btn.disabled = true; btn.textContent = "Sending\u2026";
            post(c).then(function (r) {
              if (r.error) { btn.disabled = false; btn.textContent = "Text me my number"; e.textContent = r.message || r.error; e.hidden = false; return; }
              track("home worth cell");
              var reportId = r.reportId || null;
              g.innerHTML = '<p class="hw-q" style="margin:0">Got it, ' + esc(c.name) + ' \u2713</p><p class="hw-sub" style="margin:4px 0 14px">Your updated estimate is on its way to ' + esc(c.phone) + " by text. Remember it\u2019s numbers only. For an accurate value, I\u2019m happy to see your home in person.</p>" +
                '<div class="hw-more"><p class="hw-q" style="margin:0 0 4px">Want the full report too?</p><p class="hw-sub" style="margin:0 0 10px">Every comparable sale with its address and sold price, how each compares with your home, and what\u2019s for sale near you.</p>' +
                '<label>Email<input type="email" data-c="email" autocomplete="email" /></label>' +
                '<label class="hw-opt"><input type="checkbox" data-nb /> <span>Also send me a monthly update: my home\u2019s new estimate, plus what\u2019s listed and sold near me. Unsubscribe anytime.</span></label>' +
                '<p class="hw-err" data-e hidden></p><button type="button" class="hw-btn" data-mail style="width:100%">Email me the report</button></div>';
              g.querySelector("[data-mail]").onclick = function () {
                var em = g.querySelector('[data-c="email"]').value.trim(), e2 = g.querySelector("[data-e]"), nb = !!g.querySelector("[data-nb]").checked;
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { e2.textContent = "That email doesn\u2019t look right."; e2.hidden = false; return; }
                var mb = this; mb.disabled = true; mb.textContent = "Sending\u2026";
                fetch("/api/home-worth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ followup: true, city: city, hw: st.hw, reportId: reportId, address: st.address, name: c.name, phone: c.phone, email: em, nbUpdates: nb }) })
                  .then(function (x) { return x.json(); }).then(function (r2) {
                    if (r2.error) { mb.disabled = false; mb.textContent = "Email me the report"; e2.textContent = r2.message || r2.error; e2.hidden = false; return; }
                    track("home worth report"); if (nb) track("home worth updates opt-in");
                    g.querySelector(".hw-more").innerHTML = '<p class="hw-sub" style="margin:0">Your full report is on its way to ' + esc(em) + "." + (nb ? " You\u2019ll also get a monthly update on what\u2019s listed and sold near you." : "") + "</p>";
                  }).catch(function () { mb.disabled = false; mb.textContent = "Email me the report"; });
              };
            }).catch(function () { btn.disabled = false; btn.textContent = "Text me my number"; });
          };
        };
      }
    });
  }
  init();
  document.addEventListener("astro:page-load", init);
})();
