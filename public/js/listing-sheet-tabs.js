/* listing-sheet-tabs-v1: tabbed listing details inside the listing modal (Details | Features | Rooms | Nearby | Costs).
   Data comes from /api/listing-detail's `details` (same helper as the listing page: src/lib/listingDetails.ts).
   Called from renderCard() in intent-review-modal.js. Sits just above #sheet-rooms; the old Rooms and Nearby blocks are
   hidden while it has data. The chosen tab and the cost settings carry over as the visitor moves between listings. */
(() => {
  if (window.renderSheetTabs) return;
  const cache = new Map(), nearbyCache = new Map();
  const state = { tab: "details", down: "20", rate: "4.5", amort: "25", fthb: false, roomView: "list" };
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const money = (n) => "$" + Math.round(n).toLocaleString("en-CA");
  let block = null, current = null;

  const css = `
  #preview-sheet.has-sheet-tabs #sheet-rooms, #preview-sheet.has-sheet-tabs #sheet-osm-amenities { display: none !important; }
  #sheet-tabs { margin: 30px 16px 26px; color: #152536; }
  #sheet-tabs { overflow-anchor: none; }
  #sheet-tabs .st-tabs { display: flex; gap: 2px; border-bottom: 1px solid #e1e5e3; overflow-x: auto; scrollbar-width: none; margin-bottom: 18px; }
  #sheet-tabs .st-tabs::-webkit-scrollbar { display: none; }
  #sheet-tabs .st-tabs button { flex: 0 0 auto; padding: 11px 12px; border: 0; border-bottom: 3px solid transparent; margin-bottom: -1px; background: none; color: #65717c; font: inherit; font-size: .95rem; font-weight: 750; cursor: pointer; white-space: nowrap; }
  #sheet-tabs .st-tabs button[aria-selected=true] { color: #152536; border-bottom-color: var(--accent, #2f6f73); }
  #sheet-tabs h4 { margin: 0 0 8px; font-size: .95rem; }
  #sheet-tabs .st-muted { color: #65717c; font-size: .86rem; }
  #sheet-tabs .st-facts { display: grid; grid-template-columns: repeat(2, 1fr); column-gap: 32px; margin: 0; }
  #sheet-tabs .st-facts div { display: flex; justify-content: space-between; gap: 14px; padding: 8px 0; border-bottom: 1px solid #eef1ef; font-size: .93rem; }
  #sheet-tabs .st-facts dt { color: #65717c; }
  #sheet-tabs .st-facts dd { margin: 0; font-weight: 700; text-align: right; }
  #sheet-tabs .st-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px 28px; }
  #sheet-tabs .st-rows { margin: 0; }
  #sheet-tabs .st-rows div { display: flex; justify-content: space-between; gap: 14px; padding: 7px 0; border-bottom: 1px solid #eef1ef; font-size: .92rem; }
  #sheet-tabs .st-rows dt { color: #65717c; }
  #sheet-tabs .st-rows dd { margin: 0; font-weight: 650; text-align: right; }
  #sheet-tabs .st-rsum { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 0 0 18px; padding: 12px 14px; border-radius: 6px; background: #f6f8f7; font-weight: 700; font-size: .92rem; }
  #sheet-tabs .st-rsum span { display: inline-flex; align-items: center; gap: 8px; }
  #sheet-tabs .st-rsum .st-ri { flex: 0 0 26px; width: 26px; height: 26px; border-radius: 3px; }
  #sheet-tabs .st-hl { margin: 0 0 18px; padding: 12px 14px; border-radius: 6px; background: #f6f8f7; }
  #sheet-tabs .st-hl .st-eyebrow { display: block; margin-bottom: 8px; color: var(--accent-text, var(--accent, #2f6f73)); font-size: .72rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
  #sheet-tabs .st-hl div { display: flex; flex-wrap: wrap; gap: 8px; }
  #sheet-tabs .st-hl div span { padding: 6px 12px; border: 1.5px solid color-mix(in srgb, var(--accent, #2f6f73) 30%, #fff); border-radius: 3px; background: #fff; font-size: .86rem; font-weight: 700; color: #152536; }
  #sheet-tabs .st-roomview { max-width: 240px; margin: 0 0 14px; }
  #sheet-tabs .st-roommap { display: block; width: 100%; height: auto; border: 1px solid #e3e7e4; border-radius: 6px; background: #fff; }
  #sheet-tabs .st-levels { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 22px 36px; }
  #sheet-tabs .st-level-head { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 6px; border-bottom: 2px solid #152536; }
  #sheet-tabs .st-level-head h4 { margin: 0; }
  #sheet-tabs .st-level-head span { color: #65717c; font-size: .82rem; font-weight: 700; }
  #sheet-tabs .st-roomlist { margin: 0; padding: 0; list-style: none; }
  #sheet-tabs .st-roomlist li { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; padding: 9px 0; border-bottom: 1px solid #eef1ef; font-size: .93rem; }
  #sheet-tabs .st-rn { flex: 1; font-weight: 650; }
  #sheet-tabs .st-roomlist li { align-items: center; }
  #sheet-tabs .st-ri { flex: 0 0 30px; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 3px; color: #3d5566; background: #eef2f4; }
  #sheet-tabs .st-ri--bed, #sheet-tabs .st-ri--primary { color: #7a5aa6; background: #f1ebf8; }
  #sheet-tabs .st-ri--bath { color: #2f7f9a; background: #e6f3f7; }
  #sheet-tabs .st-ri--kitchen, #sheet-tabs .st-ri--dining { color: #b0693a; background: #fbeee4; }
  #sheet-tabs .st-ri--living, #sheet-tabs .st-ri--family { color: #3f7d5c; background: #e8f3ec; }
  #sheet-tabs .st-rs { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  #sheet-tabs .st-rn small, #sheet-tabs .st-rs small { display: block; margin-top: 2px; color: #65717c; font-size: .78rem; font-weight: 500; white-space: normal; }
  #sheet-tabs .st-nearmap { grid-column: 1 / -1; display: flex; justify-content: flex-end; margin: -6px 0 2px; }
  #sheet-tabs .st-nearmap button { display: inline-flex; align-items: center; gap: 8px; padding: 9px 14px; border: 1.5px solid color-mix(in srgb, var(--accent, #2f6f73) 40%, #fff); border-radius: 3px; background: #fff; color: var(--accent-text, var(--accent, #2f6f73)); font: inherit; font-size: .9rem; font-weight: 750; cursor: pointer; }
  #sheet-tabs .st-nearmap button:hover { background: color-mix(in srgb, var(--accent, #2f6f73) 8%, #fff); }
  .st-pin-wrap { background: none; border: 0; }
  .st-pin { display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px 2px 2px; border-radius: 3px; background: #fff; color: #152536; font: 700 11.5px/1.15 system-ui, sans-serif; box-shadow: 0 1px 5px rgba(0,0,0,.28); white-space: nowrap; }
  .st-pin i { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 3px; background: var(--pin); }
  .st-pin b { max-width: 150px; overflow: hidden; text-overflow: ellipsis; font-weight: 700; }
  :is(#sheet-tabs, .nearby-walk) .st-walk-top { display: flex; align-items: center; justify-content: space-between; gap: 14px 20px; padding: 16px 18px; border: 1px solid #e3e7e4; border-radius: 6px; background: #f6f5f0; }
  :is(#sheet-tabs, .nearby-walk) .st-walk-top h4 { margin: 0; color: #152536; font-size: 1.12rem; font-weight: 800; line-height: 1.3; }
  :is(#sheet-tabs, .nearby-walk) .st-walk-top p { margin: 4px 0 0; color: #4a5864; font-size: .9rem; }
  :is(#sheet-tabs, .nearby-walk) .st-walk-top button { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 8px; padding: 11px 15px; border: 1.5px solid #17201d; border-radius: 3px; background: #17201d; color: #fff; font: inherit; font-size: .9rem; font-weight: 800; cursor: pointer; }
  :is(#sheet-tabs, .nearby-walk) .st-walk-top button:hover { background: #33413c; }
  :is(#sheet-tabs, .nearby-walk) .st-walk h5 { margin: 22px 0 2px; color: #65717c; font-size: .84rem; font-weight: 700; }
  :is(#sheet-tabs, .nearby-walk) .st-walk ul { margin: 0; padding: 0; list-style: none; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li { display: flex; align-items: center; gap: 13px; margin: 0; padding: 11px 0; border-bottom: 1px solid #e9edea; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li > i { flex: 0 0 38px; display: grid; place-items: center; height: 38px; border-radius: 4px; background: color-mix(in srgb, var(--pin) 13%, #fff); }
  :is(#sheet-tabs, .nearby-walk) .st-walk li > i svg { width: 19px; height: 19px; stroke: var(--pin); stroke-width: 2; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li > div { flex: 1; min-width: 0; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li strong { display: block; color: #152536; font-size: .97rem; font-weight: 700; line-height: 1.3; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li span { display: block; margin-top: 2px; color: #5b6872; font-size: .85rem; line-height: 1.4; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li em { font-style: normal; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li em::before { content: " · "; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li em b { font-weight: 400; white-space: nowrap; }
  :is(#sheet-tabs, .nearby-walk) .st-walk li > p { flex: 0 0 auto; margin: 0; text-align: right; white-space: nowrap; }
  :is(#sheet-tabs, .nearby-walk) .st-walk-note { margin: 12px 0 0; color: #65717c; font-size: .82rem; }
  @media (max-width: 640px) { :is(#sheet-tabs, .nearby-walk) .st-walk-top { display: block; } :is(#sheet-tabs, .nearby-walk) .st-walk-top button { justify-content: center; width: 100%; margin-top: 12px; } }
  #sheet-tabs .st-nearcards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
  /* nearby-calm-v1: Nearby card art as quiet decoration: thin slate lines, muted colours */
  #sheet-tabs .st-nearcards .st-ill svg { filter: saturate(.42) brightness(1.05); }
  #sheet-tabs .st-nearcards .st-ill .subj * { stroke: #6b7a84; stroke-width: .85; }
  #sheet-tabs .st-nearcards .st-ill :is(.win, .furrow, .ripple) { stroke-width: .7; opacity: .7; }
  #sheet-tabs .st-nearcards .st-ill .sun { opacity: .55; }
  #sheet-tabs .st-nearcards .st-ill :is(.hull, .sail) { opacity: .6; }
  #sheet-tabs .st-nc { overflow: hidden; border: 1px solid #e3e7e4; border-radius: 6px; background: #fff; }
  :is(#sheet-tabs, #sheet-cta) .st-ill svg { display: block; width: 100%; height: auto; }
  :is(#sheet-tabs, #sheet-cta) .st-ill .sky { fill: var(--sky); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .sun { fill: var(--sun); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .hill2 { fill: var(--hill2); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .hill { fill: var(--hill); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .mtn { fill: var(--mtn); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .mtn.far { fill: var(--far); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .snow { fill: #fff; }
  :is(#sheet-tabs, #sheet-cta) .st-ill .bldg { fill: var(--mtn); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .win, :is(#sheet-tabs, #sheet-cta) .st-ill .furrow, :is(#sheet-tabs, #sheet-cta) .st-ill .ripple { fill: none; stroke: #fff; stroke-width: 1.2; stroke-linecap: round; opacity: .85; }
  :is(#sheet-tabs, #sheet-cta) .st-ill .tree { fill: var(--tree); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .field { fill: var(--hill2); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .water { fill: var(--water); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .isle { fill: color-mix(in srgb, var(--tree) 70%, #fff); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .sand { fill: #f3e7c9; }
  :is(#sheet-tabs, #sheet-cta) .st-ill .hull { fill: var(--acc); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .sail { fill: #fff; stroke: var(--acc); stroke-width: .8; }
  :is(#sheet-tabs, #sheet-cta) .st-ill .subj * { stroke: #22323d; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
  :is(#sheet-tabs, #sheet-cta) .st-ill .w { fill: #fffdf8; }
  #sheet-cta .st-ill .guy * { stroke-width: 1.15; }
  #sheet-cta .st-ill .guy .head { stroke-width: .9; }
  #sheet-cta .st-ill .guy .suit { fill: #33414d; }
  #sheet-cta .st-ill .guy .shirt { fill: #fff; stroke: none; }
  #sheet-cta .st-ill .guy .tie { fill: var(--acc); stroke: none; }
  #sheet-cta .st-ill .guy .eye { fill: #22323d; stroke: none; }
  #sheet-cta .st-ill .guy .grin { fill: #fff; stroke-width: .4; }
  #sheet-cta .st-ill .guy .hairline { fill: none; stroke-width: .9; }
  #sheet-cta .st-ill .guy .glasses { fill: none; stroke-width: .35; }
  #sheet-cta .st-ill .guy .mouth { fill: none; stroke-width: .4; }
  /* calc-typing-v1: Costs calculator types 55378008 (BOOBLESS upside down), clears, repeats */
  .st-ill .calc-d { opacity: 0; animation: lhCalcW0 12s steps(1, end) infinite both; } /* calc-words-v1 */
  @keyframes lhCalcW0 { 0% { opacity: 0; } 3.33% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lhCalcW1 { 0% { opacity: 0; } 5.83% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lhCalcW2 { 0% { opacity: 0; } 8.33% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lhCalcW3 { 0% { opacity: 0; } 10.83% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lhCalcW4 { 0% { opacity: 0; } 13.33% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lhCalcW5 { 0% { opacity: 0; } 15.83% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lhCalcW6 { 0% { opacity: 0; } 18.33% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lhCalcW7 { 0% { opacity: 0; } 20.83% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lhCalcD0 { 0% { opacity: 0; } 58.33% { opacity: 1; } 93.33%, 100% { opacity: 0; } }
  @keyframes lhCalcD1 { 0% { opacity: 0; } 61.67% { opacity: 1; } 93.33%, 100% { opacity: 0; } }
  @keyframes lhCalcD2 { 0% { opacity: 0; } 65% { opacity: 1; } 93.33%, 100% { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .st-ill .calc-d { animation: none; opacity: 1; } }
  #sheet-cta .st-ill .guy-arm { transform-box: fill-box; transform-origin: 100% 0; animation: guyWave 3.2s ease-in-out infinite; }
  @keyframes guyWave { 0%, 60%, 100% { transform: rotate(0deg); } 75% { transform: rotate(10deg); } }
  @media (prefers-reduced-motion: reduce) { #sheet-cta .st-ill .guy-arm { animation: none; } }
  :is(#sheet-tabs, #sheet-cta) .st-ill .a { fill: var(--acc); }
  :is(#sheet-tabs, #sheet-cta) .st-ill .i { fill: none; }
  :is(#sheet-tabs, #sheet-cta) .st-ill rect.i { fill: color-mix(in srgb, var(--acc) 35%, #fff); }
  #sheet-tabs .st-nc-body { padding: 10px 14px 12px; }
  #sheet-tabs .st-nc-body h4 { margin: 0 0 6px; font-size: .78rem; letter-spacing: .06em; text-transform: uppercase; color: var(--accent-text, var(--accent, #2f6f73)); }
  #sheet-tabs .st-nc-body p { display: flex; justify-content: space-between; gap: 10px; margin: 0; padding: 4px 0; font-size: .86rem; color: #4a5864; }
  #sheet-tabs .st-nc-body p span:last-child { color: #65717c; white-space: nowrap; }
  #sheet-tabs .st-nc-body .st-nc-top { display: block; padding-bottom: 6px; margin-bottom: 2px; border-bottom: 1px solid #eef1ef; color: #152536; }
  #sheet-tabs .st-nc-body .st-nc-top strong { display: block; font-size: .95rem; }
  #sheet-tabs .st-nc-body .st-nc-top span { display: block; margin-top: 1px; font-size: .8rem; color: var(--accent-text, var(--accent, #2f6f73)); font-weight: 700; }
  #sheet-tabs .st-near { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 16px 24px; }
  #sheet-tabs .st-near p { display: flex; justify-content: space-between; gap: 10px; margin: 0; padding: 5px 0; border-bottom: 1px solid #eef1ef; font-size: .9rem; }
  #sheet-tabs .st-near p span:last-child { color: #65717c; white-space: nowrap; }
  #sheet-tabs .st-cost { --seg1: #2f6f73; --seg2: #e0a245; --seg3: #b98ac0; }
  #sheet-tabs .st-cost-hero { overflow: hidden; border: 1px solid #e3e7e4; border-radius: 6px; background: #fff; }
  #sheet-tabs .st-cost-hero .st-ill svg { height: 160px; } /* wide banner: cropped to a strip, ground kept */
  #sheet-tabs .st-cost-head { padding: 14px 18px 8px; }
  #sheet-tabs .st-eyebrow { display: block; color: var(--accent-text, var(--accent, #2f6f73)); font-size: .74rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
  #sheet-tabs .st-cost-head strong { display: block; font-size: clamp(2rem, 6vw, 2.6rem); line-height: 1.1; letter-spacing: -.02em; }
  #sheet-tabs .st-cost-head strong::after { content: " /month"; font-size: .95rem; font-weight: 600; color: #65717c; letter-spacing: 0; }
  #sheet-tabs .st-sub { color: #65717c; font-size: .86rem; }
  #sheet-tabs .st-bar { display: flex; gap: 3px; height: 12px; margin: 6px 18px 10px; border-radius: 3px; overflow: hidden; }
  #sheet-tabs .st-bar span { min-width: 6px; }
  #sheet-tabs .st-legend { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 0; padding: 0 18px 16px; list-style: none; font-size: .88rem; color: #4a5864; }
  #sheet-tabs .st-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 6px; border-radius: 3px; vertical-align: -1px; }
  #sheet-tabs .st-legend b { margin-left: 6px; color: #152536; }
  #sheet-tabs .st-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px 24px; margin: 18px 2px; }
  #sheet-tabs .st-ctl { display: grid; gap: 8px; color: #65717c; font-size: .84rem; font-weight: 700; }
  #sheet-tabs .st-ctl > span { display: flex; justify-content: space-between; gap: 8px; }
  #sheet-tabs .st-ctl b { color: #152536; }
  #sheet-tabs .st-ctl input[type=range] { width: 100%; accent-color: var(--accent, #2f6f73); }
  #sheet-tabs .st-pills { display: flex; gap: 6px; }
  #sheet-tabs .st-pills button { flex: 1; padding: 8px 10px; border: 1px solid #d7ddd9; border-radius: 3px; background: #fff; color: #4a5864; font: inherit; font-weight: 700; cursor: pointer; }
  #sheet-tabs .st-pills button[aria-pressed=true] { border-color: var(--accent, #2f6f73); background: var(--accent, #2f6f73); color: var(--on-accent, #fff); }
  #sheet-tabs .st-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin-bottom: 12px; }
  #sheet-tabs .st-card { padding: 14px 16px; border: 1px solid #e3e7e4; border-radius: 6px; background: #fafbfa; }
  #sheet-tabs .st-card h4 { margin: 0 0 6px; color: var(--accent-text, var(--accent, #2f6f73)); font-size: .78rem; letter-spacing: .06em; text-transform: uppercase; }
  #sheet-tabs .st-card .st-total { border-bottom: 0; padding-top: 10px; font-size: 1.04rem; }
  #sheet-tabs .st-card .st-total dt { color: #152536; font-weight: 800; }
  #sheet-tabs .st-card .st-total dd { font-weight: 850; }
  #sheet-tabs .st-big { margin: 6px 0 4px; font-size: 1.7rem; font-weight: 850; letter-spacing: -.01em; }
  #sheet-tabs .st-check { display: flex; align-items: center; gap: 8px; margin-top: 8px; color: #4a5864; font-size: .88rem; font-weight: 650; cursor: pointer; }
  #sheet-tabs .st-check input { accent-color: var(--accent, #2f6f73); }
  @media (max-width: 600px) { #sheet-tabs .st-facts { grid-template-columns: 1fr; } }
  `;
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);

  const sheet = () => document.getElementById("preview-sheet");
  function ensureBlock() {
    const rooms = document.getElementById("sheet-rooms");
    if (!rooms) return null;
    if (!block) { block = document.createElement("section"); block.id = "sheet-tabs"; block.setAttribute("aria-label", "Listing details"); }
    if (block.nextElementSibling !== rooms) rooms.before(block);
    block.style.removeProperty("display"); // the modal's layout pass hides empty blocks; ours always has buttons once drawn
    return block;
  }
  function off() { sheet()?.classList.remove("has-sheet-tabs"); if (block) block.innerHTML = ""; }

  function tabsFor(d) {
    return [
      d.keyFacts?.length ? ["details", "Details"] : null,
      d.featureGroups?.length ? ["features", "Features"] : null,
      d.roomLevels?.length ? ["rooms", "Rooms"] : null,
      d.lat && d.lng ? ["nearby", "Nearby"] : null,
      d.isActive && d.price > 0 ? ["costs", "Costs"] : null,
    ].filter(Boolean);
  }

  // Rooms: main floor first, then up, then down; a per-floor bed/bath count; approximate sq ft from feet-and-inch sizes.
  const levelRank = (l) => { const t = String(l).toLowerCase(); return /main|ground|first|entry/.test(t) ? 0 : /second|upper|top|third|loft/.test(t) ? 1 : /lower|below/.test(t) ? 2 : /basement/.test(t) ? 3 : 4; };
  const cleanSize = (s) => String(s || "").replace(/''/g, '"').replace(/\s*[x×]\s*/i, " × ");
  const sqftOf = (s) => {
    const m = String(s).match(/(\d+)'\s*(?:(\d+)"?)?\s*×\s*(\d+)'\s*(?:(\d+)"?)?/);
    return m ? Math.round((+m[1] + (+m[2] || 0) / 12) * (+m[3] + (+m[4] || 0) / 12)) : 0;
  };
  const levelSummary = (rooms) => {
    const isBath = (n) => /bath|ensuite|powder/i.test(n), isHalf = (n) => /partial|half|powder|2.?piece/i.test(n);
    const beds = rooms.filter((r) => /bedroom/i.test(r.name)).length;
    const baths = rooms.filter((r) => isBath(r.name)).reduce((t, r) => t + (isHalf(r.name) ? 0.5 : 1), 0);
    return [beds ? `${beds} bed` : "", baths ? `${baths} bath` : ""].filter(Boolean).join(" · ");
  };

  // Room icons + order: living spaces, then bedrooms (primary first), baths, then the rest.
  const ROOM_TYPES = [
    ["primary", /primary|master/i, 1], ["bed", /bed/i, 2], ["bath", /bath|ensuite|powder|wash|\dpc/i, 3],
    ["kitchen", /kitchen|pantry|nook/i, 0], ["dining", /dining/i, 0], ["living", /living|great room|sitting/i, 0],
    ["family", /family|rec|media|games|theatre|theater|bonus/i, 0], ["office", /office|den|study|library/i, 4],
    ["laundry", /laundry|utility/i, 5], ["storage", /storage|closet|walk-in|cellar|workshop|furnace|mechanical/i, 6],
    ["entry", /mud|entry|foyer|hall|porch|sunroom|loft/i, 4], ["garage", /garage|carport/i, 6],
  ];
  const roomType = (n) => ROOM_TYPES.find(([, re]) => re.test(n)) || ["other", null, 5];
  const RI = (d) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ROOM_ICONS = {
    bed: RI('<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 00-3-3h-7v5"/><circle cx="7" cy="11" r="2"/>'),
    primary: RI('<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 00-3-3h-7v5"/><circle cx="7" cy="11" r="2"/><path d="M14 4l1 2 2 .3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1L11 6.3l2-.3z"/>'),
    bath: RI('<path d="M4 12h16v3a4 4 0 01-4 4H8a4 4 0 01-4-4zM6 12V6a2 2 0 014 0M7 19l-1 2M17 19l1 2"/>'),
    kitchen: RI('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 10h16M8 6h.01M12 6h.01M8 14v3"/>'),
    dining: RI('<path d="M4 10h16M6 10v9M18 10v9M8 4v3a2 2 0 004 0V4M10 4v6M16 4c-1.5 0-2 2-2 3.5S15 10 16 10V4z"/>'),
    living: RI('<path d="M5 11V8a2 2 0 012-2h10a2 2 0 012 2v3M3 13a2 2 0 014 0v1h10v-1a2 2 0 014 0v5H3zM6 18v2M18 18v2"/>'),
    family: RI('<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>'),
    office: RI('<rect x="3" y="4" width="18" height="11" rx="1.5"/><path d="M3 15h18M9 19h6M12 15v4"/>'),
    laundry: RI('<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6h.01M11 6h.01"/>'),
    storage: RI('<path d="M3 8l9-5 9 5v11H3zM3 8h18M9 13h6"/>'),
    entry: RI('<path d="M5 21V4a1 1 0 011-1h12a1 1 0 011 1v17M3 21h18M15 12h.01"/>'),
    garage: RI('<path d="M3 21V9l9-5 9 5v12M7 21v-7h10v7M7 17h10"/>'),
    other: RI('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16"/>'),
  };
  const sortRooms = (rooms) => [...rooms].sort((a, b) => roomType(a.name)[2] - roomType(b.name)[2]);

  // A one-line overview above the room list: totals with the same coloured icons as the rows
  const roomsSummary = (d) => {
    const all = d.roomLevels.flatMap((l) => l.rooms);
    const beds = all.filter((r) => /bed/i.test(r.name)).length;
    const baths = all.filter((r) => /bath|ensuite|powder|\dpc/i.test(r.name)).reduce((t, r) => t + (/partial|half|powder|2.?pc|2.?piece/i.test(r.name) ? 0.5 : 1), 0);
    const area = d.keyFacts.find((f) => f.label === "Living area")?.value;
    const floors = d.roomLevels.length;
    const item = (t, text) => `<span><i class="st-ri st-ri--${t}">${ROOM_ICONS[t]}</i>${esc(text)}</span>`;
    return `<div class="st-rsum">${[beds && item("bed", `${beds} bedroom${beds === 1 ? "" : "s"}`), baths && item("bath", `${baths} bath${baths === 1 ? "" : "s"}`),
      area && item("living", area), floors > 1 && item("storage", `${floors} floors`), item("other", `${all.length} rooms measured`)].filter(Boolean).join("")}</div>`;
  };

  function panel(id, d) {
    if (id === "details") return `<dl class="st-facts">${d.keyFacts.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join("")}</dl>`;
    if (id === "features") return `${d.highlights?.length ? `<div class="st-hl"><span class="st-eyebrow">Stands out</span><div>${d.highlights.map((h) => `<span>${esc(h)}</span>`).join("")}</div></div>` : ""}<div class="st-groups">${d.featureGroups.map((g) => `<div><h4>${esc(g.title)}</h4><dl class="st-rows">${g.rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join("")}</dl></div>`).join("")}</div>`;
    if (id === "rooms" && !cardHasPlan()) {
      const mls = window.__sheetActiveCard?.dataset.mls || current;
      const toggle = `<div class="st-pills st-roomview">${[["list", "List"], ["map", "Size map"]].map(([v, l]) => `<button type="button" data-rv="${v}" aria-pressed="${state.roomView === v}">${l}</button>`).join("")}</div>`;
      if (state.roomView === "map") return `${roomsSummary(d)}${toggle}<img class="st-roommap" src="/api/room-map?mls=${encodeURIComponent(mls)}" alt="Every room drawn to its size, by floor" loading="lazy" />`;
      return `${roomsSummary(d)}${toggle}${roomsList(d)}`;
    }
    if (id === "rooms") return `${roomsSummary(d)}${roomsList(d)}`;
    return panelOther(id, d);
  }
  const cardHasPlan = () => { try { return JSON.parse(window.__sheetActiveCard?.dataset.floorplans || "[]").length > 0; } catch { return false; } };
  const roomsList = (d) => `<div class="st-levels">${[...d.roomLevels].sort((a, b) => levelRank(a.level) - levelRank(b.level)).map((l) => `
      <div class="st-level">
        <div class="st-level-head"><h4>${esc(l.level)}</h4><span>${esc(levelSummary(l.rooms))}</span></div>
        <ul class="st-roomlist">${sortRooms(l.rooms).map((r) => { const size = cleanSize(r.size), area = sqftOf(size), t = roomType(r.name)[0]; return `
          <li><span class="st-ri st-ri--${t}">${ROOM_ICONS[t]}</span><span class="st-rn">${esc(r.name)}${r.feats ? `<small>${esc(r.feats)}</small>` : ""}</span>
          <span class="st-rs">${esc(size)}${area ? `<small>${area.toLocaleString("en-CA")} sq ft</small>` : ""}</span></li>`; }).join("")}</ul>
      </div>`).join("")}</div>`;
  function panelOther(id, d) {
    if (id === "nearby") return `<div class="st-near" id="st-nearby"><p class="st-muted">Loading what's nearby…</p></div>`;
    if (id === "costs") return `<div class="st-cost">
        <div class="st-cost-hero">
          <div class="st-ill">${illustration(costSubject(current), 1, d, hashOf(current))}</div>
          <div class="st-cost-head">
            <span class="st-eyebrow">Estimated monthly</span>
            <strong id="st-monthly">—</strong>
            <span class="st-sub" id="st-monthly-sub"></span>
          </div>
          <div class="st-bar" id="st-bar"></div>
          <ul class="st-legend" id="st-legend"></ul>
        </div>
        <div class="st-controls">
          <label class="st-ctl"><span>Down payment <b id="st-down-out"></b></span>
            <input type="range" data-k="down" min="5" max="50" step="1" value="${esc(state.down)}" /></label>
          <label class="st-ctl"><span>Interest rate <b id="st-rate-out"></b></span>
            <input type="range" data-k="rate" min="2" max="9" step="0.05" value="${esc(state.rate)}" /></label>
          <div class="st-ctl"><span>Amortization</span>
            <div class="st-pills">${["25", "30"].map((v) => `<button type="button" data-amort="${v}" aria-pressed="${v === state.amort}">${v} years</button>`).join("")}</div></div>
        </div>
        <div class="st-cards">
          <div class="st-card"><h4>Cash to close</h4><dl class="st-rows" id="st-close"></dl>
            <label class="st-check"><input type="checkbox" data-k="fthb"${state.fthb ? " checked" : ""} /> I'm a first-time buyer</label></div>
          <div class="st-card"><h4>Income to qualify</h4><p class="st-big" id="st-income"></p><p class="st-muted" id="st-income-note"></p></div>
        </div>
        <p class="st-muted" id="st-calc-note"></p>
        <p class="st-muted">Estimates only, to help you plan. Your lender and lawyer will confirm the real numbers.</p>
      </div>`;
    return "";
  }

  // Canadian mortgages compound semi-annually; CMHC premium applies under 20% down on homes under $1.5M.
  // BC property transfer tax: 1% to $200K, 2% to $2M, 3% to $3M, 5% above. First-time buyers: tax on the first $500K
  // waived for homes up to $835K, phased out by $860K. Income: the federal stress test (higher of rate + 2% or 5.25%)
  // with housing costs at 39% of gross income (heat at $100/mo, half the strata fee).
  const payment = (loan, rate, years) => { const i = Math.pow(1 + rate / 200, 1 / 6) - 1, n = years * 12; return i ? loan * i / (1 - Math.pow(1 + i, -n)) : loan / n; };
  const ptt = (p) => Math.min(p, 200000) * 0.01 + Math.max(0, Math.min(p, 2000000) - 200000) * 0.02 + Math.max(0, Math.min(p, 3000000) - 2000000) * 0.03 + Math.max(0, p - 3000000) * 0.05;
  const fthbRelief = (p) => p <= 835000 ? Math.min(ptt(p), 8000) : p < 860000 ? 8000 * (860000 - p) / 25000 : 0;
  const short = (n) => n >= 1e6 ? "$" + (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M" : "$" + Math.round(n / 1000) + "K";
  function calc(d) {
    if (!block.querySelector("#st-monthly")) return;
    const price = d.price, taxRaw = d.tax?.annual || 0, taxYr = taxRaw > 0 && taxRaw <= price * 0.05 ? taxRaw : 0, strata = d.strataFee || 0; // tax-sanity-v1
    const pct = +state.down / 100, rate = Math.max(0, +state.rate || 0), years = +state.amort;
    const minDown = price <= 500000 ? price * 0.05 : price < 1500000 ? 25000 + (price - 500000) * 0.1 : price * 0.2;
    const down = Math.max(price * pct, minDown);
    const base = price - down, ltv = base / price;
    const prem = price < 1500000 ? (ltv > 0.9 ? 0.04 : ltv > 0.85 ? 0.031 : ltv > 0.8 ? 0.028 : 0) : 0;
    const loan = base * (1 + prem);
    const pay = payment(loan, rate, years);
    const parts = [["Mortgage", pay, "var(--seg1)"], ["Property tax", taxYr / 12, "var(--seg2)"], ["Strata fee", strata, "var(--seg3)"]].filter((x) => x[1] > 0);
    const total = parts.reduce((t, x) => t + x[1], 0);
    const $ = (sel) => block.querySelector(sel);
    $("#st-monthly").textContent = money(total); calcCount(block, total);
    $("#st-monthly-sub").textContent = `${rate.toFixed(2).replace(/0$/, "")}% over ${years} years${prem ? " · incl. CMHC insurance" : ""}`;
    $("#st-bar").innerHTML = parts.map(([l, v, c]) => `<span style="flex:${v};background:${c}" title="${esc(l)}"></span>`).join("");
    $("#st-legend").innerHTML = parts.map(([l, v, c]) => `<li><i style="background:${c}"></i>${esc(l)}<b>${money(v)}</b></li>`).join("");
    $("#st-down-out").textContent = `${(down / price * 100).toFixed(down > price * pct + 1 ? 1 : 0)}% · ${money(down)}`;
    $("#st-rate-out").textContent = `${rate.toFixed(2)}%`;
    const tax = ptt(price), relief = state.fthb ? fthbRelief(price) : 0, legal = 1800;
    $("#st-close").innerHTML = [["Down payment", down], ["Property transfer tax", tax - relief], ["Legal, inspection, adjustments (about)", legal]]
      .map(([l, v]) => `<div><dt>${esc(l)}</dt><dd>${money(v)}</dd></div>`).join("") +
      `<div class="st-total"><dt>Total</dt><dd>${money(down + tax - relief + legal)}</dd></div>`;
    const qRate = Math.max(rate + 2, 5.25), qPay = payment(loan, qRate, years);
    const income = (qPay + taxYr / 12 + 100 + strata / 2) * 12 / 0.39;
    $("#st-income").textContent = `${short(income)} / year`;
    $("#st-income-note").textContent = `Household income lenders would usually want to see, tested at ${qRate.toFixed(2)}%.`;
    $("#st-calc-note").textContent = (down > price * pct + 1 ? `The minimum down payment at this price is ${money(minDown)}. ` : "") +
      (state.fthb && !relief ? "First-time buyer relief only applies to homes under $860K. " : "") +
      (!taxYr ? "Property tax isn't on file for this listing." : "");
  }

  // Nearby: illustrated cards in the hero-art style (soft sky, sun, hills, ink-outlined subject).
  const ORDER = ["grocery", "school", "park", "medical", "recreation", "restaurant", "cafe", "transit", "golf", "ev charging"];
  const norm = (c) => String(c).toLowerCase().replace(/[_-]+/g, " ").trim();
  const catLabel = (c) => ({ "ev charging": "EV charging" })[norm(c)] || norm(c).replace(/\b\w/g, (m) => m.toUpperCase());
  const dist = (km) => km < 1 ? Math.round(km * 100) * 10 + " m" : km.toFixed(1) + " km";
  // Straight-line distance, so times are rough: walking ~5 km/h on roads that wander, driving ~40 km/h in town.
  const travel = (km) => km <= 1.5 ? `${dist(km)} · ${Math.max(1, Math.round(km * 1.3 * 12))} min walk` : `${dist(km)} · ${Math.max(2, Math.round(km * 1.3 * 1.5) + 1)} min drive`;
  function tidyNearby(raw) {
    const items = [];
    for (const [c, list] of Object.entries(raw)) for (const x of list || []) if (x && x.name) {
      let cat = norm(c);
      if (/hospital|clinic|medical|pharmac|dental|health (centre|center|unit)/i.test(x.name) && !/fitness|gym/i.test(x.name) && cat !== "medical") cat = "medical";
      items.push({ ...x, cat });
    }
    items.sort((a, b) => (+a.distKm || 0) - (+b.distKm || 0));
    const seen = new Set(), by = new Map();
    // A place listed in two categories keeps the one buyers care about most (Save-On-Foods = grocery, not medical).
    const rank = (c) => { const i = ORDER.indexOf(c); return i < 0 ? 99 : i; };
    for (const x of [...items].sort((a, b) => rank(a.cat) - rank(b.cat))) {
      const k = x.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
      if (!by.has(x.cat)) by.set(x.cat, []);
      by.get(x.cat).push(x);
    }
    // Supermarkets before corner stores and gas stations (a buyer asking "groceries?" means a real store).
    const minor = (x) => x.cat === "grocery" && /convenience|circle k|7.?eleven|corner|gas|petro|esso|shell|chevron|husky|mobil|market express|grab/i.test(x.name) ? 1 : 0;
    for (const list of by.values()) list.sort((a, b) => minor(a) - minor(b) || (+a.distKm || 0) - (+b.distKm || 0));
    return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[1][0].distKm - b[1][0].distKm).slice(0, 9);
  }
  const SUBJECT = {
    school: '<path class="w" d="M42 50V30l18-10 18 10v20z"/><path class="a" d="M40 31l20-12 20 12"/><rect class="i" x="55" y="38" width="10" height="12"/><rect class="i" x="46" y="34" width="6" height="6"/><rect class="i" x="68" y="34" width="6" height="6"/><path class="i" d="M60 19V9"/><path class="a" d="M60 9h8l-2 3 2 3h-8"/>',
    park: '<path class="i" d="M44 50V38M74 50V34"/><circle class="a" cx="44" cy="31" r="9"/><circle class="a" cx="74" cy="25" r="11"/><path class="w" d="M52 44h14v3H52z"/><path class="i" d="M54 47v3M64 47v3"/>',
    grocery: '<rect class="w" x="40" y="28" width="40" height="22"/><path class="a" d="M38 22h44l-3 8H41z"/><path class="i" d="M48 22v8M56 22v8M64 22v8M72 22v8"/><rect class="i" x="55" y="38" width="10" height="12"/><rect class="i" x="44" y="35" width="7" height="7"/><rect class="i" x="69" y="35" width="7" height="7"/>',
    medical: '<rect class="w" x="42" y="22" width="36" height="28"/><rect class="i" x="55" y="40" width="10" height="10"/><path class="a" d="M57 26h6v5h5v6h-5v5h-6v-5h-5v-6h5z"/>',
    recreation: '<path class="w" d="M38 50V34c0-9 10-15 22-15s22 6 22 15v16z"/><path class="i" d="M38 34h44"/><path class="a" d="M44 43c3-3 5-3 8 0s5 3 8 0 5-3 8 0 5 3 8 0"/>',
    restaurant: '<rect class="w" x="40" y="28" width="40" height="22"/><path class="a" d="M38 28c0-6 10-8 22-8s22 2 22 8z"/><circle class="w" cx="60" cy="40" r="6"/><path class="i" d="M51 34v12M49 34v4h4v-4M69 34v12M69 34c3 0 3 6 0 6"/>',
    cafe: '<rect class="w" x="40" y="28" width="40" height="22"/><path class="a" d="M38 28c0-6 10-8 22-8s22 2 22 8z"/><path class="w" d="M53 36h12v8a4 4 0 01-4 4h-4a4 4 0 01-4-4z"/><path class="i" d="M65 38h2a2 2 0 010 5h-2"/>',
    transit: '<rect class="a" x="38" y="26" width="44" height="20" rx="4"/><rect class="w" x="42" y="30" width="10" height="7"/><rect class="w" x="55" y="30" width="10" height="7"/><rect class="w" x="68" y="30" width="10" height="7"/><circle class="w" cx="47" cy="47" r="3"/><circle class="w" cx="73" cy="47" r="3"/>',
    golf: '<ellipse class="a" cx="60" cy="49" rx="20" ry="3"/><path class="i" d="M62 49V16"/><path class="a" d="M62 16l12 5-12 5z"/><circle class="w" cx="50" cy="46" r="2"/>',
    "ev charging": '<rect class="w" x="50" y="20" width="20" height="30" rx="3"/><rect class="i" x="54" y="24" width="12" height="7"/><path class="a" d="M61 33l-5 7h4l-2 6 6-8h-4l2-5z"/><path class="i" d="M70 30c6 0 6 8 6 12s0 8 4 8"/>',
    costs: '<path class="w" d="M44 50V32l16-12 16 12v18z"/><path class="a" d="M41 33l19-15 19 15"/><rect class="i" x="55" y="38" width="10" height="12"/><circle class="a" cx="86" cy="40" r="5"/><path class="i" d="M91 40h9M96 40v4M99 40v3"/>',
  };
  // Banner subjects, themed per section and rotated per listing: visiting (CTA) and money (Costs).
  SUBJECT["cta-door"] = '<path class="w" d="M42 48V29l18-13 18 13v19z"/><path class="a" d="M39 30l21-16 21 16"/><rect class="i" x="55" y="35" width="10" height="13"/><path class="w" d="M55 35l-6 3v12l6-2z"/><path class="a" d="M53 48h14l7 8H46z"/><rect class="i" x="68" y="33" width="6" height="6"/><circle class="a" cx="38" cy="45" r="4"/><circle class="a" cx="82" cy="45" r="4"/>';
  // cta-guy-v2: a host in a suit beside the house, gesturing visitors in (open hand toward the door)
  // host-look-v1: the host is drawn from the agent's chosen look (hair, colour, beard, glasses, smile),
  // set in Admin > Site settings and printed on the page as data-host-look. No look set = the default host.
  const HOST_DEFAULT = { figure: "man", hair: "short", hairColor: "#3b2f2a", beard: "none", glasses: false, smile: "smile" };
  const hostLook = () => {
    try { const raw = document.querySelector("[data-host-look]")?.getAttribute("data-host-look"); return { ...HOST_DEFAULT, ...(raw ? JSON.parse(raw) : {}) }; }
    catch { return { ...HOST_DEFAULT }; }
  };
  const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || "")) ? c : HOST_DEFAULT.hairColor);
  window.__hostSvg = (look, dx = 0) => {
    const L = { ...HOST_DEFAULT, ...(look || {}) }, col = safeColor(L.hairColor);
    const HAIR = {
      bald: `<path class="hairline" style="stroke:${col}" d="M88.2 36.6q-.2 1.2.2 2.1M93.8 36.6q.2 1.2-.2 2.1"/>`,
      short: `<path style="fill:${col};stroke:none" d="M87.9 36.6c0-2.2 1.4-3.6 3.1-3.6s3.1 1.4 3.1 3.5c-.8-.8-1.8-1.3-3.1-1.3s-2.3.5-3.1 1.4z"/>`,
      long: `<path style="fill:${col};stroke:none" d="M87.6 40.6c-.5-2.4-.4-4.6.6-5.9.7-1 1.7-1.6 2.8-1.6s2.1.6 2.8 1.6c1 1.3 1.1 3.5.6 5.9-.4-1.3-.6-2.6-.7-3.8-.9-.6-1.8-.9-2.7-.9s-1.9.3-2.7.9c-.1 1.2-.3 2.5-.7 3.8z"/>`,
      curly: `<path style="fill:${col};stroke:none" d="M87.8 37c-.6-.9-.2-2 .6-2.3 0-1 1-1.7 1.9-1.3.5-.7 1.6-.7 2.1 0 .9-.4 1.9.3 1.9 1.3.8.3 1.2 1.4.6 2.3-.9-.7-2-1.1-3.5-1.1s-2.6.4-3.6 1.1z"/>`,
    };
    const BEARD = {
      none: "",
      stubble: `<path style="fill:${col};stroke:none;opacity:.35" d="M88.4 38.6q2.6 3.6 5.2 0q-.1 2.4-2.6 2.6q-2.5-.2-2.6-2.6z"/>`,
      full: `<path style="fill:${col};stroke:none" d="M88.2 38.2q.2 3.2 2.8 3.2t2.8-3.2q-.6 1-1.3 1.1-.4-.5-1.5-.5t-1.5.5q-.7-.1-1.3-1.1z"/>`,
    };
    const glasses = L.glasses ? '<path class="glasses" d="M89.1 37.3a.75.75 0 1 0 1.5 0a.75.75 0 1 0 -1.5 0zM91.4 37.3a.75.75 0 1 0 1.5 0a.75.75 0 1 0 -1.5 0zM90.6 37.2h.8"/>' : "";
    const mouth = L.smile === "grin" ? '<path class="grin" d="M89.7 38.6q1.3 1.6 2.6 0z"/>' : '<path class="mouth" d="M90.2 38.9q.8.6 1.6 0"/>';
    // Man: suit and tie. Woman: fitted blazer, skirt, no tie.
    const body = L.figure === "woman"
      ? '<path class="i" d="M90.1 49.8l-.3 5.2M91.9 49.8l.3 5.2"/><path class="suit" d="M88.3 41.6c0-.6.5-1 1-1h3.4c.5 0 1 .4 1 1l.2 4.6h-5.8z"/><path class="suit" d="M88.2 46.2h5.6l1 3.8h-7.6z"/><path class="shirt" d="M90.1 40.8h1.8L91 43.6z"/><path class="i" d="M93.7 42.6l.9 4.6"/><path class="i guy-arm" d="M88.3 42.8l-3.2.4-1.4-.9"/>'
      : '<path class="i" d="M89.7 48.8l-.6 6.2M92.3 48.8l.6 6.2"/><path class="suit" d="M88 41.6c0-.6.5-1 1-1h4c.5 0 1 .4 1 1l.6 7.4h-7.2z"/><path class="shirt" d="M90.1 40.8h1.8L91 43.4z"/><path class="tie" d="M91 41.9l-.55 2.9.55 1 .55-1z"/><path class="i" d="M94 42.6l.9 5.6"/><path class="i guy-arm" d="M88 42.8l-3.2.4-1.4-.9"/>';
    return `<g class="guy" transform="translate(${dx} 0)">${body}<circle class="w head" cx="91" cy="37.2" r="3.1"/>${HAIR[L.hair] || HAIR.short}${BEARD[L.beard] || ""}<circle class="eye" cx="90" cy="37.2" r=".34"/><circle class="eye" cx="92" cy="37.2" r=".34"/>${glasses}${mouth}</g>`;
  };
  const GUY_DX = { "cta-town": 12, "cta-land": 12 };
  SUBJECT["cta-sign"] = '<path class="i" d="M48 52V18M48 20h30"/><path class="i" d="M56 20v6M70 20v6"/><rect class="a" x="52" y="26" width="24" height="13" rx="2"/><text x="64" y="35.5" text-anchor="middle" font-size="7" font-weight="800" style="stroke:none;fill:#fff;font-family:system-ui,sans-serif">OPEN</text><circle class="a" cx="42" cy="47" r="5"/><circle class="a" cx="82" cy="47" r="4"/>';
  SUBJECT["cost-coins"] = '<path class="a" d="M38 52v-6h18v6zM38 46v-6h18v6zM38 40v-6h18v6zM62 52v-6h18v6zM62 46v-6h18v6z"/><path class="w" d="M63 40V32l8-7 8 7v8z"/><path class="a" d="M61 33l10-9 10 9"/><rect class="i" x="69" y="34" width="4" height="6"/>';
  SUBJECT["cost-calc"] = '<rect class="w" x="48" y="20" width="24" height="32" rx="3"/><rect class="a" x="52" y="24" width="16" height="7" rx="1"/><text x="53.3" y="29.9" textLength="13.4" lengthAdjust="spacingAndGlyphs" style="stroke:none;fill:#22323d;font:700 3.8px ui-monospace,Consolas,monospace"><tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-delay:0.6s">5</tspan><tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-delay:0.95s">5</tspan><tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-delay:1.3s">3</tspan><tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-delay:1.65s">7</tspan><tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-delay:2s">8</tspan><tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-delay:2.35s">0</tspan><tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-delay:2.7s">0</tspan><tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-delay:3.05s">8</tspan></text><path class="i" d="M54 36h2M59 36h2M64 36h2M54 41h2M59 41h2M64 41h2M54 46h2M59 46h2"/><rect class="a" x="63" y="44" width="4" height="5" rx="1"/>';
  SUBJECT["cta-condo"] = '<rect class="w" x="44" y="10" width="32" height="42"/><path class="a" d="M42 10h36v4H42z"/><rect class="i" x="49" y="18" width="6" height="5"/><rect class="i" x="57" y="18" width="6" height="5"/><rect class="i" x="65" y="18" width="6" height="5"/><rect class="i" x="49" y="27" width="6" height="5"/><rect class="a" x="57" y="27" width="6" height="5"/><rect class="i" x="65" y="27" width="6" height="5"/><rect class="i" x="49" y="36" width="6" height="5"/><rect class="i" x="65" y="36" width="6" height="5"/><rect class="a" x="56" y="43" width="8" height="9"/><path class="a" d="M53 52h14l5 5H48z"/>';
  SUBJECT["cta-town"] = '<path class="w" d="M32 50V32l10-9 10 9v18zM52 50V32l10-9 10 9v18zM72 50V32l10-9 10 9v18z"/><path class="a" d="M30 33l12-11 10 9 10-9 10 9 10-9 12 11"/><rect class="i" x="39" y="41" width="6" height="9"/><rect class="a" x="59" y="41" width="6" height="9"/><rect class="i" x="79" y="41" width="6" height="9"/><rect class="i" x="38" y="31" width="8" height="5"/><rect class="i" x="58" y="31" width="8" height="5"/><rect class="i" x="78" y="31" width="8" height="5"/>';
  SUBJECT["cta-cabin"] = '<path class="w" d="M42 50V32h36v18z"/><path class="a" d="M36 34l24-20 24 20z"/><path class="i" d="M42 37h36M42 42h36M42 47h36"/><rect class="a" x="55" y="38" width="10" height="12"/><path class="i" d="M71 20v-6h4v9"/><circle class="w" cx="73" cy="10" r="2"/>';
  SUBJECT["cta-land"] = '<path class="a" d="M30 50l14-6h34l14 6z"/><path class="i" d="M34 50l2-14M88 50l-2-14M44 44l1-12M76 44l-1-12"/><path class="a" d="M34 36l5 2-5 2M86 36l-5 2 5 2"/><path class="i" d="M58 46V22"/><rect class="w" x="50" y="22" width="22" height="12" rx="1"/><path class="i" d="M54 27h14M54 30h9"/>';
  // cta-guy-v3: the host stands beside every CTA picture (wider buildings get him a little further out)
  SUBJECT["cta-mobile"] = '<path class="w" d="M34 49V35h50v14z"/><path class="a" d="M32 36l3-5h48l3 5z"/><path class="i" d="M34 46h50"/><rect class="i" x="39" y="38" width="8" height="5"/><rect class="i" x="50" y="38" width="8" height="5"/><rect class="a" x="63" y="37" width="7" height="12"/><path class="a" d="M60 49h13l3 5H57z"/><rect class="i" x="74" y="38" width="6" height="5"/>';
  // CTA shows the kind of home this is; a few houses get the "open house" sign for variety
  const ctaSubject = (key, d) => {
    const c = window.__sheetActiveCard;
    const t = [d?.keyFacts?.find?.((f) => f.label === "Type")?.value, d?.keyFacts?.find?.((f) => f.label === "Style")?.value, c?.dataset.type, c?.dataset.propertyType].map((v) => String(v || "").toLowerCase()).join(" ");
    if (/mobile|manufactured|modular|single.?wide|double.?wide/.test(t)) return "cta-mobile";
    if (/condo|apartment/.test(t)) return "cta-condo";
    if (/town|row|duplex|half/.test(t)) return "cta-town";
    if (/land|lot/.test(t)) return "cta-land";
    if (/cabin|chalet|acreage|recreational|log|rural/.test(t)) return "cta-cabin";
    return "cta-door"; // cta-guy-v3: always the house with the host at the door (the OPEN sign is retired)
  };
  // calc-words-v1: the Costs calculator types a classic upside-down word (picked per listing), clears, then types $$$
  const CALC_WORDS = ["0.7734", "5318008", "372215", "32008"]; // hELLO, BOOBIES, SIZZLE, BOOZE
  const calcSpans = (s, kind) => [...s].map((ch, i) => `<tspan class="calc-d" style="stroke:none;stroke-width:0;fill:#22323d;animation-name:lhCalc${kind}${i}">${ch}</tspan>`).join("");
  const CALC_FONT = "stroke:none;fill:#22323d;font:700 3.8px ui-monospace,Consolas,monospace";
  CALC_WORDS.forEach((w, n) => {
    SUBJECT["cost-calc-" + n] = SUBJECT["cost-calc"].replace(/<text[\s\S]*<\/text>/, () =>
      `<text x="66.6" y="29.9" text-anchor="end" textLength="${(w.length * 1.675).toFixed(2)}" lengthAdjust="spacingAndGlyphs" style="${CALC_FONT}">${calcSpans(w, "W")}</text>` +
      `<text x="60" y="29.9" text-anchor="middle" style="${CALC_FONT}">${calcSpans("$$$", "D")}</text>`);
  });
  // calc-count-v1: the calculator counts up to the monthly estimate (all sites); re-counts when the buyer changes the inputs
  SUBJECT["cost-calc-live"] = SUBJECT["cost-calc"].replace(/<text[\s\S]*<\/text>/, () => `<text class="calc-live" x="66.6" y="29.9" text-anchor="end" style="stroke:none;fill:#22323d;font:700 3.6px ui-monospace,Consolas,monospace">0</text>`);
  const costSubject = () => "cost-calc-live";
  const calcRuns = new WeakMap();
  const calcCount = (block, total) => {
    const out = block?.querySelector?.(".calc-live"); if (!out) return;
    const target = Math.round(Number(total) || 0);
    if (calcRuns.get(out) === target) return; calcRuns.set(out, target);
    const fmt = (n) => n.toLocaleString("en-CA");
    if (!target || matchMedia("(prefers-reduced-motion: reduce)").matches) { out.textContent = fmt(target); return; }
    const from = parseInt(String(out.textContent).replace(/[^\d]/g, ""), 10) || 0, t0 = performance.now(), dur = 1400;
    const step = (now) => { if (calcRuns.get(out) !== target) return; const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); out.textContent = fmt(Math.round(from + (target - from) * e)); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const PIN = '<path class="a" d="M60 14c-7 0-12 5-12 12 0 9 12 22 12 22s12-13 12-22c0-7-5-12-12-12z"/><circle class="w" cx="60" cy="26" r="4"/>';
  // Scenery from the town and the listing's area: mountain towns get peaks, rivers and forest; coastal cities get skyline and harbour.
  // Each card takes a different mix so the grid doesn't repeat. Subject sits centre (x 78-122) on the ground.
  const TOWN_SCENES = [
    [/fernie|sparwood|elkford|revelstoke|golden|rossland|kimberley|whistler|canmore|cranbrook|panorama|sun peaks|big white|squamish|smithers/, [["mtn", "snow", "river"], ["mtn", "snow", "forest"], ["mtn2", "snow", "river", "forest"], ["mtn", "forest"]]],
    [/nelson|invermere|windermere|kaslo|nakusp|kelowna|penticton|vernon|salmon arm|radium|castlegar|creston/, [["mtn", "snow", "lake"], ["mtn2", "lake", "boat"], ["mtn", "forest", "lake"]]],
    [/tofino|ucluelet|parksville|qualicum|sooke|port renfrew|sechelt|gibsons|denman|hornby/, [["ocean", "beach", "forest"], ["ocean", "islands", "boat"], ["ocean", "forest", "islands"]]],
    [/nanaimo|victoria|saanich|oak bay|esquimalt|langford|colwood|sidney|comox|courtenay|campbell river|vancouver|duncan|ladysmith|greater victoria|view royal/, [["city", "ocean"], ["ocean", "islands", "boat"], ["city", "ocean", "boat"], ["ocean", "islands", "forest"]]],
  ];
  const AREA_SCENES = [
    [/alpine|resort|ridge|mountain|mount\b|mt\b|summit|peak|ski|heights|highline/, ["mtn2", "snow", "forest"]],
    [/river|creek|brook|falls|elk/, ["mtn", "river", "forest"]],
    [/lake|pond/, ["mtn", "lake", "boat"]],
    [/beach|bay|harbour|harbor|cove|shore|ocean|point|island|marina|waterfront|departure|hammond/, ["ocean", "islands", "boat"]],
    [/downtown|city|centre|center|old town|central|uptown/, ["city", "forest"]],
    [/farm|rural|acreage|ranch|meadow|valley|prairie/, ["fields", "forest"]],
    [/forest|wood|park|trail|grove|pine/, ["forest", "mtn"]],
  ];
  const scenesFor = (d) => {
    const town = String(d?.city || document.body.dataset.city || location.pathname.split("/")[1] || "").replace(/-/g, " ").toLowerCase();
    const area = String(d?.areaLabel || "").toLowerCase();
    const fromArea = AREA_SCENES.filter(([re]) => re.test(area)).map(([, f]) => f);
    const fromTown = (TOWN_SCENES.find(([re]) => re.test(town)) || [null, [["forest"], ["fields", "forest"], ["forest", "river"]]])[1];
    return [...fromArea.slice(0, 2), ...fromTown];
  };
  const LAYERS = {
    mtn: '<path class="mtn" d="M0 46L16 30l10 6 16-20 14 14 10-8 14 14 16-8 16 10 16-18 14 12 14-20 16 18 12-6 16 10v24H0z"/>',
    mtn2: '<path class="mtn far" d="M0 40l22-22 12 10 20-24 18 20 14-10 18 18 18-14 20 16 18-22 20 20 20-12v60H0z"/><path class="mtn" d="M0 48l20-12 16 8 22-14 22 16 16-6 24 10 20-12 22 10 18-8 20 10v22H0z"/>',
    snow: '<path class="snow" d="M38 21l4-5 5 6-3-1-2 2zM124 25l4-5 5 6-3-1-2 2zM152 17l4-5 5 6-3-1-2 2z"/>',
    city: '<path class="bldg" d="M2 48V34h8v-6h10v20h4V26h12v22h6V36h10v12zM138 48V30h10v-8h8v26h6V36h12v12h4V28h12v20z"/><path class="win" d="M14 32h2M14 37h2M28 30h3M28 35h3M28 40h3M150 27h2M150 32h2M184 32h2M184 37h2"/>',
    forest: '<path class="tree" d="M8 50l6-14 6 14zM20 52l5-11 5 11zM30 51l6-13 6 13zM158 51l6-13 6 13zM170 52l5-11 5 11zM180 50l6-14 6 14z"/>',
    fields: '<path class="field" d="M0 50c40-6 80-6 120-3s60 2 80-1v16H0z"/><path class="furrow" d="M0 56c50-4 110-4 200-2M0 60c60-3 120-3 200-1"/>',
    river: '<path class="water" d="M0 60c24-6 44 2 66-2s38-6 54-2 36 4 80-4v10H0z"/><path class="ripple" d="M20 60h8M150 58h10"/>',
    lake: '<path class="water" d="M0 44h200v18H0z"/><path class="ripple" d="M12 48h10M30 52h8M160 48h12M176 53h8"/>',
    ocean: '<path class="water" d="M0 42h200v20H0z"/><path class="ripple" d="M8 46h10M26 51h8M164 47h12M178 52h10"/>',
    islands: '<path class="isle" d="M4 43c6-6 18-6 24 0zM150 43c8-7 22-7 30 0z"/>',
    boat: '<path class="hull" d="M20 50h18l-3 4H23z"/><path class="sail" d="M29 49V37l7 12z"/>',
    beach: '<path class="sand" d="M40 62c10-10 110-10 120 0z"/>',
  };
  // Palettes: each card a different time of day / season so the grid isn't one tone. Order shifts per listing.
  const PALETTES = [
    { sky: "#fbe9d7", sun: "#f4b26b", far: "#ead7d2", mtn: "#d8bab5", hill2: "#ecdcbc", hill: "#dcc293", tree: "#8aa98a", water: "#a9cbd8", acc: "#e09a6e" }, // morning
    { sky: "#dcecf6", sun: "#f6d36b", far: "#c9dbe8", mtn: "#a9c0d3", hill2: "#cbe0c2", hill: "#a8c89a", tree: "#6f9e78", water: "#8fc0d8", acc: "#6fa3c7" }, // clear day
    { sky: "#efdcea", sun: "#f2a47a", far: "#dac6df", mtn: "#bba3c7", hill2: "#d7c9de", hill: "#b9a8c6", tree: "#7f8fa8", water: "#a7b8dc", acc: "#b98ac0" }, // evening
    { sky: "#dff0ec", sun: "#f3cf7d", far: "#c6e0da", mtn: "#9fc6be", hill2: "#c1ddca", hill: "#95c2a7", tree: "#5e927a", water: "#86c1c2", acc: "#4f9e93" }, // alpine
    { sky: "#f6ead6", sun: "#eeb54e", far: "#e4d3be", mtn: "#c9ad8c", hill2: "#e8d1a0", hill: "#d4a96a", tree: "#b7793f", water: "#9fbfc9", acc: "#cf8a4a" }, // autumn
    { sky: "#e6edf3", sun: "#f1d9a0", far: "#d5dfe8", mtn: "#b5c4d2", hill2: "#eef2f5", hill: "#d6e0e8", tree: "#7d9aa8", water: "#a9c4d6", acc: "#7b98b8" }, // winter
  ];
  const hashOf = (t) => [...String(t || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const BACK = ["mtn2", "mtn", "snow", "city", "ocean", "lake", "islands", "fields"], FRONT = ["forest", "beach", "river", "boat"];
  const illustration = (cat, i = 0, d = null, seed = 0) => {
    const P = PALETTES[(seed + i) % PALETTES.length];
    const vars = Object.entries(P).map(([k, v]) => `--${k}:${v}`).join(";");
    const scenes = scenesFor(d), f = scenes[i % scenes.length], has = (k) => f.includes(k);
    const water = has("ocean") || has("lake");
    // On the water, the subject stands on a small shore; elsewhere on rolling ground.
    const ground = water ? (/^cta/.test(cat) ? '<path class="hill" d="M46 62c8-11 100-11 108 0z"/>' : '<path class="hill" d="M54 62c8-10 84-10 92 0z"/>') /* wider shore on CTA cards so the host stands on land */
      : '<path class="hill2" d="M0 50c30-8 62-9 98-5s70 2 102-6v23H0z"/><path class="hill" d="M0 56c44-5 84-5 120-1s58 1 80-2v9H0z"/>';
    const sunX = i % 2 ? 30 : 170;
    const showSun = (seed + i) % 3 === 0; // about one card in three, so it feels like weather, not a pattern
    return `<svg viewBox="0 0 200 62" aria-hidden="true" preserveAspectRatio="${/^(cta|cost)/.test(cat) ? "xMidYMax slice" : "xMidYMid meet"}" style="${vars}">
    <rect class="sky" width="200" height="62"/>${showSun ? `<circle class="sun" cx="${sunX}" cy="14" r="7"/>` : ""}
    ${BACK.filter(has).map((k) => LAYERS[k]).join("")}${ground}${FRONT.filter(has).map((k) => LAYERS[k]).join("")}
    <g class="subj" transform="translate(40 4)">${SUBJECT[cat] || SUBJECT[norm(cat)] || PIN}${/^cta/.test(cat) ? window.__hostSvg(hostLook(), GUY_DX[cat] ?? 5) : ""}</g></svg>`;
  };

  // nearby-on-map-v1: put the Nearby places on the modal's map (the same map the top "Map" button opens).
  // One pin per category (the closest place), each with its own colour and icon plus the place's name.
  const MAP_ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg>';
  const PI = (d) => `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const PIN_STYLE = {
    grocery: ["#2e7d5b", PI('<path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>')],
    school: ["#c0662f", PI('<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5"/>')],
    park: ["#4f8a3c", PI('<path d="M12 3l5 8h-3l4 6H6l4-6H7zM12 17v4"/>')],
    trail: ["#6d7f3a", PI('<circle cx="13" cy="4" r="1.6"/><path d="M10 21l2-6 3 3v3M9 12l2-4 4 2 2 3M11 8l-1 4"/>')],
    recreation: ["#3a6fb0", PI('<path d="M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0M6 13V6a2 2 0 014 0M14 13V6a2 2 0 014 0M6 9h8"/>')],
    restaurant: ["#b3473f", PI('<path d="M7 3v8M5 3v4a2 2 0 004 0V3M7 11v10M17 3c-2 0-3 3-3 6s1 3 3 3V3zM17 12v9"/>')],
    cafe: ["#8a5a3c", PI('<path d="M4 9h12v5a5 5 0 01-5 5H9a5 5 0 01-5-5zM16 10h2a2 2 0 010 4h-2"/>')],
    medical: ["#c23a4b", PI('<path d="M12 5v14M5 12h14"/>')],
    transit: ["#555f9e", PI('<rect x="5" y="4" width="14" height="13" rx="2"/><path d="M5 11h14M8 20l1-3M16 20l-1-3"/>')],
    "ev charging": ["#2f8a8a", PI('<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>')],
    golf: ["#5c8f3a", PI('<path d="M8 21V3l9 4-9 4"/>')],
    beach: ["#c79a2e", PI('<circle cx="12" cy="8" r="4"/><path d="M3 19c3-2 6-2 9 0s6 2 9 0"/>')],
    playground: ["#c0662f", PI('<path d="M4 21V5l8 6 8-6v16"/>')],
    childcare: ["#a0558c", PI('<circle cx="12" cy="7" r="3"/><path d="M6 21c0-4 3-7 6-7s6 3 6 7"/>')],
    marina: ["#2f6f9e", PI('<path d="M12 3v14M7 8h10M5 13a7 7 0 0014 0"/>')],
  };
  // What the summary line calls each kind of place, most useful first.
  const WALK_WORDS = [["grocery", "groceries"], ["school", "a school"], ["park", "a park"], ["transit", "a bus stop"], ["cafe", "a cafe"], ["restaurant", "restaurants"], ["beach", "a beach"], ["trail", "a trail"], ["medical", "a pharmacy or clinic"], ["recreation", "recreation"]];
  let nearbyRequest = null, nearbyLayer = null;
  window.__onSheetMapReady = (map, point) => {
    const req = nearbyRequest; nearbyRequest = null;
    if (!req || req.key !== current || !window.L) return null;
    const L = window.L;
    nearbyLayer = L.layerGroup().addTo(map);
    return addNearbyPins(L, nearbyLayer, req.cats, point);
  };
  function addNearbyPins(L, layer, cats, point) {
    const pts = [[point.lat, point.lng]];
    for (const [cat, items] of cats) {
      const x = items[0]; const lat = +x?.lat, lng = +x?.lng; if (!lat || !lng) continue;
      const [color, glyph] = PIN_STYLE[norm(cat)] || ["#4a5864", PI('<circle cx="12" cy="12" r="3"/>')];
      const icon = L.divIcon({ className: "st-pin-wrap", html: `<span class="st-pin" style="--pin:${color}"><i>${glyph}</i><b>${esc(x.name)}</b></span>`, iconSize: null, iconAnchor: [12, 12] });
      L.marker([lat, lng], { icon, title: x.name }).addTo(layer)
        .bindPopup(`<strong>${esc(x.name)}</strong><br><span style="color:#65717c">${esc(catLabel(cat))} · ${esc(travel(+x.distKm || 0))}</span>`, { closeButton: false });
      pts.push([lat, lng]);
    }
    return pts.length > 1 ? L.latLngBounds(pts) : null;
  }
  function showNearbyOnMap(key, cats) {
    nearbyRequest = { key, cats };
    const mapEl = document.getElementById("sheet-mini-map");
    if (mapEl && !mapEl.hidden && window.__sheetMiniMapInstance) {
      // Map already showing: add the places to it and fit them in.
      try { nearbyLayer?.remove(); } catch {}
      const map = window.__sheetMiniMapInstance, c = map.getCenter();
      const b = window.__onSheetMapReady(map, { lat: c.lat, lng: c.lng });
      if (b) map.fitBounds(b, { padding: [36, 36], maxZoom: 15 });
      document.getElementById("preview-sheet")?.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    document.getElementById("sheet-map-btn")?.click();
  }

  const nearbyWait = new Map();
  function getNearby(key, d) {
    if (nearbyCache.has(key)) return Promise.resolve(nearbyCache.get(key));
    if (!nearbyWait.has(key)) nearbyWait.set(key, fetch(`/api/osm-amenities?city=${encodeURIComponent(d.city || document.body.dataset.city || "")}&lat=${d.lat}&lng=${d.lng}&radius=5`)
      .then((r) => r.json())
      .then((j) => { const cats = tidyNearby(j.categories || {}); nearbyCache.set(key, cats); return cats; })
      .finally(() => nearbyWait.delete(key)));
    return nearbyWait.get(key);
  }
  function scrollerOf(el) {
    for (let e = el.parentElement; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
    return null;
  }
  /* nearby-by-walk-v1: one line per kind of place, grouped by how far the walk is, with a plain summary on top */
  function nearbyHtml(cats, canMap) {
    const km = (x) => +x.distKm || 0, mins = (k) => Math.max(1, Math.round(k * 1.3 * 12)), walkable = (k, m) => k <= 1.5 && mins(k) <= m;
    const stop = (n) => String(n).replace(/\s*\((?:[NSEW]{1,2}B?)\)\s*$/i, "");
    const rows = cats.map(([cat, items]) => ({ cat: norm(cat), items, k: km(items[0]) })).sort((x, y) => x.k - y.k);
    const near = (m) => WALK_WORDS.filter(([c]) => rows.some((r) => r.cat === c && walkable(r.k, m))).slice(0, 3).map(([, w]) => w);
    const within = near(10).length > 2 ? 10 : 15, words = near(within), n = rows.filter((r) => walkable(r.k, 15)).length;
    const list = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0];
    const head = list ? `${list[0].toUpperCase()}${list.slice(1)} within a ${within} minute walk` : "Most things are a short drive from here";
    const sub = n === rows.length && n > 1 ? "Everything below is within a 15 minute walk." : n ? `${n} of the ${rows.length} kinds of places below ${n === 1 ? "is" : "are"} within a 15 minute walk.` : `The closest is ${esc(stop(rows[0].items[0].name))}, ${esc(travel(rows[0].k))}.`;
    const row = ({ cat, items, k }) => {
      const [color, glyph] = PIN_STYLE[cat] || ["#4a5864", PI('<circle cx="12" cy="12" r="3"/>')];
      const name = cat === "transit" ? stop(items[0].name) : items[0].name;
      const seen = new Set([name.toLowerCase()]);
      const more = cat === "transit" ? [] : items.slice(1).filter((x) => !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase())).slice(0, 2);
      const [d1, t1] = travel(k).split(" · ");
      return `<li><i style="--pin:${color}">${glyph}</i><div><strong>${esc(name)}</strong><span>${esc(cat === "transit" ? "Bus stop" : catLabel(cat))}${more.length ? `<em>Also ${more.map((x) => `${esc(x.name)} <b>${esc(dist(km(x)))}</b>`).join(", ")}</em>` : ""}</span></div><p><strong>${esc(t1)}</strong><span>${esc(d1)}</span></p></li>`;
    };
    const groups = [["5 minute walk or less", (r) => walkable(r.k, 5)], ["6 to 15 minute walk", (r) => walkable(r.k, 15) && !walkable(r.k, 5)], ["Further out", (r) => !walkable(r.k, 15)]];
    return `<div class="st-walk-top"><div><h4>${esc(head)}</h4><p>${sub}</p></div>${canMap ? `<button type="button" data-nearmap>${MAP_ICON}See them on the map</button>` : ""}</div>`
      + groups.map(([t, f]) => [t, rows.filter(f)]).filter(([, r]) => r.length).map(([t, r]) => `<section><h5>${t}</h5><ul>${r.map(row).join("")}</ul></section>`).join("")
      + '<p class="st-walk-note">Times are estimates based on distance.</p>';
  }
  window.__nearbyWalk = { tidy: tidyNearby, html: nearbyHtml, pins: addNearbyPins }; // nearby-page-v1: the full listing page draws the same section
  function loadNearby(key, d) {
    const box = block.querySelector("#st-nearby"); if (!box) return;
    const draw = (cats) => {
      const el = block.querySelector("#st-nearby"); if (!el) return;
      el.className = "st-walk";
      if (!cats.length) { el.innerHTML = '<p class="st-muted">No nearby places on file yet.</p>'; return; }
      el.innerHTML = nearbyHtml(cats, !!(d.lat && d.lng));
      el.querySelector("[data-nearmap]")?.addEventListener("click", () => showNearbyOnMap(key, cats));
    };
    if (nearbyCache.has(key)) return draw(nearbyCache.get(key));
    getNearby(key, d)
      .then((cats) => { if (current === key) draw(cats); })
      .catch(() => { const el = block.querySelector("#st-nearby"); if (el) el.innerHTML = '<p class="st-muted">Couldn\'t load nearby places.</p>'; });
  }

  function draw(key, d) {
    if (!ensureBlock()) return;
    const tabs = tabsFor(d);
    if (!tabs.length) return off();
    const sameHome = key === state.key;
    if (key !== state.key) { state.key = key; state.tab = tabs[0][0]; state.roomView = "list"; } /* tabs-reset-v1: each new listing opens on the first tab */
    if (!tabs.some(([id]) => id === state.tab)) state.tab = tabs[0][0];
    // If the listing already has a floor plan, the Rooms question asks about the layout instead of for the plan
    const hasPlan = (() => { try { return JSON.parse(window.__sheetActiveCard?.dataset.floorplans || "[]").length > 0; } catch { return false; } })();
    const ask = state.tab === "rooms" && hasPlan
      ? ["Questions about the layout?", "Is there anything about the layout I should know, like ceiling heights, storage, or which rooms get the best light?", "Ask about the layout"]
      : state.tab === "rooms" && state.roomView !== "map"
        ? ["Want to see how it all fits together?", "", "View the room-size map"]  // no plan: show the map instead of asking
        : state.tab === "rooms"
          ? ["Want the actual floor plan?", "Could you send me the full floor plan for this home?", "Ask for the floor plan"]
          : TAB_ASK[state.tab];
    // calm-tabs-v1: switching tabs on the same home leaves the tab row where it is and never pulls up what's below it into view
    const oldTabs = sameHome && block.querySelector(".st-tabs [data-st]") ? block.querySelector(".st-tabs") : null, scroller = oldTabs && scrollerOf(block);
    const wasTop = oldTabs ? oldTabs.getBoundingClientRect().top : 0, wasFocus = !!(oldTabs && oldTabs.contains(document.activeElement));
    const hold = oldTabs && scroller ? Math.max(0, Math.round(Math.min(block.getBoundingClientRect().bottom, scroller.getBoundingClientRect().bottom) - block.getBoundingClientRect().top)) : 0;
    block.style.minHeight = hold ? hold + "px" : "";
    block.innerHTML = `<div class="st-tabs" role="tablist">${tabs.map(([id, label]) =>
      `<button type="button" role="tab" data-st="${id}" aria-selected="${id === state.tab}">${label}</button>`).join("")}</div>
      <div class="st-panel" role="tabpanel">${panel(state.tab, d)}
      ${ask ? `<button type="button" class="st-ask" data-ask="${esc(ask[1])}">${ICONS.chat}<span>${esc(ask[0])} <b>${esc(ask[2])} →</b></span></button>` : ""}</div>`;
    if (oldTabs && scroller) {
      const moved = block.querySelector(".st-tabs").getBoundingClientRect().top - wasTop;
      if (Math.abs(moved) > 1) scroller.scrollTo({ top: scroller.scrollTop + moved, behavior: "instant" });
      if (wasFocus) block.querySelector(`[data-st="${state.tab}"]`)?.focus({ preventScroll: true });
    }
    if (d.lat && d.lng) block.querySelector(".st-tabs").addEventListener("pointerenter", () => getNearby(key, d).catch(() => {}), { once: true }); // ready before Nearby is clicked, so it opens at full height
    block.querySelector(".st-ask")?.addEventListener("click", (e) => {
      const q = e.currentTarget.dataset.ask;
      if (q) return askWith(q);
      state.roomView = "map"; draw(key, d); block.querySelector(".st-roomview")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    block.querySelectorAll("[data-rv]").forEach((b) => b.addEventListener("click", () => { state.roomView = b.dataset.rv; draw(key, d); }));
    sheet()?.classList.add("has-sheet-tabs");
    const art = cta?.querySelector(".sc-art"); if (art && art.dataset.key !== key) { art.innerHTML = ctaPhotoArt(key); art.dataset.key = key; }
    block.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { state.tab = b.dataset.st; draw(key, d); }));
    if (state.tab === "nearby") loadNearby(key, d);
    if (state.tab === "costs") {
      block.querySelectorAll("[data-k]").forEach((el) => el.addEventListener("input", () => { state[el.dataset.k] = el.type === "checkbox" ? el.checked : el.value; calc(d); }));
      block.querySelectorAll("[data-amort]").forEach((b) => b.addEventListener("click", () => {
        state.amort = b.dataset.amort; block.querySelectorAll("[data-amort]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); calc(d);
      }));
      calc(d);
    }
  }

  // listing-sheet-cta-v1: a nicer CTA card + action tiles, a restyled "your take" row and chips.
  // The original buttons stay in the page (visually hidden, never display:none, so the modal's layout maths still works);
  // ours simply click them, so every form, pop-out and tracking event behaves exactly as before.
  const ICONS = {
    cal: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3v3H8z"/></svg>',
    chat: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 01-11.5 7.2L4 21l1.8-5.5A8 8 0 1121 12z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/></svg>',
    people: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 1.8 6 5"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6"/></svg>',
  };
  // cta-photo-v1: the CTA shows this listing's own photo, soft-faded on the right (no illustration, no figure)
  function ctaPhotoArt(key) {
    const c = window.__sheetActiveCard, ci = c?.querySelector("img"), si = document.getElementById("sheet-image");
    const cur = ci?.currentSrc || ci?.src || si?.currentSrc || si?.src || ""; let src = cur; /* cta-photo-v2: a different photo from the gallery than the one up top */
    let pics = []; try { const norm = (v) => { const s = typeof v === "string" ? v : (v && (v.highRes || v.mediumRes || v.lowRes || v.url || v.src)) || ""; if (!s) return ""; const u = /^https?:\/\//.test(s) || s.startsWith("/.netlify/") ? s : "https://cdn.repliers.io/" + s.replace(/^\/+/, ""); return /cdn\.repliers\.io/.test(u) && !/[?&]class=/.test(u) ? u + (u.includes("?") ? "&" : "?") + "class=medium" : u; }; pics = JSON.parse(c?.dataset?.images || "[]").map(norm).filter(Boolean).filter((u, i, a) => a.findIndex((x) => x.split("?")[0] === u.split("?")[0]) === i); if (pics.length > 1) src = pics[Math.min(2, pics.length - 1)]; } catch (e) {} /* cta-photo-v3: Repliers paths need the CDN host */
    const cnt = /(\d+)\s*\/\s*(\d+)/.exec(document.getElementById("sheet-photo-count")?.textContent || ""), total = cnt ? Number(cnt[2]) : pics.length, rest = pics.slice(1, 4); /* cta-thumbs-v1: three tappable photos from the gallery */
    if (rest.length >= 2) return `<div class="sc-thumbs">${rest.map((u, i) => `<button type="button" class="sc-thumb" data-photo="${i + 1}" aria-label="Photo ${i + 2}" style="background-image:url('${String(u).replace(/'/g, "%27")}')">${i === rest.length - 1 && total > 4 ? `<span>+${total - 4}</span>` : ""}</button>`).join("")}</div>`;
    return src ? `<div class="sc-photo" style="background-image:url('${String(src).replace(/'/g, "%27")}')"></div>` : "";
  }
  document.addEventListener("click", (e) => { const t = e.target.closest && e.target.closest("#sheet-cta .sc-thumb"); if (!t) return; const want = Number(t.dataset.photo) || 0; const m = /(\d+)\s*\//.exec(document.getElementById("sheet-photo-count")?.textContent || ""); const now = m ? Number(m[1]) - 1 : 0; const steps = want - now; const btn = document.getElementById(steps >= 0 ? "photo-next-btn" : "photo-prev-btn"); for (let k = 0; k < Math.abs(steps); k++) btn?.click(); (document.querySelector("#preview-sheet .panel__image-stage") || document.getElementById("sheet-image"))?.scrollIntoView({ behavior: "smooth", block: "start" }); }); /* cta-thumbs-v1: tap a photo to jump to it */
  let cta = null, watchObs = null;
  function ensureCta(card, key) {
    const engage = document.getElementById("sheet-engage"), sh = sheet();
    if (!engage || !sh || !document.getElementById("book-showing-btn")) return;
    if (!cta) {
      cta = document.createElement("section"); cta.id = "sheet-cta";
      cta.addEventListener("click", (e) => {
        const b = e.target.closest("[data-proxy]"); if (!b) return;
        document.getElementById(b.dataset.proxy)?.click();
      });
    }
    if (cta.parentElement !== engage || engage.firstElementChild !== cta) engage.prepend(cta);
    const address = (card.dataset.address || document.getElementById("sheet-address")?.textContent || "this home").split(/,\s+/)[0].trim(); /* cta-address-v1: "647 C,D 4559 Timberline" stays whole */
    const P = PALETTES[(hashOf(key) + 2) % PALETTES.length];
    cta.innerHTML = `
      <div class="sc-card" style="background:#f7f5f0">
        <div class="sc-text">
          <span class="st-eyebrow">Like what you see?</span>
          <h3>See ${esc(address)} in person</h3>
          <p>Pick a time that suits you and we'll set it up. Questions first? Ask away, no pressure.</p>
          <div class="sc-main">
            <button type="button" class="sc-primary" data-proxy="book-showing-btn">${ICONS.cal}Book a showing</button>
            <button type="button" class="sc-secondary" data-proxy="ask-question-btn">${ICONS.chat}Ask a question</button>
          </div>
        </div>
        <div class="sc-art st-ill">${ctaPhotoArt(key)}</div>
      </div>
      <div class="sc-quick">
        <button type="button" data-proxy="watch-home-btn" class="sc-watch">${ICONS.bell}<span><b>Watch</b><small>Price-drop and sold alerts</small></span></button>
        <button type="button" data-proxy="together-btn">${ICONS.people}<span><b>Search together</b><small>Share picks with a partner</small></span></button>
        <button type="button" data-proxy="sheet-share-btn">${ICONS.share}<span><b>Share</b><small>Send this home to someone</small></span></button>
      </div>`;
    sh.classList.add("has-sheet-cta");
    // Mirror the real Watch button's on/off state
    const wb = document.getElementById("watch-home-btn");
    const sync = () => { const on = wb?.classList.contains("is-watching"); const t = cta.querySelector(".sc-watch"); if (!t) return; t.classList.toggle("on", !!on); t.querySelector("b").textContent = on ? "Watching" : "Watch"; };
    if (wb) { watchObs?.disconnect(); watchObs = new MutationObserver(sync); watchObs.observe(wb, { attributes: true, attributeFilter: ["class"] }); }
    sync();
    cleanDescription();
  }
  // Some board descriptions arrive with raw entities (&#160; and the like): show them as the characters they stand for.
  let descObs = null;
  function cleanDescription() {
    const el = document.getElementById("sheet-description"); if (!el) return;
    const fix = () => { const t = el.textContent || ""; if (/&(#\d+|#x[0-9a-f]+|nbsp|amp|quot|apos|lt|gt|#39);/i.test(t)) { const ta = document.createElement("textarea"); ta.innerHTML = t; if (ta.value !== t) el.textContent = ta.value; } };
    fix();
    if (!descObs) { descObs = new MutationObserver(fix); descObs.observe(el, { childList: true, characterData: true, subtree: true }); }
  }
  const ctaCss = `
  #preview-sheet.has-sheet-cta #sheet-engage > .panel__engage-copy,
  #preview-sheet.has-sheet-cta #sheet-engage > .panel__engage-actions,
  #preview-sheet.has-sheet-cta #sheet-engage > .panel__quick-actions {
    position: absolute !important; width: 1px !important; height: 1px !important; overflow: hidden !important;
    clip-path: inset(50%) !important; opacity: 0 !important; pointer-events: none !important; margin: 0 !important; padding: 0 !important;
  }
  #sheet-cta { margin: 28px 0 6px; color: #152536; text-align: left; }
  #sheet-cta .sc-card { display: grid; grid-template-columns: 1.25fr 1fr; overflow: hidden; border: 1px solid #e3e7e4; border-radius: 6px; }
  #sheet-cta .sc-text { padding: 20px 22px; }
  #sheet-cta .st-eyebrow { display: block; color: var(--accent-text, var(--accent, #2f6f73)); font-size: .74rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
  #sheet-cta h3 { margin: 4px 0 6px; font-size: clamp(1.2rem, 3.2vw, 1.5rem); line-height: 1.2; letter-spacing: -.01em; }
  #sheet-cta p { margin: 0 0 16px; color: #4a5864; font-size: .93rem; line-height: 1.5; }
  #sheet-cta .sc-main { display: flex; flex-wrap: wrap; gap: 10px; }
  #sheet-cta .sc-main button { display: inline-flex; align-items: center; gap: 8px; padding: 12px 18px; border-radius: 3px; font: inherit; font-weight: 800; cursor: pointer; transition: transform .15s ease, box-shadow .15s ease; }
  #sheet-cta .sc-primary { border: 1.5px solid #17201d; background: #17201d; color: #fff; box-shadow: 0 6px 16px rgba(23, 32, 29, .22); }
  #sheet-cta .sc-primary:hover { background: #33413c; }
  #sheet-cta .sc-secondary { border: 1.5px solid #17201d; background: #fff; color: #17201d; }
  #sheet-cta .sc-main button:hover { transform: translateY(-1px); }
  #sheet-cta .sc-art svg { display: block; width: 100%; height: 100%; min-height: 170px; }
  #sheet-cta .sc-art { position: relative; min-height: 170px; }
  #sheet-cta .sc-thumbs { position: absolute; inset: 12px; display: grid; grid-template-columns: 2fr 1fr; grid-template-rows: 1fr 1fr; gap: 8px; } #sheet-cta .sc-thumb { position: relative; min-height: 0; border: 0; padding: 0; border-radius: 8px; background: #e9e6df center / cover no-repeat; cursor: pointer; overflow: hidden; } #sheet-cta .sc-thumb:first-child { grid-row: span 2; } #sheet-cta .sc-thumb::before { content: ""; position: absolute; inset: 0; background: inherit; background-size: cover; background-position: center; transform: scale(1.18); } /* cta-thumbs-zoom-v1: crop the white bars some board photos have */ #sheet-cta .sc-thumb span { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(20, 32, 28, .45); color: #fff; font-weight: 800; font-size: 1.05rem; }
  #sheet-cta .sc-photo { position: absolute; inset: 0; background-size: cover; background-position: center; -webkit-mask-image: linear-gradient(to right, transparent 0%, rgba(0,0,0,.6) 30%, #000 62%); mask-image: linear-gradient(to right, transparent 0%, rgba(0,0,0,.6) 30%, #000 62%); }
  #sheet-cta .sc-quick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 10px; }
  #sheet-cta .sc-quick button { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border: 1px solid #e3e7e4; border-radius: 3px; background: #fff; color: #152536; font: inherit; text-align: left; cursor: pointer; transition: border-color .15s ease, background .15s ease; }
  #sheet-cta .sc-quick button:hover { border-color: color-mix(in srgb, var(--accent, #2f6f73) 40%, #fff); background: color-mix(in srgb, var(--accent, #2f6f73) 4%, #fff); }
  #sheet-cta .sc-quick svg { flex: 0 0 auto; color: var(--accent-text, var(--accent, #2f6f73)); }
  #sheet-cta .sc-quick b { display: block; font-size: .92rem; }
  #sheet-cta .sc-quick small { display: block; color: #65717c; font-size: .78rem; line-height: 1.3; }
  #sheet-cta .sc-watch.on { border-color: var(--accent, #2f6f73); background: color-mix(in srgb, var(--accent, #2f6f73) 10%, #fff); }
  @media (max-width: 640px) {
    #sheet-cta .sc-card { grid-template-columns: 1fr; }
    #sheet-cta .sc-art { order: -1; }
    #sheet-cta .sc-art svg { min-height: 0; height: 110px; }
    #sheet-cta .sc-art { min-height: 130px; }
    #sheet-cta .sc-thumbs { grid-template-columns: repeat(3, 1fr); grid-template-rows: 1fr; } #sheet-cta .sc-thumb:first-child { grid-row: auto; }
    #sheet-cta .sc-photo { -webkit-mask-image: linear-gradient(to top, transparent 0%, rgba(0,0,0,.6) 30%, #000 65%); mask-image: linear-gradient(to top, transparent 0%, rgba(0,0,0,.6) 30%, #000 65%); }
    /* quick-tiles-row-v1: on phones the three tiles sit in one compact row (icon over a short label) */
    #sheet-cta .sc-quick { grid-template-columns: repeat(3, 1fr); gap: 8px; }
    #sheet-cta .sc-quick button { flex-direction: column; justify-content: center; gap: 6px; padding: 12px 6px; text-align: center; }
    #sheet-cta .sc-quick b { font-size: .82rem; line-height: 1.2; }
    #sheet-cta .sc-quick small { display: none; }
  }

  /* "Your take" row: three clear tiles */
  #preview-sheet.has-sheet-cta .decision-actions { gap: 10px !important; max-width: 520px !important; padding: 0 !important; background: transparent !important; }
  #preview-sheet.has-sheet-cta .decision-actions::before { content: "What do you think of this one?" !important; font-size: .72rem !important; letter-spacing: .08em !important; color: #65717c !important; }
  #preview-sheet.has-sheet-cta .decision-actions > .decision-btn {
    height: 48px !important; border: 1.5px solid #e3e7e4 !important; border-radius: 3px !important; background: #fff !important;
    color: #152536 !important; font-weight: 750 !important; transition: transform .12s ease, border-color .12s ease, background .12s ease !important;
  }
  #preview-sheet.has-sheet-cta .decision-actions > .decision-btn:hover { transform: translateY(-1px) !important; }
  #preview-sheet.has-sheet-cta .decision-btn--love.is-selected { border-color: #e0718f !important; background: #fdeef2 !important; }
  #preview-sheet.has-sheet-cta .decision-btn--maybe.is-selected { border-color: #e0a245 !important; background: #fdf4e4 !important; }
  #preview-sheet.has-sheet-cta .decision-btn--pass.is-selected { border-color: #9aa5ae !important; background: #f1f3f5 !important; }
  #preview-sheet.has-sheet-cta .decision-btn.is-selected { box-shadow: 0 4px 12px rgba(21, 37, 54, .08) !important; } @media (hover: hover) and (pointer: fine) { #preview-sheet .decision-btn--love:hover { border-color: #e0718f !important; } #preview-sheet .decision-btn--maybe:hover { border-color: #e0a245 !important; } #preview-sheet .decision-btn--pass:hover { border-color: #9aa5ae !important; } } /* decision-hover-v1: no sticky "selected" look on phones */

  /* Highlight chips: soft pills; the "more like this" link stands out */
  #preview-sheet.has-sheet-cta .panel__highlight-chips { gap: 8px !important; }
  #preview-sheet.has-sheet-cta .panel__highlight-chip {
    padding: 6px 12px !important; border: 0 !important; border-radius: 3px !important;
    background: color-mix(in srgb, var(--accent, #2f6f73) 8%, #f6f5f1) !important; color: #2c3e4c !important; font-size: .84rem !important; font-weight: 650 !important;
  }
  #preview-sheet.has-sheet-cta .panel__highlight-chip.ls-link {
    background: #fff !important; border: 1.5px solid color-mix(in srgb, var(--accent, #2f6f73) 40%, #fff) !important; color: var(--accent-text, var(--accent, #2f6f73)) !important; font-weight: 750 !important;
  }
  `;
  const ctaStyle = document.createElement("style"); ctaStyle.textContent = ctaCss; document.head.appendChild(ctaStyle);

  // listing-sheet-ctas-v1 ------------------------------------------------------------------------------
  // 2. One quiet, tab-specific question at the foot of each tab; opens the Ask form with the question written.
  const TAB_ASK = {
    details: ["Curious about the story behind it?", "Why are the sellers moving, and has the price changed since it was listed?", "Ask why it's selling"],
    features: ["Want to know what's been updated?", "What updates have been done, and roughly when? Anything coming up that I should budget for?", "Ask about updates"],
    rooms: ["Want to see how it all fits together?", "Could you send me the full floor plan and room measurements?", "Ask for the floor plan"],
    nearby: ["Wondering what living here is like?", "What's the street and neighbourhood like day to day? Noise, traffic, neighbours?", "Ask what the street is like"],
    costs: ["Want real numbers, not estimates?", "Could you help me with the real costs here: taxes, fees, utilities and what I'd need to qualify?", "Ask about financing and fees"],
  };
  // Ask goes to the live chat where the site has one (the modal's Ask button opens it), else to the Ask form.
  // Either way the question is written in for them, ready to send or edit.
  function askWith(question) {
    const btn = document.getElementById("ask-question-btn"); if (!btn) return;
    const chatOpen = document.getElementById("lfc-panel")?.classList.contains("open");
    if (!chatOpen && document.getElementById("lead-inline")?.dataset.kind !== "ask-question-btn") btn.click();
    let tries = 0;
    (function fill() {
      const chat = document.getElementById("lfc-panel");
      const box = document.getElementById("lead-inline");
      const field = chat?.classList.contains("open") ? document.getElementById("lfc-in")
        : box?.querySelector("textarea") || box?.querySelector("input[name*=question i], input[name*=message i]");
      if (!field) { if (++tries < 30) setTimeout(fill, 60); return; }
      field.value = question; field.dispatchEvent(new Event("input", { bubbles: true }));
      if (field.id === "lfc-in") { readyChat(field); return; }
      box.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => box.querySelector("input:not([type=hidden])")?.focus({ preventScroll: true }), 350);
    })();
  }
  // Make a pre-written chat question obvious: grow the box to show all of it, a "ready" note, and a pulse on Send.
  function readyChat(field) {
    const form = document.getElementById("lfc-form");
    field.style.height = "auto";
    field.style.height = Math.min(Math.max(field.scrollHeight + 2, 40), 130) + "px";
    field.scrollTop = 0; field.focus(); field.setSelectionRange(field.value.length, field.value.length);
    field.classList.add("st-ready");
    let note = document.getElementById("st-chat-ready");
    if (!note && form) { note = document.createElement("div"); note.id = "st-chat-ready"; form.before(note); }
    if (note) note.innerHTML = "<b>Your question is ready.</b> Edit it if you like, then tap Send.";
    const send = form?.querySelector("button[type=submit], button:last-of-type");
    send?.classList.remove("st-pulse"); void send?.offsetWidth; send?.classList.add("st-pulse");
    const reset = () => { field.style.height = ""; field.classList.remove("st-ready"); note?.remove(); send?.classList.remove("st-pulse"); };
    form?.addEventListener("submit", reset, { once: true });
    field.addEventListener("input", () => { if (!field.value.trim()) reset(); }, { once: false });
  }
  // love-to-form-v1: the request form opens down in the booking section; take the buyer there and start them typing
  const goToForm = () => { let n = 0; (function f() { const el = document.getElementById("lead-inline"); if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => el.querySelector("input, textarea")?.focus({ preventScroll: true }), 450); return; } if (n++ < 20) setTimeout(f, 50); })(); };
  const book = () => { document.getElementById("book-showing-btn")?.click(); goToForm(); };
  const askPlain = () => { document.getElementById("ask-question-btn")?.click(); goToForm(); };

  // 1. After a Love: a small inline prompt under the reactions. Like/Nope: nothing.
  let loveEl = null;
  function syncLove(card) {
    const acts = document.querySelector("#preview-sheet .decision-actions"); if (!acts) return;
    const loved = (card || window.__sheetActiveCard)?.dataset?.decision === "love" || document.getElementById("decision-love-btn")?.classList.contains("is-selected");
    if (!loved) { loveEl?.remove(); return; }
    if (!loveEl) {
      loveEl = document.createElement("div"); loveEl.id = "sheet-love-cta";
      loveEl.innerHTML = `<span>Love it? See it before someone else does.</span><button type="button" data-love="book">${ICONS.cal}Book a showing</button><button type="button" data-love="ask" class="ghost">Ask a question</button>`;
      loveEl.addEventListener("click", (e) => { const b = e.target.closest("[data-love]"); if (b) (b.dataset.love === "book" ? book : askPlain)(); });
    }
    const after = document.getElementById("intent-like-tags") && !document.getElementById("intent-like-tags").hidden ? document.getElementById("intent-like-tags") : acts;
    if (after.nextElementSibling !== loveEl) after.after(loveEl);
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest?.("#decision-love-btn, #decision-maybe-btn, #decision-pass-btn")) setTimeout(() => syncLove(), 120);
  }, true);

  // 3. Phones: a slim bar pinned to the bottom of the modal, hidden while the CTA card is on screen. Replaces the chat nudge there.
  let bar = null, ctaSeen = false, ctaObs = null;
  function ensureBar() {
    const sh = sheet(); if (!sh) return;
    if (!bar) {
      bar = document.createElement("div"); bar.id = "sheet-sticky-cta";
      bar.innerHTML = `<button type="button" data-sb="book">${ICONS.cal}Book a showing</button><button type="button" data-sb="ask" class="ghost">${ICONS.chat}Ask</button>`;
      bar.addEventListener("click", (e) => {
        const b = e.target.closest("[data-sb]"); if (!b) return;
        if (b.dataset.sb === "book") book(); else askPlain();
        setTimeout(() => (document.getElementById("lead-inline") || cta)?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
      });
      document.body.appendChild(bar);
      // Show only while the listing modal is open
      new MutationObserver(() => syncBar()).observe(sh, { attributes: true, attributeFilter: ["class"] });
      const eng = document.getElementById("sheet-engage"); if (eng) new MutationObserver(() => syncBar()).observe(eng, { childList: true });
    }
    if (cta && window.IntersectionObserver) {
      ctaObs?.disconnect();
      ctaObs = new IntersectionObserver((en) => { ctaSeen = en.some((x) => x.isIntersecting); syncBar(); }, { threshold: 0.15 });
      ctaObs.observe(cta);
    }
    syncBar(); setTimeout(syncBar, 700); // the phone nav settles in after the modal opens
  }
  function syncBar() {
    const open = sheet()?.classList.contains("open");
    const leadOpen = !!document.getElementById("lead-inline");
    bar?.classList.toggle("show", !!open && !ctaSeen && !leadOpen);
    // Sit just above the modal's own phone bar (Map / Pics) when it's showing
    const nav = document.getElementById("mobile-media-nav");
    const nr = nav && !nav.hidden && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect() : null; // (fixed elements have no offsetParent)
    const navH = nr && nr.height && nr.bottom >= innerHeight - 2 ? nr.height : 0;
    if (bar) bar.style.bottom = navH ? `${Math.round(navH)}px` : "";
    document.body.classList.toggle("has-sheet-sticky", !!open);
  }

  // 4. After the last photo: an end card instead of looping straight back to photo 1.
  let endEl = null, passNext = false;
  const photoPos = () => { const m = (document.getElementById("sheet-photo-count")?.textContent || "").match(/(\d+)\s*\/\s*(\d+)/); return m ? [+m[1], +m[2]] : [0, 0]; };
  function showEnd() {
    const stage = document.querySelector("#preview-sheet .panel__image-stage"); if (!stage) return;
    const [, total] = photoPos();
    if (!endEl) {
      endEl = document.createElement("div"); endEl.id = "sheet-photo-end";
      endEl.addEventListener("click", (e) => {
        const b = e.target.closest("[data-end]"); if (!b) return;
        if (b.dataset.end === "book") { endEl.classList.remove("show"); book(); setTimeout(() => document.getElementById("lead-inline")?.scrollIntoView({ behavior: "smooth", block: "center" }), 120); }
        if (b.dataset.end === "ask") { endEl.classList.remove("show"); askPlain(); setTimeout(() => document.getElementById("lead-inline")?.scrollIntoView({ behavior: "smooth", block: "center" }), 120); }
        if (b.dataset.end === "again") {
          endEl.classList.remove("show");
          const prev = document.getElementById("photo-prev-btn");
          for (let k = 0, [n] = photoPos(); k < 200 && n > 1; k++, [n] = photoPos()) prev?.click();
        }
      });
    }
    endEl.innerHTML = `<div class="st-end-card"><span class="st-eyebrow">That's all ${total} photos</span><h3>Like what you see?</h3>
      <p>The best way to know is to stand in it.</p>
      <div><button type="button" data-end="book">${ICONS.cal}Book a showing</button><button type="button" data-end="ask" class="ghost">Ask a question</button></div>
      <button type="button" data-end="again" class="st-end-again">↺ Back to the first photo</button></div>`;
    if (endEl.parentElement !== stage) stage.appendChild(endEl);
    requestAnimationFrame(() => endEl.classList.add("show"));
  }
  document.addEventListener("click", (e) => {
    const next = e.target.closest?.("#photo-next-btn"); if (!next) return;
    if (passNext) { passNext = false; return; }
    if (endEl?.classList.contains("show")) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    const [n, total] = photoPos();
    if (total > 1 && n === total) { e.preventDefault(); e.stopImmediatePropagation(); showEnd(); }
  }, true);
  document.addEventListener("click", (e) => { if (e.target.closest?.("#photo-prev-btn") && endEl?.classList.contains("show")) { endEl.classList.remove("show"); e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // one-arrow-v1: the gallery disables its Next arrow on the last photo, so a click never arrives. Keep that same arrow
  // working there; the click handler above turns it into the end card.
  let countObs = null;
  function watchLastPhoto() {
    const countEl = document.getElementById("sheet-photo-count"), next = document.getElementById("photo-next-btn");
    if (!countEl || !next) return;
    const sync = () => { const [n, t] = photoPos(); if (t > 1 && n === t) { if (next.disabled) next.disabled = false; } else endEl?.classList.remove("show"); };
    if (!countObs) { countObs = new MutationObserver(sync); countObs.observe(countEl, { childList: true, characterData: true, subtree: true }); countObs.observe(next, { attributes: true, attributeFilter: ["disabled"] }); }
    sync();
  }

  const ctasCss = `
  #st-chat-ready { margin: 0 12px 6px; padding: 7px 10px; border-radius: 3px; background: #ecfdf3; color: #14532d; font-size: 12.5px; line-height: 1.35; animation: st-pop .25s ease; }
  #lfc-in.st-ready { background: #f6fef9; transition: height .15s ease; }
  @keyframes st-send-pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(22, 163, 74, .5); } 50% { box-shadow: 0 0 0 7px rgba(22, 163, 74, 0); } }
  #lfc-form .st-pulse { animation: st-send-pulse 1s ease 3; }
  #sheet-love-cta { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px 10px; width: calc(100% - 32px); box-sizing: border-box; max-width: 560px; margin: 12px auto 4px; /* love-cta-pad-v1 */ padding: 10px 14px;
    border: 1.5px solid #f3c3d0; border-radius: 6px; background: #fdf1f4; color: #152536; font-size: .9rem; font-weight: 700; animation: st-pop .25s ease; }
  #sheet-love-cta button, #sheet-sticky-cta button, #sheet-photo-end button[data-end=book], #sheet-photo-end button[data-end=ask] {
    display: inline-flex; align-items: center; gap: 7px; padding: 9px 14px; border: 1.5px solid #17201d; border-radius: 3px; background: #17201d; color: #fff; font: inherit; font-size: .88rem; font-weight: 800; cursor: pointer; }
  #sheet-love-cta button.ghost, #sheet-sticky-cta button.ghost, #sheet-photo-end button.ghost { background: #fff; color: #17201d; border: 1.5px solid #17201d; }
  @keyframes st-pop { from { opacity: 0; transform: translateY(-4px); } }
  #sheet-tabs .st-ask { display: flex; align-items: center; gap: 10px; width: 100%; margin-top: 18px; padding: 12px 14px; border: 1px dashed color-mix(in srgb, var(--accent, #2f6f73) 35%, #d7ddd9);
    border-radius: 3px; background: color-mix(in srgb, var(--accent, #2f6f73) 3%, #fff); color: #4a5864; font: inherit; font-size: .9rem; text-align: left; cursor: pointer; }
  #sheet-tabs .st-ask svg { flex: 0 0 auto; color: var(--accent-text, var(--accent, #2f6f73)); }
  #sheet-tabs .st-ask b { color: var(--accent-text, var(--accent, #2f6f73)); white-space: nowrap; }
  #sheet-tabs .st-ask:hover { background: color-mix(in srgb, var(--accent, #2f6f73) 7%, #fff); }
  #sheet-sticky-cta { display: none; }
  @media (max-width: 640px) {
    #sheet-sticky-cta { position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483000; display: flex; gap: 8px; padding: 8px 12px;
      background: rgba(255, 255, 255, .97); border-top: 1px solid #e3e7e4; box-shadow: 0 -6px 18px rgba(21, 37, 54, .08); transform: translateY(110%); transition: transform .22s ease; }
    #sheet-sticky-cta.show { transform: none; }
    #sheet-sticky-cta button { flex: 1; justify-content: center; padding: 12px; }
    #sheet-sticky-cta button.ghost { flex: 0 0 auto; }
    body.has-sheet-sticky #lfc-nudge { display: none !important; }
  }
  #sheet-photo-end { position: absolute; inset: 0; z-index: 30; display: grid; place-items: center; padding: 18px; background: rgba(12, 22, 30, .72); backdrop-filter: blur(6px);
    opacity: 0; pointer-events: none; transition: opacity .2s ease; }
  #sheet-photo-end.show { opacity: 1; pointer-events: auto; }
  #sheet-photo-end .st-end-card { max-width: 380px; padding: 22px 22px 16px; border-radius: 6px; background: #fff; color: #152536; text-align: center; box-shadow: 0 18px 50px rgba(0, 0, 0, .3); }
  #sheet-photo-end .st-eyebrow { display: block; color: var(--accent-text, var(--accent, #2f6f73)); font-size: .72rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
  #sheet-photo-end h3 { margin: 6px 0 4px; font-size: 1.4rem; }
  #sheet-photo-end p { margin: 0 0 14px; color: #4a5864; }
  #sheet-photo-end .st-end-card > div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  #sheet-photo-end .st-end-again { margin-top: 12px; padding: 6px 10px; border: 0; background: none; color: #65717c; font: inherit; font-size: .85rem; font-weight: 700; cursor: pointer; }
  `;
  const ctasStyle = document.createElement("style"); ctasStyle.textContent = ctasCss; document.head.appendChild(ctasStyle);

  window.renderSheetTabs = (card) => {
    if (!card) return;
    const id = card.dataset.listingId || card.dataset.mls || "", mls = card.dataset.mls || "";
    const key = (mls || id).toLowerCase();
    if (!key) return off();
    current = key;
    try { ensureCta(card, key); } catch (e) { console.warn("sheet cta", e); }
    try { endEl?.classList.remove("show"); syncLove(card); ensureBar(); watchLastPhoto(); } catch (e) { console.warn("sheet ctas", e); }
    /* more-like-this-v1 */
    try {
      window.__mltCard = card;
      if (window.renderMoreLikeThis) window.renderMoreLikeThis(card);
      else if (!window.__mltLoading) { window.__mltLoading = true; const s2 = document.createElement("script"); s2.src = "/js/more-like-this.js"; s2.onload = () => window.renderMoreLikeThis?.(window.__mltCard); document.head.appendChild(s2); }
    } catch (e) { console.warn("more like this", e); }
    if (cache.has(key)) { const d = cache.get(key); return d ? draw(key, d) : off(); }
    if (ensureBlock()) { block.innerHTML = '<div class="st-tabs"><button type="button" aria-selected="true">Details</button></div><p class="st-muted">Loading details…</p>'; }
    fetch(`/api/listing-detail?id=${encodeURIComponent(id || mls)}&mls=${encodeURIComponent(mls || id)}&v=tabs3`) /* v= keeps cached copies from before `details` existed out of the way */
      .then((r) => r.json())
      .then((j) => {
        cache.set(key, j?.details || null);
        if (current !== key) return;
        if (j?.details) draw(key, j.details); else off();
      })
      .catch(() => { if (current === key) off(); });
  };
})();
