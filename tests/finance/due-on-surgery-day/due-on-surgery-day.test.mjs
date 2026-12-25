// due-on-surgery-day.test.mjs (server): what is due before the surgery is today's debt from the day of the surgery on (appointment today, referred, confirmed with surgery today) until it is paid; before that day it is shown as due before the surgery.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/due-on-surgery-day/due-on-surgery-day.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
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
const S = 109600000, P = 46000000, O3 = { opt: '3', c3: '70' };
try {
  const n1 = 'بیمار روز جراحی', a = await plan(n1); terms(a, O3, S, P); await pay(a, 5000000); await pay(a, 69620000); await book(a, n1, 'surg', day(3));
  let w = await owe(a); ok(w.d === 0 && part(w, 'pre') === 2080000 && part(w, 'o3') === 32900000 && part(w, 'pros') === P, 'three days before: 2,080,000 is due before the surgery, not today', w);
  let q = await queue(); ok(!((q.rcmBal || {})[a] || {}).d, 'no «بدهکار» badge before the day', (q.rcmBal || {})[a]);
  await h.travel(3); w = await owe(a); ok(w.d === 2080000 && now(w, 'pre') === 2080000 && part(w, 'pre') === 0 && part(w, 'o3') === 32900000 && part(w, 'pros') === P, 'on the day of the surgery it is today\'s debt; the 30% and the prosthesis wait', w);
  q = await queue(); ok(((q.rcmBal || {})[a] || {}).d === 2080000, 'the badge changes with the day alone (nothing was saved in between)', (q.rcmBal || {})[a]);
  await h.travel(1); w = await owe(a); ok(w.d === 2080000, 'the day after, still unpaid and still open: still today\'s debt', w);
  await pay(a, 2080000); w = await owe(a); ok(w.d === 0 && part(w, 'o3') === 32900000, 'paid: nothing is owed today', w);
  const n2 = 'بیمار دقیق', b = await plan(n2); terms(b, { ...O3, exact: 1 }, S, P); await pay(b, 74620000); await book(b, n2, 'surg', day(0));
  w = await owe(b); ok(w.d === 2100000 && part(w, 'o3') === 32880000, 'a plan counted to the toman: 2,100,000 today and 32,880,000 later', w);
  const n3 = 'بیمار جراحی امروز', c = await plan(n3, 'today'); terms(c, O3, S, P); await pay(c, 5000000); w = await owe(c);
  ok(w.d === 71700000, 'confirmed with surgery today: 71,700,000 is owed today', w);
  const ap = h.sql(`select id from appts where plan='${c}' and kind='surg'`)[0]; await h.must('staff', 'apptSet', { aid: ap.id, st: 'noshow', by: 'م' }); w = await owe(c);
  ok(w.d === 0 && part(w, 'pre') === 71700000, 'the patient did not come: due before the surgery again', w);
  const n4 = 'بیمار ارجاع', e = await plan(n4); terms(e, O3, S, P); await pay(e, 5000000); await h.must('manager', 'fx4Allow', { id: e, step: 'surg', reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: e });
  w = await owe(e); ok(w.d === 71700000, 'referred to the surgeon without an appointment: owed today', w);
  await h.travel(2); w = await owe(e); ok(w.d === 71700000, 'and on every later day', w);
  const n5 = 'بیمار شرایط دیگر', f = await plan(n5); terms(f, { opt: '1', cs: '40', n1: '2', n3: '2' }, 30000000, 10000000); await book(f, n5, 'surg', day(0)); w = await owe(f); ok(w.d === 30000000, 'another payment option: the whole surgery part is due on the day', w);
} catch (e) { bad++; console.log("ERR", String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? "FAILED " + bad : "ALL OK"); process.exit(bad ? 1 : 0);
