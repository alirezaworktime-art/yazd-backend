/* ---- implant-plan API on Cloudflare Workers + D1 (same protocol as the Apps Script doPost) ---- */
/* Before surgery (and at discharge, plus a surgery cost difference) reception must have pct% of the surgery part; the rest
   (rest of the surgery part + the prosthesis part) has no cheque and is paid any time, any amount, until the impression day
   ('deliv' = total − paid, unchanged). S is the surgery part rescaled to the plan total, exactly as the base getStepPaymentShortfall does;
   plans without parts fall back to the whole plan. Rounded to 100,000 like the page. Applies to every option-3 plan. */
/* the calculation itself is the option-3 part of the single getStepPaymentShortfall definition (finance/053) */
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });
    if (request.method === 'GET' || request.method === 'HEAD') {
      const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
      const f = typeof ASSETS !== 'undefined' && Object.prototype.hasOwnProperty.call(ASSETS, path) && ASSETS[path];
      if (f) {
        /* perf2: ETag */ if (!f.e) { let h = 0x811c9dc5; for (let i = 0; i < f.d.length; i++) { h ^= f.d.charCodeAt(i); h = Math.imul(h, 0x01000193); } f.e = '"' + (h >>> 0).toString(36) + f.d.length.toString(36) + '"'; }
        if ((request.headers.get('If-None-Match') || '').split(/\s*,\s*/).map(x => x.replace(/^W\//, '')).includes(f.e)) return new Response(null, { status: 304, headers: { ETag: f.e, 'Cache-Control': f.t.startsWith('image') ? 'public, max-age=86400' : 'no-cache' } });
        const body = f.b ? (f.u || (f.u = Uint8Array.from(atob(f.d), c => c.charCodeAt(0)))) : f.d;
        return new Response(request.method === 'HEAD' ? null : body, { headers: { ETag: f.e, 'Content-Type': f.t, 'Cache-Control': f.t.startsWith('image') ? 'public, max-age=86400' : 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': `frame-ancestors 'none'`, 'Strict-Transport-Security': 'max-age=31536000', 'Permissions-Policy': 'geolocation=(), microphone=(self), payment=(), usb=(), camera=(self)' } });
      }
      if (path === '/health') return createJsonResponse({ ok: true, service: 'implant-plan', t: Date.now() });
      return new Response('Not found', { status: 404 });
    }
    if (request.method !== 'POST') return createJsonResponse({ ok: true, service: 'implant-plan', t: Date.now() });
    let req;
    try { const txt = await request.text(); if (txt.length > 2e6 && !(IMPORT_KEY && txt.includes('"action":"import"'))) return createJsonResponse({ ok: false, error: 'درخواست بیش از حد بزرگ است.' }); req = JSON.parse(txt); } catch (e) { return createJsonResponse({ ok: false, error: 'درخواست نامعتبر' }); }
    /* keys starting with '_' are the server's own markers on the request: never taken from the page (set only after this line, e.g. _ip) */
    if (req && typeof req === 'object') for (const k of Object.keys(req)) if (k.charCodeAt(0) === 95) delete req[k];
    try { req._ip = request.headers.get('CF-Connecting-IP') || ''; const b5 = await captureStateBeforeRequest(req, env).catch(() => null), t0 = nowIso(); const out = await completeRequestAnswer(await runRequestFollowUps(await handleRequest(req, env), req, env, b5), req, env); /* arc6 */ expirePlanListOnWrite(req); try { await auditLog(env.DB, req, out); } catch (e) { console.error('audit', e && e.message); } try { await autoReopenClosedFile(env.DB, req, out, t0); } catch (e) { console.error('m54 reopen', e && e.message); } /* audit2 #26 */ try { const ev = await logPatientEvent(env.DB, req, out); if (ev && out && typeof out === 'object') out.ev = ev; } catch (e) { console.error('events', e && e.message); } if (out && typeof out === 'object') delete out._undo; return createJsonResponse(out); }
    catch (err) { const eid = Math.random().toString(36).slice(2, 8); console.error('server error', eid, req && req.action, err && err.stack || err); return createJsonResponse({ ok: false, error: 'خطای سرور؛ چند لحظه بعد دوباره امتحان کنید. (کد ' + eid + ')' }); }
  }
};
