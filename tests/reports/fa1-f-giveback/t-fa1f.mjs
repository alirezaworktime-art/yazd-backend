// t-fa1f (server; audit inventory/0, inventory/2, reports/0, reports/6): a fixture / part given back to the store — the positive 'use' row of a same-day
// session edit (m42d) or of a manager correction (m43b), and the 'ret' row of a deleted file — is netted in every report: «مالی» (m1Rep: material cost,
// count, list, profit, «ایمپلنت‌های مصرفی»), «هزینه در برابر درآمد» (mgrReport pl), the stock flow and the surgery / stock reconciliation (invReport).
// The rows in inv_moves are not rewritten: the readers net them. An untouched session and a return to the supplier read as before.
// Run: node scripts/run-test.mjs tests/reports/fa1-f-giveback/t-fa1f.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (!finish) { q.session.last = 0; q.last = 0 } return q };
const less = (q, drop) => { delete q.session.imp[drop]; for (const k of Object.keys(q.session.s || {})) { const sec = q.session.s[k]; if (sec && Array.isArray(sec.sel)) sec.sel = sec.sel.filter(t => t !== drop) } return q };
const FIX = 5000000, HEAL = 300000, BIG = 6000000, ONE = FIX + HEAL, SES = 2 * ONE; // prices of the test stock; one recorded session = 2 fixtures + 2 healings
/* the truth, straight from the stock rows: what left the store minus what came back for a patient */
const truth = (from, to) => { const r = h.sql(`select coalesce(-sum(val),0) v, coalesce(-sum(delta),0) n from inv_moves where (type='use' or (type='ret' and coalesce(ref,'')<>'')) and day>='${from}' and day<='${to}'`)[0]; return { v: r.v, n: r.n } };
const fixNet = id => -h.sql(`select coalesce(sum(m.delta),0) s from inv_moves m join inv_items i on i.id=m.item where m.ref='${id}' and i.kind='fix'`)[0].s;
const rep = async (from, to) => {
  const pl = await h.call('manager', 'mgrReport', { kind: 'pl', from, to }), m1 = await h.call('manager', 'm1Rep', { from, to });
  const rc = await h.call('manager', 'invReport', { kind: 'recon', from, to }), fl = await h.call('manager', 'invReport', { kind: 'flow', from, to });
  if (!pl.ok || !m1.ok || !rc.ok || !fl.ok) throw new Error('report: ' + J([pl, m1, rc, fl].find(x => !x.ok)));
  return { pl: (pl.rows || []).reduce((a, x) => a + (x.mat || 0), 0), m1, mat: m1.mat, imp: m1.imp, recon: rc, flow: fl.rows,
    impOf: id => m1.imp.rows.filter(x => x.id === id).map(x => [x.day, x.tooth, x.d, x.l, x.n].join(' ')).sort() };
};
const same = (R, t, tag) => { ok(R.pl === t.v, tag + ': «بهای مواد مصرفی» (pl) = what really left the store', [R.pl, t.v]); ok(R.mat.total === t.v, tag + ': «مالی» material cost = the same number', [R.mat.total, t.v]);
  ok(R.mat.n === t.n, tag + ': «مالی» count of consumed items = net stock movement', [R.mat.n, t.n]);
  ok(R.mat.rows.reduce((a, x) => a + (x.cost || 0), 0) === R.mat.total && R.mat.rows.reduce((a, x) => a + x.n, 0) === R.mat.n, tag + ': the material list adds up to its total', R.mat.rows.slice(0, 6));
  ok(R.m1.profit === R.m1.rcv.total - R.m1.docs.total - R.m1.exp.total - R.mat.total, tag + ': profit = receipts − shares − expenses − that material cost', R.m1.profit) };
const flowOk = (R, tag) => { const Q = {}; h.sql('select id, qty from inv_items').forEach(i => { Q[i.id] = i.qty }); const badRows = R.flow.filter(x => x.cq !== Q[x.item]);
  ok(R.flow.length > 0 && !badRows.length, tag + ': stock flow — closing count of every item = the stock', badRows.slice(0, 3)) };
try {
  const d0 = h.today(), q0 = body('x', 'x', false).session.imp, T = Object.keys(q0), last = T[T.length - 1], first = T[0];
  { const lines = []; for (const m of Object.values(q0)) { lines.push({ spec: { kind: 'fix', b: m.b, sys: m.sys, d: m.d, l: m.l }, n: 30, price: FIX }); if (m.ht === 'heal' || m.ht === 'cover') lines.push({ spec: { kind: m.ht, b: m.b, sys: m.sys, d: m.hs || '-' }, n: 30, price: HEAL }) }
    lines.push({ spec: { kind: 'fix', b: q0[last].b, sys: q0[last].sys, d: '5', l: '8' }, n: 10, price: BIG });
    const r = await h.call('inventory', 'invRecv', { r: { day: d0, lines, note: 'fa1f' }, by: 'انبار', sendId: uuid() }); ok(r.ok, 'priced stock received', r); }
  const N = { A: 'بیمار الف', B: 'بیمار ب', C: 'بیمار پ', D: 'بیمار ت', E: 'بیمار ث', F: 'بیمار ج' }, P = {};
  for (const k of Object.keys(N)) { P[k] = await mk(N[k]); const r = await h.call('surgery', 'surgSave', body(P[k], N[k], 'DEF'.includes(k))); if (!r.ok) throw new Error('surgSave ' + k + ' ' + J(r)); }
  // ---- 1) nothing edited: the normal case
  let R = await rep(d0, d0), t = truth(d0, d0); const base = R;
  ok(t.v === 6 * SES && t.n === 24, 'six sessions took 12 fixtures and 12 healings out of the store', t); same(R, t, 'untouched');
  ok(R.mat.rows.length === 24 && R.mat.rows.every(x => x.n === 1 && (x.cost === FIX || x.cost === HEAL) && !/برگشت/.test(x.item)), 'untouched: one material row per item, with its cost', R.mat.rows.slice(0, 3));
  ok(R.imp.n === 12 && R.imp.rows.length === 12 && J(R.impOf(P.A)) === J([`${d0} ${first} ${q0[first].d} ${q0[first].l} 1`, `${d0} ${last} ${q0[last].d} ${q0[last].l} 1`].sort()), 'untouched: «ایمپلنت‌های مصرفی» = one row per implanted tooth', R.impOf(P.A));
  ok(R.recon.rows.length === 0 && R.recon.checked === 24 && R.recon.moves === 24, 'untouched: reconciliation finds nothing', [R.recon.checked, R.recon.moves, R.recon.rows.slice(0, 3)]); flowOk(R, 'untouched');
  // ---- 2) same-day edit by the assistant with nothing changed (audit: cost ×2 / ×3, every fixture listed twice)
  let r = await h.call('surgery', 'surgEdit', { ...body(P.B, N.B, false), n: 1 }); ok(r.ok && r.edit === 1, 'B: same-day edit, same content', r);
  ok(h.sql(`select count(*) n from inv_moves where ref='${P.B}' and type='use' and delta>0`)[0].n === 4, 'B: the edit wrote its give-backs as positive «use» rows (the rows the live database has)');
  R = await rep(d0, d0); t = truth(d0, d0); ok(t.v === 6 * SES && t.n === 24, 'B: the store is where it was', t); same(R, t, 'edit, same content');
  ok(R.mat.total === base.mat.total && R.pl === base.pl && R.m1.profit === base.m1.profit && R.mat.n === 24 && R.mat.rows.length === 24, 'edit, same content: cost, count, list and profit did not move', [R.pl, R.mat.total, R.mat.n, R.mat.rows.length, R.m1.profit]);
  ok(R.imp.n === 12 && J(R.impOf(P.B)) === J(base.impOf(P.A).map(x => x)), 'edit, same content: each implant is listed once', R.impOf(P.B));
  ok(R.recon.rows.length === 0 && R.recon.moves === 24, 'edit, same content: reconciliation still finds nothing', [R.recon.moves, R.recon.rows.slice(0, 4)]); flowOk(R, 'edit, same content');
  // ---- 3) same-day edit that removes one implant
  r = await h.call('surgery', 'surgEdit', { ...less(body(P.C, N.C, false), last), n: 1 }); ok(r.ok, 'C: same-day edit, one implant removed', r);
  R = await rep(d0, d0); t = truth(d0, d0); ok(t.v === 6 * SES - ONE && t.n === 22, 'C: one fixture and one healing are back in the store', t); same(R, t, 'edit, one implant less');
  ok(R.imp.n === 11 && J(R.impOf(P.C)) === J([`${d0} ${first} ${q0[first].d} ${q0[first].l} 1`]), 'edit, one implant less: only the remaining tooth is listed', R.impOf(P.C));
  ok(R.recon.rows.length === 0, 'edit, one implant less: reconciliation finds nothing', R.recon.rows.slice(0, 4)); flowOk(R, 'edit, one implant less');
  const day0 = R;
  // ---- 4) two days later: the manager corrects D (another fixture size) and F (one implant less); the file of E is deleted; one fixture goes back to the supplier
  await h.travel(2); const d2 = h.today();
  { const s = body(P.D, N.D, true); s.session.imp[last] = Object.assign({}, s.session.imp[last], { d: '5', l: '8' });
    r = await h.call('manager', 'surgFix', { id: P.D, n: 1, session: s.session, actual: s.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok && r.moved === 2, 'D: manager correction, other fixture size', r); }
  { const s = less(body(P.F, N.F, true), last); r = await h.call('manager', 'surgFix', { id: P.F, n: 1, session: s.session, actual: s.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok && r.moved === 2, 'F: manager correction, one implant less', r); }
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: P.E, by: 'مدیر' }); ok(r.ok, 'E: the whole file is deleted (its items return to the store as «ret» rows)', r);
  ok(h.sql(`select count(*) n from inv_moves where ref='${P.E}' and type='ret' and delta>0`)[0].n > 0, 'E: «ret» rows written');
  ok(fixNet(P.D) === 2 && fixNet(P.F) === 1 && fixNet(P.E) === 0, 'net fixtures per patient: D 2, F 1, E 0', [fixNet(P.D), fixNet(P.F), fixNet(P.E)]);
  // the whole period
  R = await rep(d0, d2); t = truth(d0, d2); const want = 6 * SES - ONE + (BIG - FIX) - ONE - SES;
  ok(t.v === want && t.n === 16, 'after the corrections the store lost exactly: 5 sessions − C’s implant − F’s implant + the dearer fixture of D', [t, want]); same(R, t, 'corrections, whole period');
  ok(R.imp.n === 8 && R.imp.rows.length === 8, '«ایمپلنت‌های مصرفی»: 8 fixtures for 8 implanted teeth', [R.imp.n, R.imp.rows.length]);
  ok(J(R.impOf(P.D)) === J([`${d0} ${first} ${q0[first].d} ${q0[first].l} 1`, `${d2} ${last} 5 8 1`].sort()), 'D: the replaced fixture is gone, the new one is listed with its tooth', R.impOf(P.D));
  ok(J(R.impOf(P.F)) === J([`${d0} ${first} ${q0[first].d} ${q0[first].l} 1`]) && R.impOf(P.E).length === 0 && !R.imp.rows.some(x => x.pat === N.E), 'F: one fixture; E (deleted): none', [R.impOf(P.F), R.impOf(P.E)]);
  ok(J(R.impOf(P.A)) === J(base.impOf(P.A)) && J(R.impOf(P.B)) === J(base.impOf(P.A)), 'A and B: as on the first day', [R.impOf(P.A), R.impOf(P.B)]);
  ok(R.recon.rows.length === 0, 'reconciliation, whole period: nothing (no «extra», «diff» or «miss» from the corrections)', R.recon.rows.slice(0, 5)); flowOk(R, 'corrections, whole period');
  // only the first day: cost stays on the day it was booked; a fixture that was given back later is not «used»
  R = await rep(d0, d0); t = truth(d0, d0); same(R, t, 'first day, read later');
  ok(R.mat.total === day0.mat.total && R.pl === day0.pl && R.mat.rows.length === day0.mat.rows.length, 'first day, read later: the cost of that day did not move', [R.mat.total, day0.mat.total]);
  ok(J(R.impOf(P.D)) === J([`${d0} ${first} ${q0[first].d} ${q0[first].l} 1`]) && R.impOf(P.F).length === 1 && R.impOf(P.E).length === 0 && R.imp.n === 7, 'first day, read later: the fixtures given back afterwards are off the list', [R.imp.n, R.impOf(P.D), R.impOf(P.F), R.impOf(P.E)]);
  ok(R.recon.rows.length === 0, 'first day, read later: reconciliation matches the corrected record', R.recon.rows.slice(0, 5));
  // only the correction day: the give-backs lower the cost of that day
  R = await rep(d2, d2); t = truth(d2, d2); ok(t.v === (BIG - FIX) - ONE - SES && t.n === -6, 'correction day: more came back than went out', t); same(R, t, 'correction day');
  { const minus = R.mat.rows.filter(x => x.n < 0), plus = R.mat.rows.filter(x => x.n > 0);
    ok(plus.length === 1 && plus[0].cost === BIG && minus.length > 0 && minus.every(x => / \(برگشت به انبار\)$/.test(x.item) && x.cost <= 0 && x.pat), 'correction day: the list shows the new fixture and the give-backs as minus rows, named', R.mat.rows); }
  ok(R.imp.n === 1 && J(R.impOf(P.D)) === J([`${d2} ${last} 5 8 1`]), 'correction day: «ایمپلنت‌های مصرفی» has the one new fixture', R.imp.rows);
  ok(R.recon.rows.length === 0, 'correction day: reconciliation shows nothing', R.recon.rows.slice(0, 5)); flowOk(R, 'correction day');
  // ---- 5) neighbours that must not change: a return to the supplier is not a patient give-back
  { const it = h.sql(`select id, qty from inv_items where kind='fix' and d='5' and l='8'`)[0], b4 = await rep(d0, d2);
    r = await h.call('inventory', 'invMove', { type: 'ret', item: it.id, n: 1, by: 'انبار', note: 'برگشت به فروشنده' }); ok(r.ok && r.qty === it.qty - 1, 'one fixture returned to the supplier', r);
    R = await rep(d0, d2); ok(R.pl === b4.pl && R.mat.total === b4.mat.total && R.mat.n === b4.mat.n && R.imp.n === b4.imp.n && R.m1.profit === b4.m1.profit, 'return to the supplier: material cost, count, implants and profit unchanged', [R.pl, b4.pl, R.mat.total, b4.mat.total]);
    const f = R.flow.find(x => x.item === it.id), f0 = b4.flow.find(x => x.item === it.id); ok(f && f.retq === 1 && f0.retq === 0 && f.useq === f0.useq && f.useq === 1, 'return to the supplier: in the «برگشت» column of the flow, surgery use unchanged', f); flowOk(R, 'return to the supplier');
    ok(R.recon.rows.length === 0, 'return to the supplier: reconciliation unchanged', R.recon.rows.slice(0, 3)); }
  // ---- 6) a real mismatch is still reported: a fixture taken for a patient outside any session
  { const it = h.sql(`select id from inv_items where kind='fix' and d='${q0[first].d}' and l='${q0[first].l}'`)[0];
    const d = new (await import('node:sqlite')).DatabaseSync(h.sql(`pragma database_list`)[0].file);
    d.prepare(`insert into inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,day) values (?,?,?,?,?,?,?,?,?,?,?)`).run(uuid(), it.id, -1, 0, 'use', new Date(Date.now() + 2 * 864e5).toISOString(), 'x', 'دندان UL1', P.A, N.A, d2); d.close();
    R = await rep(d0, d2); ok(R.recon.rows.length === 1 && R.recon.rows[0].st === 'extra' && R.recon.rows[0].tooth === 'UL1' && R.recon.rows[0].ref === P.A, 'reconciliation still reports a fixture that no session has', R.recon.rows);
    ok(R.imp.n === 9, '…and «ایمپلنت‌های مصرفی» counts it', R.imp.n); }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
