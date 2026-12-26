// surgery-part-rest.test.mjs (server): the crowns counted in the surgery cost (prs) are prosthesis money, not surgery debt; the difference is settled when the surgery part is paid in the settlement sheet and is never collected twice. The money that paid the more work takes nothing off the plan's cheque in the settlement sheet of the page (its own functions).
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/surgery-part-rest.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { pageFunctions } from '../../harness/page-functions.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x === undefined ? null : x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f, total) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${total} where id='${id}'`); };
const terms = (id, pay, S, P) => setData(id, d => { d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, pay); d.parts = { S, P }; d.fx6b = 1; }, S + P);
const pay = (id, amount, part = 's', x = {}) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '', ...x }, sendId: uuid() });
let chqNo = 1000; const cheque = (id, amount, part = 's') => pay(id, amount, part, { kind: 'chq', due: day(40), no: String(++chqNo), bank: 'ملی', ctype: 'sayad', payee: 'کلینیک' });
const day = n => new Date(Date.parse(h.today() + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const plan = async (name, next = 'book') => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, next); return id; };
const book = async (id, name, kind, d) => { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, kind, d, kind === 'surg' && tk ? tk.id : ''); };
const owe = async id => (await h.must('staff', 'get', { id })).owe, part = (w, k) => ((w.later || []).find(x => x.k === k) || {}).a || 0, now = (w, k) => ((w.why || []).find(x => x.k === k) || {}).a || 0;
const queue = () => h.must('staff', 'queue', { ver: '', qh: '' });
const surg = async (id, name, o) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); Object.assign(q, { pm: 1, dupOk: 1 }, o); return h.must('surgery', 'surgSave', q); };
const S = 36600000, P = 23000000, W = { finish: true, actual: 118400000, planned: 59600000, prs: 46000000 };
const done = async name => { const id = await plan(name); terms(id, { opt: '1', cs: '30', n1: '3', n3: '2' }, S, P); await pay(id, 11000000); await cheque(id, 8500000); await cheque(id, 8500000); await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id }); await surg(id, name, W); return id; };
const row = id => h.sql(`select settle, surg from plans where id='${id}'`)[0];
try {
  const a = await done('بیمار کار بیشتر'); let g = await h.must('staff', 'get', { id: a }), w = g.owe;
  ok(g.bal.total === 118400000 && g.bal.rest === 90400000, 'the balance of the file is unchanged', g.bal);
  ok(g.bal.part && g.bal.part.S === 72400000 && g.bal.part.P === 46000000 && g.bal.part.dP === 23000000, 'the cost by part: 72,400,000 surgery and 46,000,000 prosthesis', g.bal.part);
  ok(w.d === 44400000 && now(w, 'surg') === 8600000 && now(w, 'diff') === 35800000 && part(w, 'pros') === 46000000, 'owed today: 8,600,000 of the plan and 35,800,000 of the extra work; the prosthesis later', w);
  let q = await queue(); const x = q.settle.find(y => y.id === a); ok(x && x.diff === 35800000 && x.pros === 23000000, 'the settlement list says the surgery work and the prosthesis apart', x);
  h.sql(`update plans set surg=json_set(surg,'$.finished',json('false')) where id='${a}'`); w = await owe(a); ok(w.d === 44400000 && part(w, 'pros') === 46000000, 'the same while the surgery goes on again', w); h.sql(`update plans set surg=json_set(surg,'$.finished',json('true')) where id='${a}'`);
  const js = (await h.must('staff', 'rcmFind', { q: 'کار بیشتر', ids: [] }).catch(() => null)); if (js && js.items && js.items[0]) ok(js.items[0].sOwe === 44400000, 'a joint payment sees the same surgery debt', js.items[0]);
  const r = await h.call('staff', 'settleDone', { id: a, pays: [{ kind: 'cash', amount: 58800000 }], by: 'م' }); ok(r.ok === false && /35800000|۳۵/.test(r.error || ''), 'the settlement takes no more than the surgery work', r);
  await cheque(a, 22200000); ok(row(a).settle === 'pending', 'half paid: the difference is still open'); await cheque(a, 22200000); const o = row(a), sg = JSON.parse(o.surg);
  ok(o.settle === 'done' && sg.settledDiff === 58800000 && sg.actual === 118400000 && sg.diff === 58800000, 'the surgery part is covered: the difference is settled, its amounts unchanged', { settle: o.settle, sd: sg.settledDiff });
  w = await owe(a); ok(w.d === 0 && part(w, 'pros') === 46000000, 'only the prosthesis is left, later', w);
  ok((await h.call('staff', 'settleDone', { id: a, pays: [{ kind: 'cash', amount: 1000000 }], by: 'م' })).ok === false, 'it cannot be collected a second time');
  const b = await done('بیمار تسویه جدا'); ok((await h.must('staff', 'settleDone', { id: b, pays: [{ kind: 'cash', amount: 35800000 }], by: 'م' })).ok, 'the settlement form collects the surgery work'); w = await owe(b); ok(w.d === 8600000 && part(w, 'pros') === 46000000, 'the plan\'s own rest stays owed', w);
  { const L = h.tasks(b).filter(t => t.kind === 'collect' && !Number(t.done)); ok(!L.some(t => /23000000/.test(t.info || '')), 'no collection task for the prosthesis money', L); }
  const e = await done('بیمار نیمه پرداخت'); await pay(e, 30000000); const r2 = await h.call('staff', 'settleDone', { id: e, pays: [{ kind: 'cash', amount: 35800000 }], by: 'م' }); ok(r2.ok === false && /14400000/.test(r2.error || ''), 'money already paid for the surgery part is not received a second time', r2);
  const c = await done('بیمار بخشش'); await h.must('consultant', 'settleDone', { id: c, pays: [], waive: { amount: 40800000, note: 'گارانتی' }, by: 'م' }); g = await h.must('staff', 'get', { id: c }); ok(g.bal.part.S === 36600000 && g.bal.part.P === 41000000 && g.bal.total === 77600000, 'forgiven money is of the surgery work first, the rest of it of the prosthesis', g.bal.part);
  const d = await done('بیمار پیش پروتز'); await pay(d, 46000000, 'p'); ok(row(d).settle === 'pending', 'prosthesis money does not close the surgery difference');
  h.sql(`update plans set surg=json_remove(surg,'$.prs') where id='${b}'`); g = await h.must('staff', 'get', { id: b }); ok(g.bal.part.S === S + 58800000 && g.bal.part.dP === 0, 'an old session without the prosthesis share: as before', g.bal.part);
  /* 30,000,000 + 21,000,000, 70% in cash: 21,000,000 before the surgery, 5,000,000 more work. The sheet of the page: the cash proposed and the surgery cheques of the plan still to be registered */
  const page = await pageFunctions(h.url), sheet = id => page.runWith(async (server, id) => { api = server; const j = await api('get', { id }), c = calcCashAndCheques(fromDoc(id, j.data)), sum = k => c.chq.filter(x => x.part === k).reduce((t, x) => t + x.amount, 0); fetchedPlansById[id] = j;
    paymentSheet = { id, cash: c.cash, cashS: c.cashS, cashP: c.cashP, chq: c.chq, rcash: c.cash, after: 1, _o: { cash: c.cash, cashS: c.cashS, cashP: c.cashP, chq: c.chq.slice(), need: { s: c.cashS + sum('s'), p: c.cashP + sum('p') } } };
    await deductRegisteredPayments(); Object.assign(paymentSheet, { _j: j, reg: registeredByPart(j), paidS: paymentSheet.got.s, paidP: paymentSheet.got.p, cqParts: {} }); selectPaymentPartBase('s'); return [paymentSheet.rcash / 1e6, ...paymentSheet.chq.map(x => x.part + x.amount / 1e6)] }, (action, p) => h.call('staff', action, JSON.parse(JSON.stringify(p))), id);
  for (const [before, after, want] of [[21, [2], [3, 's9']], [21, [2, 3], [0, 's9']], [27, [3], [5]], [21, [5, 9], [0]]]) { const name = 'بیمار چک طرح ' + before + after, id = await plan(name); terms(id, { opt: '', cs: '70' }, 30e6, 21e6); await pay(id, before * 1e6); await h.must('staff', 'toSurgery', { id }); await surg(id, name, { finish: true, actual: 56e6, planned: 51e6, prs: 21e6 }); for (const x of after) await pay(id, x * 1e6);
    const v = await sheet(id); ok(J(v) === J(want), `70% in cash, ${before} before the surgery and ${after.join(' + ')} after it: the sheet proposes ${want[0]} in cash and ${want[1] ? 'the whole plan cheque of 9' : 'no cheque'}`, v); }
} catch (e) { bad++; console.log("ERR", String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? "FAILED " + bad : "ALL OK"); process.exit(bad ? 1 : 0);
