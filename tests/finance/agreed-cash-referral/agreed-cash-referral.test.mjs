// agreed-cash-referral.test.mjs (server): any money received lets the patient go to the surgeon (owner, 2026-12-27); 70% or more of the surgery part agreed in cash and received leaves no debt of today, in every payment option, also while the cheque of the rest is not recorded; the rest is owed at the first prosthesis visit (uncovering or impression), for a patient without a prosthesis here too.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/agreed-cash-referral/agreed-cash-referral.test.mjs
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
const S = 25300000, P = 11500000, O70 = { opt: '1', cs: '70', cp: '30', n1: '1', n3: '1' };
const owed = async (id, t) => { const w = await owe(id); ok(w.d + part(w, 'pre') > 0, t, w); }; /* shown as owed before the surgery; the referral itself is free: referral-after-any-payment */
const visit = async (id, kind) => (await queue()).appts.find(x => x.plan === id && x.kind === kind);
try {
  const n1 = 'بیمار هفتاد نقد', a = await plan(n1); terms(a, O70, S, P); await pay(a, 10000000); await book(a, n1, 'surg', day(0));
  await owed(a, 'less than the agreed cash: a debt of today'); let w = await owe(a); ok(w.d > 7000000 && w.d <= 8000000, 'and only the rest of the agreed cash is owed today', w);
  await pay(a, 8000000); w = await owe(a); ok(w.d === 0 && part(w, 'o3') === 7300000 && /چک ثبت نشده/.test(w.later.find(x => x.k === 'o3').t), 'the agreed cash is in: 7,300,000 is later, and says that its cheque is missing', w);
  let q = await queue(); ok(!(q.appts.find(x => x.plan === a) || {}).owe && (q.appts.find(x => x.plan === a).oweL || []).some(x => x.a === 7300000), 'the missing cheque stays visible on the surgery appointment', q.appts.find(x => x.plan === a));
  const r = await h.call('staff', 'toSurgery', { id: a }); ok(r.ok, 'the referral asks no reason', r);
  await surg(a, n1, { finish: true, actual: S + P, planned: S + P, prs: P }); w = await owe(a); ok(w.d === 0 && part(w, 'o3') === 7300000 && part(w, 'pros') === P, 'after the surgery: still later, not today', w);
  const d1 = await h.call('staff', 'discharge', { id: a, by: 'م' }); ok(d1.ok || !/تسویه‌ی مالی/.test(d1.error || ''), 'the discharge does not ask for it either', d1);
  h.sql(`delete from appts where plan='${a}' and kind in ('uncover','impr')`); h.sql(`update plans set pros=NULL where id='${a}'`);
  await h.appt(a, n1, 'uncover', day(1)); let v = await visit(a, 'uncover'); ok(v && v.owe === 7300000 && v.oweS, 'the uncovering card asks for the rest of the surgery part', v); w = await owe(a); ok(w.d === 0, 'not owed before that day', w);
  await h.travel(1); w = await owe(a); ok(w.d === 7300000 && part(w, 'pros') === P, 'on the day of the uncovering it is owed', w);
  const n2 = 'بیمار فقط ایمپلنت', b = await plan(n2); terms(b, O70, S, 0); await pay(b, 18000000); ok((await h.call('staff', 'toSurgery', { id: b })).ok, 'implant only: referred'); await surg(b, n2, { finish: true, actual: S, planned: S, prs: 0 });
  h.sql(`delete from appts where plan='${b}' and kind in ('uncover','impr')`); await h.appt(b, n2, 'uncover', day(1)); v = await visit(b, 'uncover'); ok(v && v.owe === 7300000 && v.oweS, 'implant only: the uncovering card asks for it too', v);
  await h.travel(1); w = await owe(b); ok(w.d === 7300000, 'and it is owed on that day', w);
  const n3 = 'بیمار هفتاد درصد گزینه سه', c = await plan(n3); terms(c, { opt: '3', c3: '70' }, S, 0); await pay(c, 17700000); await h.must('staff', 'toSurgery', { id: c }); await surg(c, n3, { finish: true, actual: S, planned: S, prs: 0 });
  h.sql(`delete from appts where plan='${c}' and kind in ('uncover','impr')`); await h.appt(c, n3, 'uncover', day(1)); v = await visit(c, 'uncover'); ok(v && v.owe === 7600000 && v.oweS, 'option 3, implant only: shown at the uncovering', v);
  const T = [['opt 2, 80% typed as an amount', { opt: '2', cash: '20240000' }, 20240000, true], ['opt 2, 75% exact', { opt: '2', cs: '75', exact: 1 }, 18975000, true], ['30% agreed', { opt: '1', cs: '30' }, 18000000, false], ['no percent stored', { opt: '1', cs: '' }, 18000000, false], ['100% cash with the discount', { opt: '2', cs: '100', cp: '100', disc: '5' }, 18000000, false], ['100% cash without a discount', { opt: '2', cs: '100', cp: '100' }, 18000000, false], ['option 3 as before', { opt: '3', c3: '70' }, 17700000, true]];
  for (const [t, p, x, pass] of T) { const id = await plan('بیمار ' + t); terms(id, p, S, P); await pay(id, x); if (pass) { const z = await h.call('staff', 'toSurgery', { id }); ok(z.ok, t + ': no reason', z); } else { await owed(id, t + ': the rest is owed'); const z = await h.call('staff', 'toSurgery', { id }); ok(z.ok, t + ': paid something, no reason', z); } }
  const e = await plan('بیمار چک'); terms(e, O70, S, P); await cheque(e, 12000000); await pay(e, 6000000); await owed(e, 'a cheque is not the agreed cash'); await pay(e, 12000000); ok((await h.call('staff', 'toSurgery', { id: e })).ok, 'with the cash in, the referral passes');
  const f = await plan('بیمار چک برگشتی'); terms(f, O70, S, P); await pay(f, 18000000); const cq = await cheque(f, 7300000); await h.must('staff', 'chqSt', { id: cq.id, st: 'bounce', by: 'م' }).catch(() => h.sql(`update pays set st='bounce' where id='${cq.id}'`)); await owed(f, 'a bounced cheque is a debt, not a missing cheque');
  const g = await plan('بیمار ارسال مستقیم'); terms(g, O70, S, P); await pay(g, 18000000); const s = await h.call('staff', 'sendDoc', { id: g, kind: 'surg', by: 'م' }); ok(s.ok, '«ارجاع به پزشک…» follows the same rule', s);
} catch (e) { bad++; console.log("ERR", String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? "FAILED " + bad : "ALL OK"); process.exit(bad ? 1 : 0);
