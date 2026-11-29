(() => {
  const CFG = {
    free: 10,      // free homes before the first wall
    hardAt: 13,    // from this new home on, the wall can't be skipped
    endpoint: '/api/intent-lead',
    sender: window.VG_SENDER || 'Chris Crump',
    milestones: [3, 5, 10],
  };
  const KEYS = ['off', 'seen', 'skipped', 'unlocked', 'contact', 'pending', 'test'];
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('vg-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('vg-' + k, JSON.stringify(v)); } catch {} },
  };
  const h = location.hash;
  if (h.includes('gatereset')) KEYS.forEach(k => { try { localStorage.removeItem('vg-' + k); } catch {} });
  if (h.includes('nogate')) LS.set('off', true);
  if (h.includes('gatetest')) LS.set('test', true);
  if (LS.get('test', false)) { CFG.free = 2; CFG.hardAt = 5; }
  const vgHost = location.hostname.toLowerCase().replace(/^www\./, '');
  const vgDemo = /\.bc\.realestate$/.test(vgHost) || /\.localhost$/.test(vgHost);
  if (vgDemo || LS.get('off', false) || location.pathname.startsWith('/admin')) return;

  const track = (n) => { try { window.fathom && window.fathom.trackEvent(n); } catch {} };
  const idFromPath = (p) => { const m = p.match(/\/listing\/([A-Za-z0-9]+)/); return m ? m[1] : null; };

  async function flushPending() {
    const q = LS.get('pending', []);
    if (!q.length) return;
    const left = [];
    for (const p of q) {
      try { const r = await fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }); if (!r.ok) left.push(p); } catch { left.push(p); }
    }
    LS.set('pending', left);
  }
  flushPending();

  function add(id) {
    const seen = LS.get('seen', []);
    if (seen.includes(id)) return;
    seen.push(id); LS.set('seen', seen);
    if (CFG.milestones.includes(seen.length)) track('views-' + seen.length);
  }

  let wall = null, lastId = null;
  function removeWall() {
    if (!wall) return;
    wall.remove(); wall = null;
    document.documentElement.style.overflow = '';
  }

  function check() {
    const id = idFromPath(location.pathname);
    if (wall && wall.dataset.id !== id) removeWall();
    if (!id) { lastId = null; return; }
    if (id === lastId) return;
    lastId = id;
    if (LS.get('unlocked', false)) return;
    const seen = LS.get('seen', []);
    if (seen.includes(id)) return;
    if (seen.length >= CFG.hardAt - 1) return showWall(id, true);
    if (seen.length >= CFG.free && !LS.get('skipped', false)) return showWall(id, false);
    add(id);
  }

  function injectCss() {
    if (document.getElementById('vg-css')) return;
    const s = document.createElement('style'); s.id = 'vg-css';
    s.textContent = `
#vg-wall{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,20,25,.55);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
#vg-wall .vg-card{background:#fff;color:#1a1a1a;max-width:400px;width:100%;border-radius:14px;padding:28px 24px;box-shadow:0 20px 60px rgba(0,0,0,.3);text-align:center;font-family:inherit}
#vg-wall h2{margin:0 0 8px;font-size:1.35rem;line-height:1.25}
#vg-wall p{margin:0 0 16px;color:#444;line-height:1.45}
#vg-wall input{width:100%;box-sizing:border-box;padding:12px 14px;font-size:16px;border:1px solid #ccc;border-radius:8px;margin-bottom:10px}
#vg-wall button[type=submit]{width:100%;padding:12px;font-size:16px;font-weight:600;border:0;border-radius:8px;background:#1f3a5f;color:#fff;cursor:pointer}
#vg-wall button[type=submit]:disabled{opacity:.6}
#vg-wall .vg-err{color:#b00020;font-size:.9rem;margin:8px 0 0}
#vg-wall .vg-fine{font-size:.78rem;color:#777;margin:14px 0 6px}
#vg-wall .vg-link{background:none;border:0;color:#666;text-decoration:underline;font-size:.9rem;cursor:pointer;padding:6px}`;
    document.head.appendChild(s);
  }

  function showWall(id, hard) {
    removeWall(); injectCss();
    track(hard ? 'gate-hard-shown' : 'gate-soft-shown');
    const n = LS.get('seen', []).length;
    wall = document.createElement('div');
    wall.id = 'vg-wall'; wall.dataset.id = id;
    wall.innerHTML = `
      <div class="vg-card" role="dialog" aria-modal="true" aria-labelledby="vg-h">
        <h2 id="vg-h">You've viewed ${n} homes</h2>
        <p>Sign up free to keep browsing and get new matches as they list.</p>
        <form novalidate>
          <input name="contact" type="text" inputmode="email" autocomplete="email" placeholder="Email or mobile number">
          <button type="submit">Keep browsing</button>
          <p class="vg-err" hidden>Enter a valid email or mobile number.</p>
        </form>
        <p class="vg-fine">Listing emails or texts from ${CFG.sender}. No calls. Unsubscribe or reply STOP anytime.</p>
        ${hard
          ? `<button type="button" class="vg-link" data-act="back">Back to homes I've seen</button>`
          : `<button type="button" class="vg-link" data-act="later">Maybe later</button>`}
      </div>`;

    wall.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]'); if (!el) return;
      if (el.dataset.act === 'later') { LS.set('skipped', true); add(id); track('gate-skip'); removeWall(); }
      if (el.dataset.act === 'back') { if (history.length > 1) history.back(); else location.href = '/'; }
    });

    const form = wall.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = form.contact.value.trim();
      const digits = v.replace(/\D/g, '');
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
      const isPhone = !isEmail && digits.length >= 10 && digits.length <= 11;
      if (!isEmail && !isPhone) { wall.querySelector('.vg-err').hidden = false; return; }
      const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'One sec…';
      const viewed = LS.get('seen', []).concat(id);
      const payload = {
        email: isEmail ? v : '',
        phone: isPhone ? (digits.length === 10 ? '+1' + digits : '+' + digits) : '',
        source: 'view_gate',
        message: `Signed up at the view wall after ${viewed.length} homes.\nViewed listings: ${viewed.join(', ')}`,
        listing_url: location.href,
      };
      let ok = false;
      try { const r = await fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); ok = r.ok; } catch {}
      if (!ok) { const q = LS.get('pending', []); q.push(payload); LS.set('pending', q); }
      LS.set('unlocked', true); LS.set('contact', isEmail ? v : digits);
      add(id); track('gate-signup'); removeWall();
    });

    document.body.appendChild(wall);
    document.documentElement.style.overflow = 'hidden';
  }

  ['pushState', 'replaceState'].forEach(fn => {
    const orig = history[fn];
    history[fn] = function () { const r = orig.apply(this, arguments); setTimeout(check, 0); return r; };
  });
  addEventListener('popstate', () => setTimeout(check, 0));
  check();
})();