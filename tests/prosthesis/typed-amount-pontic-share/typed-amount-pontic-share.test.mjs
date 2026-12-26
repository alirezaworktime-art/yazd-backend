// typed-amount-pontic-share.test.mjs (server): an amount typed for an impression or a delivery over abutments and pontics keeps the pontic line of
// the invoice, so the doctor's pontic share is not lost. The two lines (abutments, pontics) add up to exactly the typed amount, divided in the ratio
// of the two lines at the list tariff; the doctor's share is the same as without a typed amount. The same for a second delivery with an amount.
// A session without pontics stays one line. A session recorded before this rule (no mark) keeps its one line when its day's invoice is built again.
// The two parts are kept with the session: a list tariff changed afterwards moves no line of a recorded session, whatever is recorded that day later
// (another session, the accountant's form that takes one of the two lines), so the patient is never billed more than what was typed.
// Fails on the code where a typed amount dropped the pontic line: one line of the abutments, the pontic share missing.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const SV = n => h.sql(`select id, price from fin_svc where name='${n}'`)[0];
const lines = (id, day) => h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and day='${day}'`).flatMap(v => JSON.parse(v.lines || '[]')).map(l => ({ n: l.name, q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, who: l.sp || l.payee || '' }));
const sum = (L, k) => L.reduce((a, l) => a + l[k], 0), of = (L, n) => L.filter(l => l.n === n);
const sess = (id, x) => h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x));
const imp = { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' };
const discharged = async (name, pt) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' });
  await h.call('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); return id };
// the two parts of a typed amount: the ratio of the two lines at the list tariff
const parts = (amt, na, base, np, pontic) => { const wb = na * SV(base).price, wp = np * SV(pontic).price, p = Math.round(amt * wp / (wb + wp)); return [amt - p, p] };
try {
  const pt = { LR6: 'a', UR6: 'a', LR5: 'p' };
  // ---- without a typed amount: two lines; the doctor of these lines gets a share per unit
  const N = await discharged('بیمار بدون مبلغ', pt); await h.travel(1); let d = h.today();
  let r = await sess(N, { work: 'impr', ty: 'impr', pt, imp }); let L = lines(N, d);
  ok(r.ok && of(L, 'قالبگیری پایه').length === 1 && of(L, 'قالبگیری پوینتیک').length === 1, 'setup: an impression without an amount has the abutment line and the pontic line', L);
  const doc = (of(L, 'قالبگیری پایه')[0] || {}).who; if (!doc) throw new Error('no payee on the impression line');
  for (const [n, a] of [['قالبگیری پایه', 300000], ['قالبگیری پوینتیک', 200000], ['تحویل پایه', 400000], ['تحویل پوینتیک', 250000]]) h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${SV(n).id}','${doc}',${a})`);
  // ---- impression with a typed amount over 2 abutments and 1 pontic
  const A = await discharged('بیمار قالب با مبلغ', pt); await h.travel(1); d = h.today();
  r = await sess(A, { work: 'impr', ty: 'impr', pt, amt: 1000000, imp }); L = lines(A, d);
  { const [b, p] = parts(1000000, 2, 'قالبگیری پایه', 1, 'قالبگیری پوینتیک'), lb = of(L, 'قالبگیری پایه'), lp = of(L, 'قالبگیری پوینتیک');
    ok(r.ok && lb.length === 1 && lp.length === 1 && lb[0].q === 2 && lp[0].q === 1, 'impression with 1,000,000: the abutment line (2) and the pontic line (1)', L);
    ok(sum(L, 'amt') === 1000000 && lb[0] && lb[0].amt === b && lp[0] && lp[0].amt === p && p > 0 && b > 0, 'the two lines add up to exactly 1,000,000, divided by the list tariff', [L, b, p]);
    ok(sum(L, 'fee') === 2 * 300000 + 200000, 'the doctor\'s share is 800,000 (2 × 300,000 + 200,000), as without a typed amount', L) }
  ok((await h.call('staff', 'get', { id: A })).bal.total === T(A), 'the file total stays the plan total (the step is in the plan)');
  // ---- delivery with a typed amount, then a second delivery with a typed amount
  await h.travel(1); await h.must('surgery', 'prosSet', { id: A, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); d = h.today();
  r = await sess(A, { work: 'deliv', pt, amt: 4000000, noLabAck: 1 }); L = lines(A, d);
  { const [b, p] = parts(4000000, 2, 'تحویل پایه', 1, 'تحویل پوینتیک');
    ok(r.ok && of(L, 'تحویل پایه').length === 1 && of(L, 'تحویل پوینتیک').length === 1 && of(L, 'تحویل پایه')[0].amt === b && of(L, 'تحویل پوینتیک')[0].amt === p && sum(L, 'amt') === 4000000, 'delivery with 4,000,000: two lines that add up to 4,000,000', L);
    ok(sum(L, 'fee') === 2 * 400000 + 250000, 'the doctor\'s share is 1,050,000 (2 × 400,000 + 250,000)', L) }
  await h.travel(1); d = h.today(); r = await sess(A, { work: 'deliv2', pt, amt: 2000000 }); L = lines(A, d);
  { const [b, p] = parts(2000000, 2, 'تحویل پایه', 1, 'تحویل پوینتیک');
    ok(r.ok && of(L, 'تحویل پایه').length === 1 && of(L, 'تحویل پوینتیک').length === 1 && of(L, 'تحویل پایه')[0].amt === b && of(L, 'تحویل پوینتیک')[0].amt === p && sum(L, 'amt') === 2000000, 'second delivery with 2,000,000: two lines that add up to 2,000,000', L);
    ok(sum(L, 'fee') === 2 * 400000 + 250000, 'its share counts the pontic too', L);
    ok((await h.call('staff', 'get', { id: A })).bal.rest === 2000000, 'and the file owes the 2,000,000 once') }
  // ---- amounts that do not divide evenly stay exact
  const U = await discharged('بیمار مبلغ خرد', pt); await h.travel(1); d = h.today();
  r = await sess(U, { work: 'impr', ty: 'impr', pt, amt: 1000001, imp }); L = lines(U, d); ok(r.ok && L.length === 2 && sum(L, 'amt') === 1000001 && L.every(l => l.amt > 0 && Number.isInteger(l.amt)), '1,000,001: two whole amounts that add up to 1,000,001', L);
  // ---- no pontic: one line with the whole amount
  const B = await discharged('بیمار بدون پونتیک', { LR6: 'a', UR6: 'a' }); await h.travel(1); d = h.today();
  r = await sess(B, { work: 'impr', ty: 'impr', pt: { LR6: 'a', UR6: 'a' }, amt: 1000000, imp }); L = lines(B, d);
  ok(r.ok && L.length === 1 && L[0].n === 'قالبگیری پایه' && L[0].q === 2 && L[0].amt === 1000000 && L[0].fee === 600000, 'abutments only: one line of 1,000,000, share 600,000', L);
  // ---- a session recorded before this rule keeps its one line when the day's invoice is built again
  const O = await discharged('بیمار جلسه قبلی', pt); await h.travel(1); d = h.today();
  r = await sess(O, { work: 'impr', ty: 'impr', pt, amt: 1000000, imp });
  { const pr = P(O), s = pr.sess[pr.sess.length - 1]; ok(s.ty === 'impr' && s.ar === 1, 'a session recorded now carries the mark', s);
    delete s.ar; delete s.ap; pr.lastSess = s; h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${O}'`);
    r = await sess(O, { work: 'fix' }); L = lines(O, d); const lb = of(L, 'قالبگیری پایه');
    ok(r.ok && lb.length === 1 && lb[0].q === 2 && lb[0].amt === 1000000 && of(L, 'قالبگیری پوینتیک').length === 0, 'without the mark: still one line of 1,000,000 for the abutments', L) }
  // ---- the list tariff of the pontic service changes after the session: the recorded lines stay, the books hold what was typed
  { const books = id => Number(h.sql(`select coalesce(sum(l.dr),0)-coalesce(sum(l.cr),0) v from fin_line l where l.live=1 and l.acc='1106' and l.party like '%${id}%'`)[0].v);
    const form = async (id, day) => { const s = await h.call('accountant', 'finSuggest', { id, day }); return h.must('accountant', 'finInvSave', { inv: { day, plan: id, pname: 'x', nid: '', phone: '', pfile: '', lines: s.lines.filter(l => l.name === 'قالبگیری پایه').map(l => Object.assign({}, l, { wkl: undefined })), discC: 0, discD: 0, parts: 0, note: '', pays: [] }, sendId: uuid() }) };
    const X = await discharged('بیمار فرم حسابدار', pt), Y = await discharged('بیمار جلسه دوم', pt), Z = await discharged('بیمار فرم دیرتر', pt); await h.travel(1); d = h.today(); const [b, p] = parts(1000000, 2, 'قالبگیری پایه', 1, 'قالبگیری پوینتیک'), k = {};
    const two = (id, dd) => { const q = lines(id, dd), lb = of(q, 'قالبگیری پایه'), lp = of(q, 'قالبگیری پوینتیک'); return lb.length === 1 && lp.length === 1 && lb[0].amt === b && lp[0].amt === p };
    for (const id of [X, Y, Z]) { k[id] = books(id); await sess(id, { work: 'impr', ty: 'impr', pt, amt: 1000000, imp }) }
    ok([X, Y, Z].every(id => two(id, d) && books(id) - k[id] === 1000000), 'setup: three impressions of 1,000,000 in two lines each', [lines(X, d), b, p]);
    await form(X, d); ok(two(X, d) && books(X) - k[X] === 1000000, "the accountant's form with the abutment line only: the same two lines, 1,000,000 in the books", [lines(X, d), books(X) - k[X]]);
    const sv = (await h.must('accountant', 'finCatalog', {})).svc.find(x => x.name === 'قالبگیری پوینتیک'); await h.must('accountant', 'finCatSave', { t: 'svc', x: Object.assign({}, sv, { price: 3000000 }) }); ok(SV('قالبگیری پوینتیک').price === 3000000, 'setup: the list tariff of the pontic impression is 3,000,000 now');
    for (const id of [X, Y]) { r = await sess(id, { work: 'fix', ty: 'fix', pt: {}, amt: 500000 }); ok(r.ok && two(id, d) && books(id) - k[id] === 1500000, 'after the tariff change and one more session of 500,000 that day: the lines stay, 1,500,000 in the books', [lines(id, d), books(id) - k[id]]) }
    await h.travel(3); await form(Z, d); ok(two(Z, d) && books(Z) - k[Z] === 1000000, 'a form recorded days later for the abutment line: the recorded parts stay', [lines(Z, d), books(Z) - k[Z]]) }
} catch (e) { console.log('ERR', e.stack); bad++; }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300);
