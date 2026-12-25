// uncovery-day-healings.test.mjs (server): the healings closed on the uncovery day (owner, 2026-12-25) — the visit cannot be ended without saying on which teeth, a base healed on
// the surgery day needs a confirmation, a failed base gives no share, the marked teeth are corrected later (uncFix) with history and undo; the doctor's share is one
// «بستن هیلینگ» per base and life and the patient's cost never moves. Run: WORKER=<bundle> node scripts/run-test.mjs <this file>
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => JSON.stringify(x).slice(0, 600);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, FEE = 210000;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async (name, ht) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const one = Object.values(q.session.imp)[0];
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.ucv = 1; q.session.s.ext.sel = []; q.session.st = {};
  q.session.s.imp.sel = Object.keys(ht); q.session.imp = Object.fromEntries(Object.keys(ht).map(k => [k, Object.assign({}, one, { ht: ht[k], rs: 'new' })])); q.planned = T(id); q.actual = T(id);
  const r = await h.call('surgery', 'surgSave', q); ok(r.ok, name + ': surgery saved', r); return id; };
const FOUR = { LR6: 'cover', UR6: 'cover', LL6: 'cover', UL6: 'heal' };
const row = id => { const o = h.sql(`select pros, surg, total, settle from plans where id='${id}'`)[0]; return { pr: JSON.parse(o.pros || '{}'), sg: JSON.parse(o.surg), o }; };
const money = id => { const { sg, o } = row(id); return J([sg.actual, sg.planned, o.total, o.settle, h.sql(`select amount, st from pays where plan='${id}' order by at`)]); };
const shares = id => h.sql(`select lines, day from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]').filter(l => l.shOnly).map(l => ({ d: v.day, n: l.name, q: Number(l.qty), fee: Number(l.fee), amt: Number(l.amt), why: l.why })));
const sum = id => shares(id).reduce((a, l) => a + l.fee, 0), recs = id => h.sql(`select tooth from unc_rec where plan='${id}' order by tooth`).map(r => r.tooth).join();
const open = id => h.tasks(id).filter(t => t.kind === 'uncover' && !t.done).map(t => t.info).sort().join('|');
const visit = id => h.appts(id).find(a => a.kind === 'uncover' && a.st === 'set'), ev = id => h.sql(`select id, title, detail from events where plan='${id}' and undone=0 and kind<>'evUndo' order by at desc, rowid desc`);
const bases = async id => { const r = await h.must('staff', 'get', { id }); return (r.uncb || (r.plan && r.plan.uncb) || (r.record && r.record.uncb)) || {}; };
try {
  const svc = h.sql("select id from fin_svc where name='بستن هیلینگ'")[0].id; h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${svc}', id, ${FEE} from fin_payee where kind='doctor'`);
  const A = await mk('بیمار الف', FOUR), B = await mk('بیمار ب', FOUR), C = await mk('بیمار پ', FOUR), D = await mk('بیمار ت', { UL6: 'heal', UR6: 'heal' }), E = await mk('بیمار ث', FOUR);
  { const b = await bases(A); ok(b.LR6 && b.LR6.st === 'due' && b.UL6.st === 'healed', 'the file says which bases wait and which got a healing', b); ok(open(A).split(',').sort().join() === 'LL6,LR6,UR6', 'the uncovery work names the three cover bases', open(A)); ok(!open(D), 'no cover base: no uncovery work', open(D)); }
  const inv0 = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines)).filter(l => l.name === 'آنکاوری').reduce((a, l) => a + Number(l.qty), 0); ok(inv0(A) === 3, 'surgery day: 3 uncoveries charged for 3 cover + 1 healing', inv0(A));
  await h.travel(95); for (const [id, n] of [[A, 'بیمار الف'], [B, 'بیمار ب'], [C, 'بیمار پ']]) if (!visit(id)) await h.appt(id, n, 'uncover', h.today(), h.tasks(id).find(t => t.kind === 'uncover').id);
  const mA = money(A), vA = visit(A);
  let r = await h.call('staff', 'apptSet', { aid: vA.id, st: 'done', doc: 'دکتر صادقی', by: 'منشی' }); ok(!r.ok && r.needTeeth && visit(A) && visit(A).id === vA.id && !recs(A), '1: the visit does not end without the teeth, nothing changes', r);
  r = await h.call('staff', 'apptSet', { aid: vA.id, st: 'done', doc: 'دکتر صادقی', by: 'منشی', unc: ['LR6', 'UL6'] }); ok(r.ok && recs(A) === 'LR6', '2: a base healed on the surgery day is not taken without a confirmation', [r, recs(A)]);
  ok(open(A).split(',').sort().join() === 'LL6,UR6', '3: the two bases left keep an uncovery work', open(A));
  ok(sum(A) === FEE && shares(A).every(l => l.n === 'بستن هیلینگ' && l.amt === 0), '4: one share «بستن هیلینگ», no amount for the patient', shares(A)); ok(money(A) === mA, '5: cost, payments and settlement of the patient stay', money(A));
  /* corrected in the file */
  r = await h.call('accountant', 'uncFix', { id: A, teeth: [] }); ok(!r.ok, '6: not the accountant', r);
  r = await h.call('consultant', 'uncFix', { id: A, was: [], teeth: ['LR6', 'UR6'], by: 'مشاور', sendId: uuid() }); ok(!r.ok && r.stale, '7: a stale page is refused', r);
  const fix = { id: A, was: ['LR6'], teeth: ['LR6', 'UR6', 'UL6'], uncX: ['UL6'], by: 'مشاور آزمایشی', sendId: uuid() }; r = await h.call('consultant', 'uncFix', fix); const r2 = await h.call('consultant', 'uncFix', fix);
  ok(r.ok && r2.ok && recs(A) === 'LR6,UL6,UR6' && sum(A) === 3 * FEE, '8: raised by the consultant to 3, once', [r, r2, shares(A)]);
  ok(/بستن هیلینگ اصلاح شد/.test(ev(A)[0].title) && /UL6/.test(ev(A)[0].detail) && /با تأیید مشاور آزمایشی/.test(ev(A)[0].detail), '9: history: before, after and who confirmed', ev(A)[0]);
  r = await h.call('surgery', 'uncFix', { id: A, was: ['LR6', 'UL6', 'UR6'], teeth: ['LR6', 'UL6'], by: 'دستیار', sendId: uuid() }); ok(r.ok && recs(A) === 'LR6,UL6' && sum(A) === 2 * FEE && open(A).includes('UR6'), '10: lowered by the assistant: its share goes, the base waits again', [r, shares(A), open(A)]);
  r = await h.call('staff', 'evUndo', { eid: ev(A)[0].id, id: A, by: 'منشی' }); ok(r.ok && recs(A) === 'LR6,UL6,UR6' && sum(A) === 3 * FEE, '11: undone: the record and the share are back', [r, recs(A), shares(A)]);
  r = await h.call('doctor', 'uncFix', { id: A, was: ['LR6', 'UL6', 'UR6'], teeth: ['LR6', 'UL6', 'UR6'], by: 'پزشک', sendId: uuid() }); ok(r.ok && r.same && sum(A) === 3 * FEE, '12: the same teeth: nothing new, never two shares', r);
  r = await h.call('staff', 'uncFix', { id: A, teeth: ['LR6', 'UL6', 'UR6', 'LL4'], by: 'منشی', sendId: uuid() }); ok(!r.ok && recs(A) === 'LR6,UL6,UR6', '13: a tooth without an implant is refused', r);
  await h.travel(1); r = await h.call('staff', 'uncFix', { id: A, day: h.today(), teeth: ['LR6'], by: 'منشی', sendId: uuid() }); ok(!r.ok && sum(A) === 3 * FEE, '14: a base closed on another day is not paid again', r);
  ok(money(A) === mA, '15: after all of it the patient\'s money is as it was', [mA, money(A)]);
  /* none closed; a failed base */
  const vB = visit(B), st0 = row(B).pr.stage; r = await h.call('surgery', 'apptSet', { aid: vB.id, st: 'done', doc: 'دکتر صادقی', uncNone: 1, by: 'دستیار' }); ok(r.ok && !recs(B) && sum(B) === 0 && row(B).pr.stage === st0 && open(B).split(',').length === 3, '16: «هیچ‌کدام»: no share, the stage stays, the three bases wait', [r, recs(B), row(B).pr.stage, open(B)]);
  const vC = visit(C); r = await h.call('staff', 'apptSet', { aid: vC.id, st: 'done', doc: 'دکتر صادقی', unc: ['LR6', 'UR6', 'LL6'], failT: ['LL6'], by: 'منشی' }); ok(r.ok && recs(C) === 'LR6,UR6' && sum(C) === 2 * FEE && !open(C), '17: the base failed in the same visit gives no share and no new uncovery work', [r, recs(C), shares(C), open(C)]);
  { const ap = ev(C)[0]; r = await h.call('staff', 'evUndo', { eid: ap.id, id: C, by: 'منشی' }); ok(r.ok && !recs(C) && sum(C) === 0, '18: the visit undone: no share left', [r, recs(C), shares(C)]); }
  /* the work closed from the reception's work list with its teeth */
  { const t = h.tasks(E).find(x => x.kind === 'uncover' && !x.done); r = await h.call('staff', 'taskDone', { id: t.id, how: 'did', unc: ['LR6'], doc: 'دکتر صادقی', by: 'منشی' }); ok(r.ok && recs(E) === 'LR6' && open(E).split(',').sort().join() === 'LL6,UR6', '19: the work marked done with one tooth: one record, the others wait', [r, recs(E), open(E)]);
    r = await h.call('staff', 'taskDone', { id: t.id, undo: 1, by: 'منشی' }); ok(r.ok && !recs(E) && sum(E) === 0, '20: undone', [r, recs(E), shares(E)]); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
