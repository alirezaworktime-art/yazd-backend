// closed-healings-corrections.test.mjs (server): what may change a recorded uncovery day later (owner, 2026-12-25) — one tooth is corrected without moving the other doctor's share;
// a done visit is taken back after other changes (its share, stage and works go, or it is refused with the reason); an implant taken off by a correction of the surgery session
// gives no share any more; a cover base that failed in its own session is not charged an uncovery (new sessions only); the accountant's own form is never changed, and the user is
// told. Run: WORKER=<bundle> node scripts/run-test.mjs <this file>
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => JSON.stringify(x).slice(0, 700);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, FEE = 210000, D1 = 'دکتر صادقی';
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const session = (id, name, T, x = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const one = Object.values(q.session.imp)[0];
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.ucv = 1; q.session.s.ext.sel = []; q.session.st = {}; q.session.s.imp.sel = Object.keys(T);
  q.session.imp = Object.fromEntries(Object.keys(T).map(k => [k, Object.assign({}, one, { rs: 'new' }, T[k])])); Object.assign(q.session, x); q.planned = total(id); q.actual = total(id); return q; };
const mk = async (name, T, x, finish = true) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: total(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const r = await h.call('surgery', 'surgSave', Object.assign(session(id, name, T, x), { finish })); ok(r.ok, name + ': surgery saved', r); return id; };
const C = { ht: 'cover' }, H = { ht: 'heal' }, FOUR = { LR6: C, UR6: C, LL6: C, UL6: H };
const plan = id => { const o = h.sql(`select pros, surg, total, settle from plans where id='${id}'`)[0]; return { pr: JSON.parse(o.pros || '{}'), sg: JSON.parse(o.surg), o }; };
const money = id => { const { sg, o } = plan(id); return J([sg.actual, o.total, o.settle, h.sql(`select amount, st from pays where plan='${id}' order by at`)]); };
const names = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(p => [p.id, p.name]));
const shares = id => { const N = names(); return h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]').filter(l => l.shOnly).map(l => ({ who: N[l.sp || l.payee] || '', q: Number(l.qty), fee: Number(l.fee) }))); };
const of = (id, who) => shares(id).filter(l => l.who.includes(who)).reduce((a, l) => a + l.fee, 0), sum = id => shares(id).reduce((a, l) => a + l.fee, 0);
const recs = id => h.sql(`select tooth from unc_rec where plan='${id}' order by tooth`).map(r => r.tooth).join(), charged = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines)).filter(l => l.name === 'آنکاوری').reduce((a, l) => a + Number(l.qty), 0);
const open = (id, k = 'uncover') => h.tasks(id).filter(t => t.kind === k && !t.done).map(t => t.info.split(',').sort().join()).sort().join('|'), ev = id => h.sql(`select title, detail from events where plan='${id}' and undone=0 order by at desc, rowid desc`);
const visitOf = async (id, n) => { const v = h.appts(id).find(a => a.kind === 'uncover' && a.st === 'set'); if (v) return v.id; await h.appt(id, n, 'uncover', h.today(), h.tasks(id).find(t => t.kind === 'uncover' && !t.done).id); return h.appts(id).find(a => a.kind === 'uncover' && a.st === 'set').id; };
const done = (id, aid, unc, doc = D1) => h.must('staff', 'apptSet', { aid, st: 'done', doc, unc, by: 'منشی' }), st = (id, aid) => h.appts(id).find(a => a.id === aid).st;
const pay = id => h.must('staff', 'payAdd', { id, pid: 'y-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 'p', amount: 1000, by: 'م', note: '' }, sendId: uuid() });
try {
  const svc = h.sql("select id from fin_svc where name='بستن هیلینگ'")[0].id; h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${svc}', id, ${FEE} from fin_payee where kind='doctor'`);
  const D2 = h.sql("select name from fin_payee where kind='doctor' and name like '%علوی%'")[0].name, N = ['بیمار یک', 'بیمار دو', 'بیمار سه', 'بیمار چهار', 'بیمار پنج'];
  const A = await mk(N[0], FOUR), B = await mk(N[1], FOUR), E = await mk(N[2], FOUR), F = await mk(N[3], FOUR), G = await mk(N[4], FOUR);
  /* a base that failed in its own session */
  const X = { LR6: C, UR6: C, LL6: { ht: 'cover', rs: 'fail', rep: 0 }, UL6: H }, P = await mk('بیمار شش', X, { ucf: 1 }), Q = await mk('بیمار هفت', X), Y = await mk('بیمار هشت', Object.assign({}, X, { LL6: { ht: 'cover', rs: 'fail', rep: 1 } }), { ucf: 1 });
  ok(charged(P) === 2 && open(P) === 'LR6,UR6', '1: failed and not placed again: two uncoveries charged, two bases wait', [charged(P), open(P)]); ok(charged(Q) === 3, '2: a session without the mark keeps its three', charged(Q)); ok(charged(Y) === 3, '3: a second fixture placed in its place: three', charged(Y));
  { const s = plan(P).sg.sessions[0], q = session(P, 'بیمار شش', X); q.session.ucv = 1; const r = await h.call('manager', 'surgFix', { id: P, n: 1, session: Object.assign({}, s, { ucf: undefined }), actual: plan(P).sg.actual, by: 'مدیر', cnt: 1, exact: 1, sendId: uuid() }); ok(r.ok && plan(P).sg.sessions[0].ucf === 1 && charged(P) === 2, '4: a correction keeps the mark', [r, charged(P)]);
    const s2 = plan(Q).sg.sessions[0], r2 = await h.call('manager', 'surgFix', { id: Q, n: 1, session: Object.assign({}, s2, { ucf: 1 }), actual: plan(Q).sg.actual, by: 'مدیر', cnt: 1, exact: 1, sendId: uuid() }); ok(r2.ok && plan(Q).sg.sessions[0].ucf === undefined && charged(Q) === 3, '5: nor does a correction add it to an earlier session', [r2, charged(Q)]); }
  /* a tooth recorded in two sessions */
  const Z = await mk('بیمار نه', { LR6: C, UR6: C }, {}, false); { const q = session(Z, 'بیمار نه', { LR6: C, LL6: C }); q.dupOk = 1; await h.must('staff', 'toSurgery', { id: Z }); const r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'بیمار نه: second session', r); }
  await h.travel(95); const m = Object.fromEntries([A, B, E, F, G].map(id => [id, money(id)])), V = {}; for (const [i, id] of [A, B, E, F, G].entries()) V[id] = await visitOf(id, N[i]);
  /* two doctors on one day */
  await done(A, V[A], ['LR6'], D2); let r = await h.call('staff', 'uncFix', { id: A, was: ['LR6'], teeth: ['LR6', 'UR6'], doc: D1, by: 'منشی', sendId: uuid() });
  ok(r.ok && of(A, 'صادقی') === FEE && of(A, 'علوی') === FEE, '6: a tooth added for another doctor: each has his own share', [r, shares(A)]);
  r = await h.call('staff', 'uncFix', { id: A, was: ['LR6', 'UR6'], teeth: ['LR6', 'UR6'], doc: D1, by: 'منشی', sendId: uuid() }); ok(r.ok && r.same && of(A, 'علوی') === FEE, '7: saved with the same teeth: nothing moves', [r, shares(A)]);
  r = await h.call('staff', 'uncFix', { id: A, was: ['LR6', 'UR6'], teeth: ['LL6', 'LR6', 'UR6'], doc: D1, by: 'منشی', sendId: uuid() }); ok(r.ok && of(A, 'صادقی') === 2 * FEE && of(A, 'علوی') === FEE, '8: one more tooth: the other doctor keeps his', shares(A));
  r = await h.call('staff', 'uncFix', { id: A, was: ['LL6', 'LR6', 'UR6'], teeth: ['LL6', 'LR6', 'UR6'], doc: D1, docAll: 1, by: 'منشی', sendId: uuid() }); ok(r.ok && of(A, 'صادقی') === 3 * FEE && of(A, 'علوی') === 0 && /پزشک عوض شد: LR6 از .*علوی/.test(ev(A)[0].detail), '9: all of them, when it is said: the history names the tooth and both doctors', [shares(A), ev(A)[0]]);
  /* the visit taken back after a payment */
  const s0 = plan(B).pr.stage; await done(B, V[B], ['LR6', 'UR6', 'LL6']); ok(plan(B).pr.stage === 'impr' && sum(B) === 3 * FEE, '10: done: three shares, the impression is next', [plan(B).pr.stage, shares(B)]); await pay(B); const mB = money(B);
  r = await h.call('staff', 'apptSet', { aid: V[B], st: 'set', by: 'منشی' }); ok(r.ok && !recs(B) && sum(B) === 0 && plan(B).pr.stage === s0 && st(B, V[B]) === 'set' && open(B) === 'LL6,LR6,UR6' && !open(B, 'impr') && !Object.keys(plan(B).pr.unc || {}).length, '11: taken back after a payment: no share, the bases and the stage as before', [r, recs(B), shares(B), plan(B).pr.stage, st(B, V[B]), h.tasks(B)]);
  ok(money(B) === mB, '12: the payments and the cost stay', [mB, money(B)]); await done(B, V[B], ['LR6', 'UR6', 'LL6'], D2); ok(of(B, 'علوی') === 3 * FEE && of(B, 'صادقی') === 0 && plan(B).pr.stage === 'impr' && open(B, 'impr') !== '', '13: done again by another doctor: only he is paid', [shares(B), plan(B).pr.stage]);
  /* … after a correction of its teeth */
  await done(E, V[E], ['LR6', 'UR6']); await h.must('staff', 'uncFix', { id: E, was: ['LR6', 'UR6'], teeth: ['LR6', 'UR6', 'LL6'], doc: D1, by: 'منشی', sendId: uuid() });
  r = await h.call('staff', 'apptSet', { aid: V[E], st: 'set', by: 'منشی' }); ok(!r.ok && /LL6/.test(r.error) && /اصلاح/.test(r.error) && st(E, V[E]) === 'done' && sum(E) === 3 * FEE, '14: a tooth added by hand since: refused, says which', [r, shares(E)]);
  await h.must('staff', 'uncFix', { id: E, was: ['LL6', 'LR6', 'UR6'], teeth: ['LR6', 'UR6'], by: 'منشی', sendId: uuid() }); r = await h.call('staff', 'apptSet', { aid: V[E], st: 'set', by: 'منشی' }); ok(r.ok && !recs(E) && sum(E) === 0 && plan(E).pr.stage !== 'impr' && open(E).split(/[,|]/).sort().join() === 'LL6,LR6,UR6', '15: without it: taken back, each base waits once', [r, shares(E), h.tasks(E), h.appts(E)]);
  /* the implant taken off by a correction of the session */
  await done(F, V[F], ['LR6', 'UR6', 'LL6']); { const s = JSON.parse(JSON.stringify(plan(F).sg.sessions[0])); delete s.imp.LL6; s.s.imp.sel = s.s.imp.sel.filter(k => k !== 'LL6'); r = await h.call('manager', 'surgFix', { id: F, n: 1, session: s, actual: plan(F).sg.actual, by: 'مدیر', cnt: 1, exact: 1, sendId: uuid() }); }
  ok(r.ok && recs(F) === 'LR6,UR6' && sum(F) === 2 * FEE && !(plan(F).pr.unc || {}).LL6 && ev(F).some(e => /سهم بستن هیلینگ/.test(e.title) && /LL6/.test(e.detail)), '16: its share goes with it, written in the history', [r, recs(F), shares(F)]);
  { const s = JSON.parse(JSON.stringify(plan(F).sg.sessions[0])); Object.assign(s.imp.UR6, { rs: 'fail', rep: 0 }); r = await h.call('manager', 'surgFix', { id: F, n: 1, session: s, actual: plan(F).sg.actual, by: 'مدیر', cnt: 1, exact: 1, sendId: uuid() }); ok(r.ok && recs(F) === 'LR6' && sum(F) === FEE, '17: corrected to failed: no share either', [r, shares(F)]); }
  { const vZ = await visitOf(Z, 'بیمار نه'); await done(Z, vZ, ['LR6', 'UR6', 'LL6']); const s = JSON.parse(JSON.stringify(plan(Z).sg.sessions[0])); delete s.imp.LR6; s.s.imp.sel = ['UR6']; r = await h.call('manager', 'surgFix', { id: Z, n: 1, session: s, actual: plan(Z).sg.actual, by: 'مدیر', cnt: 1, exact: 1, sendId: uuid() }); ok(r.ok && recs(Z) === 'LL6,LR6,UR6' && sum(Z) === 3 * FEE, '17b: taken off one session, still placed by the other: its share stays, once', [r, recs(Z), shares(Z)]); }
  /* the accountant's own form */
  await done(G, V[G], ['LR6', 'UR6', 'LL6']); { const v = h.sql(`select * from fin_inv where plan='${G}' and st='ok' order by no desc`)[0]; h.sql(`update fin_inv set by='حسابدار' where id='${v.id}'`); }
  r = await h.call('staff', 'uncFix', { id: G, was: ['LL6', 'LR6', 'UR6'], teeth: ['LR6'], by: 'منشی', sendId: uuid() }); ok(r.ok && /حسابدار/.test(r.warn || '') && sum(G) === 3 * FEE, '18: lowered on a day with the accountant\'s form: the form stays, the user is told', [r, shares(G)]);
  ok([A, E, G].every(id => money(id) === m[id]), '19: the patients\' cost, payments and settlement never moved', [m, [A, E, G].map(money)]);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
