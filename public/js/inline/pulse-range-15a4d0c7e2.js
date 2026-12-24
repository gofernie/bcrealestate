/* speed-scripts-v1: moved from src/components/MarketPulseCard.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

/* pulse-range-v2: price line + sales bars, axis labels, high/low, hover readout */
(function () {
  document.querySelectorAll("[data-pulse-chart]").forEach(function (box) {
    if (box.dataset.bound) return; box.dataset.bound = "1";
    var all = []; try { all = JSON.parse(box.dataset.series || "[]"); } catch (e) {}
    var key = all.some(function (x) { return x.p > 0; }) ? "p" : "s";
    var svg = box.querySelector(".mpc-line"), tip = box.querySelector(".mpc-tip"), ns = "http://www.w3.org/2000/svg", INK = "#111", MUTE = "#6b7177", MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
    var money = function (v) { return v >= 1e6 ? "$" + (v / 1e6).toFixed(2) + "M" : "$" + Math.round(v / 1000) + "K"; };
    var fmt = function (v) { return key === "p" ? money(v) : Math.round(v) + ""; };
    var mon = function (m, long) { var d = new Date(m + "-15T12:00:00Z"); return long ? d.toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: "UTC" }) : d.toLocaleDateString("en-CA", { month: "short", timeZone: "UTC" }) + " ’" + String(d.getUTCFullYear()).slice(2); };
    var el = function (t, a, txt) { var e = document.createElementNS(ns, t); for (var k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; };
    var cur = 12;
    function draw(n) {
      cur = n;
      var pts = all.slice(-n).filter(function (x) { return x[key] > 0; });
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      if (pts.length < 2) return;
      var W = svg.clientWidth || 600, H = svg.clientHeight || 280, L = 4, R = 56, T = 18, B = 26, PW = W - L - R, PH = H - T - B;
      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      var vals = pts.map(function (x) { return x[key]; }), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
      var stepRaw = (hi - lo || hi * 0.05) / 3, mag = Math.pow(10, Math.floor(Math.log10(stepRaw))), step = [1, 2, 2.5, 5, 10].map(function (k) { return k * mag; }).find(function (k) { return k >= stepRaw; });
      var y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step; if (y1 === y0) y1 = y0 + step;
      var X = function (i) { return L + (i * PW) / (pts.length - 1); }, Y = function (v) { return T + PH - ((v - y0) / (y1 - y0)) * PH; };
      for (var t = y0; t <= y1 + 1e-6; t += step) { el("line", { x1: L, x2: L + PW, y1: Y(t), y2: Y(t), stroke: "#e6e6e6", "stroke-width": 1, "stroke-dasharray": "2 3" }); el("text", { x: W - 4, y: Y(t) + 4, "text-anchor": "end", "font-size": 11, "font-family": MONO, fill: MUTE }, fmt(t)); }
      if (key === "p") { var smax = Math.max.apply(null, pts.map(function (x) { return x.s || 0; })) || 1, bw = Math.max(2, PW / pts.length * 0.35);
        pts.forEach(function (x, i) { var bh = (x.s / smax) * PH * 0.28; el("rect", { x: X(i) - bw / 2, y: T + PH - bh, width: bw, height: bh, fill: "#c9ced2" }); }); }
      el("line", { x1: L, x2: L + PW, y1: T + PH, y2: T + PH, stroke: INK, "stroke-width": 1 });
      var every = Math.max(1, Math.ceil(pts.length / 6));
      pts.forEach(function (x, i) { if (i % every && i !== pts.length - 1) return; if (i !== pts.length - 1 && pts.length - 1 - i < every * 0.6) return; el("line", { x1: X(i), x2: X(i), y1: T + PH, y2: T + PH + 4, stroke: INK }); el("text", { x: X(i), y: H - 6, "text-anchor": i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle", "font-size": 11, "font-family": MONO, fill: MUTE }, mon(x.m)); });
      var d = pts.map(function (x, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(x[key]).toFixed(1); }).join(" ");
      
      el("path", { d: d, fill: "none", stroke: INK, "stroke-width": 1.6, "stroke-linejoin": "round", "stroke-linecap": "round" });
      var hiI = vals.indexOf(hi), loI = vals.indexOf(lo);
      [[hiI, "High"], [loI, "Low"]].forEach(function (z) { if (z[0] === pts.length - 1 || hi === lo) return; var px = X(z[0]), py = Y(vals[z[0]]); el("circle", { cx: px, cy: py, r: 3, fill: "#fff", stroke: INK, "stroke-width": 1.5 }); el("text", { x: px, y: z[1] === "High" ? py - 8 : py + 16, "text-anchor": px < L + 40 ? "start" : px > L + PW - 40 ? "end" : "middle", "font-size": 10, "font-family": MONO, fill: MUTE }, z[1].toUpperCase() + " " + fmt(vals[z[0]])); });
      var lx = X(pts.length - 1), ly = Y(vals[vals.length - 1]), part = !!pts[pts.length - 1].q; el("circle", { cx: lx, cy: ly, r: 4, fill: part ? "#fff" : INK, stroke: INK, "stroke-width": part ? 2 : 0 }); /* show-from-15-v1 */
      var hover = el("line", { x1: 0, x2: 0, y1: T, y2: T + PH, stroke: INK, "stroke-width": 1, "stroke-dasharray": "3 3", opacity: 0 });
      var hdot = el("circle", { cx: 0, cy: 0, r: 4, fill: "#fff", stroke: INK, "stroke-width": 2, opacity: 0 });
      svg.onmousemove = function (ev) { var r = svg.getBoundingClientRect(), mx = ev.clientX - r.left, i = Math.max(0, Math.min(pts.length - 1, Math.round(((mx - L) / PW) * (pts.length - 1)))); var x = pts[i];
        hover.setAttribute("x1", X(i)); hover.setAttribute("x2", X(i)); hover.setAttribute("opacity", .5); hdot.setAttribute("cx", X(i)); hdot.setAttribute("cy", Y(x[key])); hdot.setAttribute("opacity", 1);
        tip.hidden = false; tip.innerHTML = "<b>" + mon(x.m, true) + "</b>" + (key === "p" ? "<span>Median " + money(x.p) + "</span>" : "") + "<span>" + (x.s || 0) + " sales" + (x.q ? " so far" : "") + "</span>" + (x.q ? "<span>Not all data may be in</span>" : ""); tip.style.left = Math.min(Math.max(X(i) - 70, 0), W - 150) + "px"; };
      svg.onmouseleave = function () { hover.setAttribute("opacity", 0); hdot.setAttribute("opacity", 0); tip.hidden = true; };
      var li = part && pts.length > 2 ? pts.length - 2 : pts.length - 1, ch = vals[li] / vals[0] - 1, up = ch >= 0, pc = Math.abs(ch * 100);
      box.querySelector("[data-st-now]").textContent = fmt(vals[li]);
      var sv = box.querySelector("[data-st-v]"); sv.textContent = (up ? "▲ " : "▼ ") + pc.toFixed(pc < 10 ? 1 : 0) + "%"; sv.className = up ? "up" : "dn";
      box.querySelector("[data-st-l]").textContent = "over " + (n === 12 ? "the past year" : n / 12 + " years") + " · " + mon(pts[li].m, true);
    }
    box.querySelectorAll(".mpc-range button").forEach(function (b) {
      b.addEventListener("click", function () { box.querySelectorAll(".mpc-range button").forEach(function (x) { x.classList.toggle("on", x === b); }); draw(Number(b.dataset.n)); });
    });
    // pulse-range-v3: redraw whenever the chart box changes size (styles can land after this script runs)
    var rt, lastW = 0; var redraw = function () { var w = svg.clientWidth; if (!w || w === lastW) return; lastW = w; draw(cur); };
    if (window.ResizeObserver) new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(redraw, 60); }).observe(svg);
    addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(redraw, 120); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { lastW = 0; redraw(); }); else requestAnimationFrame(function () { lastW = 0; redraw(); });
  });
})();
