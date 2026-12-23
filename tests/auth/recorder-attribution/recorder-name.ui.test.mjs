// recorder-name.ui.test.mjs (page + server), work item who1: the recorder's name on the page — the full PDF (payments, surgery session, appointments,
// follow-ups), the manager's change log (the account's name; a shared password says «رمز مشترک» once, without a second role label), the file's
// «همه‌ی توضیح‌ها» list; old rows without a recorder show exactly what they showed before. Screens in SHOTS. Fake patients only.
// Run: node scripts/run-test.mjs tests/auth/recorder-attribution/recorder-name.ui.test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || path.join(os.tmpdir(), 'who1-shots'); fs.mkdirSync(SHOT, { recursive: true });
const h = await A.start(); const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const PE = [];
const login = async role => { const c = await br.newContext({ viewport: { width: 1300, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { c, p } };
const PWC = 'who1ui-cons-pw-12', NC = 'مشاور شخصی نمونه';
try {
  ok((await h.call('manager', 'userSave', { u: { name: NC, role: 'consultant', pw: PWC } })).ok, 'a personal consultant account');
  const nm = 'بیمار آزمایشی ثبت‌کننده', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id) }
  const r1 = await h.call(null, 'payAdd', { password: PWC, id, pid: 'w-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 30000000, by: 'م', note: 'بیعانه' }, sendId: A.uuid() });
  ok(r1 && r1.ok, 'payment by the personal consultant', r1);
  await h.must('consultant', 'payAdd', { id, pid: 'w-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'نام تایپی', note: 'ردیف قدیمی' }, sendId: A.uuid() });
  await h.must('staff', 'toSurgery', { id }); await h.surg(id, nm, true);
  // an old row (before who1): no recorder
  h.sql(`update pays set wrec=NULL where plan='${id}' and amount=5000000`);
  const { c, p } = await login('manager');
  // ---------- the full PDF
  const R = await p.evaluate(async id => { const j = await api('pdfFull', { id }); const TX = []; const _T = drawPdfText; drawPdfText = function (c, s) { TX.push(String(s)); return _T.apply(this, arguments) };
    let cap = null; const _j = jpegPDF; jpegPDF = function (pg) { cap = pg; return _j.apply(this, arguments) };
    try { await fullFilePDF(j) } finally { drawPdfText = _T; jpegPDF = _j }
    const toU = a => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s) };
    return { TX, pages: cap.map(x => toU(x.jpg)) } }, id);
  R.pages.forEach((b, i) => fs.writeFileSync(path.join(SHOT, `pdf-${i + 1}.jpg`), Buffer.from(b, 'base64')));
  const X = R.TX.join('\n');
  ok(X.includes('ثبت: ' + NC), 'PDF payments: the personal consultant\'s payment says «ثبت: ' + NC + '»', R.TX.filter(t => /ثبت/.test(t)).slice(0, 12));
  ok(R.TX.some(t => /^جلسه‌ی ۱ جراحی — .* · ثبت: .+/.test(t)), 'PDF: the surgery session sub-title carries «ثبت: …»', R.TX.filter(t => /^جلسه‌ی/.test(t)));
  ok(/ثبت: .*\(رمز مشترک\)/.test(X), 'PDF: a shared password is shown as «… (رمز مشترک)»');
  ok(R.TX.filter(t => /ثبت: /.test(t)).length >= 3, 'PDF: appointments / follow-ups carry the recorder too', R.TX.filter(t => /ثبت: /.test(t)).length);
  // ---------- the change log
  await p.evaluate(() => { showExtra('users') }); await p.waitForFunction(() => document.querySelector('#uaList .item'), null, { timeout: 30000 }).catch(() => {});
  const ul = await p.$eval('#uaList', e => e.innerText).catch(() => '');
  ok(ul.includes(NC), 'change log: the account\'s name on its rows', ul.slice(0, 300));
  ok(/رمز مشترک/.test(ul) && !/رمز مشترک\)\s*·\s*(مدیر|منشی|مشاور)/.test(ul), 'change log: a shared password reads «<نقش> (رمز مشترک)» once, no second role label', ul.slice(0, 400));
  await p.evaluate(() => document.querySelector('#uaList').scrollIntoView()); await (await p.$('#uaList')).screenshot({ path: path.join(SHOT, 'change-log.png') });
  const ov = await p.evaluate(() => [...document.querySelectorAll('#uaList .item')].slice(0, 30).filter(e => e.scrollWidth > e.clientWidth + 2).length);
  ok(ov === 0, 'change log: no row runs over its box', ov);
  // ---------- the file's notes list (old row: shows exactly the old text)
  await p.evaluate(([id, nm]) => openFile(id, nm), [id, nm]); await p.waitForSelector('[data-pft="cm"]', { timeout: 30000 }); await p.click('[data-pft="cm"]'); await W(1500);
  const cm = await p.$$eval('.m42bc', L => L.filter(e => /پرداخت/.test(e.innerText)).map(e => e.querySelector('small').innerText));
  await p.screenshot({ path: path.join(SHOT, 'notes.png'), fullPage: false });
  ok(cm.some(t => t.includes(NC)) && cm.some(t => t.includes('نام تایپی') && !/ثبت:/.test(t)), 'notes list: the personal payment shows the account; the old row (no recorder) shows its old text', cm);
  await c.close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('FAIL exception ' + (e && e.stack || e)); bad++ }
finally { await br.close(); h.stop() }
console.log('shots: ' + SHOT); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
