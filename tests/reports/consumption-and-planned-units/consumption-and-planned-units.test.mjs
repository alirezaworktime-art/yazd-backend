// consumption-and-planned-units.test.mjs (server): a fully deleted file leaves every store consumption report (its stock is back), a restored one returns to
// them under the same doctor; planned implants count every base of All on X, the overdenture and a count typed per jaw.
// Run: node scripts/run-test.mjs tests/reports/consumption-and-planned-units/consumption-and-planned-units.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, sum = (L, k) => L.reduce((a, x) => a + (x[k] || 0), 0);
const mk = async (name, by) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.by = by; q.session.by = by; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = false; q.session.last = 0; q.last = 0; await h.must('surgery', 'surgSave', q); return id };
try {
  // ---- deleted file
  const imp = Object.values(REC.surgSave[0].req.session.imp), lines = [];
  for (const m of imp) { lines.push({ spec: { kind: 'fix', b: m.b, sys: m.sys, d: m.d, l: m.l }, n: 30, price: 1000 }); if (m.ht === 'heal' || m.ht === 'cover') lines.push({ spec: { kind: m.ht, b: m.b, sys: m.sys, d: m.hs || '-' }, n: 30, price: 50 }) }
  const d0 = h.today(); await h.must('inventory', 'invRecv', { r: { day: d0, lines }, by: 'انبار', sendId: uuid() });
  const A = await mk('بیمار الف', 'دستیار یک'), B = await mk('بیمار ب', 'دستیار دو');
  const it = h.sql(`select item from inv_moves where ref='${A}' and type='use' and item in (select id from inv_items where kind='fix')`)[0].item;
  const all = async (f, from = d0, to = h.today()) => { const r = async (kind, p) => h.must('manager', 'invReport', { kind, from, to, f, p }), o = {};
    for (const k of ['bypat', 'bydoc', 'bybrand', 'monthly', 'abc']) o[k] = sum((await r(k)).rows, 'val'); o.margin = sum((await r('margin')).rows, 'cost'); o.kpi = (await r('kpi')).cur.cogs; const v = await r('value'); o.value = v.total.cogs; o.bal = v.ok;
    o.names = [...new Set((await r('bypat')).rows.map(x => x.name).concat((await r('margin')).rows.map(x => x.name)))].sort().join('،'); o.docs = (await r('bydoc')).byDoc.map(x => x.doc + ':' + x.val).sort().join('،'); o.used = sum((await r('suggest', { n: 7, cover: 365 })).rows, 'used'); o.pers = sum((await r('pers')).rows, 'tot'); return o };
  const want = (o, v, n) => ['bypat', 'bydoc', 'bybrand', 'monthly', 'abc', 'margin', 'kpi', 'value'].every(k => o[k] === v) && o.bal && o.pers === n;
  await h.must('inventory', 'invFin', { op: 'costSave', rows: imp.map(m => ({ k: 'fix:' + m.b, cost: 500 })) });
  const prof = async () => (await h.must('accountant', 'finProfit', { from: d0, to: h.today() })).rows.map(r => r.name + ':' + r.imp).sort().join('،'), p0 = await prof();
  const b0 = await all({}), f0 = await all({ item: it }), N = b0.pers / 2; ok(want(b0, b0.value, N * 2) && b0.value > 0 && b0.names === 'بیمار الف،بیمار ب', 'two files: every report has the same consumption', b0);
  await h.travel(1); const del = await h.must('manager', 'm1Rep', { op: 'ptDel', id: A, by: 'مدیر' });
  const b1 = await all({}), f1 = await all({ item: it }); ok(want(b1, b0.value / 2, N) && b1.names === 'بیمار ب' && b1.docs.startsWith('دستیار دو:') && !b1.docs.includes('،'), '2.8 one deleted: its consumption is gone, the patient is not listed, the other stays', b1);
  ok(want(f1, f0.value / 2, f0.pers / 2) && f1.names === 'بیمار ب', '2.8 the same with a filter on one fixture', f1); ok(f1.used === f0.used / 2, '2.8 purchase suggestion counts only what was used', [f0.used, f1.used]);
  { const p1 = await prof(); ok(p0.includes('بیمار الف:') && !p0.includes('الف:0') && p1 === p0.split('،').filter(x => x.startsWith('بیمار ب')).join('،'), '2.8 profit report of the accountant: the same', [p0, p1]); }
  const dA = await all({ doc: 'دستیار یک' }); ok(dA.bypat === 0 && dA.bydoc === 0 && !dA.names, '2.8 filter on the doctor of the deleted file: nothing', dA);
  const by = await h.must('manager', 'invReport', { kind: 'bysup', from: d0, to: h.today() }), ws = await h.must('manager', 'invReport', { kind: 'waste', from: d0, to: h.today() }); ok(sum(by.rows, 'retn') === 0 && !ws.rows.length, '2.8 the give-back of a patient is no return to a supplier', [by.rows, ws.rows]);
  await h.must('manager', 'm1Rep', { op: 'ptRest', tid: del.trash, by: 'مدیر' }); const b2 = await all({}); ok(want(b2, b0.value, N * 2) && b2.names === b0.names && b2.docs === b0.docs, '2.8 restored: as before the deletion, under the same doctor', [b0, b2]);
  ok(await prof() === p0, '2.8 profit report after the restore: as before', await prof());
  // ---- planned units
  const plan = async (name, s) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); h.sql(`update plans set data=json_set(data,'$.s.imp',json('${JSON.stringify(s.imp || {})}'),'$.s.aox',json('${JSON.stringify(s.aox || {})}'),'$.s.ovd',json('${JSON.stringify(s.ovd || {})}')) where id='${id}'`); return id };
  const conv = async () => sum((await h.must('manager', 'mgrReport', { kind: 'conv', from: d0, to: h.today() })).rows, 'imp'), c0 = await conv();
  const P = [[await plan('بیمار پ', { aox: { sel: ['0:4', '1:6'] } }), 10], [await plan('بیمار ت', { imp: { sel: ['UR6', 'UR5'] }, ovd: { sel: { 'L:2': true } } }), 4], [await plan('بیمار ث', { imp: { sel: [], jc: { U: 3 } } }), 3]];
  const w = await h.must('manager', 'mgrReport', { kind: 'cl15wait' }); for (const [id, n] of P) { const r = w.rows.find(x => x.id === id); ok(r && r.plan === n && r.left === n, '2.9 waiting for surgery: ' + n + ' units', r) }
  h.sql(`update plans set surg='${JSON.stringify({ sessions: [{ imp: { UR6: { b: 'x' }, UL6: { b: 'x' } } }] })}' where id='${P[0][0]}'`); const r2 = (await h.must('manager', 'mgrReport', { kind: 'cl15wait' })).rows.find(x => x.id === P[0][0]); ok(r2 && r2.left === 8, '2.9 two placed: 8 left, still listed', r2);
  h.sql(`insert into tasks (id, plan, name, phone, kind, due, done, info, created) values ('t-${uuid()}', '${P[0][0]}', 'x', '', 'uncover', '${h.today()}', 0, '', '${h.today()}')`);
  const u = await h.must('manager', 'mgrReport', { kind: 'cl15unc', from: d0, to: h.today() }); ok(u.rows.concat(u.rows2).find(x => x.id === P[0][0]).n === 10, '2.9 uncovery due without teeth: 10 units', u.rows);
  ok(await conv() - c0 === 17, '2.10 approval-rate report: 10 + 4 + 3 planned implants', await conv() - c0);
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
