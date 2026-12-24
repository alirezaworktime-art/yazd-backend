// consent-page-layout.ui.test.mjs (page): the plan PDF's consent pages are laid out cleanly — no text line is drawn below the page foot (over the page
// number) and a page title («رضایت‌نامه‌ی آگاهانه», «اقدامات لازم جهت بیهوشی», …) never sits alone at the bottom of a page with nothing under it.
// Measured on what the PDF draws (every text line and title box per page), without the anesthesia consent, with it (بیهوشی عمومی / سدیشن) and with the
// longest consent text (the clinic's text three times over). Page images in OUT.
import { createRequire } from 'node:module'; import fs from 'node:fs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const data = A.REC.toConsult[0].req.record.data;
try {
  const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="consultant"]'); await p.fill('#lg_pw', A.PW.consultant); await p.click('#lgGo'); await W(3200);
  const R = await p.evaluate(async d => {
    const mk = isel => { const r = fromDoc('a1', JSON.parse(JSON.stringify(d))); const b = r.s.anes || {}; r.s.anes = Object.assign({}, b, { sel: b.sel || {}, isel: Object.assign({}, isel), text: '', cnt: '' }); r.status = 'confirmed'; return r };
    const foot = PDF_PAGE_HEIGHT - PDF_PAGE_MARGIN - 36, num = PDF_PAGE_HEIGHT - PDF_PAGE_MARGIN;
    const measure = async (r, label) => { const P = new Map(), pg = cx => { if (!P.has(cx)) P.set(cx, { texts: [], titles: [] }); return P.get(cx) };
      const T0 = drawPdfText, B0 = drawPdfBox; drawPdfText = function (cx, s, x, y) { if (y < num) pg(cx).texts.push({ y, s: String(s).slice(0, 30) }); return T0.apply(this, arguments) };
      drawPdfBox = function (cx, x, y, w, hh, fill) { if (fill === '#e9e9e9' && hh === 50) pg(cx).titles.push(y); return B0.apply(this, arguments) };
      let out; try { out = await buildPDF(r, {}) } finally { drawPdfText = T0; drawPdfBox = B0 }
      const L = [...P.values()], over = [], alone = [];
      L.forEach((q, i) => { q.texts.filter(t => t.y > foot).forEach(t => over.push({ page: i + 1, y: Math.round(t.y), s: t.s }));
        q.titles.forEach(ty => { if (!q.texts.some(t => t.y > ty + 50)) alone.push({ page: i + 1, y: Math.round(ty) }) }) });
      return { label, pages: out.previews.length, over: over.slice(0, 5), nOver: over.length, alone, consentPages: L.map((q, i) => q.texts.some(t => /رضایت‌نامه‌ی آگاهانه/.test(t.s)) ? i + 1 : 0).filter(Boolean), shots: out.previews } };
    const res = [await measure(mk({}), 'without anesthesia'), await measure(mk({ 'ga:on': true }), 'with general anesthesia'), await measure(mk({ 'sd:on': true }), 'with sedation')];
    const s0 = settings.consent; settings.consent = [1, 2, 3].map(() => DEFAULT_CONSENT).join('\n'); try { res.push(await measure(mk({ 'ga:on': true, 'sd:on': true }), 'longest consent text')) } finally { settings.consent = s0 }
    return res }, data);
  for (const x of R) {
    ok(x.nOver === 0, x.label + ': no text line is drawn below the page foot (' + x.pages + ' pages)', x.over);
    ok(x.alone.length === 0, x.label + ': no page title sits alone at the bottom of a page', x.alone);
    ok(x.consentPages.length >= 1, x.label + ': the consent is in the PDF', x.consentPages);
    if (process.env.OUT) x.shots.forEach((u, i) => fs.writeFileSync(process.env.OUT + '/consent-' + x.label.replace(/\W+/g, '-') + '-' + (i + 1) + '.jpg', Buffer.from(u.split(',')[1], 'base64')));
  }
  ok(R[3].pages >= R[1].pages, 'the longest text flows on over the pages it needs', R.map(x => x.pages));
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
