// healing-settings-tariff.test.mjs (server): td4 — a plan with «هزینه هیلینگ» ticked and no healing tariff of its own takes the settings tariff
// (io_heal) for the healing it leaves out of the cash discount, as getSurgeryHealingTariff and the page do: «نقد جراحی با تخفیف» after the surgery (m52, 1%
// so no rounding step) of an overdenture plan (4 bases) with the settings tariff 1,000,000 equals the one of the same plan with ioh 1,000,000.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const HP = 1000000, BASES = ['UR3', 'UR1', 'UL1', 'UL3'], HT = { UR3: 'heal', UR1: 'chl', UL1: 'heal', UL3: 'cover' };
const mk = async (nm, mark, IOH) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.unc = ''; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: IOH }); d.pay.disc = '1'; if (mark) d.s.imp.ip.hlc = mark; else delete d.s.imp.ip.hlc; });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const BASEAMT = 50000000;
const body = (id, nm) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.st = {}; q.session.s.ext.sel = []; q.session.fu = [];
  q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: [], jc: {} }); q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: ['U:4', ...BASES] }); q.session.imp = {};
  BASES.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' }; }); q.session.ucv = 1; q.session.hlk = ['UR3', 'UR1', 'UL1']; q.session.hl = 3;
  q.pm = 1; q.planned = T(id); q.actual = BASEAMT + 3 * HP; q.hp = HP; return q };
try {
  const st = JSON.parse((h.sql(`select v from kv where k='settings'`)[0] || {}).v || '{}'); st.prices = st.prices || {}; st.prices.io_heal = { price: '1,000,000' };
  ok((await h.call('manager', 'settings', { settings: st })).ok !== false, 'settings: healing tariff 1,000,000');
  const info = async (nm, IOH) => { const id = await mk(nm, '1', IOH); const r = await h.call('surgery', 'surgSave', body(id, nm)); ok(r && r.ok, nm + ': surgery saved', r);
    const m = await h.must('staff', 'm52SurgDisc', { id, op: 'info' }); return m };
  const a = await info('بیمار هیلینگ تعرفه‌ی طرح', '1,000,000'), b = await info('بیمار هیلینگ تعرفه‌ی تنظیمات', '');
  ok(a.pct === 1 && a.amt === Math.round((a.S - 4 * HP) / 100), 'plan tariff: 1% of the surgery part less 4 × 1,000,000', a);
  ok(b.S === a.S && b.amt === a.amt, 'no plan tariff: the settings tariff is left out the same way', { a, b });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
