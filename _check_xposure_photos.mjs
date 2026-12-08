// read-only: what the Xposure photo server returns to Node (photo 1 exists, photo 29 shouldn't)
const base = 'https://images.realtyserver.com/photo_server.php?btnSubmit=GetPhoto&board=air&name=0131AF4C.L';
for (const n of ['01', '05', '29']) {
  for (const ua of [null, 'Mozilla/5.0']) {
    try {
      const r = await fetch(`${base}${n}&hi_res=true`, { headers: ua ? { 'User-Agent': ua } : {}, signal: AbortSignal.timeout(8000) });
      const b = await r.arrayBuffer();
      console.log(`L${n} ua=${ua ? 'browser' : 'none'}: ${r.status} ${r.headers.get('content-type')} ${b.byteLength} bytes`);
    } catch (e) { console.log(`L${n} ua=${ua ? 'browser' : 'none'}: ERROR ${e.message}`); }
  }
}
