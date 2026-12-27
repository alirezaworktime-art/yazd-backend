// open-surgery-healing-owed.test.mjs (server): while a surgery takes more than one session, the healing of a session is owed from that day on, apart from the surgery part and
// from its 70% (owner, 2026-12-26): file header, card, discharge gate and balance. A file paid 100% or 70% before the surgery; its payment that day; a second open session; the
// finish, which puts it in the surgery difference once; going on after the finish; a plan agreed with healing in its total; the tick off; nothing paid yet.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => String(JSON.stringify(x)).slice(0, 700), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, M = 1e6, K4 = ['UR3', 'UR1', 'UL1', 'UL3'], CASH = { opt: '2', cs: '100', cp: '100' }, P70 = { opt: '3', cs: '70', cp: '100', pct: '70' };
const setData = (id, f, total) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${total} where id='${id}'`) };
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const refer = async id => { if (!(await h.call('staff', 'toSurgery', { id })).ok) { await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون جلسه‌ی جراحی' }); await h.must('staff', 'toSurgery', { id }) } };
const mk = async (nm, terms, ip, S, P, paid) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  setData(id, d => { d.pay = Object.assign({}, d.pay, { disc: '0', n1: '', n3: '', cash: '', unc: '' }, terms); d.parts = { S, P }; d.fx6b = 1; d.s.imp.sel = K4.slice(); d.s.imp.jc = {}; const x = d.s.imp.ip = Object.assign({}, d.s.imp.ip); ['hlc', 'hlm', 'ioh', 'iohn'].forEach(k => delete x[k]); Object.assign(x, ip) }, S + P);
  if (paid) await pay(id, paid); await refer(id); return id };
const session = async (id, nm, n, K, hl, actual, o = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)), T = Number(h.sql(`select total from plans where id='${id}'`)[0].total); delete q.action; delete q.session.hl; delete q.session.hlk;
  Object.assign(q.session, { n, at: new Date(Date.now() + h.off() * 864e5 + n * 6e4).toISOString(), st: {}, fu: [], ucv: 1, hlr: 1, hlm: 'c', hl }); q.session.s.ext.sel = []; q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: K, jc: {} }); q.session.imp = {}; K.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' } });
  const r = await h.call('surgery', 'surgSave', Object.assign(q, { pm: 1, cnt: 1, exact: 2, cq: 0, dupOk: 1, planned: T, actual, prs: o.prs || 0, hp: M, finish: !!o.fin, sendId: uuid() })); if (!r.ok) throw Error(nm + ': ' + r.error) };
/* d: owed now by the header; h: the healing in it; c: the same on the card; g: what the discharge asks for; rest: the balance */
const read = async id => { const g = await h.must('staff', 'get', { id }), it = (await h.must('staff', 'queue', { ver: '', qh: '' })).items.find(x => x.id === id) || {}, a = await h.must('manager', 'fx4Allow', { id, step: 'dis', reason: 'مانده‌ی ترخیص' }) /* says what the gate finds short */, k = (g.owe.why || []).find(x => x.k === 'heal');
  return { d: g.owe.d, h: k ? k.a : 0, c: it.owe || 0, g: a.short, rest: g.bal.rest, later: (g.owe.later || []).map(x => x.k + x.a / M).join(' '), hidden: 'sinceSurgery' in g.bal } };
const is = (v, d, hl, rest, later) => v.d === d * M && v.h === hl * M && v.c === d * M && v.g === d * M && v.rest === rest * M && (later === undefined || v.later === later) && !v.hidden;
let id, nm, v;
try {
  { const s = JSON.parse((h.sql("select v from kv where k='settings'")[0] || {}).v || '{}'); await h.must('manager', 'settings', { settings: { prices: Object.assign({}, s.prices, { io_heal: { price: String(M) } }) } }) }
  for (const [t, terms, paid, l3, rst] of [['۱۰۰٪ نقد', CASH, 30, '', 0], ['۷۰٪ نقد', P70, 21, 'o39 ', 9]]) { nm = 'بیمار ' + t; id = await mk(nm, terms, {}, 30 * M, 20 * M, paid * M);
    await session(id, nm, 1, ['UR3', 'UR1', 'UL1'], 3, 25.5 * M); v = await read(id); ok(is(v, 3, 3, 23 + rst, l3 + 'pros20'), t + ', session 1 not finished: its 3 healings are owed that day', v);
    await pay(id, 3 * M); v = await h.must('staff', 'get', { id }); ok(v.owe.d === 0 && v.bal.rest === (20 + rst) * M, t + ': paid, nothing owed that day', v.owe);
    await refer(id); await session(id, nm, 2, ['UL3'], 1, 34 * M); v = await read(id); ok(is(v, 1, 1, 21 + rst, l3 + 'pros20'), t + ', session 2 not finished either: only its own healing', v);
    await refer(id); await session(id, nm, 3, [], 0, 54 * M, { prs: 20 * M, fin: 1 }); v = await read(id); ok(is(v, 1, 0, 21 + rst, l3 + 'pros20'), t + ', the finish: in the surgery difference, once', v); }
  { await pay(id, M); await refer(id); await session(id, nm, 4, ['LR3'], 1, 62.5 * M, { prs: 20 * M }); v = await h.must('staff', 'get', { id }); ok(v.bal.healOpen === M && (v.owe.why.find(x => x.k === 'heal') || {}).a === M, 'going on after the finish: only the healing of the new session', { o: v.owe, b: v.bal }) }
  nm = 'بیمار جمع طرح'; id = await mk(nm, CASH, { hlc: '1', hlm: 'c', ioh: '1,000,000' }, 34 * M, 20 * M, 34 * M); await session(id, nm, 1, ['UR3', 'UR1', 'UL1'], 3, 25.5 * M); v = await read(id); ok(is(v, 0, 0, 20), 'a plan agreed with healing: not asked for a second time', v);
  await refer(id); await session(id, nm, 2, ['UL3', 'LR3'], 2, 36.5 * M); v = await read(id); ok(is(v, 1, 1, 21), 'more healings than the plan has: only the one above it', v);
  nm = 'بیمار بی‌هیلینگ'; id = await mk(nm, CASH, {}, 30 * M, 20 * M, 30 * M); await session(id, nm, 1, ['UR3', 'UR1', 'UL1'], 0, 22.5 * M); v = await read(id); ok(is(v, 0, 0, 20), 'the tick off: nothing owed that day', v);
  nm = 'بیمار بی‌پرداخت'; id = await mk(nm, CASH, {}, 30 * M, 20 * M, 0); await session(id, nm, 1, K4, 4, 33 * M); v = await read(id); ok(is(v, 33, 4, 54, 'next1 pros20'), 'nothing paid: the session and its healing, the rest at the next session', v);
  await pay(id, 31 * M); v = await h.must('staff', 'get', { id }); ok(v.owe.d === 2 * M && v.owe.why.map(x => x.k + x.a / M).join() === 'heal2', 'money of that day: the session first, then its healing', v.owe);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
