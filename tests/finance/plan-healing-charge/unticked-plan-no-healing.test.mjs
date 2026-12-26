// unticked-plan-no-healing.test.mjs (server): td4 #4 review — a plan with «هزینه هیلینگ» not ticked (imp.ip.hlc '0') charges no healing whatever the page sends:
// a session sent with 3 healings (an older page / the offline queue, its amount + 3 × 1,000,000) is recorded with hl 0, hlk [], the surgery amount without the
// 3,000,000 and no «هیلینگ امانی» invoice line; the same through the file correction (surgFix). A ticked plan ('1') and one without a mark keep the 3 healings.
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
const hlLines = id => { const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) if (l.name === 'هیلینگ امانی') L.push(Number(l.qty)); return L };
try {
  for (const [tag, mark, keep] of [['0', '0', false], ['1', '1', true], ['none', null, true]]) {
    const nm = 'بیمار هیلینگ ' + tag, id = await mk(nm, mark); const r = await h.call('surgery', 'surgSave', body(id, nm)); ok(r.ok, tag + ': saved', r);
    const g = sg(id), s = g.sessions[0]; await h.must('accountant', 'finSync', {});
    if (keep) ok(s.hl === 3 && g.actual === BASEAMT + 3 * HP && hlLines(id).join() === '3', tag + ': the 3 healings are kept (hl 3, amount + 3,000,000, invoice × 3)', { hl: s.hl, actual: g.actual, inv: hlLines(id) });
    else ok(s.hl === 0 && J(s.hlk) === '[]' && g.actual === BASEAMT && !hlLines(id).length, tag + ': no healing (hl 0, amount without 3,000,000, no invoice line)', { hl: s.hl, hlk: s.hlk, actual: g.actual, inv: hlLines(id) });
  }
  /* a re-implanted healing base (rh 1, rhb 1, UR3 redo): the page charged it at half (1,000,000 + 1,000,000 + 500,000); exactly that comes off */
  { const nm = 'بیمار هیلینگ ۰ کاشت مجدد', id = await mk(nm, '0'); const q = body(id, nm); q.session.rh = 1; q.session.rhb = 1 /* the rule of its overdenture base */; q.session.imp.UR3 = Object.assign({}, q.session.imp.UR3, { rs: 'redo', ri: 1, rp: 0 }); q.actual = BASEAMT + 2.5 * HP;
    const r = await h.call('surgery', 'surgSave', q); const g = sg(id); ok(r.ok && g.sessions[0].hl === 0 && g.actual === BASEAMT, 're-implant: the half-priced healing comes off at half (amount back to the base exactly)', { r: r.ok, hl: g.sessions[0].hl, actual: g.actual, want: BASEAMT }); }
  /* the file correction of an unticked plan's session, sent with healings */
  const nm = 'بیمار اصلاح هیلینگ ۰', id = await mk(nm, '0'); let r = await h.call('surgery', 'surgSave', Object.assign(body(id, nm), { finish: true })); ok(r.ok, 'fix: saved', r);
  const q = body(id, nm); q.n = 1; q.sendId = uuid(); r = await h.call('manager', 'surgFix', q); ok(r && r.ok, 'fix: surgFix accepted', r);
  const g = sg(id); ok(g.sessions[0].hl === 0 && g.actual === BASEAMT, 'fix: the corrected session has no healing and no 3,000,000', { hl: g.sessions[0].hl, actual: g.actual });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
