// discount-follows-surgery-work.test.mjs (server): «نقد جراحی با تخفیف» is the percent of the surgery work done —
// B given before the end of the surgery, then less (or more) work; A given afterwards, then the session corrected: same day, by the manager, its counts, removed,
// recorded again, stopped and continued; P a patient who has paid; W money forgiven at a settlement stays apart; C a closed accounting period; O a discount recorded
// by an earlier version. After every step the file, the invoices, the ledger and the debtors agree to the toman. Run: WORKER=<bundle> node discount-follows-surgery-work.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.surgSave[0].req.id;
const part = async (t, f) => { try { await f(); } catch (e) { ok(false, t + ' stopped: ' + String(e.stack).slice(0, 500)); } };
const file = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id; };
const refer = async id => { await h.call('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id); return h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'منشی' }); };
/* a session: two bases by default; x = { oth, othx, actual, finish, n, st, teeth } */
const sess = (id, x) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)), T = x.teeth || ['UR6', 'LR6'], s = q.session; delete q.action; s.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.pm = 1; q.dupOk = 1;
  q.finish = x.finish !== false; if (!q.finish) { s.last = 0; q.last = 0; } s.s.imp.sel = T; s.s.crw.sel = T; s.s.ext.sel = []; s.st = x.st || {}; s.imp = Object.fromEntries(T.map(t => [t, { ...REC.surgSave[0].req.session.imp.UR6, ht: 'cover' }]));
  if (x.oth) s.oth = x.oth; if (x.othx) s.othx = x.othx; q.planned = 51 * M; q.actual = x.actual; q.prs = x.prs != null ? x.prs : T.length * 10.5 * M; if (x.n) q.n = x.n; return q; };
const ledger = async id => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b); };
const file$ = async id => (await h.must('consultant', 'get', { id })).bal;
const invs = id => h.sql(`select id, day, by, total, discC, discD, net, cd, lines from fin_inv where plan='${id}' and st='ok' order by day, no`).map(v => ({ ...v, L: JSON.parse(v.lines), cd: JSON.parse(v.cd || 'null') }));
const events = id => h.sql(`select kind, title, detail from events where plan='${id}' order by at`);
const SG = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), amt = id => Number((SG(id).m52d || {}).amt) || 0;
const disc = (id, op) => h.must('staff', 'm52SurgDisc', { id, op, by: 'منشی' }), exact = id => h.sql(`update plans set data=json_set(data,'$.pay.exact',1) where id='${id}'`);
const fix = (id, x) => h.must('manager', 'surgFix', { ...sess(id, x), exact: 1, at0: 1, by: 'مدیر' }), edit = (id, x) => h.must('surgery', 'surgEdit', { ...sess(id, x), exact: 1 }), save = (id, x) => h.must('surgery', 'surgSave', { ...sess(id, x), exact: 1 });
const posted = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l join fin_doc d on d.id=l.doc where d.src='cdd' and d.ref like '${id}:%' and l.live=1 and l.acc='4201'`)[0].b), vouchers = id => h.sql(`select id, day from fin_doc where src='cdd' and ref like '${id}:%' order by at`);
const paid = id => Number(h.sql(`select coalesce(sum(amount),0) a from pays where plan='${id}' and st='ok'`)[0].a), held = id => invs(id).reduce((a, v) => a + ((v.cd || {}).a || 0), 0), fees = id => invs(id).flatMap(v => v.L).reduce((a, l) => a + (Number(l.fee) || 0), 0);
const pay = (id, a) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: a, by: 'م', note: '' }, sendId: uuid() });
const lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
/* the discount of the file is want; the file, the invoices with what was posted, the ledger and the debtors say the same */
const agree = async (id, want, t, x = {}) => { const g = SG(id), L = await ledger(id), b = (await h.must('consultant', 'get', { id })).bal, I = invs(id).reduce((a, v) => a + Number(v.total) - Number(v.discC) - Number(v.discD), 0), D = (await h.must('accountant', 'accReport', {})), dl = (D.debt || []).find(z => z.id === id), cl = (D.cred || []).find(z => z.id === id);
  const total = Number(h.sql(`select total from plans where id='${id}'`)[0].total) + (Number(g.diff) || 0) - want - (x.forgiven || 0), got = paid(id);
  const c = { amt: amt(id) === want, waived: (Number(g.waived) || 0) === want + (x.forgiven || 0), books: held(id) + posted(id) === want, ledger: L === I - posted(id) - got, file: b.total === total && b.rest === total - got && b.credit === Math.max(0, got - total), list: (dl ? dl.rest : 0) === Math.max(0, b.rest) && (cl ? cl.credit : 0) === b.credit };
  ok(Object.values(c).every(Boolean), t, { c, want, amt: amt(id), waived: g.waived, held: held(id), posted: posted(id), L, I, got, b, total, dl, cl }); };
await h.must('accountant', 'finSync', {});
const DOC = h.sql("select id, name from fin_payee where kind<>'clinic'"), alv = DOC.find(d => /علوی/.test(d.name));
h.sql(`insert or replace into fin_fee (svc, payee, amount) select id, '${alv.id}', 1000000 from fin_svc where cat='s' and name not like '%هیلینگ%'`);
const one = ['UR6'], three = ['UR6', 'LR6', 'UL6'], st = { imp: { UR6: alv.name, LR6: alv.name } };

/* ===== B: given before the end ===== */
for (const ex of [0, 1]) await part('B' + ex, async () => { const k = ex ? ' (to the toman)' : ' (earlier rounding)', id = await file('پیش از پایان ' + ex); if (ex) exact(id); await refer(id);
  await save(id, { actual: 20 * M, finish: false, teeth: one, st }); const g0 = (await disc(id, 'on')).amt; ok(g0 > 0 && amt(id) === g0, 'B given while the surgery goes on: of the plan' + k, g0);
  await h.travel(1); await refer(id); await save(id, { actual: 20 * M + 10.5 * M + 1234567, teeth: ['LR6'], st }); /* prs of the page: one tooth, 10.5M */
  const base = 21234567, want = ex ? Math.round(base * 0.05) : 1 * M; await agree(id, want, 'B less work at the end: the percent of the work done' + k); const F = fees(id);
  ok(events(id).filter(e => e.kind === 'm52SurgDisc').length === 2, 'B it is in the history of the file' + k);
  await fix(id, { n: 2, actual: 80 * M, teeth: ['LR6'], st }); await agree(id, g0, 'B more work than planned: never more than was given' + k); ok(fees(id) === F, 'B the doctor shares are the same' + k, [F, fees(id)]);
  await fix(id, { n: 2, actual: 20 * M + 10.5 * M + 1234567, teeth: ['LR6'], st }); await agree(id, want, 'B corrected back: the same amount again' + k);
  await disc(id, 'off'); await agree(id, 0, 'B taken off: nothing is left' + k); });

/* ===== A: given afterwards ===== */
for (const ex of [0, 1]) await part('A' + ex, async () => { const k = ex ? ' (to the toman)' : ' (earlier rounding)', R = v => ex || v < M ? Math.round(v) : Math.round(v / M) * M, id = await file('بعد از جراحی ' + ex); if (ex) exact(id); await refer(id); const A = s => s * M + 21 * M; /* two teeth: 21M prosthesis inside */
  await save(id, { actual: A(30), st }); await disc(id, 'on'); await agree(id, R(1.5 * M), 'A given after the surgery' + k); const F = fees(id);
  await edit(id, { n: 1, actual: 76.5 * M, teeth: three, st }); await agree(id, R(45 * M * 0.05), 'A edited the same day, a third tooth' + k);
  await edit(id, { n: 1, actual: 76.5 * M, teeth: three, st }); await agree(id, R(45 * M * 0.05), 'A the same edit again: the same' + k);
  await edit(id, { n: 1, actual: A(28) + 700001, st }); await agree(id, R(28700001 * 0.05), 'A edited the same day, less work' + k);
  await h.travel(1); const f1 = { n: 1, actual: A(11), st }; await fix(id, f1); await agree(id, R(11 * M * 0.05), 'A corrected by the manager, less work' + k); await fix(id, f1); await agree(id, R(11 * M * 0.05), 'A the same correction again: the same' + k);
  ok(fees(id) === F, 'A the doctor shares are the same' + k, [F, fees(id)]); await disc(id, 'off'); await agree(id, 0, 'A taken off' + k); await disc(id, 'on'); await agree(id, R(11 * M * 0.05), 'A given again' + k); });
await part('counts', async () => { const id = await file('تعداد آنکاوری'); exact(id); h.sql(`update plans set data=json_set(data,'$.pay.unc','1000000') where id='${id}'`); await refer(id); const q = sess(id, { actual: 51 * M, st }); await h.must('surgery', 'surgSave', { ...q, exact: 1, session: { ...q.session, ucv: 1 }, cnt: 1 }); await disc(id, 'on'); const a = amt(id), g = SG(id);
  const r = await h.call('staff', 'surgCounts', { id, n: 1, uc: 5, delta: 3 * M, exact: 1, by: 'منشی', sendId: uuid() }); ok(r.ok && Number(SG(id).actual) === Number(g.actual) + 3 * M && amt(id) === a + 150000 && held(id) === amt(id), 'counts: the uncovery number changed, the discount follows', { r, a, now: amt(id), held: held(id) }); });
await part('remove', async () => { const id = await file('حذف جلسه'), two = { actual: 51 * M, prs: 21 * M, teeth: ['LR6'], st }; exact(id); await refer(id); await save(id, { actual: 25.5 * M, finish: false, teeth: one, st }); await h.travel(1); await refer(id); await save(id, two);
  await disc(id, 'on'); const a = amt(id), g = SG(id); ok(a === 1.5 * M, 'remove: given of both sessions', a);
  await h.must('manager', 'surgDrop', { id, n: 2, by: 'مدیر', why: 'ثبت تکراری در آزمون', sendId: uuid() }); let s = SG(id); ok(!s.finished && held(id) <= amt(id) && Number(s.waived) === amt(id) && s.sessions.length === 1, 'remove: the surgery is open again, file and books keep one discount', { m: s.m52d, w: s.waived, held: held(id) });
  await h.travel(1); await refer(id); await save(id, two); await agree(id, a, 'remove: recorded again — the same discount as before the removal'); });
await part('stop', async () => { const id = await file('توقف و ادامه'); exact(id); await refer(id); await save(id, { actual: 20 * M, finish: false, teeth: one, st }); const g0 = (await disc(id, 'on')).amt;
  await h.must('staff', 'surgStop', { id, note: 'انصراف', by: 'منشی', ex1: { mode: 'collect' }, sendId: uuid() }); const w = Math.round(9.5 * M * 0.05); await agree(id, w, 'stop: of the work done');
  await fix(id, { n: 1, actual: 24 * M, finish: false, teeth: one, st }); await agree(id, Math.round(13.5 * M * 0.05), 'stop: corrected afterwards');
  await h.travel(1); await refer(id); await save(id, { actual: 90 * M, teeth: ['LR6'], st }); await agree(id, g0, 'stop: he goes on and finishes all the work — what was given'); });

/* ===== P: a patient who has paid ===== */
await part('P', async () => { const id = await file('پرداخت‌کرده'); exact(id); await refer(id); await save(id, { actual: 51 * M, st }); await disc(id, 'on'); const due = (await file$(id)).rest; await pay(id, due); await agree(id, 1.5 * M, 'P settled in full');
  await h.travel(1); await fix(id, { n: 1, actual: 41 * M, st }); await agree(id, 1 * M, 'P less work: the credit is the new amount'); ok((await file$(id)).credit === 9.5 * M, 'P credit 10,000,000 less the 500,000 of discount', await file$(id));
  await fix(id, { n: 1, actual: 76.5 * M, teeth: three, st }); await agree(id, 2.25 * M, 'P more work: the debt is the new amount'); ok((await file$(id)).rest === 24.75 * M, 'P debt 25,500,000 less the 750,000 of discount', await file$(id)); });

/* ===== W: money forgiven at a settlement ===== */
await part('W', async () => { const id = await file('بخشیده‌شده'); exact(id); await refer(id); await save(id, { actual: 51 * M, st }); await disc(id, 'on'); await h.travel(1); await fix(id, { n: 1, actual: 71 * M, st });
  await h.must('staff', 'settleDone', { id, refund: null, pays: [], waive: { amount: 3 * M, note: 'آزمون بخشودن' }, by: 'منشی', sendId: uuid() }); const w = () => (Number(SG(id).waived) || 0) - amt(id); ok(w() === 3 * M && amt(id) === 2.5 * M, 'W forgiven 3,000,000 beside the discount', SG(id).m52d);
  await fix(id, { n: 1, actual: 41 * M, st }); await agree(id, 1 * M, 'W corrected: only the discount moves', { forgiven: 3 * M }); await disc(id, 'off'); await agree(id, 0, 'W taken off: the forgiven money stays', { forgiven: 3 * M }); });

/* ===== C: a closed accounting period ===== */
await part('C', async () => { const id = await file('دوره‌ی بسته'); exact(id); await refer(id); await save(id, { actual: 51 * M, st }); await disc(id, 'on'); const day = h.today(); await agree(id, 1.5 * M, 'C before the period is closed');
  await h.travel(2); await lock(day); const I0 = J(invs(id), 1e6), V0 = J(h.sql(`select id, day from fin_doc where day<='${day}' order by id`), 1e6), E = h.sql(`select coalesce(sum(dr),0) d, coalesce(sum(cr),0) c from fin_line l join fin_doc d on d.id=l.doc where d.day<='${day}' and l.live=1`)[0], F = { n: 1, actual: 41 * M, st };
  let r = await fix(id, F); ok(r.warn && /۵۰۰٬۰۰۰/.test(r.warn), 'C corrected: told with the amount', r); ok(amt(id) === M && held(id) === 1.5 * M && posted(id) === -500000 && vouchers(id).every(v => v.day === h.today()), 'C the difference is posted today', { p: posted(id), v: vouchers(id) });
  await fix(id, F); ok(vouchers(id).length === 1 && posted(id) === -500000, 'C the same correction again: nothing more', vouchers(id));
  await disc(id, 'off'); ok(posted(id) === -1.5 * M && !SG(id).waived, 'C taken off: exactly what is in the books goes back', posted(id)); await disc(id, 'on'); ok(posted(id) === -500000 && amt(id) === M, 'C given again', posted(id));
  ok(J(invs(id), 1e6) === I0 && J(h.sql(`select id, day from fin_doc where day<='${day}' order by id`), 1e6) === V0 && J(h.sql(`select coalesce(sum(dr),0) d, coalesce(sum(cr),0) c from fin_line l join fin_doc d on d.id=l.doc where d.day<='${day}' and l.live=1`)[0]) === J(E), 'C the invoice and the entries of the closed period are as they were');
  await lock(''); await fix(id, F); ok(held(id) + posted(id) === amt(id), 'C the period opened again: still one discount', { h: held(id), p: posted(id), a: amt(id) });
  const u = await file('دوره‌ی بسته تا امروز'); exact(u); await refer(u); await save(u, { actual: 51 * M, st }); await lock(h.today()); r = await disc(u, 'on'); ok(r.warn && !vouchers(u).length && held(u) === 0, 'C closed through today: nothing posted, told', r); await lock(''); });

/* ===== O: recorded by an earlier version ===== */
await part('O', async () => { const id = await file('ثبت قبلی'); exact(id); await refer(id); await save(id, { actual: 51 * M, st }); await disc(id, 'on'); h.sql(`update plans set surg=json_remove(json_set(surg,'$.m52d.amt',1234000,'$.waived',1234000),'$.m52d.top') where id='${id}'`);
  await h.travel(1); await h.must('accountant', 'finDash', {}); await h.must('consultant', 'get', { id }); ok(amt(id) === 1234000 && SG(id).waived === 1234000, 'O stays as recorded until a session is changed'); await fix(id, { n: 1, actual: 76.5 * M, teeth: three, st }); await agree(id, 2.25 * M, 'O a session changed: counted again'); });
/* a session corrected while he waits for the surgeon, then «امروز جراحی نشد» */
await part('wait', async () => { const id = await file('جراحی نشد'); exact(id); await refer(id); await save(id, { actual: 51 * M, st }); await disc(id, 'on'); await h.travel(1); await refer(id); await fix(id, { n: 1, actual: 41 * M, st }); await h.must('staff', 'fx5SurgCancel', { id, reason: 'آزمون آزمون' }); await agree(id, 1 * M, 'wait: back from the surgeon with the corrected amount'); });
await part('redo', async () => { const id = await file('کاشت مجدد'); exact(id); await refer(id); const q = sess(id, { actual: 31 * M, prs: 10.5 * M, st }); Object.assign(q.session.imp.LR6, { rs: 'redo', ri: 1, rp: '5000000' }); await h.must('surgery', 'surgSave', { ...q, exact: 1 }); await disc(id, 'on'); const a = amt(id), L0 = await ledger(id);
  await h.must('staff', 'rcmRedo', { id, n: 1, k: 'LR6', rp: 3000000, delta: -2 * M, exact: 1, by: 'منشی', sendId: uuid() }); ok(a === 1025000 && amt(id) === 925000 && Number(SG(id).waived) === 925000 && held(id) === 925000 && await ledger(id) === L0 - 2 * M + 100000, 'redo: the tariff changed by reception, the discount follows in the file, the invoice and the ledger', { a, now: amt(id), held: held(id), L0, L: await ledger(id) }); });
await part('settle', async () => { const id = await file('حساب دوباره هنگام تسویه'); exact(id); await refer(id); await save(id, { actual: 48 * M, st }); await disc(id, 'on'); ok(amt(id) === 27 * M * 0.05, 'settle: before', amt(id));
  await h.must('consultant', 'settleDone', { id, refund: null, pays: [], actual: 47 * M, cnt: 1, exact: 1, by: 'مشاور', sendId: uuid() }); await agree(id, 26 * M * 0.05, 'settle: the cost counted again by the person who settles'); });
/* an edit that is refused half way puts everything back as it was, the discount too */
await part('refused', async () => { const id = await file('ویرایش ردشده'); exact(id); await refer(id); await save(id, { actual: 25.5 * M, finish: false, teeth: one, st }); await refer(id); await save(id, { actual: 51 * M, prs: 21 * M, teeth: ['LR6'], st }); await disc(id, 'on'); const g = J([SG(id).m52d, SG(id).waived, SG(id).actual, held(id)]);
  h.sql("create trigger t_refuse before update of surg on plans when new.surg like '%REFUSE-IT%' begin select raise(abort,'refused by the test'); end");
  const q = sess(id, { n: 2, actual: 40 * M, teeth: ['LR6'], st }); q.session.note = 'REFUSE-IT'; const r = await h.call('surgery', 'surgEdit', { ...q, exact: 1 }); h.sql('drop trigger t_refuse'); ok(r.ok === false && SG(id).sessions.length === 2 && J([SG(id).m52d, SG(id).waived, SG(id).actual, held(id)]) === g, 'refused: the discount is exactly as it was', { r, g, m: SG(id).m52d, w: SG(id).waived, held: held(id) }); });
/* the posted difference in the profit report, and with the file when it is deleted and brought back */
await part('report', async () => { const id = await file('گزارش و حذف'); exact(id); await refer(id); await save(id, { actual: 51 * M, st }); await disc(id, 'on'); const d0 = h.today(); await ledger(id); await h.travel(1); await lock(d0); await fix(id, { n: 1, actual: 41 * M, st });
  const row = async (from, to) => ((await h.must('accountant', 'finProfit', { from, to })).rows || []).find(z => z.party === 'p:' + id) || {}; const a = await row(d0, d0), b = await row(h.today(), h.today()), c = await row(d0, h.today()); ok(a.disc === 1.5 * M && b.disc === -500000 && c.disc === 1 * M, 'report: the closed day keeps its discount, today has the difference', { a, b, c }); await lock('');
  const L0 = await ledger(id), del = await h.must('manager', 'm1Rep', { op: 'ptDel', id, by: 'مدیر' }); ok(!vouchers(id).length && await ledger(id) === 0, 'report: deleted with the file', vouchers(id)); await h.must('manager', 'm1Rep', { op: 'ptRest', tid: del.trash, by: 'مدیر' }); ok(vouchers(id).length === 1 && posted(id) === -500000 && await ledger(id) === L0, 'report: back with the file', { p: posted(id), L0, L: await ledger(id) }); });
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
