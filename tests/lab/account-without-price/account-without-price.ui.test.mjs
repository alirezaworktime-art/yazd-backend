// account-without-price.ui.test.mjs (server and page): a lab order moved to an account that has no price for its work keeps its amount, with a warning; an account with a
// price is priced as before; the manual lines, the discount and a typed amount stay too.  Run: WORKER=<bundle> node account-without-price.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
import { start, uuid, PW } from '../../harness/audit/A.mjs';
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const h = await start(), M5 = (op, b = {}) => h.must('lab', 'lab5', Object.assign({ op }, b)); let br;
try {
  const D = await h.must('lab', 'labDefs', {}), dep = D.depts.filter(d => !/طراح|اسکن|ارسال|خروج/.test(d.name) && !((d.flags || {}).upload || (d.flags || {}).test || (d.flags || {}).single)).slice(0, 2).map(d => ({ d: d.id }));
  const proc = (await h.must('lab', 'labDefs', { op: 'proc', x: { name: 'پروسه آزمون', steps: dep } })).id, wt = (await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'کار یک', proc } })).id, w2 = (await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'کار دو', proc } })).id;
  const list = async (name, items) => (await M5('plistSave', { x: { name, items } })).id, acc = async (name, plist) => (await M5('acctSave', { x: { name, kind: 'clinic', plist } })).id;
  const A1 = await acc('مرکز یک', await list('لیست یک', [{ n: 'یک', u: 'tooth', p: 1000000, w: [wt] }])), A2 = await acc('مرکز دو', await list('لیست دو', [{ n: 'یک', u: 'tooth', p: 1300000, w: [wt] }])), A3 = await acc('مرکز سه', await list('لیست سه', [{ n: 'دو', u: 'tooth', p: 900000, w: [w2] }])), A4 = await acc('مرکز چهار', '');
  const mk = async parts => { const r = await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic: 'مرکز یک', acct: A1, lid: uuid(), order: { for: 'tryin', teeth: ['UR5', 'UR4', 'UR3'], note: '' } }); await h.must('lab', 'labStart', Object.assign({ lid: r.id, wt, proc }, parts ? { parts } : {})); await M5('inv', { lid: r.id }); return r.id };
  const rows = lid => h.sql(`select id, acct, total, sum, disc, vat, lines, note from lab_inv where lab='${lid}' and st<>'void' order by no`), money = r => JSON.stringify([r.total, r.sum, r.disc, r.vat, r.lines]), edit = (lid, x) => M5('edit', { lid, x });
  let l = await mk(), b = rows(l)[0], r = await edit(l, { acct: A3 }), n = rows(l)[0];
  ok(b.total === 3000000 && n.acct === A3 && money(n) === money(b), 'an account whose list lacks this work: the order moves, the amount stays', n); ok(/مرکز سه/.test(r.warn || '') && /قیمت ندارد/.test(r.warn || '') && /۳٬۰۰۰٬۰۰۰/.test(r.warn || ''), 'with a warning that names the account and the amount', r); ok(/قیمت ندارد/.test(n.note || ''), 'and a note on the row of the ledger', n.note);
  r = await edit(l, { acct: A4 }); n = rows(l)[0]; ok(money(n) === money(b) && n.acct === A4 && r.warn && n.note.split('قیمت ندارد').length === 2, 'an account without a price list: the same, the note once', [r, n]);
  r = await edit(l, { acct: A2 }); ok(rows(l)[0].total === 3900000 && !r.warn, 'an account with a price: priced from its list as before', [r, rows(l)[0]]);
  l = await mk(); b = rows(l)[0]; await M5('invSet', { id: b.id, lines: JSON.parse(b.lines).concat([{ t: 'اضافه', q: 1, p: 500000, u: 'item' }]), disc: 300000, note: 'توافق' }); b = rows(l)[0]; r = await edit(l, { acct: A3 }); n = rows(l)[0]; ok(b.total === 3200000 && money(n) === money(b) && r.warn && /توافق/.test(n.note), 'extra line, discount and note stay', [r, n]);
  l = await mk(); b = rows(l)[0]; await M5('mset', { id: b.id, sum: 2500000, dpct: 0 }); b = rows(l)[0]; r = await edit(l, { acct: A3 }); ok(b.total === 2500000 && money(rows(l)[0]) === money(b) && r.warn, 'a typed amount stays', [r, rows(l)[0]]);
  l = await mk([{ wt, teeth: ['UR5', 'UR4'] }, { wt, teeth: ['UR3'] }]); const m0 = rows(l).map(money).join(); r = await edit(l, { acct: A3 }); ok(rows(l).length === 2 && rows(l).map(money).join() === m0 && rows(l).every(x => x.acct === A3) && r.warn, 'an order in parts: every row', [r, rows(l)]);
  const bal = a => h.sql(`select coalesce(sum(total),0) s from lab_inv where acct='${a}' and st<>'void'`)[0].s; ok(bal(A3) === 3200000 + 2500000 + 3000000, 'the new account owes exactly what the orders cost', bal(A3));
  // the page: the warning stays until it is read
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const vw of [390, 1366]) { l = await mk(); const c = await br.newContext({ viewport: { width: vw, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, q => q.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
    await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', PW.lab); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    await p.evaluate(i => { openLabOrderEditor(i) }, l); await W(1500); await p.evaluate(a => { const s = [...document.querySelectorAll('#uxAskSh select')].find(e => [...e.options].some(o => o.value === a)); s.value = a; s.dispatchEvent(new Event('change', { bubbles: true })) }, A3); await p.click('#uxAskOk'); await W(7500);
    const k = await p.evaluate(() => { const e = [...document.querySelectorAll('.sheet,dialog,[role=dialog]')].find(x => !x.hidden && x.getClientRects().length && /قیمت ندارد/.test(x.textContent)); if (!e) return null; const q = (e.firstElementChild || e).getBoundingClientRect(); return { t: e.innerText, in: q.left >= 0 && q.right <= innerWidth + 1, page: document.documentElement.scrollWidth <= innerWidth } });
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/lab-noprice-' + vw + '.png' });
    ok(k && /مبلغ سفارش را بررسی کنید/.test(k.t) && k.in && k.page && rows(l)[0].total === 3000000, vw + ' the warning is a message that waits to be read', k); await c.close() }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
