// consent-fingerprint.test.mjs (page + server), work item sig1 — the patient's fingerprint next to the consent signature, with the fake helper tests/harness/fp-fake.mjs
// (same contract as yazd-frontend/tools/fp-helper). Consent sheet box «اثر انگشت»: helper absent (Persian note how to start it), device off (its
// error), capture (spinner, «انگشت را روی دستگاه بگذارید», thumbnail), timeout, «دوباره» (retake), finger select; optional: finalizing without it works.
// Server: plans.fprint / plans.fprintF stored with the confirm, returned by get like sign, hidden where sign is hidden (surgery; pdfFull gives them
// like get since pdf2), kept by a re-finalize without a new one, copied by backup / import. PDF (buildPDF): the fingerprint next to the signature on the same page
// (signature block and consent page), labelled «اثر انگشت», aspect kept, not over the signature; without a fingerprint the PDF pages are
// pixel-identical to the drawing code before sig1. Screenshots of the sheet (1400x900, 375x812, 1920x1080, light and dark) and of the PDF areas.
// Review rev-sig1-helper: on a non-local https page a helper in test mode never gives a print (helper: device false + «حالت آزمایشی»; an older
// helper still answering model "mock": refused by the page); a real scanner works there; a local test page still uses -Mock.
// Review fixes (sig1): (1) a device that never used the scanner sends no request to 127.0.0.1 when the sheet opens (Chrome / Edge would show the
// «Local Network Access» prompt on every tablet and PC without a scanner): the box shows «گرفتن اثر انگشت» and a note about the one-time «اجازه»;
// the helper is asked only on a press, and on open only on a device that reached it before (localStorage fpUsed). (2) A plan opened from the
// queue (openQueuePatient, no sign / fprint in the record) and finalized again: the patient PDF still carries the saved signature and fingerprint (fetched
// before buildPDF), which are not sent back with the confirm. (7a) A capture still running when the sheet is closed, hidden or opened again is
// cancelled at the helper (POST /cancel).
// Review rev-sigp2-1: the first press on a device is the first contact with the helper, and Chrome holds that request on its one-time «اجازه»
// (Local Network Access) prompt until the clerk answers. A press therefore waits up to a minute for /status (fp-fake statusDelay 4 s stands in for
// the prompt): no false «برنامه‌ی اسکنر … باز نیست» while waiting, a line about Chrome's «اجازه» after a moment, then the capture as usual.
// Run: WORKER=<bundle> node consent-fingerprint.test.mjs   (node scripts/run-test.mjs tests/plans/consent-fingerprint/consent-fingerprint.test.mjs)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
// a copy of the bundle with a test backup key and a test import key (the real ones are never read or printed)
const BK = 'sig1-backup-key', IK = 'sig1importkey';
{ let src = fs.readFileSync(process.env.WORKER, 'utf8');
  src = /const BACKUP_HASH='[0-9a-f]*';/.test(src) ? src.replace(/const BACKUP_HASH='[0-9a-f]*';/, `const BACKUP_HASH='${sha('ipk-bk|' + BK)}';`) : `const BACKUP_HASH='${sha('ipk-bk|' + BK)}';\n` + src;
  src = src.replace(/const IMPORT_KEY='[^']*';/, `const IMPORT_KEY='${IK}';`);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sig1f-')), 'worker.mjs'); fs.writeFileSync(f, src); process.env.WORKER = f; }
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
const { startFpFake, MSG, pngGray, synth, DEFAULT_ORIGINS } = await import(new URL('../../harness/fp-fake.mjs', import.meta.url).href);
let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || path.join(os.tmpdir(), 'sig1f-shots'); try { fs.mkdirSync(SHOT, { recursive: true }) } catch (e) {}
const h = await A.start(); const post = async body => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const fp = await startFpFake({ port: 0, device: true, delay: 300 });
const dead = await startFpFake({ port: 0 }); const DEAD = dead.url; await dead.close(); /* a port where no helper listens */
// a second, different fingerprint image (256 x 360) for «دوباره»
const G2 = (() => { const w = 256, hh = 360, g = new Uint8Array(w * hh); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const e = ((x - 128) / 110) ** 2 + ((y - 180) / 160) ** 2; g[y * w + x] = e < 1 ? Math.round(140 + 100 * Math.sin(Math.hypot(x - 128, y - 200) / 3)) : 245 } return { png: 'data:image/png;base64,' + pngGray(g, w, hh).toString('base64'), w, h: hh } })();
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const PE = [];
const login = async (vw, vh, o = {}) => { const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: o.dark ? 'dark' : 'light' }); await c.route(/googleapis|gstatic/, r => r.abort());
  await c.addInitScript(([u, used]) => { try { localStorage.setItem('fpUrl', u); if (used) localStorage.setItem('fpUsed', '1') } catch (e) {} }, [o.fpUrl || fp.url, !!o.fpUsed]);
  const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="consultant"]'); await p.fill('#lg_pw', A.PW.consultant); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  if (o.dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' }); return { c, p } };
const sheet = async (p, id) => { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(1200); await p.click('#confirmBtn'); await W(500); await p.evaluate(() => document.querySelector('[data-out="book"]').click()); await W(1200) };
const st = p => p.evaluate(() => ({ t: $('fpStat').textContent, k: $('fpStat').className, spin: !!document.querySelector('#fpStat .sg1spin'), img: !$('fpImg').hidden, src: $('fpImg').getAttribute('src') || '', nw: $('fpImg').naturalWidth, nh: $('fpImg').naturalHeight, btn: $('fpGo').textContent, dis: $('fpGo').disabled, cur: fingerprintState.cur ? fingerprintState.cur.length : 0 }));
const fsSign = async p => { await p.click('#sgnFullBtn'); await W(500); const r = await p.evaluate(() => { const b = $('sgnFull').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } });
  await p.mouse.move(r.x + r.w * .2, r.y + r.h * .5); await p.mouse.down(); for (let i = 1; i <= 24; i++) await p.mouse.move(r.x + r.w * (.2 + .6 * i / 24), r.y + r.h * (.5 + .12 * Math.sin(i)), { steps: 3 }); await p.mouse.up(); await p.click('#sgfOk'); await W(300) };
const decode = (p, u) => p.evaluate(async u => { if (!u) return null; const im = new Image(); im.src = u; await im.decode(); return { w: im.width, h: im.height, len: u.length, type: u.slice(5, u.indexOf(';')) } }, u);
// the drawing code before sig1 (no fingerprint) — for the pixel-identical check
const OLD_SB = `(function signBlock(sig){return {h:150,draw(cx,top){const w=(PDF_COLUMNS.R-PDF_COLUMNS.L-30)/2;[['امضای بیمار',PDF_COLUMNS.R],['مهر و امضای کلینیک',PDF_COLUMNS.R-w-30]].forEach(([t,xr],i)=>{drawPdfBox(cx,xr-w,top+20,w,110,null,'#999',1.2);drawPdfText(cx,t,xr-14,top+42,{s:18,c:'#555'});if(!i&&sig){const ih=74,iw=Math.min(w-30,ih*sig.width/sig.height);cx.drawImage(sig,xr-w+14,top+50,iw,iw*sig.height/sig.width)}})}}})`;
const OLD_CS = `(function consentSign(r,sig,meta){return {h:200,draw(cx,top){drawPdfText(cx,'نام و نام خانوادگی بیمار: '+(r.h.name||''),PDF_COLUMNS.R,top+30,{s:20,w:700});drawPdfText(cx,'تاریخ: '+(meta.jalali||''),PDF_COLUMNS.L+200,top+30,{s:20,w:700,a:'left'});const w=420;drawPdfBox(cx,PDF_COLUMNS.R-w,top+56,w,130,null,'#999',1.2);drawPdfText(cx,'امضای بیمار',PDF_COLUMNS.R-14,top+78,{s:18,c:'#555'});if(sig){const ih=96,iw=Math.min(w-30,ih*sig.width/sig.height);cx.drawImage(sig,PDF_COLUMNS.R-w+14,top+86,iw,iw*sig.height/sig.width)}}}})`;
try {
  const N1 = 'بیمار آزمایشی اثرانگشت', N2 = 'بیمار آزمایشی بی‌اثر', N3 = 'بیمار آزمایشی نما';
  const id1 = await h.add(N1); await h.plan(id1, N1); const id2 = await h.add(N2); await h.plan(id2, N2); const id3 = await h.add(N3); await h.plan(id3, N3);
  // ---------- 1) the box on the sheet: helper absent, device off, capture, timeout, retake
  { const FPQ = []; const { c, p } = await login(1400, 900, { fpUrl: DEAD }); c.on('request', r => { if (/^http:\/\/(127\.0\.0\.1|localhost):\d+\/(status|capture|cancel)/.test(r.url()) && !r.url().startsWith(h.url)) FPQ.push(r.url()) });
    const req0 = fp.requests; await sheet(p, id1); await W(1500);
    let s = await st(p); ok(FPQ.length === 0 && fp.requests === req0 && /گرفتن اثر انگشت/.test(s.t) && /اجازه/.test(s.t) && s.btn === 'گرفتن اثر انگشت' && !s.spin && !s.img, '(1) a device that never used the scanner: no request to 127.0.0.1 on open; the note says to press «گرفتن اثر انگشت» and allow Chrome once', { s, FPQ });
    ok(await p.evaluate(() => localStorage.getItem('fpUsed')) === null, '(1) nothing remembered yet (fpUsed)');
    await p.click('#sgnClose'); await W(300); await sheet(p, id1); await W(1200); s = await st(p); ok(FPQ.length === 0, '(1) opened again: still no request', FPQ);
    await p.click('#fpGo'); await W(3500); s = await st(p); ok(FPQ.length >= 1 && /باز نیست/.test(s.t) && /start-fp-helper/.test(s.t) && !s.spin && !s.img, 'pressed, helper absent: a short Persian note how to start it', { s, FPQ });
    ok(await p.evaluate(() => localStorage.getItem('fpUsed')) === null, '(1) no helper answered: the device is still not marked (no automatic request later)');
    await p.click('#sgnClose'); await W(300); FPQ.length = 0; await sheet(p, id1); await W(1200); ok(FPQ.length === 0, '(1) still no automatic request after a press without a helper', FPQ);
    ok(await p.evaluate(() => { const b = $('fpBox'); return !!b && b.offsetParent && /اثر انگشت/.test(b.textContent) && $('fpFinger').value === 'شست راست' }), 'the «اثر انگشت» box is on the sheet, finger «شست راست» by default');
    await p.click('#fpGo'); await W(3500); s = await st(p); ok(/start-fp-helper/.test(s.t) && !s.img && fp.captures === 0, 'capture with no helper: the same note, nothing captured', s);
    await p.evaluate(u => localStorage.setItem('fpUrl', u), fp.url); fp.set({ device: false });
    await p.click('#fpGo'); await W(1200); s = await st(p); ok(s.t === MSG.NoDevice && /err/.test(s.k) && !s.img && fp.captures === 0, 'device off: the helper\'s Persian error, no capture', s);
    ok(await p.evaluate(() => localStorage.getItem('fpUsed')) === '1', '(1) the helper answered once: this device is remembered (fpUsed)');
    await p.click('#sgnClose'); await W(300); const rq1 = fp.requests; await sheet(p, id1); await W(800); s = await st(p); ok(s.t === MSG.NoDevice && fp.requests > rq1, 'device off: shown when the sheet opens (a device that used the scanner asks on open)', s);
    fp.set({ device: true, delay: 1500 }); await p.click('#fpGo'); await W(500); s = await st(p);
    ok(/انگشت را روی دستگاه بگذارید/.test(s.t) && s.spin && s.dis, 'capturing: spinner and «انگشت را روی دستگاه بگذارید», button disabled', s);
    await p.screenshot({ path: path.join(SHOT, 'fp-waiting-1400.png') });
    await W(2200); s = await st(p); const first = await p.evaluate(() => fingerprintState.cur);
    ok(s.img && s.nw === 320 && s.nh === 480 && s.t === 'اثر انگشت گرفته شد.' && s.btn === 'دوباره' && !s.dis && fp.captures === 1, 'capture ok: thumbnail (320x480 kept), «دوباره» to retake', s);
    ok(s.cur > 1000 && s.cur < 300000, 'the stored image stays small: ' + Math.round(s.cur / 1024) + ' KB', s.cur);
    fp.set({ fail: 'timeout', delay: 100 }); await p.click('#fpGo'); await W(1500); s = await st(p);
    ok(s.t === MSG.Timeout && /err/.test(s.k) && s.img && (await p.evaluate(() => fingerprintState.cur)) === first, 'timeout: the helper\'s message; the fingerprint taken before stays', s);
    fp.set({ fail: null, png: G2.png, w: G2.w, h: G2.h }); await p.click('#fpGo'); await W(1500); s = await st(p);
    ok(s.img && s.nw === 256 && s.nh === 360 && (await p.evaluate(() => fingerprintState.cur)) !== first, '«دوباره»: the new fingerprint replaces the old one', s);
    await p.selectOption('#fpFinger', 'اشاره راست');
    await fsSign(p); const SENT = await p.evaluate(() => fingerprintState.cur); await p.click('#sgnOk'); await W(5000);
    let row = h.sql(`select status, sign, fprint, fprintF from plans where id='${id1}'`)[0];
    ok(row && row.status === 'confirmed' && row.fprint === SENT && row.fprintF === 'اشاره راست' && !!row.sign, 'saved with the plan: plans.fprint (the captured image) and plans.fprintF (finger)', row && { st: row.status, fp: (row.fprint || '').length, f: row.fprintF });
    const di = await decode(p, row && row.fprint); ok(di && di.w === 256 && di.h === 360 && /image\/(png|jpeg)/.test(di.type), 'stored fingerprint is readable at its size', di);
    // re-finalize without a new fingerprint keeps it
    await sheet(p, id1); await W(800); s = await st(p);
    ok(s.img && s.src === row.fprint && /قبلی/.test(s.t) && s.btn === 'دوباره' && (await p.evaluate(() => $('fpFinger').value)) === 'اشاره راست', 'reopened: the saved fingerprint is shown, its finger selected', s);
    await p.screenshot({ path: path.join(SHOT, 'fp-saved-1400.png') });
    await p.click('#sgnSkip'); await W(4000); const row2 = h.sql(`select fprint, fprintF from plans where id='${id1}'`)[0];
    ok(row2 && row2.fprint === row.fprint && row2.fprintF === 'اشاره راست', '«ادامه با امضای قبلی» without a new fingerprint keeps the saved one', row2 && (row2.fprint || '').length);
    // (7a) a capture still running when the sheet is closed («انصراف»), hidden (Esc / another way) or opened again: cancelled at the helper
    fp.set({ fail: null, png: null, w: null, h: null, device: true, delay: 6000 });
    for (const how of ['close', 'hide', 'reopen']) {
      await sheet(p, id2); await W(600); const k0 = fp.cancels, x0 = fp.cancelled, c0 = fp.captures; await p.click('#fpGo'); await W(700);
      ok(fp.captures === c0 + 1, '(7a) ' + how + ': a capture is running', fp.captures - c0); const t0 = Date.now();
      if (how === 'close') await p.click('#sgnClose'); else if (how === 'hide') await p.evaluate(() => { $('sgnSheet').hidden = true }); else await p.evaluate(() => { planForm._next = 'book'; openSign($('confirmBtn')) });
      for (let i = 0; i < 30 && fp.cancelled === x0; i++) await W(100);
      ok(fp.cancels === k0 + 1 && fp.cancelled === x0 + 1 && Date.now() - t0 < 2500, '(7a) ' + how + ' during a capture: POST /cancel ends it at the helper at once', { cancels: fp.cancels - k0, cancelled: fp.cancelled - x0, ms: Date.now() - t0 });
      s = await st(p); if (how === 'reopen') ok(!s.dis && !s.spin && !s.img, '(7a) reopened: the box is ready again (no spinner, button enabled)', s);
      await p.evaluate(() => { if (!$('sgnSheet').hidden) $('sgnClose').click() }); await W(300) }
    fp.set({ delay: 300 }); { const k0 = fp.cancels; await sheet(p, id2); await W(600); await p.click('#sgnClose'); await W(500); ok(fp.cancels === k0, '(7a) closing the sheet with no capture running sends no /cancel', fp.cancels - k0) }
    // (2) the plan opened from the queue (openQueuePatient + meta(): neither sign nor fprint in the record) and finalized again: the patient PDF carries the
    // saved signature and fingerprint; they are not sent back with the confirm; the server keeps them
    { const Q = await p.evaluate(async id => { const j = await api('get', { id }); queueItems.push({ id, queue: 'consulting', status: 'confirmed', jalali: j.jalali || '', name: (j.data && j.data.h && j.data.h.name) || 'بیمار آزمایشی', data: j.data });
        await openQueuePatient({ disabled: false, dataset: { qopen: id }, classList: { add() { }, remove() { } } }); await new Promise(r => setTimeout(r, 1500));
        return { id: planForm.id, sign: !!planForm.sign, fp: !!planForm.fprint, status: planForm.status } }, id1);
      ok(Q.id === id1 && !Q.sign && !Q.fp && Q.status === 'confirmed', '(2) opened from the queue: the record carries no signature and no fingerprint (the reviewed path)', Q);
      await p.evaluate(() => { window.__pdf = []; window.__enq = null; const b = buildPDF; window.__b = b; buildPDF = async (r, m) => { window.__pdf.push({ sign: r.sign || '', fp: r.fprint || '', f: r.fprintF || '' }); return b(r, m) }; const e = enqueueSendJob; window.__e = e; enqueueSendJob = x => { if (x && x.kind === 'confirm') window.__enq = JSON.parse(JSON.stringify(x.payload)); return e(x) } });
      await p.evaluate(() => { planForm._next = 'book'; openSign($('confirmBtn')) }); await W(800); await p.click('#sgnSkip'); await W(5000);
      const P2 = await p.evaluate(() => ({ pdf: window.__pdf, enq: window.__enq && { sign: window.__enq.sign, fprint: window.__enq.fprint, fprintF: window.__enq.fprintF }, after: { sign: planForm && 'sign' in planForm, fp: planForm && 'fprint' in planForm } }));
      await p.evaluate(() => { buildPDF = window.__b; enqueueSendJob = window.__e });
      ok(P2.pdf.length === 1 && P2.pdf[0].sign === row.sign && P2.pdf[0].fp === row.fprint && P2.pdf[0].f === 'اشاره راست', '(2) queue path: the patient PDF is built with the saved signature and fingerprint (and its finger)', P2.pdf.map(x => ({ s: x.sign.length, fp: x.fp.length, f: x.f })));
      ok(P2.enq && P2.enq.sign === '' && P2.enq.fprint === '' && P2.enq.fprintF === '', '(2) queue path: they are not sent back with the confirm (unchanged)', P2.enq);
      const row3 = h.sql(`select status, sign, fprint, fprintF from plans where id='${id1}'`)[0];
      ok(row3 && row3.status === 'confirmed' && row3.sign === row.sign && row3.fprint === row.fprint && row3.fprintF === 'اشاره راست', '(2) queue path: the server still keeps them', row3 && { s: (row3.sign || '').length, fp: (row3.fprint || '').length }) }
    // a patient without a fingerprint: finalizing works exactly as before
    const cap0 = fp.captures; await sheet(p, id2); await fsSign(p); await p.click('#sgnOk'); await W(5000);
    const r2 = h.sql(`select status, sign, fprint, fprintF from plans where id='${id2}'`)[0]; ok(r2 && r2.status === 'confirmed' && !!r2.sign && !r2.fprint && !r2.fprintF && fp.captures === cap0, 'without a fingerprint: finalized with the signature only', r2 && { st: r2.status, fp: r2.fprint });
    // ---------- 2) server: roles, backup / import
    let j = await h.call('consultant', 'get', { id: id1 }); ok(j.ok && j.fprint === row.fprint && j.fprintF === 'اشاره راست', 'get (consultant): fingerprint and finger returned with the signature', { fp: (j.fprint || '').length, f: j.fprintF });
    for (const role of ['staff', 'manager', 'doctor', 'accountant']) { j = await h.call(role, 'get', { id: id1 }); if (j.ok) ok(!!j.fprint === !!j.sign && (j.fprint ? j.fprint === row.fprint : true), `get (${role}): the fingerprint is shown exactly where the signature is`, { sign: !!j.sign, fp: !!j.fprint }) }
    j = await h.call('surgery', 'get', { id: id1 }); ok(j.ok && j.fprint === '' && j.fprintF === '' && j.sign === '', 'get (surgery): fingerprint hidden like the signature', { ok: j.ok, fp: j.fprint, sign: j.sign });
    // pdf2 (owner 2026-12-08): the full PDF has the consent page with the signature and fingerprint, so pdfFull gives them like get (not to surgery)
    j = await h.call('surgery', 'pdfFull', { id: id1 }); ok(j.ok && j.fprint === '' && j.sign === '', 'pdfFull (surgery): fingerprint hidden like the signature', { ok: j.ok, fp: j.fprint, e: j.error });
    for (const role of ['doctor', 'consultant']) { const g = await h.call(role, 'get', { id: id1 }); j = await h.call(role, 'pdfFull', { id: id1 }); ok(j.ok && j.fprint && j.fprint === g.fprint && j.sign === g.sign && j.fprintF === g.fprintF, `pdfFull (${role}): signature and fingerprint as get gives them (pdf2)`, { ok: j.ok, fp: (j.fprint || '').length, e: j.error }) }
    j = await post({ action: 'backup', key: BK }); const plans = j.items || (j.tables && j.tables.plans) || j.plans || []; const bp = plans.find(x => x.id === id1);
    ok(bp && bp.fprint === row.fprint && bp.fprintF === 'اشاره راست', 'backup carries plans.fprint / fprintF', bp ? { fp: (bp.fprint || '').length, f: bp.fprintF } : Object.keys(j));
    const r = await post({ action: 'import', key: IK, wipe: ['plans'], items: plans }); const back = h.sql(`select fprint, fprintF, sign from plans where id='${id1}'`)[0];
    ok(r.ok && back && back.fprint === row.fprint && back.fprintF === 'اشاره راست' && back.sign === row.sign, 'import (nightly copy / restore) brings the fingerprint back', { r: J(r, 120), fp: back && (back.fprint || '').length });
    // ---------- 3) PDF
    const P = await p.evaluate(async ([id1, id2, OLD_SB, OLD_CS]) => {
      const calls = []; const di = CanvasRenderingContext2D.prototype.drawImage, ft = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.drawImage = function (im, ...a) { calls.push({ cv: this.canvas, src: im && im.src || '', a: a.slice(0, 4), iw: im && im.width, ih: im && im.height }); return di.call(this, im, ...a) };
      CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { calls.push({ cv: this.canvas, text: String(t), x, y }); return ft.apply(this, arguments) };
      const pages = new Set(); const _c = document.createElement; const out = {};
      try { const r1 = await fetchRecord(id1), r0 = Object.assign({}, r1); delete r0.fprint; delete r0.fprintF; const meta = { jalali: '۱۴۰۵/۰۹/۱۱' };
        calls.length = 0; const b1 = await buildPDF(r1, meta); const C1 = calls.slice();
        const fpD = C1.filter(x => x.src === r1.fprint && x.a.length === 4), sgD = C1.filter(x => x.src === r1.sign && x.a.length === 4);
        const cvs = [...new Set(C1.filter(x => x.cv && x.cv.width === PDF_PAGE_WIDTH).map(x => x.cv))];
        out.fp = fpD.map(x => ({ pg: cvs.indexOf(x.cv), r: x.a, iw: x.iw, ih: x.ih })); out.sg = sgD.map(x => ({ pg: cvs.indexOf(x.cv), r: x.a }));
        out.lbl = C1.filter(x => x.text && /^اثر انگشت/.test(x.text)).map(x => ({ pg: cvs.indexOf(x.cv), t: x.text, x: x.x, y: x.y }));
        out.finger = C1.filter(x => x.text === 'اشاره راست').map(x => cvs.indexOf(x.cv));
        out.C = { R: PDF_COLUMNS.R, L: PDF_COLUMNS.L, PW: PDF_PAGE_WIDTH, PH: PDF_PAGE_HEIGHT };
        calls.length = 0; const b0 = await buildPDF(r0, meta);
        // the region of the first fingerprint: dark in the PDF with it, white in the PDF without it
        const reg = async (u, R) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = PDF_PAGE_WIDTH; c.height = PDF_PAGE_HEIGHT; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(Math.round(R[0]) + 2, Math.round(R[1]) + 2, Math.round(R[2]) - 4, Math.round(R[3]) - 4).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) { s += d[i]; n++ } return s / n };
        const crop = async (u, y, hh) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = PDF_PAGE_WIDTH - 2 * PDF_PAGE_MARGIN + 20; c.height = hh; c.getContext('2d').drawImage(im, PDF_PAGE_MARGIN - 10, y, c.width, hh, 0, 0, c.width, hh); return c.toDataURL('image/png') };
        if (fpD[0]) { const g = out.fp[0]; out.dark = await reg(b1.previews[g.pg], g.r); out.white = b0.previews[g.pg] ? await reg(b0.previews[g.pg], g.r) : null;
          out.crops = { with: await crop(b1.previews[g.pg], g.r[1] - 70, 260), without: b0.previews[g.pg] ? await crop(b0.previews[g.pg], g.r[1] - 70, 260) : '' };
          const g2 = out.fp[1]; if (g2) out.crops.consent = await crop(b1.previews[g2.pg], g2.r[1] - 110, 240) }
        // pixel-identical without a fingerprint: the same PDF with the drawing code before sig1 (signBlock, consentSign body)
        const sb = signBlock, cs0 = buildConsentSignatureBlock; let same = null, same2 = null;
        try { signBlock = (0, eval)(OLD_SB); buildConsentSignatureBlock = (0, eval)(OLD_CS); const o0 = await buildPDF(r0, meta); const r2 = await fetchRecord(id2); await buildPDF(r2, meta); /* warm-up: images and fonts of this record loaded once */ const o2 = await buildPDF(r2, meta); signBlock = sb; buildConsentSignatureBlock = cs0; const n2 = await buildPDF(r2, meta);
          same = o0.previews.length === b0.previews.length && o0.previews.every((u, i) => u === b0.previews[i]); same2 = o2.previews.length === n2.previews.length && o2.previews.every((u, i) => u === n2.previews[i]); out.pages = [b0.previews.length, b1.previews.length, n2.previews.length] } finally { signBlock = sb; buildConsentSignatureBlock = cs0 }
        out.same = same; out.same2 = same2;
        // block level: the new blocks without a fingerprint draw the very same pixels as the old ones
        const img = await loadImg(r1.sign); const px = async f => { const c = document.createElement('canvas'); c.width = PDF_PAGE_WIDTH; c.height = 260; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, PDF_PAGE_WIDTH, 260); f(x); return c.toDataURL('image/png') };
        out.blk = [await px(x => signBlock(img).draw(x, 0)) === await px(x => (0, eval)(OLD_SB)(img).draw(x, 0)), await px(x => buildConsentSignatureBlock(r0, img, meta).draw(x, 0)) === await px(x => (0, eval)(OLD_CS)(r0, img, meta).draw(x, 0)), signBlock(img).h === 150, buildConsentSignatureBlock(r0, img, meta).h === 200];
      } finally { CanvasRenderingContext2D.prototype.drawImage = di; CanvasRenderingContext2D.prototype.fillText = ft }
      return out }, [id1, id2, OLD_SB, OLD_CS]);
    const inter = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
    ok(P.fp.length === 2 && P.sg.length === 2, 'PDF: the fingerprint is drawn twice (signature block and consent page), like the signature', { fp: P.fp.length, sg: P.sg.length });
    P.fp.forEach((f, i) => { const g = P.sg[i] || { pg: -1, r: [0, 0, 0, 0] };
      ok(f.pg === g.pg && f.pg >= 0, `PDF ${i ? 'consent page' : 'signature block'}: fingerprint and signature on the same page`, [f.pg, g.pg]);
      ok(Math.abs(f.r[2] / f.r[3] - f.iw / f.ih) < 0.01, `PDF ${i ? 'consent page' : 'signature block'}: aspect ratio kept`, f);
      ok(!inter(f.r, g.r) && Math.abs((f.r[1] + f.r[3] / 2) - (g.r[1] + g.r[3] / 2)) < 60 && f.r[0] + f.r[2] < g.r[0], `PDF ${i ? 'consent page' : 'signature block'}: next to the signature (same row, to its left), not over it`, { f: f.r, g: g.r });
      ok(f.r[0] >= P.C.L && f.r[0] + f.r[2] <= P.C.R && f.r[3] >= 80, `PDF ${i ? 'consent page' : 'signature block'}: inside the page margins, big enough to read (${Math.round(f.r[2])}x${Math.round(f.r[3])})`, f.r);
      const l = P.lbl.find(x => x.pg === f.pg && x.y < f.r[1] && x.y > f.r[1] - 40); ok(!!l, `PDF ${i ? 'consent page' : 'signature block'}: labelled «اثر انگشت» above it`, P.lbl) });
    ok(P.finger.length >= 1, 'PDF: the finger is printed', P.finger);
    ok(P.dark < 200 && P.white > 240 && P.white - P.dark > 40, 'PDF page image: the fingerprint area is dark with it and white without it', { dark: P.dark, white: P.white });
    ok(P.same === true && P.same2 === true, 'PDF without a fingerprint: every page pixel-identical to the drawing code before sig1', { same: P.same, same2: P.same2, pages: P.pages });
    ok(P.blk.every(Boolean), 'signature block and consent block without a fingerprint: same pixels and heights as before', P.blk);
    for (const [k, u] of Object.entries(P.crops || {})) if (u) fs.writeFileSync(path.join(SHOT, 'pdf-' + k + '.png'), Buffer.from(u.split(',')[1], 'base64'));
    await c.close() }
  // ---------- 3b) a helper in test mode (-Mock) and the clinic site (review rev-sig1-helper): the page is served from a non-local https origin
  // (https://clinic.test, every request answered by the test server through the browser; nothing leaves this PC). A synthetic print never reaches a
  // real patient: (a) the helper itself refuses the site (device false + «حالت آزمایشی»), (b) an older helper that still answers model "mock" is refused
  // by the page, (c) a real scanner (model FS80H) on the same site captures as before.
  { const SITE = 'https://clinic.test'; const fpS = await startFpFake({ port: 0, delay: 100, origins: [...DEFAULT_ORIGINS, SITE] });
    const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
    try { await c.grantPermissions(['local-network-access'], { origin: SITE }) } catch (e) { /* a Chrome without Local Network Access asks nothing */ } /* the clerk's «Allow» of README-fa.md */
    await c.route(SITE + '/**', async r => { const u = new URL(r.request().url()); const resp = await r.fetch({ url: h.url.slice(0, -1) + u.pathname + u.search }); await r.fulfill({ response: resp }) });
    await c.addInitScript(u => { try { localStorage.setItem('fpUrl', u) } catch (e) {} }, fpS.url);
    const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
    await p.goto(SITE + '/'); await p.click('[data-lrole="consultant"]'); await p.fill('#lg_pw', A.PW.consultant); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    ok(await p.evaluate(() => location.origin) === SITE, 'the page runs on a non-local https origin (' + SITE + ')');
    const rq = fpS.requests; await sheet(p, id2); await W(1200); let s = await st(p);
    ok(fpS.requests === rq && /اجازه/.test(s.t), '(1) the clinic site on a device that never used the scanner: no request on open', { s, n: fpS.requests - rq });
    await p.click('#fpGo'); await W(1200); s = await st(p);
    ok(s.t === MSG.MockLocal && /err/.test(s.k) && !s.img && !s.cur && fpS.captures === 0, '(a) helper in -Mock mode, clinic site: «برنامه‌ی اسکنر در حالت آزمایشی (Mock) باز است…», not «اسکنر آماده است»; nothing captured', { s, n: fpS.captures });
    fpS.set({ mock: false, model: 'mock' }); await p.click('#fpGo'); await W(1500); s = await st(p);
    ok(s.t === MSG.MockLocal && !s.img && !s.cur && fpS.captures === 0, '(b) an older helper answering model "mock" to the clinic site: the page refuses it, nothing captured', { s, n: fpS.captures });
    await p.click('#sgnSkip'); await W(4000); const rowM = h.sql(`select status, fprint from plans where id='${id2}'`)[0];
    ok(rowM && rowM.status === 'confirmed' && !rowM.fprint, '(b) finalized: no fingerprint saved with the plan', rowM && { status: rowM.status, fp: (rowM.fprint || '').length });
    fpS.set({ mock: false, model: 'FS80H' }); await sheet(p, id2); await W(1200); s = await st(p); ok(s.t === 'اسکنر آماده است.' && /ok/.test(s.k), '(c) a real scanner on the clinic site: «اسکنر آماده است.»', s);
    await p.click('#fpGo'); await W(1500); s = await st(p); ok(s.img && s.t === 'اثر انگشت گرفته شد.' && fpS.captures === 1, '(c) a real scanner on the clinic site: captured as before', { s, n: fpS.captures });
    await p.click('#sgnClose'); await W(300); await c.close(); await fpS.close() }
  // the same page on http://127.0.0.1 (a test page on this PC) still uses -Mock
  { const { c, p } = await login(1400, 900, { fpUsed: true }); fp.set({ fail: null, png: null, w: null, h: null, delay: 100, device: true }); await sheet(p, id2); await W(1000); let s = await st(p);
    ok(s.t === 'اسکنر آماده است.', 'a local test page (http://127.0.0.1) with -Mock: «اسکنر آماده است.»', s); await p.click('#sgnClose'); await W(200); await c.close() }
  // ---------- 1b) review rev-sigp2-1: the first press waits for Chrome's «اجازه» prompt (fp-fake holds the first /status 4 s), never a false «باز نیست»
  for (const dark of [false, true]) for (const [vw, vh] of [[1400, 900], [375, 812], [1920, 1080]]) {
    const tag = (dark ? 'dark-' : 'light-') + vw + 'x' + vh; const { c, p } = await login(vw, vh, { dark });
    fp.set({ fail: null, png: null, w: null, h: null, delay: 100, device: true, statusDelay: 4000, statusDelayCount: fp.statusDelayed + 1 });
    const rq = fp.requests, cap = fp.captures; await sheet(p, id3); await W(600); let s = await st(p);
    ok(fp.requests === rq && /اجازه/.test(s.t), tag + ' (1b) first time on this device: no request on open', { s, n: fp.requests - rq });
    await p.click('#fpGo'); const T0 = Date.now(), at = async ms => { const d = T0 + ms - Date.now(); if (d > 0) await W(d); return st(p) };
    s = await at(900); ok(s.t === 'در حال بررسی اسکنر…' && s.spin && s.dis, tag + ' (1b) pressed: «در حال بررسی اسکنر…» with the spinner, button disabled', s);
    s = await at(2500); await p.evaluate(() => $('fpBox').scrollIntoView({ block: 'center' })); await W(100);
    const f = await p.evaluate(() => { const st = $('fpStat'), b = $('fpBox').getBoundingClientRect(), r = st.getBoundingClientRect(), I = document.querySelector('#sgnSheet .in');
      return { fit: st.scrollWidth <= st.clientWidth + 1 && r.left >= b.left - .5 && r.right <= b.right + .5 && r.bottom <= b.bottom + .5, sw: [document.documentElement.scrollWidth, innerWidth, I.scrollWidth, I.clientWidth] } });
    ok(/اجازه/.test(s.t) && /Allow/.test(s.t) && !/باز نیست/.test(s.t) && s.spin && s.dis && fp.statusDelayed > 0, tag + ' (1b) still waiting at 2.5 s: a line about the Chrome «اجازه» prompt, not «برنامه‌ی اسکنر … باز نیست»', s);
    ok(f.fit && f.sw[0] <= f.sw[1] && f.sw[2] <= f.sw[3], tag + ' (1b) the waiting line fits its box, no horizontal scroll', f);
    await p.screenshot({ path: path.join(SHOT, 'sheet-lna-wait-' + tag + '.png') });
    s = await at(3600); ok(!/باز نیست|start-fp-helper/.test(s.t) && s.spin, tag + ' (1b) at 3.6 s (old timeout passed): still waiting, no «باز نیست»', s);
    s = await at(6500); ok(s.img && s.t === 'اثر انگشت گرفته شد.' && fp.captures === cap + 1 && !s.dis, tag + ' (1b) once allowed: the helper answers and the print is captured', { s, n: fp.captures - cap });
    ok(await p.evaluate(() => localStorage.getItem('fpUsed')) === '1', tag + ' (1b) this device is remembered (fpUsed)');
    fp.set({ statusDelay: 0 }); await p.click('#sgnClose'); await W(200); await c.close() }
  // ---------- 4) screenshots of the sheet with a fingerprint: 1400x900, 375x812, 1920x1080; light and dark
  fp.set({ fail: null, png: null, w: null, h: null, delay: 100, device: true });
  for (const dark of [false, true]) for (const [vw, vh] of [[1400, 900], [375, 812], [1920, 1080]]) {
    const tag = (dark ? 'dark-' : 'light-') + vw + 'x' + vh; const { c, p } = await login(vw, vh, { dark });
    await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id3); await W(1000); await p.evaluate(() => { planForm._next = 'book'; openSign($('confirmBtn')) }); await W(900);
    await p.click('#fpGo'); await W(1200); await p.evaluate(() => $('fpBox').scrollIntoView({ block: 'center' })); await W(200);
    const s = await p.evaluate(() => { const b = $('fpBox').getBoundingClientRect(), i = $('fpImg').getBoundingClientRect(), w = $('fpPrev').getBoundingClientRect(), st = $('fpStat'), g = $('fpGo').getBoundingClientRect(), f = $('fpFinger').getBoundingClientRect(), I = document.querySelector('#sgnSheet .in');
      const inB = r => r.left >= b.left - .5 && r.right <= b.right + .5 && r.top >= b.top - .5 && r.bottom <= b.bottom + .5;
      return { img: i.width > 20 && Math.abs(i.width / i.height - 320 / 480) < 0.03 && i.left >= w.left - .5 && i.right <= w.right + .5 && i.top >= w.top - .5 && i.bottom <= w.bottom + .5, ctl: inB(g) && inB(f) && inB(w) && inB(st.getBoundingClientRect()), txt: st.scrollWidth <= st.clientWidth + 1 && st.scrollHeight <= st.clientHeight + 1, sw: [document.documentElement.scrollWidth, innerWidth, I.scrollWidth, I.clientWidth], t: st.textContent, cons: document.querySelector('#sgnSheet .consent').getBoundingClientRect().height } });
    ok(s.img && s.ctl && s.txt && s.sw[0] <= s.sw[1] && s.sw[2] <= s.sw[3] && s.t === 'اثر انگشت گرفته شد.' && s.cons >= 80, tag + ': fingerprint box: thumbnail with its aspect, status and buttons inside the box, consent text not squashed, no horizontal scroll', s);
    await p.screenshot({ path: path.join(SHOT, 'sheet-fp-' + tag + '.png') });
    await p.evaluate(u => localStorage.setItem('fpUrl', u), DEAD); await p.click('#fpGo'); await W(3500); await p.evaluate(() => $('fpBox').scrollIntoView({ block: 'center' }));
    const s2 = await p.evaluate(() => { const st = $('fpStat'), b = $('fpBox').getBoundingClientRect(), r = st.getBoundingClientRect(); return { t: st.textContent, fit: st.scrollWidth <= st.clientWidth + 1 && r.bottom <= b.bottom + .5, nw: [...st.querySelectorAll('.sg1nw')].every(x => x.getClientRects().length === 1) } });
    ok(/start-fp-helper/.test(s2.t) && s2.fit && s2.nw, tag + ': the «helper absent» note fits its box; the file name is never split', s2);
    await p.screenshot({ path: path.join(SHOT, 'sheet-nohelper-' + tag + '.png') }); await c.close() }
  // ---------- 5) polarity (owner 2026-12-08): the real scanner gives white ridges on a black box. A new capture is saved black on white;
  // a print already saved white on black is shown and printed black on white without rewriting it; a light image is left as it is.
  { const S = synth(), DG = new Uint8Array(S.g.length); for (let i = 0; i < DG.length; i++) DG[i] = 255 - S.g[i];
    const DARK = 'data:image/png;base64,' + pngGray(DG, S.w, S.h).toString('base64');
    const lum = (p, u) => p.evaluate(async u => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, w = c.width, hh = c.height;
      let bs = 0, bn = 0, dk = 0; for (let y = 0; y < hh; y++) for (let k = 0; k < w; k++) { const i = (y * w + k) * 4, v = d[i]; if (y < 8 || y >= hh - 8 || k < 8 || k >= w - 8) { bs += v; bn++ } if (v < 100) dk++ } return { border: Math.round(bs / bn), darkPx: dk, w, h: hh } }, u);
    const { c, p } = await login(1400, 900); fp.set({ fail: null, png: DARK, w: S.w, h: S.h, delay: 100, device: true });
    await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id3); await W(1000); await p.evaluate(() => { planForm._next = 'book'; openSign($('confirmBtn')) }); await W(900);
    await p.click('#fpGo'); await W(1500); let s = await st(p); const cur = await p.evaluate(() => fingerprintState.cur); let L = await lum(p, cur), L0 = await lum(p, DARK);
    ok(L0.border < 30, '(5) the test image is white ridges on a black box like the scanner', L0);
    ok(s.img && s.t === 'اثر انگشت گرفته شد.' && L.border > 225 && L.darkPx > 5000 && L.w === 320 && L.h === 480, '(5a) new capture from a black box: saved black ridges on white (same size)', { s: s.t, L });
    ok(s.src === cur, '(5a) the thumbnail shows exactly what is saved', s.src.length);
    await p.evaluate(() => { $('fpBox').scrollIntoView({ block: 'center' }) }); await W(200); await p.screenshot({ path: path.join(SHOT, 'fp-black-1400.png') });
    fp.set({ png: G2.png, w: G2.w, h: G2.h }); await p.click('#fpGo'); await W(1500); const cur2 = await p.evaluate(() => fingerprintState.cur), L2 = await lum(p, cur2);
    ok(L2.border > 225 && L2.w === 256, '(5b) a light image stays light (not inverted)', L2);
    await p.click('#sgnClose'); await W(300);
    // an old print saved white on black (before this fix): data untouched, shown and printed black on white
    const before = h.sql(`select fprint from plans where id='${id1}'`)[0].fprint; h.sql(`update plans set fprint='${DARK}' where id='${id1}'`);
    await sheet(p, id1); await W(1000); s = await st(p); L = await lum(p, s.src);
    ok(s.img && s.src !== DARK && L.border > 225 && L.darkPx > 5000, '(5c) old print saved on black: the sheet shows it black on white', L);
    await p.evaluate(() => { $('fpBox').scrollIntoView({ block: 'center' }) }); await W(200); await p.screenshot({ path: path.join(SHOT, 'fp-old-black-shown-1400.png') });
    await p.click('#sgnClose'); await W(300);
    const Q = await p.evaluate(async id => { const calls = []; const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (im, ...a) { if (this.canvas && this.canvas.width === PDF_PAGE_WIDTH) calls.push(im && im.src || ''); return di.call(this, im, ...a) }; /* page canvases only (normalizeFingerprintImage draws the raw image on its own small canvas) */
      try { const r = await fetchRecord(id), u = await normalizeFingerprintImage(r.fprint); calls.length = 0; await buildPDF(r, { jalali: '۱۴۰۵/۰۹/۱۷' }); const a = calls.filter(x => x === u).length, raw = calls.filter(x => x === r.fprint).length;
        calls.length = 0; const B = await buildConsentPdfBlocks({ jalali: '۱۴۰۵/۰۹/۱۷', sign: r.sign, fprint: r.fprint, fprintF: '' }, r); const cv = document.createElement('canvas'); cv.width = PDF_PAGE_WIDTH; cv.height = 2400; const x = cv.getContext('2d'); let t = 0; for (const b of B) { try { b.draw(x, t) } catch (e) {} t += b.h || 0 }
        return { a, raw, b: calls.filter(x => x === u).length, braw: calls.filter(x => x === r.fprint).length, u } } finally { CanvasRenderingContext2D.prototype.drawImage = di } }, id1);
    L = await lum(p, Q.u); ok(Q.a === 2 && Q.raw === 0 && L.border > 225, '(5d) plan PDF: the old print is drawn black on white (both places), the black box never', { a: Q.a, raw: Q.raw, L });
    ok(Q.b === 1 && Q.braw === 0, '(5d) full patient-file PDF (consent page): black on white too', { b: Q.b, braw: Q.braw });
    const after = h.sql(`select fprint from plans where id='${id1}'`)[0].fprint; ok(after === DARK, '(5e) the stored print itself is not rewritten by showing or printing it', after === DARK);
    // (5f) reopening the sheet with another saved print: the previous thumbnail is cleared at once (never another patient's print on screen)
    const F5 = await p.evaluate(u => { $('fpImg').src = u; $('fpImg').hidden = false; showFingerprintPreview('data:image/png;base64,' + u.split(',')[1]); return { src: $('fpImg').getAttribute('src'), hid: $('fpImg').hidden } }, cur);
    ok(F5.src === null && F5.hid === true, '(5f) a saved print being prepared: the old thumbnail is removed synchronously', F5); await W(500);
    ok(await p.evaluate(() => !$('fpImg').hidden && !!$('fpImg').getAttribute('src')), '(5f) then the saved print appears');
    // (5g) a finger covering the whole frame (border neither clearly dark nor light): a capture follows this device's last clear capture;
    // a saved print in that case is shown as it is
    const FG = new Uint8Array(S.w * S.h); for (let y = 0; y < S.h; y++) for (let x = 0; x < S.w; x++) FG[y * S.w + x] = Math.round(128 + 120 * Math.sin(Math.hypot(x - 160, y - 240) / 2.5));
    const FULL = 'data:image/png;base64,' + pngGray(FG, S.w, S.h).toString('base64'); const LF = await lum(p, FULL);
    ok(LF.border >= 100 && LF.border <= 156, '(5g) test image: border is ambiguous', LF);
    const G = await p.evaluate(async u => { const r = {}; localStorage.setItem('fpPol', 'dark'); r.capDark = (await prepareFingerprintImage(u)).url; localStorage.setItem('fpPol', 'light'); r.capLight = (await prepareFingerprintImage(u)).url; r.saved = await normalizeFingerprintImage(u); localStorage.setItem('fpPol', 'dark'); return r }, FULL);
    const px = (p, u) => p.evaluate(async u => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return Array.from(x.getImageData(160, 240, 1, 1).data.slice(0, 1))[0] }, u);
    const v0 = await px(p, FULL), vD = await px(p, G.capDark), vL = await px(p, G.capLight);
    ok(Math.abs(vD - (255 - v0)) < 12 && Math.abs(vL - v0) < 12 && G.saved === FULL, '(5g) unsure frame: inverted when this device gives black boxes, untouched when it gives light ones; a saved one shown as it is', { v0, vD, vL, savedSame: G.saved === FULL });
    h.sql(`update plans set fprint='${before}' where id='${id1}'`); await c.close() }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await br.close(); await fp.close(); h.stop(); console.log('shots: ' + SHOT); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
