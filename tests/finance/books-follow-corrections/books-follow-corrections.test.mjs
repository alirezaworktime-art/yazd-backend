// books-follow-corrections.test.mjs (server): what is changed after the surgery day reaches the automatic invoice and the patient's ledger —
// D the 5% cash discount given / taken off / brought back after a stop; O the typed amount of «سایر خدمات» in a corrected session; C a session corrected inside
// the closed period (its books stay, the difference is posted today, the person is told, an event is written; more: closed-period-corrections); R «مانده نسیه» = the ledger balance of the day; P the 30-day doctor pay without
// the invoices of a later day. Recorded amounts never move. Run: WORKER=<bundle> node books-follow-corrections.test.mjs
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
  if (x.oth) s.oth = x.oth; if (x.othx) s.othx = x.othx; q.planned = 51 * M; q.actual = x.actual; q.prs = x.prs || T.length * 10.5 * M; if (x.n) q.n = x.n; return q; };
const ledger = async id => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b); };
const file$ = async id => (await h.must('consultant', 'get', { id })).bal;
const invs = id => h.sql(`select id, day, by, total, discC, discD, net, cd, lines from fin_inv where plan='${id}' and st='ok' order by day, no`).map(v => ({ ...v, L: JSON.parse(v.lines), cd: JSON.parse(v.cd || 'null') }));
const rec = id => invs(id).flatMap(v => v.L.map(l => [l.name, l.payee, Number(l.qty), Number(l.amt), Number(l.fee) || 0]));
const oth = id => invs(id).flatMap(v => v.L).filter(l => /\.o\d+$/.test(l.wk || '')).map(l => Number(l.amt)).sort((a, b) => a - b);
const events = id => h.sql(`select kind, title, detail from events where plan='${id}' order by at`);
const disc = (id, op) => h.must('staff', 'm52SurgDisc', { id, op, by: 'منشی' });
const fix = (id, x, role = 'manager') => h.call(role, 'surgFix', { ...sess(id, x), at0: 1, by: 'مدیر' });
await h.must('accountant', 'finSync', {});
const SV = h.sql('select id, name, price from fin_svc'), DOC = h.sql("select id, name from fin_payee where kind<>'clinic'"), alv = DOC.find(d => /علوی/.test(d.name)), sad = DOC.find(d => /صادقی/.test(d.name));

/* ===== D: the cash discount ===== */
await part('D1', async () => { const id = await file('تخفیف الف'); await refer(id); await h.must('surgery', 'surgSave', sess(id, { actual: 51 * M }));
  const L0 = await ledger(id), f0 = await file$(id), R0 = rec(id); h.sql('update fin_svc set price=price*2 where price>0'); /* the list goes up in between */
  const r = await disc(id, 'on'), f1 = await file$(id), L1 = await ledger(id), v = invs(id)[0], want = r.amt;
  ok(r.amt > 0 && f0.total - f1.total === r.amt, 'D1 the file goes down by the discount', [r, f0.total, f1.total]);
  ok(L0 - L1 === want && v.cd && v.cd.a === want && !r.warn, 'D1 discount after the surgery day: invoice and ledger go down by its part', { want, L0, L1, cd: v.cd, warn: r.warn });
  ok(J(rec(id), 9999) === J(R0, 9999), 'D1 every recorded price and share is the same (the raised list is not used)', [R0, rec(id)]);
  await disc(id, 'on'); ok(await ledger(id) === L1, 'D1 «on» twice takes nothing more');
  await disc(id, 'off'); ok(await ledger(id) === L0 && !(invs(id)[0].cd || {}).a, 'D1 taken off: ledger and invoice are back', [L0, await ledger(id), invs(id)[0].cd]);
  await disc(id, 'on'); ok(await ledger(id) === L1 && J(rec(id), 9999) === J(R0, 9999), 'D1 on / off / on ends the same');
  h.sql('update fin_svc set price=price/2 where price>0'); });
await part('D2', async () => { const id = await file('تخفیف دو جلسه'); await refer(id); await h.must('surgery', 'surgSave', sess(id, { actual: 25.5 * M, finish: false, teeth: ['UR6'] }));
  await h.travel(2); await refer(id); await h.must('surgery', 'surgSave', sess(id, { actual: 51 * M, prs: 21 * M /* of both sessions, as the page sends it */, teeth: ['LR6'] }));
  const L0 = await ledger(id), r = await disc(id, 'on'), V = invs(id), a = V.map(v => (v.cd || {}).a || 0), want = r.amt;
  ok(V.length === 2 && a.every(x => x > 0) && a[0] + a[1] === want && await ledger(id) === L0 - want, 'D2 two surgery days: each invoice has its part, together never more than the discount', { a, amt: r.amt, want });
  await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: V[0].day } }); const r2 = await disc(id, 'off'), a2 = invs(id).map(v => (v.cd || {}).a || 0);
  ok(a2[0] === a[0] && a2[1] === 0 && r2.warn && events(id).some(e => /در دوره‌ی بسته/.test(e.title)) && await ledger(id) === L0, 'D2 the first day is closed: its invoice stays, the other follows, the rest is posted today, the person is told and an event is written', { a, a2, r2 });
  await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }); });
await part('D3', async () => { const id = await file('تخفیف و توقف'); await refer(id); await h.must('surgery', 'surgSave', sess(id, { actual: 20 * M, finish: false, teeth: ['UR6'] }));
  const L0 = await ledger(id), r = await disc(id, 'on'), cap = () => Number((JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).m52d || {}).amt) || 0, sum = () => invs(id).reduce((t, v) => t + ((v.cd || {}).a || 0), 0);
  await h.must('staff', 'surgStop', { id, note: 'انصراف', by: 'منشی', ex1: { mode: 'collect' }, sendId: uuid() }); const c1 = cap();
  ok(c1 < r.amt && sum() > 0 && sum() <= c1 && await ledger(id) === L0 - sum(), 'D3 stopped: the discount in the books is never more than the one left in the file', { given: r.amt, c1, sum: sum() });
  await h.travel(1); await refer(id); await h.must('surgery', 'surgSave', sess(id, { actual: 51 * M, teeth: ['LR6'] }));
  ok(cap() === r.amt && sum() === r.amt, 'D3 the surgery goes on: the discount given is back in the invoices', { given: r.amt, cap: cap(), sum: sum() }); });
await part('D4', async () => { const id = await file('تخفیف و قیمت‌های بعدی'), pay = (k, v) => h.sql(`update plans set data=json_set(data,'$.pay.${k}','${v}') where id='${id}'`), all = () => h.sql(`select lines, total, discC, discD, gdT, wkw from fin_inv where plan='${id}' and st='ok'`)[0];
  pay('gdAmt', 3 * M); pay('sgda', 4 * M); pay('sgdj', 'U'); await refer(id); await h.must('surgery', 'surgSave', sess(id, { oth: [{ t: 'خدمت آزمون', amt: 2 * M }], actual: 53 * M })); h.sql(`update fin_inv set wkw='["آزمون"]' where plan='${id}'`); const v0 = all(), L0 = await ledger(id);
  /* since the surgery day: another global discount and guide price in the plan, doctor shares that were not there */
  pay('gdAmt', 1 * M); pay('sgda', 6 * M); h.sql("insert or ignore into fin_fee (svc, payee, amount) select s.id, p.id, 777 from fin_svc s, fin_payee p where p.kind<>'clinic'");
  const r = await disc(id, 'on'), v1 = all(); ok(v0.discC === 3 * M && v1.lines === v0.lines && v1.total === v0.total && v1.discC === v0.discC + r.amt && v1.gdT === v0.gdT && v1.wkw === v0.wkw && await ledger(id) === L0 - r.amt, 'D4 only the cash discount is added: lines, shares, guide price, global discount and warnings stay as recorded', [r, v0, v1]);
  await disc(id, 'off'); ok(J(all(), 1e5) === J(v0, 1e5) && await ledger(id) === L0, 'D4 taken off: the invoice is exactly as recorded', [v0, all()]); h.sql('delete from fin_fee where amount=777'); });

/* ===== O: «سایر خدمات» ===== */
await part('O1', async () => { const id = await file('سایر یک'), o = a => [{ t: 'خدمت آزمون', amt: a }]; await refer(id); await h.must('surgery', 'surgSave', sess(id, { oth: o(2 * M), actual: 53 * M })); const L0 = await ledger(id), own = () => J(rec(id).filter(l => l[0] !== 'متفرقه'), 9999), R0 = own();
  let r = await h.call('surgery', 'surgEdit', sess(id, { oth: o(4 * M), actual: 55 * M, n: 1 }));
  ok(r.ok && J(oth(id)) === J([4 * M]) && await ledger(id) === L0 + 2 * M, 'O1 same-day edit 2M → 4M: invoice and ledger +2M', [r, oth(id)]);
  await h.travel(1); r = await fix(id, { oth: o(1 * M), actual: 52 * M, n: 1 }); ok(r.ok && !r.warn && J(oth(id)) === J([1 * M]) && await ledger(id) === L0 - 1 * M, 'O1 a later correction → 1M: invoice and ledger follow', [r, oth(id)]);
  ok(own() === R0, 'O1 the other lines keep their numbers', [R0, own()]); });
await part('O2', async () => { const id = await file('سایر دو ردیف'); await refer(id);
  await h.must('surgery', 'surgSave', sess(id, { oth: [{ t: 'خدمت یک', amt: 2 * M }, { t: 'خدمت دو', amt: 7 * M }], othx: [{ teeth: [], n: 1, doc: alv.name }, { teeth: [], n: 1, doc: sad.name }], actual: 60 * M })); const L0 = await ledger(id);
  await h.travel(1); const r = await fix(id, { oth: [{ t: 'خدمت دو', amt: 7 * M }], othx: [{ teeth: [], n: 1, doc: sad.name }], actual: 58 * M, n: 1 }), l = invs(id).flatMap(v => v.L).filter(x => /\.o\d+$/.test(x.wk || ''));
  ok(r.ok && l.length === 1 && Number(l[0].amt) === 7 * M && await ledger(id) === L0 - 2 * M, 'O2 the first of two rows removed: the 7M row stays 7M', [r, l, L0, await ledger(id)]); });

/* ===== C: a session of the closed period ===== */
await part('C', async () => { const id = await file('دوره بسته'), o = [{ t: 'خدمت آزمون', amt: 2 * M }]; await refer(id); await h.must('surgery', 'surgSave', sess(id, { oth: o, actual: 53 * M, st: { imp: { UR6: alv.name, LR6: alv.name } } })); const L0 = await ledger(id), day = h.today();
  await h.travel(1); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: day } }); const I0 = J(invs(id), 1e6), E0 = events(id).length;
  let r = await fix(id, { oth: o, actual: 53 * M, st: { imp: { UR6: alv.name, LR6: alv.name } }, n: 1 }); ok(r.ok && !r.warn, 'C nothing billed changed: no warning', r);
  r = await fix(id, { oth: [{ t: 'خدمت آزمون', amt: 5 * M }], actual: 56 * M, st: { imp: { UR6: alv.name, LR6: alv.name } }, n: 1 });
  ok(r.ok && /بسته/.test(r.warn || '') && /[3۳][,٬][0۰]{3}[,٬][0۰]{3}/.test(r.warn), 'C an amount changed: a plain warning with 3,000,000', r);
  { const V = invs(id); ok(J(V.filter(v => v.day === day), 1e6) === I0 && V.length === 2 && V[1].day === h.today() && V[1].total === 3 * M && await ledger(id) === L0 + 3 * M, 'C the invoice of the closed day is the same; the difference is an invoice of today', V.map(v => [v.day, v.total])); }
  ok(events(id).slice(E0).some(e => /دوره‌ی بسته/.test(e.title) && /3,000,000|۳٬۰۰۰٬۰۰۰/.test(e.detail)), 'C an event is written', events(id).slice(E0));
  h.sql(`insert or replace into fin_fee (svc, payee, amount) select id, '${sad.id}', 3000000 from fin_svc where name='متفرقه'`);
  r = await fix(id, { oth: [{ t: 'خدمت آزمون', amt: 5 * M }], othx: [{ teeth: [], n: 1, doc: sad.name }], actual: 56 * M, st: { imp: { UR6: alv.name, LR6: alv.name } }, n: 1 }, 'surgery');
  ok(r.ok && /سهم پزشک/.test(r.warn || '') && r.warn.includes(sad.name) && !/کمتر|بیشتر/.test(r.warn), 'C the doctor changed by the surgery login: warned by name, without share amounts', r);
  await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }); });

/* ===== R: «مانده نسیه» ===== */
await part('R', async () => { const id = await file('مانده نسیه'); await refer(id); await h.must('surgery', 'surgSave', sess(id, { actual: 51 * M })); const day = h.today(), pay = (amount, x = {}) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() });
  const row = async () => (await h.must('accountant', 'finXlSheet', { kind: 's2', from: day, to: day })).rows.filter(z => z.plan === id && z.total !== undefined), form = () => h.must('accountant', 'finXlForm', { id, day });
  await h.must('accountant', 'finDash', {}); await pay(90 * M); let f = await form(), w = await row(), L = await ledger(id); /* read at once after the payment, before any other accounting read */ ok(w.length && w.reduce((a, z) => a + z.rem, 0) === L && !w[0].adj && !f.adj, 'R invoice and payment only: the old formula, no adjustment', [L, w.map(z => [z.rem, z.adj]), f.adj]);
  await h.must('accountant', 'fx4Refund', { id, amount: 4 * M, note: 'اضافه', sendId: uuid() }); await h.must('accountant', 'refundPay', { rid: h.sql(`select id from refunds where plan='${id}'`)[0].id, method: 'cash', sendId: uuid() });
  L = await ledger(id); w = await row(); f = await form(); ok(w.reduce((a, z) => a + z.rem, 0) === L && w.reduce((a, z) => a + (z.adj || 0), 0) === 4 * M && f.adj === 4 * M, 'R a refund the same day is in «مانده نسیه» (its own column)', [L, w.map(z => [z.rem, z.adj]), f.adj]);
  const c = await pay(5 * M, { kind: 'chq', day, due: day, no: '7000000000100001', bank: 'ملی', ctype: 'sayad', payee: 'سید مجتبی علویکیا' }); L = await ledger(id); w = await row(); ok(w[0].rem === L, 'R a cheque received', [L, w[0].rem]);
  await h.travel(2); await h.must('accountant', 'paySet', { pid: c.id, st: 'bounce' }); const L2 = await ledger(id), w2 = await row(); ok(L2 === L + 5 * M && w2[0].rem === L, 'R the cheque bounces on a later day: the first day stays, the next day starts from the new balance', [L, L2, w2[0].rem]); });

/* ===== P: the 30-day doctor pay ===== */
await part('P', async () => { const s = SV.find(x => x.name === 'GBR 1') || SV[0]; h.sql(`insert or replace into fin_fee (svc, payee, amount) values ('${s.id}', '${sad.id}', 500000)`);
  await h.must('accountant', 'finSync', {}); const d = await h.must('accountant', 'finDash', {}), P0 = J(d.pl, 3000), fut = new Date(Date.parse(h.today()) + 10 * 864e5).toISOString().slice(0, 10);
  const r = await h.call('accountant', 'finInvSave', { inv: { id: '', day: fut, plan: '', pname: 'بیمار سرپایی', phone: '', lines: [{ svc: s.id, payee: sad.id, qty: 1, price: 10 * M }], discC: 0, discD: 0, parts: 0, pays: [], note: '', sendId: uuid() } });
  if (!r.ok) { ok(/تاریخ/.test(r.error || ''), 'P an invoice of a later day is refused', r); return; }
  const d2 = await h.must('accountant', 'finDash', {}); ok(J(d2.pl, 3000) === P0 && d2.docPay === d.docPay + 500000, 'P an invoice dated 10 days ahead is not in the last 30 days (what is owed to the doctor holds it)', [P0, d2.pl, d.docPay, d2.docPay]); });
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
