/* ---------- o3s (owner, 2026-11-27): option 3 «۷۰٪ نقد» = the agreed % (default 70) of the SURGERY part, not of the whole plan ---------- */
/* Before surgery (and at discharge, plus a surgery cost difference) reception must have pct% of the surgery part; the rest
   (rest of the surgery part + the prosthesis part) has no cheque and is paid any time, any amount, until the impression day
   ('deliv' = total − paid, unchanged). S is the surgery part rescaled to the plan total, exactly as the base fx4Short does;
   plans without parts fall back to the whole plan. Rounded to 100,000 like the page. Applies to every option-3 plan. */
{ const _fso3 = fx4Short; fx4Short = async function (db, o, step) {
  try { if (o && step !== 'deliv') { const d = parse(o.data, {}) || {}; if (pl10Opt3(d)) {
    const b = await fx4Bal(db, o), T = Math.max(0, Number(o.total) || 0), pt = d.parts && typeof d.parts === 'object' ? d.parts : null;
    const pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0;
    const S = pt && pS + pP > 0 && T ? Math.round(pS * T / (pS + pP)) : T;
    const need = Math.min(T, Math.round(S * pl10Pct(d) / 100 / 1e5) * 1e5), got = b.paid + b.wait;
    return Math.max(0, (step === 'dis' ? need + Math.max(0, (b.diff || 0) - (b.waived || 0)) : need) - got); } } } catch (e) { console.error('o3s short', e && e.message); }
  return _fso3.apply(this, arguments); }; }
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (request.method === 'GET' || request.method === 'HEAD') {
      const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
      const f = typeof ASSETS !== 'undefined' && Object.prototype.hasOwnProperty.call(ASSETS, path) && ASSETS[path];
      if (f) {
        /* perf2: ETag */ if (!f.e) { let h = 0x811c9dc5; for (let i = 0; i < f.d.length; i++) { h ^= f.d.charCodeAt(i); h = Math.imul(h, 0x01000193); } f.e = '"' + (h >>> 0).toString(36) + f.d.length.toString(36) + '"'; }
        if ((request.headers.get('If-None-Match') || '').split(/\s*,\s*/).map(x => x.replace(/^W\//, '')).includes(f.e)) return new Response(null, { status: 304, headers: { ETag: f.e, 'Cache-Control': f.t.startsWith('image') ? 'public, max-age=86400' : 'no-cache' } });
        const body = f.b ? (f.u || (f.u = Uint8Array.from(atob(f.d), c => c.charCodeAt(0)))) : f.d;
        return new Response(request.method === 'HEAD' ? null : body, { headers: { ETag: f.e, 'Content-Type': f.t, 'Cache-Control': f.t.startsWith('image') ? 'public, max-age=86400' : 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': `frame-ancestors 'none'`, 'Strict-Transport-Security': 'max-age=31536000', 'Permissions-Policy': 'geolocation=(), microphone=(self), payment=(), usb=(), camera=(self)' } });
      }
      if (path === '/health') return json({ ok: true, service: 'implant-plan', t: Date.now() });
      return new Response('Not found', { status: 404 });
    }
    if (request.method !== 'POST') return json({ ok: true, service: 'implant-plan', t: Date.now() });
    let req;
    try { const txt = await request.text(); if (txt.length > 2e6 && !(IMPORT_KEY && txt.includes('"action":"import"'))) return json({ ok: false, error: 'درخواست بیش از حد بزرگ است.' }); req = JSON.parse(txt); } catch (e) { return json({ ok: false, error: 'درخواست نامعتبر' }); }
    try { req._ip = request.headers.get('CF-Connecting-IP') || ''; const b5 = await fx5Before(req, env).catch(() => null); const out = await arc6After(await fx5After(await handle(req, env), req, env, b5), req, env); /* arc6 */ perf2Wrote(req); try { await auditLog(env.DB, req, out); } catch (e) { console.error('audit', e && e.message); } try { const ev = await evLog(env.DB, req, out); if (ev && out && typeof out === 'object') out.ev = ev; } catch (e) { console.error('events', e && e.message); } if (out && typeof out === 'object') delete out._undo; return json(out); }
    catch (err) { const eid = Math.random().toString(36).slice(2, 8); console.error('server error', eid, req && req.action, err && err.stack || err); return json({ ok: false, error: 'خطای سرور؛ چند لحظه بعد دوباره امتحان کنید. (کد ' + eid + ')' }); }
  }
};
