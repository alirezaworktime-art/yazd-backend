// full-file-pdf.test.mjs (page + server), work item pdf2 (owner 2026-12-08): «PDF کامل پرونده» in the owner's order — patient, treatment plan, money, consent
// (signature + fingerprint), surgery works (every session on its own, repeats too, implant failures), prosthesis works (every step, repeats,
// lab orders), then one date-ordered table of every appointment (cancelled ones marked «لغو شد») and follow-up. Money: every amount of the
// file's payments tab and the balance appear in the PDF as on the site. «سیر درمان» of the file: every surgery work of a session on its own line.
// Price column of the plan table: a line wider than the column is made smaller / wrapped (it ran past the page edge).
// Pages are saved as JPEG in SHOTS for an eye check. Fake patients only.
// Run: node scripts/run-test.mjs tests/plans/full-file-pdf/full-file-pdf.test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
let bad = 0; const J = (x, n = 400) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || path.join(os.tmpdir(), 'pdf2-shots'); fs.mkdirSync(SHOT, { recursive: true });
const h = await A.start(); const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const PE = [];
const login = async role => { const c = await br.newContext({ viewport: { width: 1300, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { c, p } };
// the PDF of a file: every text drawn (in order) and the page images; extra fake prosthesis / appointment / signature data is added in the page
const render = (p, id, extra) => p.evaluate(async ([id, extra]) => {
  const j = await api('pdfFull', { id }); if (extra) {
    const day = n => new Date(Date.now() + n * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10), at = (n, hh = 9) => new Date(Date.parse(day(n) + 'T00:00:00Z') + (hh - 3.5) * 36e5).toISOString();
    const cv = document.createElement('canvas'); cv.width = 600; cv.height = 200; const x = cv.getContext('2d'); x.lineWidth = 5; x.beginPath(); for (let i = 0; i <= 60; i++) x.lineTo(40 + i * 8.5, 100 + 50 * Math.sin(i / 4)); x.stroke();
    const fp = document.createElement('canvas'); fp.width = 160; fp.height = 240; const y = fp.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(0, 0, 160, 240); y.strokeStyle = '#555'; for (let r = 8; r < 100; r += 7) { y.beginPath(); y.ellipse(80, 130, r * .7, r, 0, 0, 7); y.stroke() }
    if (extra.sign) { j.sign = cv.toDataURL('image/png'); j.fprint = fp.toDataURL('image/png'); j.fprintF = 'شست راست' }
    j.appts = (j.appts || []).concat([{ id: 'x1', kind: 'uncover', day: day(-5), time: '09:30', st: 'cancel', doc: 'دکتر نمونه', note: 'بیمار نتوانست بیاید' }, { id: 'x2', kind: 'uncover', day: day(-2), time: '09:30', st: 'done', doc: 'دکتر نمونه' }, { id: 'x3', kind: 'tryin', day: day(12), time: '16:30', st: 'set', doc: 'دکتر پروتز نمونه' }, { id: 'x4', kind: 'other', day: day(-3), time: '12:00', st: 'noshow', doc: 'دکتر نمونه' }]);
    j.pros = { stage: 'tryin', map: { UR6: 'a', LR6: 'a' }, log: [{ at: at(-2, 10), k: 'fail', by: 'دکتر نمونه', note: 'شکست ایمپلنت — دندان LR6' }, { at: at(-1, 16), k: 'impr', by: 'دکتر پروتز نمونه', note: 'قالب‌گیری باز' }, { at: at(0, 9), k: 'impr', rep: 1, by: 'دکتر پروتز نمونه', note: 'قالب دوباره' }] };
    j.labs = [{ created: at(0, 10), st: 'making', data: { for: 'tryin', shade: 'A2' }, due: day(5) }];
  }
  const TX = []; const _T = drawPdfText; drawPdfText = function (c, s) { TX.push(String(s)); return _T.apply(this, arguments) };
  let cap = null; const _j = jpegPDF; jpegPDF = function (pg) { cap = pg; return _j.apply(this, arguments) };
  let blob; try { blob = await fullFilePDF(j) } finally { drawPdfText = _T; jpegPDF = _j }
  const toU = a => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s) };
  return { TX, pages: cap.map(x => toU(x.jpg)), size: blob.size, bal: j.bal || null, nofin: !!j.nofin, money: j.nofin ? null : (() => { const N = getPaymentSummary(j); return [formatToman(N.total), formatToman(N.got), formatToman(N.wait), formatToman(Math.max(0, N.rest))] })() };
}, [id, extra || null]);
try {
  const nm = 'بیمار آزمایشی پرونده', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id) }
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 30000000, by: 'م', note: 'بیعانه' }, sendId: A.uuid() });
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'chq', pos: '', acct: '', part: 'p', amount: 7500000, due: new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), no: '123456', bank: 'ملی', by: 'م', note: '' }, sendId: A.uuid() });
  await h.must('staff', 'toSurgery', { id }); await h.surg(id, nm, false);
  await h.travel(20); { const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, nm, 'surg', h.today(), tk.id) } await h.must('staff', 'toSurgery', { id }); const s2 = await h.surg(id, nm, true);
  const ns = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions.length;
  ok(s2 && s2.ok && ns === 2, 'two surgery sessions recorded on the server (the second repeats the works of the first)', { ns, s2 });

  // ---------- consultant: the full PDF
  { const { c, p } = await login('consultant');
    const R = await render(p, id, { sign: 1 }); R.pages.forEach((b, i) => fs.writeFileSync(path.join(SHOT, `full-${i + 1}.jpg`), Buffer.from(b, 'base64')));
    const X = R.TX.map(t => t.replace(/٬/g, ',')), at = t => X.indexOf(t);
    const order = ['وضعیت پرونده', 'طرح درمان', 'مالی', 'رضایت‌نامه', 'کارهای جراحی', 'کارهای پروتز', 'نوبت‌ها و پیگیری‌ها'].map(at);
    ok(order.every(i => i >= 0) && order.every((v, i) => !i || v > order[i - 1]), 'sections in the owner\'s order: patient → plan → money → consent → surgery → prosthesis → appointments', order);
    ok(X.filter(t => /^جلسه‌ی ۱ جراحی — /.test(t)).length === 1 && X.filter(t => /^جلسه‌ی ۲ جراحی — /.test(t)).length === 1, 'every surgery session has its own sub-title');
    const w1 = X.filter(t => t === 'پایه ایمپلنت').length; ok(w1 >= 2, 'the same work done in two sessions is shown twice (each session its own works table)', w1);
    ok(X.includes('شکست ایمپلنت') && at('شکست ایمپلنت') > at('کارهای جراحی') && at('شکست ایمپلنت') < at('کارهای پروتز'), 'implant failure is a row of the surgery works');
    ok(X.includes('قالب‌گیری') && X.includes('قالب‌گیری (تکرار)') && at('قالب‌گیری (تکرار)') > at('کارهای پروتز'), 'prosthesis: every step on its own row, the repeat too');
    ok(X.some(t => /^سفارش لابراتوار: /.test(t)) && X.includes('در حال ساخت'), 'prosthesis: the lab order with its state');
    const ti = at('نوبت‌ها و پیگیری‌ها');
    ok(X.indexOf('لغو شد', ti) > ti && X.indexOf('بیمار نتوانست بیاید', ti) > ti, 'appointments: the cancelled one is there, marked «لغو شد», with its note');
    ok(X.indexOf('آینده', ti) > ti && X.indexOf('نیامد', ti) > ti && X.indexOf('نوبت جراحی ایمپلنت', ti) > ti && X.indexOf('نوبت امتحان پروتز', ti) > ti, 'appointments: surgery, prosthesis, no-show and future ones in the one table at the end');
    ok(!X.slice(at('کارهای جراحی'), ti).some(t => /^نوبت /.test(t)), 'no appointment rows inside the surgery or prosthesis sections (owner: one table at the end)');
    { const D = X.slice(ti).filter(t => /^[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/.test(t)).map(t => t.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).slice(0, 16));
      ok(D.length >= 6 && D.every((d, i) => !i || d >= D[i - 1]), 'the appointments table is in date order', D) }
    // consent with the signature and fingerprint
    ok(at('امضای بیمار') > at('رضایت‌نامه') && X.includes('اثر انگشت (شست راست)') && !X.some(t => /ثبت نشده است|نمایش داده نمی‌شود/.test(t)), 'consent page: signature box and the fingerprint with its finger');
    ok(X.some(t => /^اینجانب /.test(t)), 'consent page: the consent text');
    // money: the same numbers as the site
    const dg = s => Number(String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d]/g, ''));
    ok(R.bal && dg(R.money[0]) === R.bal.total && dg(R.money[1]) === R.bal.paid && dg(R.money[2]) === R.bal.wait && dg(R.money[3]) === Math.max(0, R.bal.rest) && R.bal.total === 51000000 && R.bal.paid === 30000000 && R.bal.wait === 7500000, 'money: the summary uses the balance the server computes', { bal: R.bal, m: R.money });
    const fi = at('مالی'), ci = at('رضایت‌نامه'), FX = X.slice(fi, ci);
    ok(R.money.map(m => m.replace(/٬/g, ',')).every(m => FX.includes(m)), 'money: final amount, received, cheques waiting and balance drawn as on the site', R.money);
    ok(FX.includes('۳۰,۰۰۰,۰۰۰') && FX.includes('۷,۵۰۰,۰۰۰') && FX.includes('شماره ۱۲۳۴۵۶ · ملی'), 'money: every payment and cheque row (amount, cheque number, bank)');
    // the payments tab of the file: every amount it shows is in the PDF
    const tab = await p.evaluate(async id => { await openFile(id, '', 'pay'); await new Promise(r => setTimeout(r, 1500)); return document.getElementById('pfTab').innerText }, id);
    const am = [...new Set((tab.match(/[۰-۹][۰-۹,٬]{4,}/g) || []).map(s => s.replace(/٬/g, ',')).filter(s => s.includes(',')))];
    const miss = am.filter(a => !X.some(t => t.includes(a)));
    ok(am.length >= 3 && !miss.length, 'every amount of the file\'s payments tab appears in the PDF', { am, miss });
    // «سیر درمان»: each work its own line
    const tl = await p.evaluate(async id => { await openFile(id, '', 'tl'); await new Promise(r => setTimeout(r, 1500)); return [...document.querySelectorAll('#pfBody .tl-i')].filter(x => /جلسه‌ی . جراحی/.test(x.querySelector('b').textContent)).map(x => ({ t: x.querySelector('b').textContent, L: [...x.querySelectorAll('.tl-w li')].map(l => l.textContent), p: !!x.querySelector('p:not([class])') })) }, id);
    ok(tl.length === 2 && tl.every(x => x.L.length >= 3 && !x.p), 'سیر درمان: each surgery session an entry, its works one line each (no run-on paragraph)', tl);
    ok(tl.every(x => x.L.some(l => /^پایه ایمپلنت — بالا راست: ۶[،·] ⁦IZEN⁩[،·] ⁦Ø4 × L10⁩[،·] هیلینگ/.test(l)) && x.L.some(l => /^پایه ایمپلنت — پایین راست: ۶[،·] ⁦IZEN⁩/.test(l))), 'سیر درمان: every implant tooth its own line, in both sessions', tl.map(x => x.L));
    ok(tl.every(x => x.L.some(l => /^نسج سخت \(کشیدن دندان\) — /.test(l))) && tl.every(x => x.L.some(l => /^جراح: /.test(l))), 'سیر درمان: other works and the surgeon on their own lines', tl.map(x => x.L));
    // «سایر خدمات» of a session (m46c): one line each, before the surgeon line; amounts for the consultant
    const oth = await p.evaluate(() => { currentPatientFile.j.surg.sessions[0].oth = [{ t: 'بیوپسی', amt: 2000000 }, { t: 'برداشتن ضایعه', amt: 0 }]; renderFile(); const el = [...document.querySelectorAll('#pfBody .tl-i')].find(x => x.querySelector('b').textContent === 'جلسه‌ی ۱ جراحی'); return [...el.querySelectorAll('.tl-w li')].map(l => l.textContent) });
    { const i1 = oth.findIndex(l => /^سایر خدمات — بیوپسی — ۲[,٬]۰۰۰[,٬]۰۰۰ تومان$/.test(l)), i2 = oth.findIndex(l => l === 'سایر خدمات — برداشتن ضایعه'), ij = oth.findIndex(l => /^جراح: /.test(l));
      ok(i1 > 0 && i2 === i1 + 1 && ij > i2 && oth.filter(l => /بیوپسی/.test(l)).length === 1, 'سیر درمان: each «سایر خدمات» its own line, before the surgeon line, once', oth) }
    await p.evaluate(() => { const el = [...document.querySelectorAll('#pfBody .tl-i')].find(x => x.querySelector('b').textContent === 'جلسه‌ی ۱ جراحی'); el.scrollIntoView({ block: 'start' }) }); await W(300);
    await p.screenshot({ path: path.join(SHOT, 'timeline-1300.png') });
    // price column: lines wider than the column are fitted; lines that fit are unchanged
    const pf = await p.evaluate(() => { const L = [{ t: 'آنکاوری (پارت جراحی): ۲ × ۵۰۰,۰۰۰ = ۱,۰۰۰,۰۰۰', c: '#444', s: 17 }, { t: '۲ دندان با ایمپلنت همین طرح (روکش در ایمپلنت حساب شد)', c: '#444', s: 16 }, { t: '۱,۰۰۰', b: 1 }]; const o = priceFit(L), c = document.createElement('canvas').getContext('2d');
      return { n: o.length, same: o[o.length - 1] === L[2], fit: o.every(x => measurePdfTextWidth(c, x.t, { s: x.s || 20, w: x.b ? 800 : 400 }) <= PDF_COLUMNS.priceW - 28), min: Math.min(...o.map(x => x.s || 20)) } });
    ok(pf.fit && pf.same && pf.min >= 15 && pf.n >= 3, 'price column: every line fits the column (min 15px), a line that fits is the same object', pf);
    await c.close() }

  // ---------- surgery: no money, no signature; consent says so
  { const { c, p } = await login('surgery'); const R = await render(p, id, null); R.pages.forEach((b, i) => fs.writeFileSync(path.join(SHOT, `surgery-${i + 1}.jpg`), Buffer.from(b, 'base64')));
    ok(R.nofin && !R.TX.includes('مالی') && !R.TX.some(t => /تومان/.test(t)), 'surgery login: no money section, no amounts');
    ok(R.TX.includes('رضایت‌نامه') && R.TX.includes('امضا و اثر انگشت بیمار برای این ورود نمایش داده نمی‌شود.'), 'surgery login: consent text without the signature, with a note');
    ok(R.TX.includes('کارهای جراحی') && R.TX.indexOf('کارهای جراحی') < R.TX.indexOf('نوبت‌ها و پیگیری‌ها'), 'surgery login: surgery works then appointments');
    await c.close() }
  { const j = await h.call('doctor', 'pdfFull', { id }); ok(j.ok && j.nofin && !j.pays.length && j.total === 0, 'doctor: pdfFull still without money'); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('FAIL exception', e && e.stack || e); bad++ } finally { await br.close(); h.stop() }
console.log(bad ? `${bad} FAILED` : 'ALL OK'); console.log('shots: ' + SHOT); process.exit(bad ? 1 : 0);
