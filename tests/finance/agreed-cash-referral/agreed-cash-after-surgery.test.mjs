// agreed-cash-after-surgery.test.mjs (server): a plan with 70% or more agreed in cash, after the surgery: the difference of the work done is closed once it is paid and never asked twice; a surgery without an implant asks for the rest at once; prosthesis money does not hide the missing surgery cheque.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/agreed-cash-referral/agreed-cash-after-surgery.test.mjs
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
const visit = async (id, kind) => (await queue()).appts.find(x => x.plan === id && x.kind === kind);
const M = 1e6, row = id => h.sql(`select settle, surg from plans where id='${id}'`)[0], listed = async id => (await queue()).settle.find(x => x.id === id), collect = id => h.tasks(id).filter(t => t.kind === 'collect' && !Number(t.done));
const settle = (id, amount, x) => h.call('staff', 'settleDone', { id, pays: amount ? [{ kind: 'cash', amount, ...x }] : [], by: 'م' });
const chq5 = () => ({ kind: 'chq', due: day(40), no: String(++chqNo), bank: 'ملی', ctype: 'sayad', payee: 'کلینیک' });
/* a plan of 70% cash, its cash received (before: more of it), operated with 5,000,000 more work */
const more = async (name, before = 18 * M, chq = 0, p = O70) => { const id = await plan(name); terms(id, p, S, P); await pay(id, before); if (chq) await cheque(id, chq); await h.must('staff', 'toSurgery', { id }); await surg(id, name, { finish: true, actual: S + P + 5 * M, planned: S + P, prs: P }); return id; };
const noImplant = async (name, P1, p = O70) => { const id = await plan(name); terms(id, p, S, P1); setData(id, d => { d.h.file = 'T-1'; ['imp', 'aox', 'ovd'].forEach(k => { if (d.s && d.s[k]) d.s[k].sel = Array.isArray(d.s[k].sel) ? [] : {}; if (d.s && d.s[k]) delete d.s[k].jc; }); }, S + P1); await pay(id, 18 * M); return id; };
const without = () => { const s = JSON.parse(JSON.stringify(REC.surgSave[0].req.session)); s.imp = {}; if (s.s && s.s.imp) s.s.imp.sel = Array.isArray(s.s.imp.sel) ? [] : {}; return { ...s, at: new Date(Date.now() + h.off() * 864e5).toISOString() }; };
const onVisit = async (id, name, kind = 'uncover') => { h.sql(`delete from appts where plan='${id}' and kind in ('uncover','impr')`); h.sql(`update plans set pros=NULL where id='${id}'`); await h.appt(id, name, kind, day(0)); };
try {
  const a = await more('بیمار اختلاف نقد'); let w = await owe(a); ok(w.d === 4700000 && now(w, 'diff') === 4700000 && part(w, 'o3') === 7600000, 'after the surgery: the more work today (300,000 of it was paid above the 17,700,000 agreed), the rest later', w);
  let x = await listed(a); ok(x && x.diff === 5 * M && x.due === w.d, 'the settlement list asks for the same', x);
  await pay(a, 5 * M); ok(row(a).settle === 'done' && !(await listed(a)), 'paid in the sheet: the difference is closed and leaves the list', row(a).settle); w = await owe(a); ok(w.d === 0 && part(w, 'o3') === 7300000 && part(w, 'pros') === P, 'the rest of both parts stays owed, later', w);
  let r = await settle(a, 5 * M); ok(r.ok === false, 'a second 5,000,000 is refused', r);
  const b = await more('بیمار اختلاف چک'); await cheque(b, 5 * M); w = await owe(b); ok(row(b).settle === 'done' && w.d === 0 && part(w, 'o3') === 7300000, 'paid with a new cheque: the same', [row(b).settle, w]);
  const c = await more('بیمار چک طرح', 18 * M, 7300000); w = await owe(c); ok(w.d === 4700000 && part(w, 'o3') === 300000, 'the plan cheque was recorded before the surgery: it is of the plan, the more work is still owed today', w); await pay(c, 5 * M); ok(row(c).settle === 'done' && (await owe(c)).d === 0, 'and closed when paid');
  const d = await more('بیمار اختلاف نیمه'); await pay(d, 3 * M); x = await listed(d); const g = (await h.must('staff', 'get', { id: d })).bal.part; ok(x && x.due === 1700000 && g.due === 1700000, 'half paid: the list and the form ask for the 1,700,000 left', [x, g]);
  r = await settle(d, 5 * M); ok(r.ok === false && /1700000/.test(r.error || ''), 'not more than that', r); r = await settle(d, 1700000); w = await owe(d); ok(r.ok && w.d === 0 && part(w, 'o3') === 7600000 && !collect(d).length, 'the 1,700,000 closes it', [r, w]);
  const e = await more('بیمار تسویه با چک'); r = await settle(e, 4700000, chq5()); w = await owe(e); ok(r.ok && w.d === 0 && part(w, 'o3') === 7600000, 'the settlement form with a cheque: not owed again', [r, w]);
  const f = await more('بیمار نقد بیشتر', 23 * M); x = await listed(f); ok(x && x.due === 0 && (await owe(f)).d === 0, 'more cash than agreed was paid before: nothing to collect', x); r = await settle(f, 0); ok(r.ok && !collect(f).length, 'confirmed without a collection task', [r, collect(f)]);
  const z = await more('بیمار گزینه سه اختلاف', 18 * M, 0, { opt: '3', c3: '70' }); w = await owe(z); await pay(z, w.d); ok(w.d === 4700000 && row(z).settle === 'done' && (await owe(z)).d === 0, 'option 3: closed with what is owed today', w);
  const y = await more('بیمار بعدا'); r = await settle(y, 0); ok(r.ok && collect(y).length === 1 && (await owe(y)).d === 4700000 && /4700000/.test(collect(y)[0].info), 'left for later: still owed, with its collection task', collect(y));

  const n1 = 'بیمار بدون ایمپلنت', i = await noImplant(n1, 0); w = await owe(i); ok(part(w, 'o3') === 7300000 && /بعد از پایان جراحی/.test(w.later.find(v => v.k === 'o3').t), 'no implant in the plan: the rest is said to be due after the surgery', w);
  ok((await h.call('staff', 'toSurgery', { id: i })).ok, 'the referral asks no reason'); await surg(i, n1, { finish: true, actual: S, planned: S, prs: 0, session: without() }); w = await owe(i); ok(w.d === 7300000 && !(w.later || []).length, 'after a surgery without an implant the rest is owed at once', w);
  h.sql(`insert into rxlog (id, plan, at, by) values ('rx-1','${i}','${new Date(Date.now() + h.off() * 864e5 + 1000).toISOString()}','x')`); r = await h.call('staff', 'discharge', { id: i, by: 'م' }); ok(r.ok === false && /^ACK\|7300000/.test(r.error || ''), 'the discharge asks for it', r); r = await h.call('staff', 'discharge', { id: i, by: 'م', payAck: 'آزمون' }); ok(r.ok && collect(i).length === 1, 'and leaves a collection task', [r, collect(i)]);
  const n2 = 'بیمار بدون ایمپلنت با پروتز', j = await noImplant(n2, P); await h.must('staff', 'toSurgery', { id: j }); await surg(j, n2, { finish: true, actual: S + P, planned: S + P, prs: P, session: without() }); w = await owe(j); ok(w.d === 7300000 && part(w, 'pros') === P, 'no visit is booked: owed at once, the prosthesis later', w);
  await h.appt(j, n2, 'impr', day(5)); w = await owe(j); ok(w.d === 0 && part(w, 'o3') === 7300000, 'an impression is booked: asked at that visit', w);
  const n6 = 'بیمار گزینه سه بدون ایمپلنت', l = await noImplant(n6, 0, { opt: '3', c3: '70' }); await h.must('staff', 'toSurgery', { id: l }); await surg(l, n6, { finish: true, actual: S, planned: S, prs: 0, session: without() }); ok((await owe(l)).d === 7300000, 'option 3 too');

  const plain = async (name, p = O70) => { const id = await plan(name); terms(id, p, S, P); await pay(id, 18 * M); return id; };
  const operate = async (id, name) => { await h.must('staff', 'toSurgery', { id }); await surg(id, name, { finish: true, actual: S + P, planned: S + P, prs: P }); };
  const n3 = 'بیمار پیش‌پرداخت پروتز', k = await plain(n3); await book(k, n3, 'surg', day(0)); await pay(k, 3 * M, 'p'); await cheque(k, 8500000, 'p'); w = await owe(k); ok(w.d === 0 && part(w, 'o3') === 7300000 && !part(w, 'pros') && /چک ثبت نشده/.test(w.later[0].t), 'the prosthesis is paid: the missing surgery cheque keeps its name', w);
  let v = await visit(k, 'surg'); ok(v && !v.owe && (v.oweL || []).some(q => q.a === 7300000), 'and stays visible on the surgery card', v);
  await operate(k, n3); w = await owe(k); ok(w.d === 0 && part(w, 'o3') === 7300000, 'after the surgery too', w); await onVisit(k, n3); w = await owe(k); v = await visit(k, 'uncover'); ok(w.d === 7300000 && !(w.later || []).length && v && v.owe === 7300000 && v.oweS, 'the uncovering day asks for it', [w, v]);
  await cheque(k, 7300000); w = await owe(k); v = await visit(k, 'uncover'); ok(w.d === 0 && !(w.later || []).length && !v.owe, 'the cheque is recorded: nothing is left', [w, v]);
  const n4 = 'بیمار نقد پروتز', m = await plain(n4); await pay(m, 3 * M, 'p'); await operate(m, n4); await onVisit(m, n4); w = await owe(m); v = await visit(m, 'uncover'); ok(w.d === 7300000 && part(w, 'pros') === 8500000 && v && v.owe === 7300000, 'only cash for the prosthesis: the whole missing cheque is asked, not 4,300,000', [w, v]);
  await onVisit(m, n4, 'impr'); v = await visit(m, 'impr'); ok(v && v.owe === 7300000 && v.oweS, 'the impression card too', v);
  const n5 = 'بیمار پروتز بیشتر', q = await plain(n5); await pay(q, 15 * M, 'p'); await operate(q, n5); await onVisit(q, n5); w = await owe(q); ok(w.d === 3800000 && !(w.later || []).length, 'prosthesis money above its part pays the surgery part', w);
} catch (e) { bad++; console.log("ERR", String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? "FAILED " + bad : "ALL OK"); process.exit(bad ? 1 : 0);
