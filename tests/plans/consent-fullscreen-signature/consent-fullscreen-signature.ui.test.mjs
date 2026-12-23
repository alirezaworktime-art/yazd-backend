// consent-fullscreen-signature.ui.test.mjs (page), work item sig1 — full-screen signing of the consent sheet (#sgnSheet): «امضا در صفحه‌ی کامل» (or a tap on the small pad)
// opens #sgnFS over the whole screen (canvas #sgnFull at device-pixel resolution, baseline with the signer's name: patient, or the guardian of ex1),
// mouse / finger / pen (pressure) draw, the palm is ignored while a pen is used, «پاک کردن» / «انصراف» / Esc / «تأیید امضا»; on confirm the ink
// is shown in the small pad and the saved signature (F.sign → plans.sign) is a PNG cropped to the ink at a higher resolution than before (old:
// always 600 x 200); every old behaviour of the sheet stays (sgnOk needs a signature, «ثبت نهایی بدون امضا», «ادامه با امضای قبلی», guardian, clear, close).
// Screenshots of the sheet and the full-screen view: 1400x900, 375x812 and 1920x1080 (pen display), light and dark; no horizontal scroll, no page errors.
// Review rev-sig1-screen: on open the sheet does not scroll; «امضا در صفحه‌ی کامل» is on the pad (big in the middle, a round icon in the top corner
// once signed, never over the ink) and the «اثر انگشت» box is visible above the sticky button bar (beside the pad on wide screens); the bar reaches
// the bottom edge of the sheet (nothing shows under it, also when a short window makes the sheet scroll); a signature drawn on the small pad is the
// ink cropped at the pad's own 900x300 resolution, not shrunk to 600x200.
// Review fixes (sig1): «امضا در صفحه‌ی کامل» sits in its own row above the pad, never over the drawing area (no ink under a control, no stroke
// swallowed, signed or not); the signer line of the full-screen view shows the whole name and relation of a guardian (wrapped, no ellipsis) at
// 375 px and wider; every control of the sheet scrolled into view (focus / scrollIntoView) stops above the sticky button bar, guardian on and
// off, at every size; a consent text longer than its box fades out at the bottom edge (no half line looks cut) and the fade goes once scrolled to the end.
// Review rev-sigp1: a message of the sheet (no signature, no guardian name) is scrolled into view whole above the sticky button bar, also when it
// makes the sheet scroll or the sheet already scrolls (375x812, 360x640, 390x844, 1280x720, 1400x900, 1920x1080; guardian on and off; top / end).
// Run: WORKER=<bundle> node consent-fullscreen-signature.ui.test.mjs   (node scripts/run-test.mjs tests/plans/consent-fullscreen-signature/consent-fullscreen-signature.ui.test.mjs)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || join(tmpdir(), 'sig1s-shots'); try { mkdirSync(SHOT, { recursive: true }) } catch (e) {}
const h = await A.start();
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const PE = [];
const login = async (vw, vh, o = {}) => { const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: o.dark ? 'dark' : 'light', deviceScaleFactor: o.dpr || 1, hasTouch: !!o.touch }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="consultant"]'); await p.fill('#lg_pw', A.PW.consultant); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  if (o.dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' });
  await p.evaluate(() => { const _s = HTMLCanvasElement.prototype.setPointerCapture; HTMLCanvasElement.prototype.setPointerCapture = function (i) { try { return _s.call(this, i) } catch (e) { } };
    window.ev = (cv, type, pid, pt, fx, fy, pr) => { const r = cv.getBoundingClientRect(); const e = new PointerEvent(type, { pointerId: pid, pointerType: pt, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy, pressure: pr != null ? pr : (pt === 'pen' ? .5 : 0), bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }); cv.dispatchEvent(e); return e };
    window.line = (cv, pid, pt, y, x0, x1, n = 12, pr) => { for (let i = 1; i <= n; i++) ev(cv, 'pointermove', pid, pt, x0 + (x1 - x0) * i / n, y, pr) };
    window.ink = (cv, fx, fy, r = 6) => { const x = Math.round(cv.width * fx), y = Math.round(cv.height * fy), d = cv.getContext('2d').getImageData(Math.max(0, x - r), Math.max(0, y - r), 2 * r + 1, 2 * r + 1).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 80 && d[i] < 140 && d[i + 1] < 140) return true; return false };
    window.inkN = cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 80) n++; return n } });
  return { c, p } };
// open the consent sheet for one patient (the way the consultant gets there: form → «ثبت نهایی» → «نوبت جراحی بعداً»)
const sheet = async (p, id) => { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(1200); await p.click('#confirmBtn'); await W(500); await p.evaluate(() => document.querySelector('[data-out="book"]').click()); await W(900) };
// draw with the real mouse on the full-screen canvas (fractions of the canvas box)
const mdraw = async (p, pts) => { const r = await p.evaluate(() => { const b = $('sgnFull').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } });
  await p.mouse.move(r.x + r.w * pts[0][0], r.y + r.h * pts[0][1]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(r.x + r.w * q[0], r.y + r.h * q[1], { steps: 4 }); await p.mouse.up() };
const zig = (y0, y1, n, x0 = .12, x1 = .88) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, i % 2 ? y0 : y1]);
const shot = async (p, name) => p.screenshot({ path: join(SHOT, name + '.png') });
const imgInfo = (p, u) => p.evaluate(async u => { if (!u) return null; const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, im.width, im.height).data;
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let y = 0; y < im.height; y++) for (let X = 0; X < im.width; X++) if (d[(y * im.width + X) * 4 + 3] > 40) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (y < y0) y0 = y; if (y > y1) y1 = y }
  const a = (X, y) => d[(y * im.width + X) * 4 + 3]; return { w: im.width, h: im.height, len: u.length, png: u.startsWith('data:image/png;base64,'), corners: [a(0, 0), a(im.width - 1, 0), a(0, im.height - 1), a(im.width - 1, im.height - 1)], ink: [x0, y0, im.width - 1 - x1, im.height - 1 - y1] } }, u);
try {
  const N1 = 'بیمار آزمایشی صفحه‌کامل', N2 = 'بیمار آزمایشی بدون‌امضا', N3 = 'بیمار آزمایشی قلم';
  const id1 = await h.add(N1); await h.plan(id1, N1); const id2 = await h.add(N2); await h.plan(id2, N2); const id3 = await h.add(N3); await h.plan(id3, N3);
  // ---------- 1) mouse, 1400x900 at device pixel ratio 2
  { const { c, p } = await login(1400, 900, { dpr: 2 }); await sheet(p, id1);
    let s = await p.evaluate(() => ({ sheet: !$('sgnSheet').hidden, btn: ($('sgnFullBtn') || {}).textContent || '', vis: !!($('sgnFullBtn') && $('sgnFullBtn').offsetParent), fs: !!$('sgnFS') && $('sgnFS').hidden, skip: $('sgnSkip').textContent }));
    ok(s.sheet && s.vis && /امضا در صفحه‌ی کامل/.test(s.btn) && s.fs, 'the consent sheet has the «امضا در صفحه‌ی کامل» button; the full-screen view is closed', s);
    ok(s.skip === 'ثبت نهایی بدون امضا', 'no earlier signature: «ثبت نهایی بدون امضا» as before', s.skip);
    // sgnOk without a signature: refused as before
    await p.click('#sgnOk'); await W(300); s = await p.evaluate(() => ({ m: $('sgnMsg').textContent, open: !$('sgnSheet').hidden })); ok(s.open && s.m === 'بیمار هنوز امضا نکرده.', '«ثبت امضا…» without a signature is refused as before', s);
    await p.click('#sgnFullBtn'); await W(700);
    s = await p.evaluate(() => { const o = $('sgnFS'), c = $('sgnFull'), a = $('sgfArea').getBoundingClientRect(), r = o.getBoundingClientRect(), hit = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && o.contains(e) };
      return { open: !o.hidden, cover: hit(2, 2) && hit(innerWidth - 3, 2) && hit(2, innerHeight - 3) && hit(innerWidth - 3, innerHeight - 3) && hit(innerWidth / 2, innerHeight / 2), r: [r.left, r.top, r.width, r.height], vw: [innerWidth, innerHeight], cw: c.width, ch: c.height, aw: a.width, ah: a.height, dpr: devicePixelRatio, who: $('sgfWho').textContent, name: $('sgfName').textContent, fse: document.fullscreenElement === o, ink: inkN(c), btn: ['sgfOk', 'sgfClear', 'sgfCancel'].map(i => $(i).textContent) } });
    ok(s.open && s.cover, 'the full-screen view covers the whole viewport', s);
    ok(s.dpr === 2 && Math.abs(s.cw - s.aw * 2) <= 2 && Math.abs(s.ch - s.ah * 2) <= 2 && s.ah > 600, 'the canvas is at device-pixel resolution (2x) and fills the signing area', s);
    ok(s.who === 'امضای بیمار' && s.name === N1, 'the baseline carries the patient\'s name', s);
    ok(J(s.btn) === J(['تأیید امضا', 'پاک کردن', 'انصراف']), 'buttons «تأیید امضا», «پاک کردن», «انصراف»', s.btn);
    ok(s.ink === 0, 'it opens empty', s.ink);
    // confirm with nothing drawn
    await p.click('#sgfOk'); await W(200); s = await p.evaluate(() => ({ open: !$('sgnFS').hidden, m: $('sgfMsg').textContent })); ok(s.open && s.m === 'هنوز امضا نشده.', '«تأیید امضا» with nothing drawn: stays open with a message', s);
    // draw, clear
    await mdraw(p, zig(.3, .6, 6)); s = await p.evaluate(() => ({ n: inkN($('sgnFull')), st: fullSignature.strokes.length, m: $('sgfMsg').textContent })); ok(s.n > 2000 && s.st === 1, 'the mouse draws (one stroke)', s);
    await p.click('#sgfClear'); await W(150); s = await p.evaluate(() => ({ n: inkN($('sgnFull')), st: fullSignature.strokes.length, open: !$('sgnFS').hidden })); ok(s.n === 0 && s.st === 0 && s.open, '«پاک کردن» empties the area and stays open', s);
    // draw, cancel → nothing saved, the small pad untouched
    await mdraw(p, zig(.3, .6, 4)); await p.click('#sgfCancel'); await W(300);
    s = await p.evaluate(() => ({ open: !$('sgnFS').hidden, pad: inkN($('sgnPad')), drawn: signatureState.drawn, full: !!signatureState.full, fse: !!document.fullscreenElement })); ok(!s.open && s.pad === 0 && !s.drawn && !s.full && !s.fse, '«انصراف»: closed, nothing kept, back to the sheet (full screen left)', s);
    // Esc = cancel
    await p.click('#sgnFullBtn'); await W(500); await mdraw(p, zig(.3, .6, 4)); await p.keyboard.press('Escape'); await W(400);
    s = await p.evaluate(() => ({ open: !$('sgnFS').hidden, pad: inkN($('sgnPad')), drawn: signatureState.drawn, sheet: !$('sgnSheet').hidden })); ok(!s.open && s.pad === 0 && !s.drawn && s.sheet, 'Esc cancels and the consent sheet stays open', s);
    // an extreme scribble (the whole area shaded): stays under the server limit, smaller but still above the old 600 px
    await p.click('#sgnFullBtn'); await W(500);
    for (let k = 0; k < 6; k++) await mdraw(p, zig(.18 + k * .05, .5 + k * .04, 22, .06 + k * .01, .94 - k * .01));
    await mdraw(p, [[.1, .62], [.9, .64]]); await p.click('#sgfOk'); await W(400);
    { const x = await imgInfo(p, await p.evaluate(() => signatureState.full)); ok(x && x.len < 300000 && x.w > 600, 'extreme scribble: under 300,000 characters and wider than 600 px: ' + (x && x.w + 'x' + x.h + ', ' + Math.round(x.len / 1024) + ' KB'), x) }
    await p.click('#sgnClear'); await W(150);
    // a long signature (three wide cursive strokes), confirm
    await p.click('#sgnFullBtn'); await W(500);
    await mdraw(p, Array.from({ length: 41 }, (_, i) => [.06 + .5 * i / 40, .42 + .14 * Math.sin(i * .9) + .05 * Math.cos(i * 2.3)])); await mdraw(p, Array.from({ length: 41 }, (_, i) => [.5 + .44 * i / 40, .45 + .12 * Math.sin(i * 1.1 + 1)])); await mdraw(p, [[.08, .6], [.5, .63], [.92, .58]]);
    const bounds = await p.evaluate(() => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, mw = 0; fullSignature.strokes.forEach(s => s.pts.forEach(q => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); mw = Math.max(mw, q[2]) })); return { bw: x1 - x0 + mw + 28, bh: y1 - y0 + mw + 28, n: fullSignature.strokes.length } });
    await shot(p, 'fs-drawn-1400-dpr2'); await p.click('#sgfOk'); await W(400);
    s = await p.evaluate(() => ({ open: !$('sgnFS').hidden, pad: inkN($('sgnPad')), drawn: signatureState.drawn, full: signatureState.full ? signatureState.full.length : 0, sd: signData() === signatureState.full, fse: !!document.fullscreenElement }));
    ok(!s.open && s.pad > 3000 && s.drawn && s.full > 0 && s.sd && !s.fse, '«تأیید امضا»: the ink is in the small pad and becomes the signature', s);
    const im = await imgInfo(p, await p.evaluate(() => signatureState.full));
    ok(im && im.png && im.w <= 1200 && im.h <= 480 && im.w >= 1000 && im.w > 600, 'saved PNG at a higher resolution than before (old 600x200; now up to 1200 wide)', im);
    ok(im && Math.abs(im.w / im.h - bounds.bw / bounds.bh) < 0.03 * (bounds.bw / bounds.bh), 'cropped to the ink bounds (same aspect as the ink + padding)', [im && im.w / im.h, bounds.bw / bounds.bh]);
    ok(im && im.corners.every(a => a === 0) && im.ink.every(m => m >= 4 && m <= 40), 'transparent background (like the small pad) and a small padding around the ink', im);
    ok(im && im.len < 300000, 'a long signature stays under the server limit (plans.sign < 300,000 characters): ' + (im ? Math.round(im.len / 1024) + ' KB' : ''), im && im.len);
    console.log('info long signature: ' + bounds.n + ' strokes, ' + (im && im.w) + 'x' + (im && im.h) + ', ' + (im && im.len) + ' characters');
    await shot(p, 'sheet-after-fs-1400-dpr2');
    // a tap on the small pad opens the full-screen view; cancel keeps the signature
    await p.locator('#sgnPad').click({ position: { x: 60, y: 30 } }); await W(500);
    s = await p.evaluate(() => ({ open: !$('sgnFS').hidden, st: fullSignature.strokes.length })); ok(s.open && s.st === bounds.n, 'a tap on the small pad opens the full-screen view with the ink drawn so far', s);
    await p.click('#sgfCancel'); await W(300); s = await p.evaluate(() => ({ pad: inkN($('sgnPad')), drawn: signatureState.drawn, full: signatureState.full ? signatureState.full.length : 0 })); ok(s.drawn && s.full === im.len && s.pad > 3000, 'cancel after the tap keeps the confirmed signature', s);
    // drawing on the small pad itself still works (old behaviour)
    await p.evaluate(() => { const c = $('sgnPad'); penInput.pen = 0; penInput.act = null; ev(c, 'pointerdown', 41, 'mouse', .1, .2); line(c, 41, 'mouse', .2, .1, .3); ev(c, 'pointerup', 41, 'mouse', .3, .2) });
    s = await p.evaluate(() => ({ full: !!signatureState.full, ink: ink($('sgnPad'), .2, .2), sd: signData().length })); ok(!s.full && s.ink && s.sd > 100, 'drawing on the small pad still draws; the signature is then the small pad (as before)', s);
    { const x = await imgInfo(p, await p.evaluate(() => signData())); ok(x && x.png && x.w <= 900 && x.h <= 300 && !(x.w === 600 && x.h === 200) && x.ink.every(m => m <= 20), 'small-pad signature: the ink cropped at the pad own resolution (up to 900x300), no longer shrunk to 600x200: ' + (x && x.w + 'x' + x.h + ' margins ' + x.ink), x) }
    ok(await p.evaluate(() => { const w = document.querySelector('#sgnSheet .sigpad'), b = $('sgnFullBtn').getBoundingClientRect(), c = $('sgnPad').getBoundingClientRect(); return w.classList.contains('sg1has') && !w.contains($('sgnFullBtn')) && b.bottom <= c.top + .5 }), 'with a signature (sg1has) «امضا در صفحه‌ی کامل» stays in its row above the pad, outside the drawing area');
    // «پاک کردن امضا» clears both
    await p.click('#sgnClear'); await W(200); s = await p.evaluate(() => ({ pad: inkN($('sgnPad')), drawn: signatureState.drawn, full: !!signatureState.full, st: fullSignature.strokes.length })); ok(s.pad === 0 && !s.drawn && !s.full && s.st === 0, '«پاک کردن امضا» clears the pad and the full-screen ink', s);
    ok(await p.evaluate(() => { const w = document.querySelector('#sgnSheet .sigpad'); return !w.classList.contains('sg1has') && getComputedStyle(w.querySelector(':scope>span')).display !== 'none' && $('sgnFullBtn').getBoundingClientRect().bottom <= $('sgnPad').getBoundingClientRect().top + .5 }), 'after «پاک کردن امضا» the hint «بیمار اینجا امضا کند» is back; the button stays above the pad');
    // sign again and finalize
    await p.click('#sgnFullBtn'); await W(500); for (let k = 0; k < 3; k++) await mdraw(p, zig(.25 + k * .05, .55, 10)); await p.click('#sgfOk'); await W(300);
    const sent = await p.evaluate(() => signatureState.full); await p.click('#sgnOk'); await W(5000);
    let row = h.sql(`select status, sign from plans where id='${id1}'`)[0];
    ok(row && row.status === 'confirmed' && row.sign === sent, 'finalized: the server keeps exactly the full-screen signature (plans.sign)', row && { st: row.status, len: (row.sign || '').length, sent: (sent || '').length });
    const si = await imgInfo(p, row && row.sign); ok(si && si.w > 600, 'stored signature wider than the old 600 px', si);
    // «ادامه با امضای قبلی»
    await sheet(p, id1); s = await p.evaluate(() => ({ skip: $('sgnSkip').textContent, sign: !!planForm.sign })); ok(s.sign && s.skip === 'ادامه با امضای قبلی', 'a signed plan: «ادامه با امضای قبلی» as before', s);
    await p.click('#sgnSkip'); await W(4000); row = h.sql(`select sign from plans where id='${id1}'`)[0]; ok(row && row.sign === sent, '«ادامه با امضای قبلی» keeps the stored signature', row && (row.sign || '').length);
    // «ثبت نهایی بدون امضا» and «انصراف» of the sheet
    await sheet(p, id2); await p.click('#sgnClose'); await W(300); ok(await p.evaluate(() => $('sgnSheet').hidden && $('sgnFS').hidden), '«انصراف» of the sheet closes it');
    await sheet(p, id2); await p.click('#sgnSkip'); await W(4000); row = h.sql(`select status, sign from plans where id='${id2}'`)[0]; ok(row && row.status === 'confirmed' && !row.sign, '«ثبت نهایی بدون امضا» still finalizes without a signature', row);
    await c.close() }
  // ---------- 2) pen + palm (synthetic pointer events), finger alone, guardian name
  { const { c, p } = await login(1280, 800, { touch: true }); await sheet(p, id3);
    await p.click('#sgnFullBtn'); await W(500);
    let s = await p.evaluate(() => { const cv = $('sgnFull'); penInput.pen = 0; penInput.act = null; const R = {};
      ev(cv, 'pointerdown', 11, 'touch', .1, .85); line(cv, 11, 'touch', .87, .1, .2, 6); R.palmFirst = ink(cv, .15, .87); /* the hand lands first and slides */
      ev(cv, 'pointerdown', 22, 'pen', .3, .3, .15); line(cv, 22, 'pen', .3, .3, .5, 10, .15); line(cv, 22, 'pen', .3, .5, .8, 10, .95);
      ev(cv, 'pointerdown', 12, 'touch', .5, .9); line(cv, 12, 'touch', .9, .5, .7, 8); ev(cv, 'pointerup', 12, 'touch', .7, .9); /* the palm while the pen writes */
      ev(cv, 'pointerup', 22, 'pen', .8, .3, 0); ev(cv, 'pointerup', 11, 'touch', .2, .87);
      ev(cv, 'pointerdown', 13, 'touch', .3, .6); line(cv, 13, 'touch', .6, .3, .7, 8); ev(cv, 'pointerup', 13, 'touch', .7, .6); /* a finger after the pen: still ignored */
      R.pen = ink(cv, .4, .3) && ink(cv, .7, .3); R.palm = ink(cv, .15, .87, 4) || ink(cv, .6, .9, 4) || ink(cv, .5, .6, 4); R.types = fullSignature.strokes.map(x => x.t);
      const P = fullSignature.strokes.find(x => x.t === 'pen'); R.wLo = P ? Math.min(...P.pts.slice(2, 9).map(q => q[2])) : 0; R.wHi = P ? Math.max(...P.pts.slice(-6).map(q => q[2])) : 0; return R });
    ok(s.palmFirst, 'before any pen a touch draws (finger use)', s);
    ok(s.pen && !s.palm && J(s.types) === J(['pen']), 'pen + palm: the pen line is drawn, the palm (before and during the pen) leaves no ink', s);
    ok(s.wHi > s.wLo * 1.8, 'pen pressure changes the stroke width', s);
    await p.click('#sgfOk'); await W(300); ok(await p.evaluate(() => !!signatureState.full && signatureState.drawn), 'the pen signature is confirmed');
    // finger alone (no pen around): draws
    await p.click('#sgfClear').catch(() => {}); await p.click('#sgnClear'); await p.click('#sgnFullBtn'); await W(500);
    s = await p.evaluate(() => { const cv = $('sgnFull'); penInput.pen = 0; penInput.act = null; ev(cv, 'pointerdown', 14, 'touch', .2, .4); line(cv, 14, 'touch', .4, .2, .7, 10); ev(cv, 'pointerup', 14, 'touch', .7, .4); return { ink: ink(cv, .5, .4), st: fullSignature.strokes.length } });
    ok(s.ink && s.st === 1, 'a finger alone (no pen) still signs', s); await p.click('#sgfCancel'); await W(200);
    // guardian: the baseline carries the guardian's name
    await p.click('#sgnSheet [data-ex1g="1"]'); await p.fill('#ex1_gname', 'ولی آزمایشی'); await p.fill('#ex1_grel', 'پدر'); await p.click('#sgnFullBtn'); await W(400);
    s = await p.evaluate(() => ({ who: $('sgfWho').textContent, name: $('sgfName').textContent })); ok(/ولی \/ قیم/.test(s.who) && s.name === 'ولی آزمایشی (پدر)', 'guardian signs: the baseline carries the guardian\'s name and relation', s);
    await p.click('#sgfCancel'); await W(200); await c.close() }
  // ---------- 2b) guardian (sig1 fix): the full-screen signer line shows the whole name and relation (wrapped, never an ellipsis), at 375 px and
  // wider; every control of the sheet scrolled into view stops above the sticky button bar (scroll-padding), guardian on and off, at every size
  for (const dark of [false, true]) for (const [vw, vh] of [[375, 812], [390, 844], [768, 1024], [1400, 900], [1400, 560], [1920, 1080]]) {
    const tag = (dark ? 'dark-' : 'light-') + vw + 'x' + vh; const { c, p } = await login(vw, vh, { dark, touch: vw < 500 });
    await p.evaluate(async id => { openForm(await fetchRecord(id)); }, id3); await W(1000); await p.evaluate(() => { planForm._next = 'book'; openSign($('confirmBtn')) }); await W(700);
    const reach = async g => p.evaluate(async g => { const I = document.querySelector('#sgnSheet .in'), bar = () => I.querySelector(':scope>.btns:last-child').getBoundingClientRect(), bad = [];
      const els = [...I.querySelectorAll('button,input,select,canvas,#fpBox,#sgnTxt')].filter(e => e.offsetParent && !e.closest('.btns:last-child'));
      for (const how of ['focus', 'into']) for (const e of els) { I.scrollTop = 0; await new Promise(r => requestAnimationFrame(() => r())); if (how === 'focus') { if (e.tabIndex < 0 && !/^(BUTTON|INPUT|SELECT)$/.test(e.tagName)) continue; e.focus() } else e.scrollIntoView({ block: 'nearest' });
        await new Promise(r => setTimeout(r, 30)); const r = e.getBoundingClientRect(), b = bar(), ir = I.getBoundingClientRect(); if (r.bottom > b.top + .5 || r.top < ir.top - .5) bad.push(how + ':' + (e.id || e.tagName + '.' + e.className) + ' ' + Math.round(r.top) + '-' + Math.round(r.bottom) + ' bar ' + Math.round(b.top)) }
      document.activeElement && document.activeElement.blur(); I.scrollTop = 0; return { n: els.length, bad, guard: !$('ex1GW').hidden } }, g);
    let r = await reach(false); ok(r.n >= 8 && !r.bad.length && !r.guard, tag + ': guardian off: every control scrolled into view stops above the button bar', r);
    await p.click('#sgnSheet [data-ex1g="1"]'); await W(200);
    const NAME = 'ولی آزمایشی با نام و نام خانوادگی بسیار بلند', REL = 'پدربزرگ مادری بیمار';
    await p.fill('#ex1_gname', NAME); await p.fill('#ex1_grel', REL); await W(200);
    r = await reach(true); ok(r.n >= 10 && !r.bad.length && r.guard, tag + ': guardian on: every control (fingerprint box included) scrolled into view stops above the button bar', r);
    const end = await p.evaluate(async () => { const I = document.querySelector('#sgnSheet .in'); I.scrollTop = I.scrollHeight; await new Promise(r => setTimeout(r, 60)); const b = I.querySelector(':scope>.btns:last-child').getBoundingClientRect(), f = $('fpBox').getBoundingClientRect(); return { f: f.bottom <= b.top + .5, sw: [document.documentElement.scrollWidth, innerWidth, I.scrollWidth, I.clientWidth] } });
    ok(end.f && end.sw[0] <= end.sw[1] && end.sw[2] <= end.sw[3], tag + ': guardian on, scrolled to the end: the fingerprint box is above the bar; no horizontal scroll', end);
    await shot(p, 'guard-sheet-' + tag);
    await p.click('#sgnFullBtn'); await W(600);
    const n = await p.evaluate(() => { const e = $('sgfName'), a = $('sgfArea').getBoundingClientRect(), r = e.getBoundingClientRect(), cs = getComputedStyle(e), lh = parseFloat(cs.lineHeight);
      const rg = document.createRange(); rg.selectNodeContents(e); const tr = rg.getBoundingClientRect();
      return { text: e.textContent, fits: e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1, inside: r.left >= a.left - .5 && r.right <= a.right + .5 && r.top >= a.top - .5 && r.bottom <= a.bottom + .5 && tr.left >= a.left - .5 && tr.right <= a.right + .5 && tr.bottom <= a.bottom + .5,
        ell: cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap', lines: Math.round(r.height / lh), below: r.top >= $('sgfArea').querySelector('.sgfLine').getBoundingClientRect().top, px: parseFloat(cs.fontSize) } });
    ok(n.text === NAME + ' (' + REL + ')' && n.fits && n.inside && !n.ell && n.below && n.px >= 13, tag + ': full screen, guardian: the whole name and relation under the line (' + n.lines + ' line(s)), nothing cut, no ellipsis', n);
    await shot(p, 'guard-fs-' + tag); await p.click('#sgfCancel'); await W(300); await c.close() }
  // ---------- 2c) review rev-sigp1 (sig1 fix): a message of the sheet («بیمار هنوز امضا نکرده.», «نام ولی / قیم را بنویسید.») is shown whole
  // above the sticky button bar when it appears, also when it makes the sheet scroll or the sheet already scrolls (guardian on, short phones);
  // pressed with the sheet at its top and scrolled to its end
  for (const [vw, vh, dark] of [[375, 812, false], [375, 812, true], [360, 640, false], [360, 640, true], [390, 844, false], [1280, 720, false], [1400, 900, false], [1920, 1080, true]]) for (const guard of [false, true]) {
    const tag = (dark ? 'dark-' : 'light-') + vw + 'x' + vh + (guard ? '-guardian' : '-self'); const { c, p } = await login(vw, vh, { dark, touch: vw < 500 });
    await p.evaluate(async id => { openForm(await fetchRecord(id)); }, id3); await W(1000); await p.evaluate(() => { planForm._next = 'book'; openSign($('confirmBtn')) }); await W(700);
    if (guard) { await p.click('#sgnSheet [data-ex1g="1"]'); await W(200) }
    const mv = () => p.evaluate(() => { const m = $('sgnMsg'), r = m.getBoundingClientRect(), I = document.querySelector('#sgnSheet>.in'), b = I.querySelector(':scope>.btns:last-child').getBoundingClientRect(), ir = I.getBoundingClientRect();
      return { t: m.textContent, top: Math.round(r.top), bot: Math.round(r.bottom), bar: Math.round(b.top), it: Math.round(ir.top), seen: r.height > 0 && r.bottom <= b.top + .5 && r.top >= ir.top - .5, cut: m.scrollWidth > m.clientWidth + 1 || m.scrollHeight > m.clientHeight + 1,
        open: !$('sgnSheet').hidden, sw: document.documentElement.scrollWidth <= innerWidth && I.scrollWidth <= I.clientWidth } });
    const clr = () => p.evaluate(() => { $('sgnMsg').className = 'msg'; $('sgnMsg').textContent = '' });
    for (const at of ['top', 'end']) {
      await clr(); await W(100); await p.evaluate(at => { const I = document.querySelector('#sgnSheet>.in'); I.scrollTop = at === 'top' ? 0 : I.scrollHeight }, at); await W(150);
      await p.click('#sgnOk'); await W(400); const m = await mv();
      ok(m.open && m.t === 'بیمار هنوز امضا نکرده.' && m.seen && !m.cut && m.sw, tag + ' (' + at + '): «بیمار هنوز امضا نکرده.» shown whole above the button bar', m);
      if (at === 'top' && vw === 375 && !guard) await shot(p, 'msg-' + tag) }
    if (guard) { // signed, guardian name empty: the guardian message, not the finalize
      await p.evaluate(() => { const c = $('sgnPad'); penInput.pen = 0; penInput.act = null; ev(c, 'pointerdown', 51, 'mouse', .1, .3); line(c, 51, 'mouse', .4, .1, .5); ev(c, 'pointerup', 51, 'mouse', .5, .4) }); await W(200);
      for (const at of ['top', 'end']) {
        await clr(); await W(100); await p.evaluate(at => { const I = document.querySelector('#sgnSheet>.in'); I.scrollTop = at === 'top' ? 0 : I.scrollHeight }, at); await W(150);
        await p.click('#sgnOk'); await W(400); const m = await mv();
        ok(m.open && m.t === 'نام ولی / قیم را بنویسید.' && m.seen && !m.cut && m.sw, tag + ' (' + at + '): «نام ولی / قیم را بنویسید.» shown whole above the button bar', m) }
      if (vw === 360) await shot(p, 'msg-' + tag) }
    await c.close() }
  // ---------- 3) screenshots: 1400x900, 375x812, 1920x1080; light and dark
  for (const dark of [false, true]) for (const [vw, vh] of [[1400, 900], [375, 812], [1920, 1080]]) {
    const tag = (dark ? 'dark-' : 'light-') + vw + 'x' + vh; const { c, p } = await login(vw, vh, { dark, touch: vw < 500 });
    await p.evaluate(async id => { openForm(await fetchRecord(id)); }, id3); await W(1000); await p.evaluate(() => { planForm._next = 'book'; openSign($('confirmBtn')) }); await W(700);
    // on open (review rev-sig1-screen): the sheet does not scroll; the full-screen button (on the pad) and the fingerprint box are visible above
    // the sticky button bar; nothing of the sheet shows below that bar; the pad and the fingerprint box sit side by side on wide screens
    const lay = () => p.evaluate(() => { const I = document.querySelector('#sgnSheet .in'), bar = document.querySelector('#sgnSheet .in>.btns:last-child').getBoundingClientRect(), ir = I.getBoundingClientRect(), R = e => e.getBoundingClientRect();
      const b = R($('sgnFullBtn')), f = R($('fpBox')), pad = R(document.querySelector('#sgnSheet .sigpad')), cv = R($('sgnPad')), ct = R($('sgnTxt')), fs = [...$('fpBox').querySelectorAll('#fpStat,#fpGo,#fpFinger,#fpPrev,b')].map(R);
      const inside = (r, o) => r.left >= o.left - .5 && r.right <= o.right + .5 && r.top >= o.top - .5 && r.bottom <= o.bottom + .5;
      const hit = (r, el) => { const e = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !!e && el.contains(e) };
      return { sw: [document.documentElement.scrollWidth, innerWidth], isw: [I.scrollWidth, I.clientWidth], ish: [I.scrollHeight, I.clientHeight], top: I.scrollTop,
        btnOut: b.bottom <= cv.top + .5 && !document.querySelector('#sgnSheet .sigpad').contains($('sgnFullBtn')), noCtl: (() => { for (let i = 1; i < 12; i++) for (let j = 1; j < 6; j++) { const e = document.elementFromPoint(cv.left + cv.width * i / 12, cv.top + cv.height * j / 6); if (e !== $('sgnPad')) return false } return true })(), btnSeen: b.bottom <= bar.top + .5 && b.top >= ir.top && hit(b, $('sgnFullBtn')), bh: b.height,
        fpSeen: f.bottom <= bar.top + .5 && f.top >= ir.top && inside(f, ir) && fs.every(r => inside(r, f)) && hit(R($('fpGo')), $('fpGo')),
        padSeen: pad.bottom <= bar.top + .5 && inside(pad, ir), below: Math.round(ir.bottom - bar.bottom), side: (() => { const col = R(document.querySelector('#sgnSheet .sg1pc')); return Math.abs(col.top - f.top) < 1 && (f.right <= col.left + .5 || col.right <= f.left + .5) })(),
        stacked: pad.bottom <= f.top + .5, consent: Math.round(ct.height), consentOk: ct.top >= ir.top && ct.bottom <= pad.top } });
    let s = await lay();
    ok(s.sw[0] <= s.sw[1] && s.isw[0] <= s.isw[1], tag + ': no horizontal scroll', s);
    ok(s.ish[0] <= s.ish[1] + 1 && s.top === 0, tag + ': the sheet fits the screen on open (no scrolling inside the sheet, as before sig1)', s);
    ok(s.btnOut && s.btnSeen && s.bh >= 44, tag + ': «امضا در صفحه‌ی کامل» in its own row above the pad, visible on open (above the button bar)', s);
    ok(s.noCtl, tag + ': nothing lies over the drawing area of the pad (every point of it is the canvas)', s);
    // the consent text (sig1 fix): longer than its box → a fade at the bottom edge, gone once scrolled to the end; never a bare half line
    { const fd = async () => p.evaluate(() => { const t = $('sgnTxt'), w = $('sgnTxtW'), a = getComputedStyle(w, '::after'), r = t.getBoundingClientRect(), ar = w.getBoundingClientRect(); return { more: t.scrollHeight - t.scrollTop - t.clientHeight > 1, cls: w.classList.contains('sg1more'), op: +a.opacity, fh: parseFloat(a.height), lh: parseFloat(getComputedStyle(t).lineHeight), bottom: Math.abs(r.bottom - ar.bottom) < 1.5, h: r.height } });
      const f0 = await fd(); ok(f0.more ? f0.cls && f0.op > .95 && f0.fh >= f0.lh * 1.2 && f0.bottom : !f0.cls && f0.op < .05, tag + ': consent text ' + (f0.more ? 'longer than its box: faded out at the bottom edge over more than a line (no line looks cut in half)' : 'fits: no fade'), f0);
      if (f0.more) { await p.evaluate(() => { const t = $('sgnTxt'); t.scrollTop = t.scrollHeight }); await W(400); const f1 = await fd(); ok(!f1.more && !f1.cls && f1.op < .05, tag + ': scrolled to the end of the consent text: the fade is gone', f1); await p.evaluate(() => { $('sgnTxt').scrollTop = 0 }); await W(300) } }
    ok(s.fpSeen && s.padSeen, tag + ': the pad and the whole «اثر انگشت» box are visible on open, above the button bar', s);
    ok(Math.abs(s.below) <= 1, tag + ': the button bar reaches the bottom edge of the sheet (no strip of the sheet below it)', s);
    ok(vw >= 1000 ? s.side : s.stacked, tag + (vw >= 1000 ? ': wide screen: pad and fingerprint box side by side' : ': narrow screen: fingerprint box under the pad'), s);
    ok(s.consent >= 90 && s.consentOk, tag + ': the consent text keeps at least a few lines (it scrolls by itself)', s);
    await shot(p, 'sheet-' + tag);
    // a sheet that has to scroll (a short window): the bar still covers the bottom edge, nothing shows under it
    if (vw !== 375) { await p.setViewportSize({ width: vw, height: 560 }); await W(300); const t = await lay(); ok(Math.abs(t.below) <= 1 && t.isw[0] <= t.isw[1], tag + ' at height 560 (the sheet scrolls): nothing of the sheet below the button bar', t);
      await p.evaluate(() => { const I = document.querySelector('#sgnSheet .in'); I.scrollTop = I.scrollHeight }); await W(200); const t2 = await lay(); ok(Math.abs(t2.below) <= 1, tag + ' at height 560, scrolled to the end: the bar is still at the bottom edge', t2);
      await shot(p, 'sheet-short-' + tag); await p.setViewportSize({ width: vw, height: vh }); await W(300); await p.evaluate(() => { document.querySelector('#sgnSheet .in').scrollTop = 0 }) }
    await p.click('#sgnFullBtn'); await W(600); await mdraw(p, zig(.3, .58, 9)); await W(100);
    s = await p.evaluate(() => { const o = $('sgnFS'), hit = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && o.contains(e) }, B = ['sgfOk', 'sgfClear', 'sgfCancel'].map(i => $(i).getBoundingClientRect()), a = $('sgfArea').getBoundingClientRect(), n = $('sgfName').getBoundingClientRect(), c = $('sgnFull');
      return { cover: hit(1, 1) && hit(innerWidth - 2, innerHeight - 2) && hit(innerWidth - 2, 1) && hit(1, innerHeight - 2), btns: B.every(r => r.left >= -.5 && r.top >= -.5 && r.right <= innerWidth + .5 && r.bottom <= innerHeight + .5 && r.height >= 44), overlap: B.some((r, i) => B.some((q, j) => j > i && r.left < q.right - .5 && q.left < r.right - .5 && r.top < q.bottom - .5 && q.top < r.bottom - .5)),
        name: n.right <= a.right + .5 && n.left >= a.left - .5 && n.bottom <= a.bottom, sw: [document.documentElement.scrollWidth, innerWidth], area: a.height, cres: c.width >= a.width - 1, ink: inkN(c) } });
    ok(s.cover && s.btns && !s.overlap && s.name && s.sw[0] <= s.sw[1] && s.area > 200 && s.cres && s.ink > 500, tag + ': full screen covers the viewport, buttons inside and apart, name under the line, drawing works', s);
    await shot(p, 'fs-' + tag); await p.click('#sgfOk'); await W(300);
    s = await p.evaluate(() => { const b = $('sgnFullBtn').getBoundingClientRect(), c = $('sgnPad').getBoundingClientRect(), I = document.querySelector('#sgnSheet .in'), bar = document.querySelector('#sgnSheet .in>.btns:last-child').getBoundingClientRect();
      return { has: (document.querySelector('#sgnSheet .sigpad').classList.contains('sg1has')), out: b.bottom <= c.top + .5 && !document.querySelector('#sgnSheet .sigpad').contains($('sgnFullBtn')), seen: b.bottom <= bar.top + .5 && b.height >= 44, ish: [I.scrollHeight, I.clientHeight],
        noCtl: (() => { for (let i = 1; i < 12; i++) for (let j = 1; j < 6; j++) { const e = document.elementFromPoint(c.left + c.width * i / 12, c.top + c.height * j / 6); if (e !== $('sgnPad')) return false } const e2 = document.elementFromPoint(c.right - 6, c.top + 6), e3 = document.elementFromPoint(c.left + 6, c.top + 6); return e2 === $('sgnPad') && e3 === $('sgnPad') })(),
        label: $('sgnFullBtn').textContent.trim() === 'امضا در صفحه‌ی کامل' && $('sgnFullBtn').title === 'امضا در صفحه‌ی کامل' } });
    ok(s.has && s.out && s.seen && s.label && s.ish[0] <= s.ish[1] + 1, tag + ': signed: «امضا در صفحه‌ی کامل» (full label) still in its row above the pad, outside the drawing area; still no scrolling', s);
    ok(s.noCtl, tag + ': signed: no control over the ink anywhere on the pad (corners included)', s);
    // a stroke along the top edge of the signed pad, through both top corners (where the round icon used to catch it), is drawn completely and
    // does not open the full-screen view
    { const c0 = await p.evaluate(() => { const r = $('sgnPad').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }); const yy = c0.y + Math.min(14, c0.h * .08);
      await p.mouse.move(c0.x + 8, yy); await p.mouse.down(); for (let k = 1; k <= 20; k++) await p.mouse.move(c0.x + 8 + (c0.w - 16) * k / 20, yy, { steps: 2 }); await p.mouse.up(); await W(300);
      const t = await p.evaluate(fy => { const cv = $('sgnPad'); return { l: ink(cv, .03, fy, 10), r: ink(cv, .97, fy, 10), m: ink(cv, .5, fy, 10), fs: !$('sgnFS').hidden } }, Math.min(14, c0.h * .08) / c0.h);
      ok(t.l && t.m && t.r && !t.fs, tag + ': signed: a stroke along the top edge through both corners is drawn completely (no stroke swallowed by a control)', t); }
    await shot(p, 'sheet-signed-' + tag);
    await c.close() }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await br.close(); h.stop(); console.log('shots: ' + SHOT); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
