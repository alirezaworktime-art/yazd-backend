// duplicate-cheques.test.mjs (audit payments/1): two real cheques with the same plan, due date and amount (other number / part) are both recorded;
// a resend of the same cheque is still one row; an existing id with another number, bank or part is refused, never «ok, dup»;
// the installment calculator counts a cheque as recorded only when the server wrote it. Server part, then the page in a browser.
// Run: node scripts/run-test.mjs tests/finance/duplicate-cheques/duplicate-cheques.test.mjs
import { createRequire } from 'node:module';
import { FE } from '../../harness/frontend-dir.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const rows = id => h.sql(`select id, part, amount, due, no, bank, st, note from pays where plan='${id}' and kind='chq' and st<>'del' order by due, no`);
const sum = id => rows(id).reduce((s, r) => s + Number(r.amount), 0);
const rest = async id => (await h.call('consultant', 'get', { id })).bal.rest;
const OTHER = /قبلاً با شماره، بانک یا پارت دیگری ثبت شده است/, AMT = /قبلاً با مبلغ یا نوع دیگری ثبت شده است/;
const chq = (id, pid, o, sendId) => h.call('staff', 'payAdd', { id, pid, pay: Object.assign({ kind: 'chq', part: 's', amount: 10000000, due: '2026-12-22', no: '10000', bank: 'ملی', note: 'قسط ۱ از ۶' }, o), sendId: sendId || uuid() });

/* ---- server ---- */
// A) an id that already holds a cheque (the old page's id: plan + due + amount) and a cheque with another number / bank / part
const a = await mk('بیمار اقساط یک'), pa = ('ic-' + a + '-2026-12-22-10000000').slice(0, 60), r0 = await rest(a);
let q = await chq(a, pa, {}); ok(q.ok && !q.dup && rows(a).length === 1, 'first cheque is recorded', q);
const one = JSON.stringify(rows(a));
q = await chq(a, pa, {}); ok(q.ok && q.dup === true && q.id === pa && JSON.stringify(rows(a)) === one, 'the same cheque sent again (retry, new sendId): ok + dup, still one row', q);
{ const sid = uuid(); const x = await chq(a, pa, {}, sid), y = await chq(a, pa, {}, sid); ok(x.ok && y.ok && JSON.stringify(rows(a)) === one, 'double tap (same sendId): still one row', [x, y]) }
q = await chq(a, pa, { no: '۱۰۰۰۰' }); ok(q.ok && q.dup === true, 'the same number typed with Persian digits is the same cheque', q);
q = await chq(a, pa, { no: '20000', part: 'p' }); ok(!q.ok && OTHER.test(q.error || ''), 'same id, other number and part: refused with a clear message, not «ok, dup»', q);
q = await chq(a, pa, { no: '20000' }); ok(!q.ok && OTHER.test(q.error || ''), 'same id, other number only: refused', q);
q = await chq(a, pa, { bank: 'ملت' }); ok(!q.ok && OTHER.test(q.error || ''), 'same id, other bank only: refused', q);
q = await chq(a, pa, { part: 'p' }); ok(!q.ok && OTHER.test(q.error || ''), 'same id, other part only: refused', q);
ok(JSON.stringify(rows(a)) === one && await rest(a) === r0 - 10000000, 'the refused requests changed nothing: the first cheque and the balance are as they were', [rows(a), await rest(a)]);
q = await chq(a, pa, { amount: 12000000 }); ok(!q.ok && AMT.test(q.error || ''), 'unchanged: same id with another amount keeps its old error', q);
q = await chq(a, pa, { due: '2027-01-21' }); ok(!q.ok && AMT.test(q.error || ''), 'unchanged: same id with another due date keeps its old error', q);
// B) two batches whose ids differ (what the page sends now): 6 + 6 cheques, same dates and amounts
const b = await mk('بیمار اقساط دو'), dues = ['2026-12-22', '2027-01-21', '2027-02-20', '2027-03-21', '2027-04-21', '2027-05-22'], rb = await rest(b);
for (const [part, n0] of [['s', '1000'], ['p', '2000']]) for (let i = 0; i < 6; i++) await h.must('staff', 'payAdd', { id: b, pid: 'ic-' + part + i + '-' + b, pay: { kind: 'chq', part, amount: 10000000, due: dues[i], no: n0 + i, bank: 'ملی', note: `قسط ${i + 1} از 6` }, sendId: uuid() });
ok(rows(b).length === 12 && sum(b) === 120000000 && await rest(b) === rb - 120000000, 'surgery part + prosthesis part, same dates and amounts: 12 rows, 120,000,000, balance follows', [rows(b).length, sum(b), await rest(b)]);
ok(rows(b).filter(r => r.part === 'p').map(r => r.no).join() === '20000,20001,20002,20003,20004,20005', 'the second batch (prosthesis part, numbers 20000-20005) is in the file', rows(b).map(r => r.part + r.no));
// C) neighbours that must not change: cash under an id, a cheque without an id, a cheque entered again after it was deleted
const c = await mk('بیمار اقساط سه'), cash = (part, note) => h.call('staff', 'payAdd', { id: c, pid: 'x-' + c, pay: { kind: 'cash', pos: '', acct: '', part, amount: 3000000, by: 'پذیرش', note }, sendId: uuid() });
q = await cash('s', 'یک'); const q2 = await cash('p', 'دو'); ok(q.ok && !q.dup && q2.ok && q2.dup === true && h.sql(`select count(*) n from pays where plan='${c}' and st<>'del'`)[0].n === 1, 'unchanged: a cash payment sent again under its id is «ok, dup» (one row)', [q, q2]);
for (const no of ['31', '32']) await h.must('staff', 'payAdd', { id: c, pay: { kind: 'chq', part: 's', amount: 5000000, due: '2027-01-21', no, bank: 'ملی', note: 'دستی' }, sendId: uuid() });
ok(rows(c).length === 2, 'unchanged: cheques typed one by one (no id) with the same date and amount are two rows', rows(c));
const pc = 'cq-' + c + '-s0'; q = await chq(c, pc, { no: '41' }); const amt0 = sum(c);
await h.must('accountant', 'paySet', { pid: pc, st: 'del', note: 'اشتباه', sendId: uuid() });
q = await chq(c, pc, { no: '42' }); ok(q.ok && !q.dup && /-r1$/.test(q.id) && sum(c) === amt0, 'unchanged: entered again after a delete (other number) is a new row', q);
q = await chq(c, pc, { no: '42' }); ok(q.ok && q.dup === true && /-r1$/.test(q.id) && sum(c) === amt0, 'that re-entered cheque sent again: ok + dup', q);
q = await chq(c, pc, { no: '43' }); ok(!q.ok && OTHER.test(q.error || '') && sum(c) === amt0, 'another number under the re-entered id: refused, not «ok, dup»', q);
{ const x = h.sql(`select amount, no, st from pays where id='${pc}'`)[0]; ok(x.st === 'del' && x.no === '41' && x.amount === 10000000, 'the deleted row is kept as it was', x) }
// D) the id changed shape: a cheque written by the old page (id = plan + due + amount, every installment cheque in the live database) and the
//    same cheque sent by the new page (id = key with number and part) is one cheque; another number / part / bank is still a second cheque
{ const fs = await import('node:fs'); const src = fs.readFileSync(FE + '/src/app/scripts/ui/unusual-input-checks.js', 'utf8');
  const hashText = eval(src.match(/const hashText=(.*?);\n/s)[1]); // the page's own key, so the test follows the real id
  const newId = (plan, due, amount, part, no) => ('ic-' + hashText([plan, due, amount, part || '', String(no || '').trim()].join('|')) + '-' + plan).slice(0, 60);
  const oldId = (plan, due, amount) => ('ic-' + plan + '-' + due + '-' + amount).slice(0, 60);
  const e = await mk('بیمار اقساط پنج'), e0 = await rest(e), now = new Date().toISOString(), po = oldId(e, '2026-12-22', 10000000);
  h.sql(`insert into pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd) values ('${po}','${e}','x','chq','s',10000000,'2026-12-22','10000','ملی','wait','${now}','پذیرش','قسط ۱ از ۳','${now}')`);
  const old1 = JSON.stringify(h.sql(`select * from pays where id='${po}'`));
  q = await chq(e, newId(e, '2026-12-22', 10000000, 's', '10000'), {});
  ok(q.ok && q.dup === true && q.id === po && rows(e).length === 1 && await rest(e) === e0 - 10000000, 'old-page row + the same cheque from the new page: ok + dup with the id of the old row, one row, counted once', [q, rows(e).map(r => r.id + ' ' + r.no), await rest(e)]);
  q = await chq(e, newId(e, '2026-12-22', 10000000, 's', '10000'), { no: '۱۰۰۰۰' }); ok(q.ok && q.dup === true && rows(e).length === 1, 'the same with Persian digits: still one row', q);
  ok(JSON.stringify(h.sql(`select * from pays where id='${po}'`)) === old1, 'the old row is not rewritten', 0);
  q = await chq(e, newId(e, '2026-12-22', 10000000, 's', '10001'), { no: '10001' }); ok(q.ok && !q.dup && rows(e).length === 2, 'another number (same date and amount) from the new page: a second cheque', q);
  q = await chq(e, newId(e, '2026-12-22', 10000000, 'p', '10000'), { part: 'p' }); ok(q.ok && !q.dup && rows(e).length === 3, 'the same number for the other part: a second cheque', q);
  q = await chq(e, newId(e, '2026-12-22', 10000000, 's', '10000'), { bank: 'ملت' }); ok(q.ok && !q.dup && rows(e).length === 4 && await rest(e) === e0 - 40000000, 'the same number of another bank: a second cheque; balance follows 4 rows', [q, await rest(e)]);
  // the other way round (page rolled back): the new-shape row and the same cheque under the old id
  q = await chq(e, newId(e, '2027-01-21', 10000000, 's', '10002'), { no: '10002', due: '2027-01-21' }); const n1 = q.id;
  q = await chq(e, oldId(e, '2027-01-21', 10000000), { no: '10002', due: '2027-01-21' }); ok(q.ok && q.dup === true && q.id === n1 && rows(e).length === 5, 'new-page row + the same cheque under the old id: ok + dup, one row', q);
  // a deleted old row is not a twin: the cheque entered again is written
  const pd = oldId(e, '2027-02-20', 10000000); await chq(e, pd, { no: '10003', due: '2027-02-20' });
  await h.must('accountant', 'paySet', { pid: pd, st: 'del', note: 'اشتباه', sendId: uuid() });
  q = await chq(e, newId(e, '2027-02-20', 10000000, 's', '10003'), { no: '10003', due: '2027-02-20' }); ok(q.ok && !q.dup && rows(e).length === 6 && rows(e).filter(r => r.no === '10003').length === 1 && await rest(e) === e0 - 60000000, 'after the old row was deleted the same cheque is recorded again (one live row)', [q, rows(e).length, await rest(e)]);
  // other ids are not matched: the consultant sheet (cq-…) keeps writing by its own id
  const g = await mk('بیمار اقساط شش');
  await chq(g, 'cq-' + g + '-s0', { no: '51' }); q = await chq(g, 'cq-' + g + '-s1', { no: '51' }); ok(q.ok && !q.dup && rows(g).length === 2, 'unchanged: ids that are not installment ids are compared by id only', q); }

/* ---- page: the installment calculator in the patient file ---- */
const d = await mk('بیمار اقساط چهار');
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const PE = [];
try {
  const cx = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', A.PW.staff); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  await p.evaluate(id => openFile(id, 'بیمار اقساط چهار', 'pay'), d); await W(2200);
  const pids = []; p.on('request', r => { try { const j = JSON.parse(r.postData() || '{}'); if (j.action === 'payAdd' && j.pay && j.pay.kind === 'chq') pids.push(j.pid || '') } catch (e) { } });
  const batch = async (part, nos, bank) => {
    if (part === 'p' && await p.$('#pfSheet [data-prosmoney][aria-expanded="false"]')) { await p.click('#pfSheet [data-prosmoney]'); await W(400) } // reception: the prosthesis part is behind «علی‌الحساب پارت پروتز»
    for (const sel of ['[data-ux6pay="open"]', '[data-ux6pm="multi"][aria-pressed="false"]']) if (await p.$('#pfSheet ' + sel)) { await p.click('#pfSheet ' + sel); await W(400) } // «＋ دریافت پرداخت» › «چند چک ماهانه»
    await p.evaluate(() => { document.getElementById('toast').textContent = '' });
    await p.fill('#ic_total', '30000000'); await p.fill('#ic_pre', ''); await p.fill('#ic_n', '3'); await p.fill('#ic_bank', bank); await p.click(`#pfSheet [data-icp="${part}"]`);
    for (let i = 0; i < nos.length; i++) await p.fill(`#pfSheet [data-icno="${i}"]`, nos[i]);
    await p.click('#icGo'); await W(2600);
    return p.evaluate(() => ({ toast: document.getElementById('toast').textContent, msg: (document.getElementById('icMsg') || {}).textContent || '', err: ((document.getElementById('icMsg') || {}).className || '').includes('err') })) };
  let s = await batch('s', ['101', '102', '103'], 'ملی');
  ok(/۳ چک ثبت شد\.$/.test(s.toast) && rows(d).length === 3 && sum(d) === 30000000, 'page: 3 cheques of the surgery part are recorded, «۳ چک ثبت شد.»', [s, rows(d)]);
  s = await batch('p', ['201', '202', '203'], 'ملی');
  ok(/۳ چک ثبت شد\.$/.test(s.toast) && rows(d).length === 6 && sum(d) === 60000000, 'page: 3 cheques of the prosthesis part with the same dates and amounts are recorded too (6 rows, 60,000,000)', [s, rows(d)]);
  ok(rows(d).filter(r => r.part === 'p').map(r => r.no).join() === '201,202,203' && rows(d).filter(r => r.part === 's').map(r => r.no).join() === '101,102,103', 'page: every number is in the file under its part', rows(d).map(r => r.part + r.no));
  ok(pids.length === 6 && new Set(pids).size === 6 && pids.every(x => /^ic-/.test(x) && x.length <= 60 && x.endsWith(d)), 'page: every cheque has its own id (number and part are in it), within 60 characters', pids);
  s = await batch('s', ['104', '105', '106'], 'ملی');
  ok(/۳ چک ثبت شد\.$/.test(s.toast) && rows(d).length === 9, 'page: a second set for the same part with other numbers is recorded (9 rows)', [s, rows(d).length]);
  const before = JSON.stringify(rows(d));
  s = await batch('p', ['201', '202', '203'], 'ملی');
  ok(/چک تازه‌ای ثبت نشد؛ چک ۱، ۲، ۳ از قبل در پرونده بود\./.test(s.toast) && !/۳ چک ثبت شد/.test(s.toast) && JSON.stringify(rows(d)) === before, 'page: the same three cheques sent again are not doubled and the page does not say they were recorded now', [s, rows(d).length]);
  ok(pids.length === 12 && pids.slice(9).join() === pids.slice(3, 6).join(), 'page: a resend of a cheque uses the same id', pids);
  s = await batch('p', ['201', '202', '204'], 'ملی');
  ok(/۱ چک ثبت شد؛ چک ۱، ۲ از قبل در پرونده بود\./.test(s.toast) && rows(d).length === 10 && rows(d).some(r => r.no === '204' && r.part === 'p'), 'page: two old + one new cheque: only the new one is counted as recorded', [s, rows(d).length]);
  const b10 = JSON.stringify(rows(d));
  s = await batch('p', ['201', '202', '204'], 'ملت');
  ok(s.err && /^چک ۱ تا ۳ ثبت نشد: /.test(s.msg) && OTHER.test(s.msg) && !/چک ثبت شد/.test(s.toast) && JSON.stringify(rows(d)) === b10, 'page: the same numbers with another bank: the page names the cheques that were not recorded; nothing changes', [s, rows(d).length]);
  ok(!PE.length, 'no page error', PE);
} finally { await br.close() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); await h.stop?.(); process.exit(bad ? 1 : 0);
