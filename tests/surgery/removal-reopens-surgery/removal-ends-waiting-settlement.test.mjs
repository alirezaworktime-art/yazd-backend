// removal-ends-waiting-settlement.test.mjs (server): the last session of a finished surgery is removed («حذف جلسه‌ی تکراری») after a count typed in the patient file had
// made its settlement wait. The surgery is open again (not finished, no difference), so nothing waits for a settlement: the state is the one before that session.
// Control: the same removal of a session whose own save made the settlement wait gives the same state.
// Run: WORKER=<bundle> node removal-ends-waiting-settlement.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 600))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, UP = 600000;
const getData = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const setData = (id, f) => { const d = getData(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total), row = id => h.sql(`select queue, settle, surg from plans where id='${id}'`)[0], sg = id => JSON.parse(row(id).surg || '{}');
const mk = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.unc = String(UP); d.pay.cash = ''; d.pay.disc = ''; d.s.imp.sel = ['UR3', 'UR1', 'UL1', 'UL3']; d.s.imp.jc = {}; if (d.s.ovd) d.s.ovd.sel = []; if (d.s.aox) d.s.aox.sel = []; });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id; };
/* a session of the teeth K (cover bases), recorded with the amount of all sessions so far */
const save = (id, nm, K, actual, finish, n) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  Object.assign(q.session, { at: new Date(Date.now() + (n - 1) * 6e4).toISOString(), st: {}, fu: [], ucv: 1, n, imp: {} }); q.session.s.ext.sel = []; q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: K, jc: {} }); if (q.session.s.ovd) q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: [] });
  K.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' }; }); delete q.session.hl; delete q.session.hlk;
  return h.call('surgery', 'surgSave', Object.assign(q, { sendId: uuid(), finish, pm: 1, cnt: 1, exact: 1, cq: 0, planned: T(id), actual, dupOk: 1 })); };
const drop = id => h.call('manager', 'surgDrop', { id, n: 2, why: 'تکراری', by: 'مدیر', sendId: uuid() });
const state = id => { const r = row(id), g = sg(id); return { queue: r.queue, settle: r.settle || '', finished: !!g.finished, diff: g.diff, n: (g.sessions || []).length }; };
try {
  for (const [tag, late] of [['a count typed after the save', true], ['the save itself (control)', false]]) { const nm = 'بیمار حذف ' + (late ? 'یک' : 'دو'), id = await mk(nm), t = T(id);
    let r = await save(id, nm, ['UR3', 'UR1'], t / 2, false, 1); ok(r.ok, tag + ': first session, surgery not finished', r); await h.must('staff', 'toSurgery', { id });
    r = await save(id, nm, ['UL1', 'UL3'], late ? t : t - 2 * UP, true, 2); let s = state(id);
    ok(r.ok && s.queue === 'surgdone' && s.finished && s.settle === (late ? '' : 'pending'), tag + ': second session finishes the surgery ' + (late ? 'as planned, nothing to settle' : 'below the plan, a settlement waits'), { r, s });
    if (late) { r = await h.call('staff', 'surgCounts', { id, n: 2, uc: 0, by: 'پذیرش', sendId: uuid() }); s = state(id); ok(r.ok && s.settle === 'pending' && s.diff === -2 * UP, tag + ': no uncovery for session 2 makes a settlement wait', { r, s }); }
    r = await drop(id); s = state(id);
    ok(r.ok && s.n === 1 && s.queue === 'surgpart' && !s.finished && s.diff === undefined, tag + ': session 2 removed, the surgery is open again without a difference', { r, s });
    ok(s.settle === '', tag + ': an open surgery has no settlement waiting', s);
    const it = ((await h.call('staff', 'queue', { ver: '', qh: '' })).items || []).find(x => x.id === id) || {}; ok(!it.settle, tag + ': reception\'s list does not show it as waiting for a settlement', { settle: it.settle, queue: it.queue }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
