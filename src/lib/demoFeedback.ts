// demo-feedback-v1: floating Feedback button injected into every HTML page on agent demo subdomains (name.bc.realestate).
// Injected from middleware, so paying agent sites and bc.realestate never get it.
export function injectDemoFeedback(html: string): string {
  if (!html.includes("</body>") || html.includes('id="lfb-btn"')) return html;
  const i = html.lastIndexOf("</body>");
  return html.slice(0, i) + DEMO_FEEDBACK_WIDGET + html.slice(i);
}

const DEMO_FEEDBACK_WIDGET = `
<style>
#lfb-btn{position:fixed;left:16px;bottom:16px;z-index:2147483000;background:#ff4f2e;color:#fff;border:0;border-radius:999px;padding:10px 18px;font:700 14px/1 system-ui,-apple-system,sans-serif;box-shadow:0 4px 16px rgba(255,79,46,.45);cursor:pointer;animation:lfb-wiggle 1.1s ease-in-out 1.5s 3,lfb-glow 1.1s ease-out 1.5s 3}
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
@media print{#lfb-btn,#lfb-panel{display:none!important}}
</style>
<button id="lfb-btn" type="button" aria-expanded="false" aria-controls="lfb-panel">Feedback</button>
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
  b.addEventListener("click",function(){tog(!p.classList.contains("open"));});
  document.getElementById("lfb-close").addEventListener("click",function(){tog(false);});
  p.querySelectorAll(".lfb-kinds button").forEach(function(x){x.addEventListener("click",function(){k=x.getAttribute("data-k");p.querySelectorAll(".lfb-kinds button").forEach(function(y){y.classList.toggle("on",y===x);});});});
  s.addEventListener("click",function(){
    var msg=(t.value||"").trim();if(!msg){m.textContent="Add a message first.";return;}
    s.disabled=true;m.textContent="Sending...";
    try{if(e.value)localStorage.setItem("lfb_email",e.value.trim());}catch(_){}
    fetch("/api/demo-feedback",{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",body:JSON.stringify({kind:k,message:msg,email:(e.value||"").trim(),page:location.pathname+location.search,title:document.title})})
      .then(function(r){return r.json().catch(function(){return{};}).then(function(j){if(!r.ok)throw new Error(j.error||"Couldn't send");});})
      .then(function(){t.value="";m.textContent="Thanks! Sent to Chris.";setTimeout(function(){tog(false);m.textContent="";},1800);})
      .catch(function(err){m.textContent=(err&&err.message)||"Couldn't send. Try again.";})
      .finally(function(){s.disabled=false;});
  });
})();
</script>`;
