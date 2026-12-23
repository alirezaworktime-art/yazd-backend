// plan-sheet-contact-lines.ui.test.mjs (page): the first page of the plan PDF carries the clinic's support and complaints numbers under its header; the
// «برای شروع درمان» text asks the patient to text the support number, or the number the manager set. A number that is not set on the server is left out,
// a placeholder is never printed. Screenshots of the first and the last page in OUT.
import { createRequire } from 'node:module'; import fs from 'node:fs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const data = A.REC.toConsult[0].req.record.data;
try {
  const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="consultant"]'); await p.fill('#lg_pw', A.PW.consultant); await p.click('#lgGo'); await W(3200);
  const R = await p.evaluate(async d => { const o = {}, plain = s => String(s).replace(/[\u2066\u2069]/g, '');
    const mk = () => { const r = fromDoc('a1', JSON.parse(JSON.stringify(d))); r.status = 'confirmed'; return r };
    const drawn = async () => { const L = [], t = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, x, y) { L.push([plain(s), x, y]); return t.apply(this, arguments) };
      try { const j = await buildPDF(mk(), {}); return { L, pv: j.previews } } finally { CanvasRenderingContext2D.prototype.fillText = t } };
    const real = Object.assign({}, CLINIC_TEL);
    Object.assign(CLINIC_TEL, { support: '09120000004', complaints: '09120000001', landline: '09120000006' });
    o.none = clinicContactBlock(); o.noneSms = buildKoreanSmsBlock(mk(), '') && (() => { const L = []; const f = textBlock; textBlock = (t, l) => { L.push(...l); return f(t, l) }; buildKoreanSmsBlock(mk(), ''); textBlock = f; return L })();
    const n0 = (await drawn()).pv.length;
    Object.assign(CLINIC_TEL, { support: '09131112233', complaints: '09134445566', landline: '035-12345' });
    o.lines = clinicContactLines().map(l => l.map(plain)); o.iso = clinicContactLines()[0][1].includes('\u2066۰۳۵-۱۲۳۴۵\u2069');
    const sms = no => { const L = []; const f = textBlock; textBlock = (t, l) => { L.push(...l); return f(t, l) }; buildKoreanSmsBlock(mk(), no); textBlock = f; return L };
    o.sms = sms(''); o.smsSet = sms('09137778899');
    patientTabsState.think = true; const D = await drawn(); patientTabsState.think = false; o.pages = [n0, D.pv.length]; o.pv = [D.pv[0], D.pv[D.pv.length - 1], D.pv[D.pv.length - 2]];
    const at = s => D.L.findIndex(x => x[0] === s); o.order = [at('طرح درمان ایمپلنت'), at('شماره پشتیبانی:'), at('وضعیت عمومی بیمار')]; o.times = D.L.filter(x => x[0] === 'شماره پشتیبانی:').length;
    const cx = document.createElement('canvas').getContext('2d'), w = (s, z) => measurePdfTextWidth(cx, s, { s: z, w: 800 }); const half = (PDF_COLUMNS.R - PDF_COLUMNS.L) * 0.56, [a, b] = clinicContactLines();
    o.fit = [half - 14 - 10 - measurePdfTextWidth(cx, a[0], { s: 17 }) - w(a[1], 20), (PDF_COLUMNS.R - PDF_COLUMNS.L) - half - 28 - 10 - measurePdfTextWidth(cx, b[0], { s: 17 }) - w(b[1], 20)];
    Object.assign(CLINIC_TEL, { support: '', landline: '' }); o.only = clinicContactLines().map(l => l.map(plain)); Object.assign(CLINIC_TEL, real); return o }, data);
  ok(R.none === null, 'numbers that are not set print nothing (no placeholder)', R.none);
  ok(R.noneSms[0] === 'در صورت تمایل به درمان متن زیر را برای کلینیک پیامک بفرمایید:', 'without a number the text asks to text the clinic', R.noneSms);
  ok(JSON.stringify(R.lines) === JSON.stringify([['شماره پشتیبانی:', '۰۹۱۳۱۱۱۲۲۳۳ / ۰۳۵-۱۲۳۴۵ داخلی ۲'], ['انتقادات و پیشنهادات:', '۰۹۱۳۴۴۴۵۵۶۶']]), 'support (mobile / landline, extension) and complaints', R.lines);
  ok(R.iso, 'the landline keeps its digits in order inside the Persian line');
  ok(R.sms[0] === 'در صورت تمایل به درمان متن زیر را به شماره ۰۹۱۳۱۱۱۲۲۳۳ پیامک بفرمایید:', 'the start text names the support number', R.sms);
  ok(R.smsSet[0].includes('۰۹۱۳۷۷۷۸۸۹۹'), 'a number the manager set wins', R.smsSet);
  ok(R.order[0] >= 0 && R.order[0] < R.order[1] && R.order[1] < R.order[2] && R.times === 1, 'printed once, under the header of the first page, above the patient condition', R);
  ok(R.fit.every(x => x >= 0), 'both fit their half of the row', R.fit);
  ok(R.only.length === 1 && R.only[0][0] === 'انتقادات و پیشنهادات:', 'only the numbers that are set', R.only);
  ok(PE.length === 0, 'no page errors', PE);
  if (process.env.OUT) R.pv.forEach((u, i) => fs.writeFileSync(process.env.OUT + '/plan-contact-' + i + '.jpg', Buffer.from(u.split(',')[1], 'base64')));
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
finally { try { await br.close() } catch (e) { } h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
