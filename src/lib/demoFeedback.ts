// demo-feedback-v1: floating Feedback button injected into every HTML page on agent demo subdomains (name.bc.realestate).
// Injected from middleware, so paying agent sites and bc.realestate never get it.
// site-chat-v1: mode "public" (every other site): offline it's "Ask a question" (a lead to the site's agent), live it's
// "Chat with <agent>". Mode "demo": offline it's the beta Feedback form, live it's "Chat with Chris".
export function injectDemoFeedback(html: string, mode: "demo" | "public" = "demo", buy = mode === "demo"): string {
  if (!html.includes("</body>") || html.includes('id="lfb-btn"') || html.includes('id="lfx-btn"')) return html;
  const i = html.lastIndexOf("</body>");
  // site-chat-demo-v1: demo sites get the same chat as a live agent site, plus a separate Feedback button for the agent
  return html.slice(0, i) + (buy ? FEEDBACK_ONLY_WIDGET + BUY_WIDGET : PUBLIC_WIDGET) + html.slice(i); // demo-until-paid-v1
}

const DEMO_FEEDBACK_WIDGET = `
<style>
#lfb-btn{position:fixed;left:16px;bottom:16px;z-index:2147483000;background:#ff4f2e;color:#fff;border:0;border-radius:999px;padding:10px 18px;font:700 14px/1 system-ui,-apple-system,sans-serif;box-shadow:0 4px 16px rgba(255,79,46,.45);cursor:pointer;animation:lfb-wiggle 1.1s ease-in-out 1.5s 1,lfb-glow 1.1s ease-out 1.5s 1}
#lfb-btn:hover{background:#e63d1c}
@keyframes lfb-wiggle{0%,60%,100%{transform:none}10%{transform:translateY(-6px) rotate(-6deg) scale(1.08)}20%{transform:translateY(-6px) rotate(6deg) scale(1.08)}30%{transform:translateY(-3px) rotate(-4deg)}40%{transform:rotate(3deg)}50%{transform:none}}
@keyframes lfb-glow{0%{box-shadow:0 4px 16px rgba(255,79,46,.45),0 0 0 0 rgba(255,79,46,.55)}70%{box-shadow:0 4px 16px rgba(255,79,46,.45),0 0 0 14px rgba(255,79,46,0)}100%{box-shadow:0 4px 16px rgba(255,79,46,.45),0 0 0 0 rgba(255,79,46,0)}}
@media (prefers-reduced-motion:reduce){#lfb-btn{animation:none}}
#lfb-panel{position:fixed;left:16px;bottom:64px;z-index:2147483001;width:min(340px,calc(100vw - 32px));background:#fff;color:#1a1a1a;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.22);padding:16px;font:14px/1.45 system-ui,-apple-system,sans-serif;display:none}
#lfb-panel.open{display:block}
#lfb-panel h3{margin:0 0 4px;font-size:16px}
#lfb-panel p{margin:0 0 10px;color:#5d6868;font-size:13px}
.lfb-kinds{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
.lfb-kinds button{border:1px solid #cfd6d3;background:#fff;color:#1a1a1a;border-radius:999px;padding:6px 10px;font:inherit;font-size:13px;cursor:pointer}
.lfb-kinds button.on{background:#ff4f2e;border-color:#ff4f2e;color:#fff}
#lfb-panel textarea,#lfb-panel input{width:100%;box-sizing:border-box;border:1px solid #cfd6d3;border-radius:8px;padding:8px;font:inherit;margin-bottom:8px}
#lfb-panel textarea{min-height:96px;resize:vertical}
.lfb-row{display:flex;gap:8px;justify-content:flex-end}
.lfb-row button{border:0;border-radius:8px;padding:8px 14px;font:600 14px/1 system-ui,sans-serif;cursor:pointer}
#lfb-send{background:#ff4f2e;color:#fff}
#lfb-close{background:#eef1f0;color:#1a1a1a}
#lfb-msg{font-size:13px;margin-top:6px}
#lfb-btn .lfb-dot{display:none;width:9px;height:9px;border-radius:50%;background:#3ee07a;margin-right:7px;box-shadow:0 0 0 2px rgba(255,255,255,.7)}
#lfb-btn.live .lfb-dot{display:inline-block;background:#ff7ad9;animation:lfb-dot 1.4s ease-in-out infinite,lfb-dotc 14s linear 1.4s infinite}
@keyframes lfb-dotc{0%,100%{background-color:#ff7ad9}12%{background-color:#ff9a8b}25%{background-color:#fbbf24}37%{background-color:#facc15}50%{background-color:#a3e635}62%{background-color:#34d399}75%{background-color:#22d3ee}87%{background-color:#60a5fa}}
#lfb-btn.live{background:#16a34a;box-shadow:0 4px 16px rgba(22,163,74,.45);animation:lfb-swap 14s linear 1.4s infinite}
#lfb-btn.live:hover{background:#12873d}
#lfb-btn.live.lfb-hop{animation:lfb-wiggle 1.1s ease-in-out .2s 1,lfb-glowg 1.1s ease-out .2s 1,lfb-swap 14s linear 1.4s infinite}#lfb-btn.live.lfb-calm,#lfb-btn.live.lfb-hop.lfb-calm{animation:lfb-swap 14s linear 1.4s infinite}#lfb-btn.lfb-hop.lfb-calm:not(.live){animation:none}
@keyframes lfb-swap{0%,100%{background-color:#16a34a}12%{background-color:#0d9488}25%{background-color:#2563eb}37%{background-color:#4f46e5}50%{background-color:#9333ea}62%{background-color:#db2777}75%{background-color:#dc2626}87%{background-color:#ea580c}}
@keyframes lfb-dot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(1.35)}}
@keyframes lfb-glowg{0%{box-shadow:0 4px 16px rgba(22,163,74,.45),0 0 0 0 rgba(22,163,74,.6)}70%{box-shadow:0 4px 16px rgba(22,163,74,.45),0 0 0 16px rgba(22,163,74,0)}100%{box-shadow:0 4px 16px rgba(22,163,74,.45),0 0 0 0 rgba(22,163,74,0)}}
#lfb-tip{position:fixed;left:16px;bottom:72px;z-index:2147483000;background:#f3f2ef;color:#1a1a1a;border-radius:8px;padding:16px 18px 16px 40px;font:400 15px/1.4 system-ui,-apple-system,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.12);width:min(300px,calc(100vw - 32px));display:none;cursor:pointer}
#lfb-tip b{font-weight:700}
#lfb-tip .lfb-tipdot{position:absolute;left:16px;top:21px;width:12px;height:12px;border-radius:50%;background:#ffd9d1}
#lfb-tip.is-live .lfb-tipdot{background:#3ee07a;box-shadow:0 0 0 3px rgba(62,224,122,.25)}
#lfb-tipx{position:absolute;right:-6px;top:-44px;width:36px;height:36px;border-radius:50%;border:1px solid #e4e2dd;background:#fff;color:#333;font:400 20px/1 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.12);cursor:pointer}
#lfb-tip.on{display:block;animation:lfb-tipin .25s ease-out}
@keyframes lfb-tipin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#lfb-btn.lfb-hop,#lfb-btn.live,#lfb-btn.live .lfb-dot{animation:none}}
#lfb-btn .lfb-n{display:none;margin-left:7px;background:#fff;color:#ff4f2e;border-radius:999px;padding:1px 6px;font-size:12px}
#lfb-btn .lfb-n.on{display:inline-block}
#lfc-panel{position:fixed;left:16px;bottom:64px;z-index:2147483001;width:min(442px,calc(100vw - 32px));background:#fff;color:#1a1a1a;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.22);font:15px/1.5 "DM Sans",system-ui,-apple-system,sans-serif;display:none;overflow:hidden}
#lfc-panel.open{display:flex;flex-direction:column}
#lfc-head{background:#16a34a;color:#fff;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;cursor:move;touch-action:none;user-select:none}
#lfc-head b{font-size:15px}#lfc-head span{font-size:12px;opacity:.9;display:block}
#lfc-x{background:rgba(255,255,255,.2);color:#fff;border:0;border-radius:8px;padding:5px 9px;cursor:pointer;font:inherit}
#lfc-msgs{height:min(416px,60vh);overflow:auto;padding:12px;display:flex;flex-direction:column;gap:6px;background:#faf9f7}
.lfc-m{max-width:85%;padding:9px 13px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word}
#lfc-panel #lfc-msgs .lfc-m{border-radius:8px!important;transition:none!important;animation:none!important} /* chat-bubble-steady-v1: one shape, no flip on the 3s repaint */
.lfc-m.agent{align-self:flex-end;background:#16a34a;color:#fff}.lfc-m.chris{align-self:flex-start;background:#eceae5}
.lfc-hi{color:#5d6868;font-size:13px;text-align:center;margin:6px 0}
.lfc-ask>div{margin-top:2px}.lfc-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.lfc-chips button{border:1px solid #cfd6d6;background:#fff;color:#1f2933;border-radius:999px;padding:6px 10px;font:600 13px/1.2 system-ui,-apple-system,sans-serif;cursor:pointer}.lfc-chips button:hover{background:#f2f5f5}
#lfc-nudge{position:fixed;left:16px;bottom:16px;z-index:2147483002;width:min(300px,calc(100vw - 32px));background:#fff;color:#1a1a1a;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.25);padding:14px 14px 12px;font:14px/1.4 system-ui,-apple-system,sans-serif;animation:lfc-in .25s ease-out}
#lfc-nudge b{display:block;padding-right:18px;margin-bottom:3px}#lfc-nudge span{display:block;color:#5d6868;font-size:13px}
#lfc-nudge .lfc-ngo{margin-top:10px;width:100%;border:0;border-radius:8px;background:#1f2933;color:#fff;padding:10px;font:700 14px/1 system-ui,-apple-system,sans-serif;cursor:pointer}
#lfc-nudge .lfc-nx{position:absolute;top:6px;right:8px;border:0;background:none;font-size:20px;line-height:1;color:#8a9494;cursor:pointer}
@keyframes lfc-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.lfc-bot>span{display:block;font-size:11px;font-weight:700;color:#5d6868;margin-bottom:2px}
.lfc-bot,.lfc-richwrap{white-space:normal}
.lfc-home{display:flex;gap:8px;align-items:center;background:#fff;border-radius:8px;padding:5px;margin:5px 0;text-decoration:none;color:inherit;border:1px solid #e3e1dc}
.lfc-home:hover{border-color:#b9c0c7}
.lfc-home img,.lfc-noimg{width:58px;height:44px;border-radius:5px;object-fit:cover;flex:none;background:#e3e1dc;display:block}
.lfc-home b{display:block;font-size:13px;line-height:1.25;text-decoration:underline}
.lfc-home small{display:block;font-size:12px;line-height:1.3;color:#5d6868}
.lfc-typing{display:flex;gap:4px;align-items:center;padding:11px 13px}
.lfc-typing i{width:7px;height:7px;border-radius:50%;background:#8a94a0;display:block;animation:lfc-bounce 1.2s infinite ease-in-out}
.lfc-typing i:nth-child(2){animation-delay:.15s}.lfc-typing i:nth-child(3){animation-delay:.3s}
@keyframes lfc-bounce{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-5px);opacity:1}}
#lfc-panel.lfc-botmode #lfc-head,#lfc-panel.lfc-botmode #lfc-go,#lfc-panel.lfc-botmode .lfc-m.agent{background:#1f2933}
#lfc-form{display:flex;gap:6px;padding:10px;border-top:1px solid #eee}
#lfc-in{flex:1;outline-color:#16a34a;border:1px solid #cfd6d3;border-radius:8px;padding:8px;font:inherit;resize:none;height:40px;box-sizing:border-box}
#lfc-go{background:#16a34a;color:#fff;border:0;border-radius:8px;padding:0 14px;font:600 14px system-ui,sans-serif;cursor:pointer}
@media print{#lfb-btn,#lfb-panel,#lfc-panel{display:none!important}}
</style>
<button id="lfb-btn" type="button" aria-expanded="false" aria-controls="lfb-panel"><span class="lfb-dot"></span><span class="lfb-t">Feedback</span><span class="lfb-n"></span></button>
<div id="lfb-tip" role="status"><button id="lfb-tipx" type="button" aria-label="Dismiss">×</button><span class="lfb-tipdot"></span><span class="lfb-tiptx"><b>Got a question?</b> Chat with Chris.</span></div>
<div id="lfc-panel" role="dialog" aria-label="Chat with Chris"><div id="lfc-head"><div><b>Chat with Chris</b><span id="lfc-sub">Online now</span></div><button id="lfc-x" type="button">Close</button></div><div id="lfc-msgs"></div><form id="lfc-form"><textarea id="lfc-in" maxlength="2000" placeholder="Type a message…"></textarea><button id="lfc-go" type="submit">Send</button></form></div>
<div id="lfb-panel" role="dialog" aria-label="Send feedback">
  <h3>Questions or feedback?</h3>
  <p>Goes straight to Chris. The page you're on is attached automatically.</p>
  <div class="lfb-kinds">
    <button type="button" data-k="question" class="on">Question</button>
    <button type="button" data-k="idea">Idea</button>
    <button type="button" data-k="broken">Something's broken</button>
  </div>
  <textarea id="lfb-text" maxlength="4000" placeholder="What's on your mind?"></textarea>
  <input id="lfb-email" type="email" maxlength="200" placeholder="Your email (optional, for a reply)">
  <div class="lfb-row"><button id="lfb-close" type="button">Close</button><button id="lfb-send" type="button">Send</button></div>
  <div id="lfb-msg" aria-live="polite"></div>
</div>
<script>
(function(){
  var b=document.getElementById("lfb-btn"),p=document.getElementById("lfb-panel"),t=document.getElementById("lfb-text"),e=document.getElementById("lfb-email"),m=document.getElementById("lfb-msg"),s=document.getElementById("lfb-send"),k="question";
  if(!b||!p)return;
  try{var se=localStorage.getItem("lfb_email");if(se)e.value=se;}catch(_){}
  function tog(o){p.classList.toggle("open",o);b.setAttribute("aria-expanded",o?"true":"false");if(o)setTimeout(function(){t.focus();},0);}
  b.addEventListener("click",function(){if(window.__lfc&&window.__lfc.live){window.__lfc.toggle();return;}tog(!p.classList.contains("open"));});
  document.getElementById("lfb-close").addEventListener("click",function(){tog(false);});
  p.querySelectorAll(".lfb-kinds button").forEach(function(x){x.addEventListener("click",function(){k=x.getAttribute("data-k");p.querySelectorAll(".lfb-kinds button").forEach(function(y){y.classList.toggle("on",y===x);});});});
  s.addEventListener("click",function(){
    var msg=(t.value||"").trim();if(!msg){m.textContent="Add a message first.";return;}
    s.disabled=true;m.textContent="Sending...";
    try{if(e.value)localStorage.setItem("lfb_email",e.value.trim());}catch(_){}
    var PUB=!!window.__lfbPublic,nm=document.getElementById("lfb-name"),ph=document.getElementById("lfb-phone");
    if(PUB&&!(e.value||"").trim()&&!(ph&&ph.value.trim())){s.disabled=false;m.textContent="Add your email or phone so we can reply.";return;}
    fetch(PUB?"/api/intent-lead":"/api/demo-feedback",{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",body:JSON.stringify(PUB
      ?{source:"site_question",name:nm?nm.value.trim():"",email:(e.value||"").trim(),phone:ph?ph.value.trim():"",question:msg,message:msg+"\\nPage: "+location.href,city:(location.pathname.split("/")[1]||"")}
      :{kind:k,message:msg,email:(e.value||"").trim(),page:location.pathname+location.search,title:document.title})})
      .then(function(r){return r.json().catch(function(){return{};}).then(function(j){if(!r.ok)throw new Error(j.error||"Couldn't send");});})
      .then(function(){t.value="";m.textContent=window.__lfbPublic?"Thanks! We'll be in touch soon.":"Thanks! Sent to Chris.";setTimeout(function(){tog(false);m.textContent="";},1800);})
      .catch(function(err){m.textContent=(err&&err.message)||"Couldn't send. Try again.";})
      .finally(function(){s.disabled=false;});
  });
})();
// demo-chat-v1: when Chris is online (/admin/chat open), the button becomes a live chat
(function(){
  var b=document.getElementById("lfb-btn"),cp=document.getElementById("lfc-panel"),box=document.getElementById("lfc-msgs"),inp=document.getElementById("lfc-in"),fp=document.getElementById("lfb-panel");
  if(!b||!cp)return;
  (function(){var tries=0;function setup(){var b=document.getElementById("lfb-btn");if(!b){if(tries++<20)setTimeout(setup,500);return;}var n=0;try{n=Number(localStorage.getItem("lfb_wobbles")||0);}catch(_){}if(n>=2)b.classList.add("lfb-calm");b.addEventListener("animationend",function(e){if(e.animationName!=="lfb-wiggle")return;n++;try{localStorage.setItem("lfb_wobbles",String(n));}catch(_){}if(n>=2)b.classList.add("lfb-calm");});}setup();})(); /* chat-wobble-twice-v1: two wobbles per visitor, then colour drift only */
var vid="";try{vid=localStorage.getItem("lfc_vid")||"";if(!vid){vid=Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem("lfc_vid",vid);}}catch(_){vid=Math.random().toString(36).slice(2)+Date.now().toString(36);}
  var PUB=!!window.__lfbPublic,who=PUB?"us":"Chris",botWho="us";
  var msgs=[],live=false,wasLive=false,tipT=null,timer=null,seen=0,typing=false,chrisTyping=false;try{seen=Number(localStorage.getItem("lfc_seen")||0);}catch(_){}
  var esc=function(t){return String(t).replace(/[&<>]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;"}[c];});};
  // site-chat-bot-v1: [address](/city/listing/MLS) in a reply becomes a link (same-site paths only)
  var thumbs={};var rich=function(t){return String(t).replace(/⟦[^⟧]*⟧/g,"").split("\\n").map(function(line){var q=line.match(/^\\s*[-•]\\s*\\[([^\\]\\n]{1,120})\\]\\((\\/[a-z0-9-]+\\/listing\\/([A-Za-z0-9]+))\\)\\s*(.*)$/);if(q){var im=thumbs[q[3]];return '<a class="lfc-home" href="'+q[2]+'">'+(im?'<img src="'+esc(im)+'" alt="" loading="lazy">':'<span class="lfc-noimg"></span>')+'<span><b>'+esc(q[1])+'</b><small>'+esc(q[4].replace(/^[·\\s]+/,""))+'</small></span></a>';}return line.trim()?'<div>'+linky(line)+'</div>':'';}).join("");};
  var linky=function(t){return esc(t).replace(/\\[([^\\]\\n]{1,120})\\]\\((\\/[A-Za-z0-9\\/_%.?=-]{1,200})\\)/g,function(_m,l,u){return '<a href="'+u+'" style="color:inherit;font-weight:700;text-decoration:underline">'+l+'</a>';});};
  function paint(){
    var end=box.scrollHeight-box.scrollTop-box.clientHeight<40;
    var bot=PUB&&!live;
    box.innerHTML='<div class="lfc-hi">'+(live?(PUB?who+" is online. Ask anything.":"Chris is online. Ask anything about your demo site."):(PUB?"Hi! I'm an automated assistant. Ask me about homes for sale, a listing or the market here. For advice on price or offers, I'll connect you with "+(botWho==="us"?"the agent":botWho)+".":who+" is away right now. Your message is saved and you'll get a reply here."))+'</div>'+msgs.map(function(m){return m.sender==="bot"?'<div class="lfc-m chris lfc-bot"><span>Assistant</span>'+rich(m.body)+'</div>':'<div class="lfc-m '+(m.sender==="chris"?"chris":"agent")+'">'+(m.sender==="chris"?'<div class="lfc-richwrap">'+rich(m.body)+'</div>':esc(m.body))+'</div>';}).join("")+askBubble()+((typing||chrisTyping)?'<div class="lfc-m chris lfc-typing" aria-label="typing"><i></i><i></i><i></i></div>':'');
    if(end)box.scrollTop=box.scrollHeight;
    document.getElementById("lfc-sub").textContent=live?(PUB?"Online now · instant answers from the assistant":"Online now"):(PUB?"Instant answers · automated assistant":"Away · replies come here");
    cp.classList.toggle("lfc-botmode",bot);
    var last=msgs.length?msgs[msgs.length-1].id:0,unread=(!live||cp.classList.contains("open"))?0:msgs.filter(function(m){return m.sender==="chris"&&m.id>seen;}).length;
    if(cp.classList.contains("open")&&last>seen){seen=last;try{localStorage.setItem("lfc_seen",String(seen));}catch(_){}}
    var n=b.querySelector(".lfb-n");n.textContent=unread?String(unread):"";n.classList.toggle("on",!!unread);
    // offline: back to the plain Feedback form (an open chat window closes)
    // demo-chat-v3: when Chris comes online, the button turns green, hops 3 times and says so
    var tip=document.getElementById("lfb-tip");
    if(live&&!wasLive){b.classList.remove("lfb-hop");void b.offsetWidth;b.classList.add("lfb-hop");
      var tipSeen=false;try{tipSeen=sessionStorage.getItem("lfb_tip_seen")==="1";}catch(_){} /* chat-tip-once-v1: once per visit, 5s, never over the content again */
      if(tip&&!tipSeen&&!PUB&&!cp.classList.contains("open")){try{sessionStorage.setItem("lfb_tip_seen","1");}catch(_){}tip.classList.add("on");clearTimeout(tipT);tipT=setTimeout(function(){tip.classList.remove("on");},5000);}}
    if(!live&&!PUB&&tip)tip.classList.remove("on");
    wasLive=live;
    document.body.classList.toggle("lfc-live",live); // demo sites: the separate Feedback button steps aside while live chat is on
    b.classList.toggle("live",live);b.querySelector(".lfb-t").textContent=live?"Chat with "+who:(PUB?"Ask a question":"Feedback");
    var hb=document.querySelector("#lfc-head b");if(hb)hb.textContent=bot?"Ask a question":"Chat with "+who;
    /* soft-tip-v1: Article-style soft prompt; says live when the agent is online */
    if(tip){var ttx=tip.querySelector(".lfb-tiptx");if(ttx)ttx.innerHTML=live?"<b>"+(who==="us"?"We're":who+" is")+" online now.</b> Got a question? Chat live.":"<b>Got a question?</b> "+(who==="us"?"Send us a message.":"Ask "+who+".");tip.classList.toggle("is-live",live);}
    window.__lfc.live=live||PUB;
    if(!live&&!PUB&&cp.classList.contains("open")){cp.classList.remove("open");b.setAttribute("aria-expanded","false");}
  }
  function load(){fetch("/api/demo-chat?v="+encodeURIComponent(vid),{credentials:"same-origin",cache:"no-store"}).then(function(r){return r.json();}).then(function(j){live=!!j.online;msgs=j.messages||[];if(j.name)who=j.name;if(j.botName)botWho=j.botName;chrisTyping=!!j.typing;if(j.thumbs)for(var tk in j.thumbs)thumbs[tk]=j.thumbs[tk];
    // demo-chat-v2: Chris started (or answered) a chat while it was closed: pop it open
    var lastChris=0;msgs.forEach(function(m){if(m.sender==="chris"&&m.id>lastChris)lastChris=m.id;});
    var popped=0;try{popped=Number(localStorage.getItem("lfc_popped")||0);}catch(_){}
    if(lastChris>Math.max(seen,popped)&&!cp.classList.contains("open")){try{localStorage.setItem("lfc_popped",String(lastChris));}catch(_){}paint();window.__lfc.toggle();return;}
    paint();}).catch(function(){});}
  function schedule(){clearInterval(timer);timer=setInterval(load,cp.classList.contains("open")?3000:15000);}
  window.__lfc={live:false,toggle:function(){var o=!cp.classList.contains("open");cp.classList.toggle("open",o);if(fp)fp.classList.remove("open");b.setAttribute("aria-expanded",o?"true":"false");if(o){box.scrollTop=box.scrollHeight;setTimeout(function(){inp.focus();},0);}paint();schedule();}};
  document.getElementById("lfc-x").onclick=function(){window.__lfc.toggle();};
  // site-chat-bot-v1: a listing link in the chat opens the listing viewer on this page when the page has one,
  // else the city page with ?mls= (which opens it there); the chat closes so it doesn't cover the viewer
  box.addEventListener("click",function(e){
    var a=e.target.closest&&e.target.closest("a[href]");if(!a)return;
    var mm=(a.getAttribute("href")||"").match(/^\\/([a-z0-9-]+)\\/listing\\/([A-Za-z0-9]+)/);if(!mm)return;
    e.preventDefault();var city=mm[1],id=mm[2];
    var close=function(){if(cp.classList.contains("open"))window.__lfc.toggle();};
    var go=function(){location.href="/"+city+"?mls="+encodeURIComponent(id);};
    if(typeof window.openSheet!=="function")return go();
    // the viewer steps through only the homes in this reply (cleared when it closes)
    var ids=[].slice.call((a.closest(".lfc-m")||box).querySelectorAll("a[href]")).map(function(x){var q=(x.getAttribute("href")||"").match(/\\/listing\\/([A-Za-z0-9]+)/);return q&&q[1];}).filter(Boolean);
    if(ids.indexOf(id)<0)ids.unshift(id);
    var find=function(x){var c=document.querySelector('[data-listing-id="'+x+'"]')||document.querySelector('[data-mls="'+x+'"]');if(c)return Promise.resolve(c);return typeof window.ensureHomeListingCard==="function"?Promise.resolve(window.ensureHomeListingCard(x)).catch(function(){return null;}):Promise.resolve(null);};
    Promise.all(ids.map(find)).then(function(cards){
      var card=cards[ids.indexOf(id)];if(!card)return go();
      var keep=box.scrollTop;window.__sheetCardsOverride=cards.filter(Boolean);close();window.openSheet(card);
      var sh=document.getElementById("preview-sheet");
      if(sh&&window.MutationObserver){var mo=new MutationObserver(function(){if(!sh.classList.contains("open")){window.__sheetCardsOverride=null;mo.disconnect();
        // back to the chat, scrolled where it was
        setTimeout(function(){if(!cp.classList.contains("open"))window.__lfc.toggle();box.scrollTop=keep;},150);}});mo.observe(sh,{attributes:true,attributeFilter:["class"]});}
    }).catch(go);
  });
  var tipEl=document.getElementById("lfb-tip");if(tipEl)tipEl.onclick=function(e){tipEl.classList.remove("on");if(e.target&&e.target.id==="lfb-tipx"){try{sessionStorage.setItem("lfb_tip_seen","1");}catch(_){}return;}if(!cp.classList.contains("open"))window.__lfc.toggle();};
  /* soft-tip-v2: public sites show the soft prompt once per visit, when it fits what the buyer is doing:
     - they spent 20s+ on a home and closed it  -> "Questions about <address>?"
     - they've opened 3 homes                    -> "Narrowing it down?"
     - 30s on a single listing page              -> "Questions about this home?"
     - 45s browsing and scrolled halfway down    -> "Got a question?" */
  if(PUB&&tipEl)(function(){
    var who1=function(){return who==="us"?"us":who;};
    function show(html){var s1=false;try{s1=sessionStorage.getItem("lfb_tip_seen")==="1";}catch(_){}if(s1||cp.classList.contains("open")||tipEl.classList.contains("on"))return;
      try{sessionStorage.setItem("lfb_tip_seen","1");}catch(_){}var tx=tipEl.querySelector(".lfb-tiptx");if(tx)tx.innerHTML=html;tipEl.classList.toggle("is-live",live);
      tipEl.classList.add("on");clearTimeout(tipT);tipT=setTimeout(function(){tipEl.classList.remove("on");},15000);}
    var ask=function(){return live?" Chat with "+who1()+" now.":" Ask "+(who1()==="us"?"us":who1())+".";};
    var esc=function(t){return String(t||"").replace(/[&<>]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;"}[c];});};
    var sh=document.getElementById("preview-sheet"),openedAt=0,opens=0,addr="";
    if(sh)new MutationObserver(function(){var open=sh.classList.contains("open")||sh.getAttribute("aria-hidden")==="false";
      if(open&&!openedAt){openedAt=Date.now();opens++;}
      else if(open){var a=(document.getElementById("sheet-address")||{}).textContent;if(a)addr=a.trim();}
      else if(!open&&openedAt){var secs=(Date.now()-openedAt)/1000;openedAt=0;
        setTimeout(function(){if(secs>=20&&addr)show("<b>Questions about "+esc(addr)+"?</b>"+ask());else if(opens>=3)show("<b>Narrowing it down?</b> "+(who1()==="us"?"We":who1())+" can send you homes like these.");},900);}
    }).observe(sh,{attributes:true,attributeFilter:["class","aria-hidden"]});
    if(location.pathname.indexOf("/listing/")>=0)setTimeout(function(){var h=document.querySelector("h1");show("<b>Questions about "+esc(h?h.textContent.trim():"this home")+"?</b>"+ask());},30000);
    else setTimeout(function(){var d=document.documentElement;if((window.scrollY+innerHeight)/Math.max(1,d.scrollHeight)>=.5&&!openedAt)show("<b>Got a question?</b>"+ask());},45000);
  })();
  b.addEventListener("click",function(){if(tipEl)tipEl.classList.remove("on");});
  document.getElementById("lfc-form").onsubmit=function(e){e.preventDefault();var t=inp.value.trim();if(!t)return;inp.value="";msgs.push({id:1e15,sender:"agent",body:t});typing=PUB&&!live;paint();box.scrollTop=box.scrollHeight;
    fetch("/api/demo-chat",{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",body:JSON.stringify({v:vid,message:t,page:lfcPage()})}).then(function(r){return r.json();}).then(function(j){typing=false;if(j.thumbs)for(var tk in j.thumbs)thumbs[tk]=j.thumbs[tk];if(j.messages){msgs=j.messages;paint();box.scrollTop=box.scrollHeight;}}).catch(function(){typing=false;paint();});};
  inp.addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();document.getElementById("lfc-form").requestSubmit();}});
  // check straight away when they come back to the tab (background tabs only check about once a minute)
  document.addEventListener("visibilitychange",function(){if(!document.hidden)load();});
  // ask-home-v1: "Ask about this home" opens the chat on the listing that's open (public sites). Messages sent while
  // a listing is open carry it in the page address (?mls=), so the assistant (or the agent) knows which home.
  var askCtx=null;
  function curListing(){try{var sh=document.getElementById("preview-sheet");if(!sh||!sh.classList.contains("open")||typeof window.__leadData!=="function")return null;var d=window.__leadData()||{};var id=d.mls_number||d.listing_id||"";return id?{mls:String(id),address:String(d._address||d.address||"").split(",")[0]}:null;}catch(_){return null;}}
  function lfcPage(){var l=curListing()||askCtx;var p=location.pathname;if(!l)return p+location.search;return p+"?mls="+encodeURIComponent(l.mls);}
  window.__lfcAsk=function(){if(!PUB)return false;var l=curListing();if(!l)return false;askCtx={mls:l.mls,address:l.address,at:msgs.length};hideNudge();if(!cp.classList.contains("open"))window.__lfc.toggle();else paint();setTimeout(function(){box.scrollTop=box.scrollHeight;},50);return true;};
  function askBubble(){if(!askCtx||msgs.length>askCtx.at+0&&msgs.slice(askCtx.at).some(function(m){return m.sender==="agent";}))return "";
    var q=["What are the taxes and fees?","How long has it been listed?","Can I book a showing?"];
    return '<div class="lfc-m chris lfc-bot lfc-ask"><span>'+(live?"About this home":"Assistant")+'</span><div>Ask me anything about '+esc(askCtx.address||"this home")+': taxes, strata fees, year built, how long it has been listed. For a showing or advice on price, I will connect you with '+esc(live?who:(botWho==="us"?"the agent":botWho))+'.</div><div class="lfc-chips">'+q.map(function(t){return '<button type="button" data-lfc-q="'+esc(t)+'">'+esc(t)+'</button>';}).join("")+'</div></div>';}
  box.addEventListener("click",function(e){var c=e.target.closest&&e.target.closest("[data-lfc-q]");if(!c)return;e.preventDefault();inp.value=c.getAttribute("data-lfc-q");document.getElementById("lfc-form").requestSubmit();});
  // ask-home-v1: offer help once a visit, after real interest in a home: 35s on one listing, a second look at the
  // same listing, or a 4th different listing. Never while the chat is open or once they've chatted.
  var nudgeEl=null,nudgeT=null,dwellT=null,lastOpen="";
  function hideNudge(){if(nudgeEl){nudgeEl.remove();nudgeEl=null;}clearTimeout(nudgeT);}
  function nudged(){try{return !!sessionStorage.getItem("lfc_nudged");}catch(_){return true;}}
  function showNudge(l){if(!PUB||nudged()||cp.classList.contains("open")||msgs.some(function(m){return m.sender==="agent";}))return;
    try{sessionStorage.setItem("lfc_nudged","1");}catch(_){}
    nudgeEl=document.createElement("div");nudgeEl.id="lfc-nudge";nudgeEl.setAttribute("role","status");
    nudgeEl.innerHTML='<button type="button" class="lfc-nx" aria-label="Dismiss">×</button><b>Questions about '+esc(l.address||"this home")+'?</b><span>Taxes, fees, how long it has been listed. Ask and get an answer right here.</span><button type="button" class="lfc-ngo">Ask about this home</button>';
    document.body.appendChild(nudgeEl);
    nudgeEl.querySelector(".lfc-nx").onclick=hideNudge;
    nudgeEl.querySelector(".lfc-ngo").onclick=function(){if(!window.__lfcAsk())hideNudge();};
    nudgeT=setTimeout(hideNudge,20000);}
  (function watch(){var sh=document.getElementById("preview-sheet");if(!sh||!window.MutationObserver||!PUB)return;
    new MutationObserver(function(){clearTimeout(dwellT);
      if(!sh.classList.contains("open")){hideNudge();askCtx=null;lastOpen="";return;}
      setTimeout(function(){var l=curListing();if(!l||l.mls===lastOpen)return;lastOpen=l.mls;
        var seenL=[];try{seenL=JSON.parse(sessionStorage.getItem("lfc_viewed")||"[]");}catch(_){}
        var again=seenL.indexOf(l.mls)>=0;if(!again){seenL.push(l.mls);try{sessionStorage.setItem("lfc_viewed",JSON.stringify(seenL.slice(-50)));}catch(_){}}
        if(again||seenL.length>=4)return void setTimeout(function(){var c=curListing();if(c&&c.mls===l.mls)showNudge(c);},4000);
        dwellT=setTimeout(function(){var c=curListing();if(c&&c.mls===l.mls)showNudge(c);},35000);},400);
    }).observe(sh,{attributes:true,attributeFilter:["class"]});})();
  // chat-drag-v1: drag the chat by its header; the spot is remembered (kept on screen if the window shrinks)
  (function(){var head=document.getElementById("lfc-head");if(!head)return;
    var KEY="lfc_pos",drag=null;
    function clamp(x,y){var w=cp.offsetWidth||442,h=cp.offsetHeight||480;return{x:Math.max(8,Math.min(x,innerWidth-w-8)),y:Math.max(8,Math.min(y,innerHeight-h-8))};}
    function place(x,y){var p=clamp(x,y);cp.style.left=p.x+"px";cp.style.top=p.y+"px";cp.style.bottom="auto";return p;}
    function restore(){var s=null;try{s=JSON.parse(localStorage.getItem(KEY)||"null");}catch(_){}if(s&&cp.classList.contains("open"))place(s.x,s.y);}
    head.addEventListener("pointerdown",function(e){if(e.button>0||(e.target.closest&&e.target.closest("button")))return;var r=cp.getBoundingClientRect();drag={dx:e.clientX-r.left,dy:e.clientY-r.top,id:e.pointerId};try{head.setPointerCapture(e.pointerId);}catch(_){}e.preventDefault();});
    head.addEventListener("pointermove",function(e){if(!drag||e.pointerId!==drag.id)return;place(e.clientX-drag.dx,e.clientY-drag.dy);});
    function end(e){if(!drag)return;drag=null;var r=cp.getBoundingClientRect();try{localStorage.setItem(KEY,JSON.stringify({x:Math.round(r.left),y:Math.round(r.top)}));}catch(_){}}
    head.addEventListener("pointerup",end);head.addEventListener("pointercancel",end);
    head.addEventListener("dblclick",function(e){if(e.target.closest&&e.target.closest("button"))return;try{localStorage.removeItem(KEY);}catch(_){}cp.style.left="";cp.style.top="";cp.style.bottom="";});
    new MutationObserver(restore).observe(cp,{attributes:true,attributeFilter:["class"]});
    addEventListener("resize",function(){if(cp.style.top)place(parseFloat(cp.style.left),parseFloat(cp.style.top));});
    restore();})();
  // chat-font-v1: friendlier type for the chat
  try{if(!document.querySelector('link[href*="family=DM+Sans"]')&&!document.querySelector('link[href*="dm-sans-latin"]')){var fl=document.createElement("link");fl.rel="stylesheet";fl.href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,600;9..40,700&display=swap";document.head.appendChild(fl);}}catch(_){}
  window.addEventListener("focus",load);
  load();schedule();
})();
</script>`;

// site-chat-v1: the public version: no beta wording, no wiggle on every page load (only when someone comes online),
// asks for name + email/phone, and stays out of the way of the listing viewer.
const PUBLIC_WIDGET = DEMO_FEEDBACK_WIDGET
  .replace("<style>", `<script>window.__lfbPublic=1;</script><style>
body:has(#preview-sheet.open) #lfb-btn,body:has(#preview-sheet.open) #lfb-tip,body.is-landscape-gallery-open #lfb-btn{display:none!important}
#lfb-btn:not(.lfb-hop):not(.live){animation:none!important;background:#1f2933;box-shadow:0 4px 14px rgba(0,0,0,.22)}
#lfb-btn:not(.live):hover{background:#323f4b}
#lfb-panel .lfb-kinds{display:none}#lfb-send{background:#1f2933}`)
  .replace('<span class="lfb-t">Feedback</span>', '<span class="lfb-t">Ask a question</span>')
  .replace("<h3>Questions or feedback?</h3>", "<h3>Ask a question</h3>")
  .replace("<p>Goes straight to Chris. The page you're on is attached automatically.</p>", "<p>Leave a message and we'll get back to you soon.</p>")
  .replace('placeholder="What\'s on your mind?"', 'placeholder="Your question"')
  .replace('<input id="lfb-email" type="email" maxlength="200" placeholder="Your email (optional, for a reply)">', '<input id="lfb-name" maxlength="120" placeholder="Your name"><input id="lfb-email" type="email" maxlength="200" placeholder="Email"><input id="lfb-phone" type="tel" maxlength="40" placeholder="Phone (optional)">')
  .replace('aria-label="Send feedback"', 'aria-label="Ask a question"');

// site-chat-demo-v1: the beta Feedback button on demo sites, separate from the chat (bottom-right), straight to Chris
const FEEDBACK_ONLY_WIDGET = `
<style>
#lfx-btn{position:fixed;left:16px;bottom:16px;z-index:2147483000;background:#ff4f2e;color:#fff;border:0;border-radius:999px;padding:10px 18px;font:700 14px/1 system-ui,-apple-system,sans-serif;box-shadow:0 4px 16px rgba(255,79,46,.45);cursor:pointer;animation:lfb-wiggle 1.1s ease-in-out 1.5s 1,lfb-glow 1.1s ease-out 1.5s 1}
#lfx-btn:hover{background:#e63d1c}
#lfx-panel{position:fixed;left:16px;bottom:64px;z-index:2147483001;width:min(340px,calc(100vw - 32px));background:#fff;color:#1a1a1a;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.22);padding:16px;font:14px/1.45 system-ui,-apple-system,sans-serif;display:none;box-sizing:border-box}
#lfx-panel.open{display:block}
#lfx-panel h3{margin:0 0 4px;font-size:16px}#lfx-panel p{margin:0 0 10px;color:#5d6868;font-size:13px}
#lfx-kinds{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
#lfx-kinds button{border:1px solid #cfd6d3;background:#fff;color:#1a1a1a;border-radius:999px;padding:6px 10px;font:inherit;font-size:13px;cursor:pointer}
#lfx-kinds button.on{background:#ff4f2e;border-color:#ff4f2e;color:#fff}
#lfx-panel textarea,#lfx-panel input{width:100%;box-sizing:border-box;border:1px solid #cfd6d3;border-radius:8px;padding:8px;font:inherit;margin-bottom:8px}
#lfx-panel textarea{min-height:96px;resize:vertical}
#lfx-row{display:flex;gap:8px;justify-content:flex-end}
#lfx-row button{border:0;border-radius:8px;padding:8px 14px;font:600 14px/1 system-ui,sans-serif;cursor:pointer}
#lfx-send{background:#ff4f2e;color:#fff}#lfx-close{background:#eef1f0;color:#1a1a1a}
#lfx-msg{font-size:13px;margin-top:6px}
body:has(#preview-sheet.open) #lfx-btn{display:none!important}
body.lfc-live #lfx-btn,body.lfc-live #lfx-panel{display:none!important}
body.is-landscape-gallery-open #lfx-btn{display:none!important}
@media (prefers-reduced-motion:reduce){#lfx-btn{animation:none}}
@media print{#lfx-btn,#lfx-panel{display:none!important}}
</style>
<button id="lfx-btn" type="button" aria-expanded="false" aria-controls="lfx-panel">Feedback</button>
<div id="lfx-panel" role="dialog" aria-label="Send feedback">
  <h3>Questions or feedback?</h3>
  <p>Goes straight to Chris. The page you're on is attached automatically.</p>
  <div id="lfx-kinds"><button type="button" data-k="question" class="on">Question</button><button type="button" data-k="idea">Idea</button><button type="button" data-k="broken">Something's broken</button></div>
  <textarea id="lfx-text" maxlength="4000" placeholder="What's on your mind?"></textarea>
  <input id="lfx-email" type="email" maxlength="200" placeholder="Your email (optional, for a reply)">
  <div id="lfx-row"><button id="lfx-close" type="button">Close</button><button id="lfx-send" type="button">Send</button></div>
  <div id="lfx-msg" aria-live="polite"></div>
</div>
<script>
(function(){
  var b=document.getElementById("lfx-btn"),p=document.getElementById("lfx-panel"),t=document.getElementById("lfx-text"),e=document.getElementById("lfx-email"),m=document.getElementById("lfx-msg"),s=document.getElementById("lfx-send"),k="question";
  if(!b||!p)return;
  try{var se=localStorage.getItem("lfb_email");if(se)e.value=se;}catch(_){}
  function tog(o){p.classList.toggle("open",o);b.setAttribute("aria-expanded",o?"true":"false");if(o)setTimeout(function(){t.focus();},0);}
  // side-by-side-v1: sit just to the right of the chat button (its label changes width), one panel open at a time
  var cb=document.getElementById("lfb-btn");
  function place(){if(!cb)return;var r=cb.getBoundingClientRect();if(r.width)b.style.left=Math.round(r.right+8)+"px";}
  place();window.addEventListener("resize",place);
  if(cb&&window.ResizeObserver)new ResizeObserver(place).observe(cb);
  if(cb)cb.addEventListener("click",function(){tog(false);});
  b.onclick=function(){var o=!p.classList.contains("open");
    if(o){var cp=document.getElementById("lfc-panel"),fp=document.getElementById("lfb-panel");
      if(cp&&cp.classList.contains("open")&&window.__lfc)window.__lfc.toggle();
      if(fp)fp.classList.remove("open");if(cb)cb.setAttribute("aria-expanded","false");}
    tog(o);};
  document.getElementById("lfx-close").onclick=function(){tog(false);};
  [].forEach.call(document.querySelectorAll("#lfx-kinds button"),function(x){x.onclick=function(){k=x.getAttribute("data-k");[].forEach.call(document.querySelectorAll("#lfx-kinds button"),function(y){y.classList.toggle("on",y===x);});};});
  s.onclick=function(){
    var msg=(t.value||"").trim();if(!msg){m.textContent="Add a message first.";return;}
    s.disabled=true;m.textContent="Sending...";
    try{if(e.value)localStorage.setItem("lfb_email",e.value.trim());}catch(_){}
    fetch("/api/demo-feedback",{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",body:JSON.stringify({kind:k,message:msg,email:(e.value||"").trim(),page:location.pathname+location.search,title:document.title})})
      .then(function(r){return r.json().catch(function(){return{};}).then(function(j){if(!r.ok)throw new Error(j.error||"Couldn't send");});})
      .then(function(){t.value="";m.textContent="Thanks! Sent to Chris.";setTimeout(function(){tog(false);m.textContent="";},1800);})
      .catch(function(err){m.textContent=(err&&err.message)||"Couldn't send. Try again.";})
      .finally(function(){s.disabled=false;});
  };
})();
</script>`;

// demo-buy-v1: "Make it mine" button on demo sites only; opens the Locus sign-up page and passes along which demo it was.
const BUY_WIDGET = `
<style>
#lbuy-btn{position:fixed;right:16px;bottom:16px;z-index:2147482999;background:#1f2933;color:#fff;border-radius:8px;padding:12px 18px;font:700 14px/1 system-ui,-apple-system,sans-serif;text-decoration:none;box-shadow:0 4px 16px rgba(0,0,0,.28)}
#lbuy-btn:hover{background:#0f161c;color:#fff}
body:has(.alt-float) #lbuy-btn{bottom:66px}
@media (max-width:560px){#lbuy-btn{bottom:66px}#lbuy-btn .lbuy-x{display:none}}
body:has(#preview-sheet.open) #lbuy-btn,body:has(#lfc-panel.open) #lbuy-btn,body:has(#lfx-panel.open) #lbuy-btn,body.is-landscape-gallery-open #lbuy-btn{display:none!important}
@media print{#lbuy-btn{display:none!important}}
</style>
<a id="lbuy-btn" href="https://locus.homes/join-k7m4" target="_blank" rel="noopener"><span class="lbuy-x">Love it? </span>Make it mine</a>
<script>
(function(){var a=document.getElementById("lbuy-btn");if(a)a.href+="#demo="+location.hostname.replace(/\\.localhost$/,".bc.realestate");})();
</script>`;
