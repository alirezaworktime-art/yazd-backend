// healing-mark-locked.test.mjs (server): td4 — once a surgery session has recorded healing, the plan's «هزینه هیلینگ» mark (imp.ip.hlc) cannot change:
// a ticked overdenture plan, 3 healings closed on the surgery day and given back (hlReturn, 3,000,000 off the file); then a save / confirm of the plan
// with the tick off is refused with a clear message, the mark stays '1' and the patient's balance does not move (no second credit of the healing);
// the manager's correction of the session afterwards keeps the healing (no second credit); a save that keeps the mark still goes through.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const HP = 1000000, BASES = ['UR3', 'UR1', 'UL1', 'UL3'], HT = { UR3: 'heal', UR1: 'chl', UL1: 'heal', UL3: 'cover' };
const mk = async (nm, mark) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.unc = ''; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); if (mark) d.s.imp.ip.hlc = mark; else delete d.s.imp.ip.hlc; });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const BASEAMT = 50000000;
const body = (id, nm) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.st = {}; q.session.s.ext.sel = []; q.session.fu = [];
  q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: [], jc: {} }); q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: ['U:4', ...BASES] }); q.session.imp = {};
  BASES.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' }; }); q.session.ucv = 1; q.session.hlk = ['UR3', 'UR1', 'UL1']; q.session.hl = 3;
  q.pm = 1; q.planned = T(id); q.actual = BASEAMT + 3 * HP; return q };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const rec = (id, f) => { const r = h.sql(`select name, nid, total, data from plans where id='${id}'`)[0], d = JSON.parse(r.data); f(d); d._v = d.updatedAt; d.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString();
  return { id, name: r.name, nid: r.nid, total: Number(r.total), data: d } };
const mark = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).s.imp.ip.hlc;
try {
  const nm = 'بیمار تیک هیلینگ قفل', id = await mk(nm, '1'); let r = await h.call('surgery', 'surgSave', body(id, nm)); ok(r && r.ok, 'surgery saved with 3 healings', r);
  r = await h.must('staff', 'hlReturn', { id, n: 3, by: 'پذیرش', sendId: uuid() }); ok(r.amount === 3 * HP, 'return of 3 healings → 3,000,000', r);
  const b0 = await bal(id), t0 = T(id);
  for (const action of ['save', 'confirm']) {
    r = await h.call('consultant', action, { record: rec(id, d => { d.s.imp.ip.hlc = '0'; }), sendId: uuid(), next: '' });
    ok(r && r.ok === false && /هیلینگ/.test(r.error || ''), action + ' with the tick off is refused with a clear message', r);
    const b = await bal(id); ok(mark(id) === '1' && T(id) === t0 && b.rest === b0.rest && (b.rfOpen || 0) === (b0.rfOpen || 0), action + ': mark, total and balance unchanged (no second credit)', { mark: mark(id), t0, t: T(id), b0, b }); }
  /* the manager's correction of that session afterwards keeps its 3 healings: the 3,000,000 given back is not taken off the surgery cost a second time */
  { const a0 = sg(id).actual, q = body(id, nm); q.n = 1; q.sendId = uuid(); q.actual = a0; r = await h.call('manager', 'surgFix', q); ok(r && r.ok, 'correction: surgFix accepted', r);
    const g = sg(id), b = await bal(id); ok(g.sessions[0].hl === 3 && g.actual === a0 && b.rest === b0.rest && (b.rfOpen || 0) + (b.credit || 0) === (b0.rfOpen || 0) + (b0.credit || 0), 'correction after the return: healing kept, the patient owed the same (no second credit)', { hl: g.sessions[0].hl, a0, actual: g.actual, b }); }
  r = await h.call('consultant', 'save', { record: rec(id, () => { }), sendId: uuid() }); ok(r && r.ok !== false, 'a save that keeps the mark goes through', r);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
