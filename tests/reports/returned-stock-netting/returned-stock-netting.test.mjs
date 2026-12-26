// returned-stock-netting.test.mjs (server; audit inventory/0, inventory/2, reports/0, reports/6): a fixture / part given back to the store — the positive 'use' row of a same-day
// session edit (m42d) or of a manager correction (m43b), and the 'ret' row of a deleted file — is netted in every report: «مالی» (m1Rep: material cost,
// count, list, profit, «ایمپلنت‌های مصرفی»), «هزینه در برابر درآمد» (mgrReport pl), the stock flow and the surgery / stock reconciliation (invReport).
// The rows in inv_moves are not rewritten: the readers net them. An untouched session and a return to the supplier read as before.
// Review cases: a deleted file that is restored reads as before the deletion; a manager correction that removes the first-written tooth (same fixture on
// two teeth, or the shared healing item) leaves the tooth that stayed; one correction row for two teeth is one unit per tooth; a use without price
// given back at a price (and the reverse) neither earns nor costs.
// Run: node scripts/run-test.mjs tests/reports/returned-stock-netting/returned-stock-netting.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { DatabaseSync } from 'node:sqlite';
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
    impOf: id => m1.imp.rows.filter(x => x.id === id).map(x => [x.day, x.tooth, x.d, x.l, x.n].join(' ')).sort(), rcOf: id => rc.rows.filter(x => x.ref === id).map(x => [x.st, x.day, x.tooth].join(' ')),
    matOf: name => m1.mat.rows.filter(x => x.pat === name) };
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
    const d = new DatabaseSync(h.sql(`pragma database_list`)[0].file);
    d.prepare(`insert into inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,day) values (?,?,?,?,?,?,?,?,?,?,?)`).run(uuid(), it.id, -1, 0, 'use', new Date(Date.now() + 2 * 864e5).toISOString(), 'x', 'دندان UL1', P.A, N.A, d2); d.close();
    R = await rep(d0, d2); ok(R.recon.rows.length === 1 && R.recon.rows[0].st === 'extra' && R.recon.rows[0].tooth === 'UL1' && R.recon.rows[0].ref === P.A, 'reconciliation still reports a fixture that no session has', R.recon.rows);
    ok(R.imp.n === 9, '…and «ایمپلنت‌های مصرفی» counts it', R.imp.n); }
  // ---- 7) review: which use a give-back cancels. Four new patients on the correction day, corrected / deleted two days later
  { const N2 = { G: 'بیمار چ', H: 'بیمار ح', K: 'بیمار خ', L: 'بیمار د' }, Q = {}, f0 = q0[first], l0 = q0[last], twin = q => { q.session.imp[last] = Object.assign({}, q.session.imp[last], { b: f0.b, sys: f0.sys, d: f0.d, l: f0.l }); return q };
    for (const k of Object.keys(N2)) { Q[k] = await mk(N2[k]); const q = body(Q[k], N2[k], true); if (k === 'H') twin(q); r = await h.call('surgery', 'surgSave', q); if (!r.ok) throw new Error('surgSave ' + k + ' ' + J(r)); }
    const two = [`${d2} ${first} ${f0.d} ${f0.l} 1`, `${d2} ${last} ${l0.d} ${l0.l} 1`].sort();
    R = await rep(d2, d2); ok(J(R.impOf(Q.L)) === J(two) && R.rcOf(Q.L).length === 0 && R.rcOf(Q.H).length === 0, 'new sessions: listed with their teeth, reconciliation clean', [R.impOf(Q.L), R.rcOf(Q.L), R.rcOf(Q.H)]);
    const kind = id => R.m1.imp.rows.filter(x => x.id === id).map(x => [x.tooth, x.rs, x.paper, x.fail, x.second].join(' ')).sort(), kind0 = kind(Q.L), mat0 = R.matOf(N2.L);
    await h.travel(2); const d4 = h.today();
    // G: the default session (two fixtures, one shared healing item) — the manager removes the tooth that was written first
    { const s2 = less(body(Q.G, N2.G, true), first); r = await h.call('manager', 'surgFix', { id: Q.G, n: 1, session: s2.session, actual: s2.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok && r.moved === 2, 'G: manager removes the first-written tooth', r); }
    // H: the same fixture on both teeth — the manager removes the first-written tooth (the give-back row names no tooth)
    { const s2 = less(twin(body(Q.H, N2.H, true)), first); r = await h.call('manager', 'surgFix', { id: Q.H, n: 1, session: s2.session, actual: s2.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok && r.moved === 2, 'H: same fixture on two teeth, manager removes the first-written tooth', r); }
    // K: both teeth get the same new fixture — one «مصرف اضافه» row per tooth
    { const s2 = body(Q.K, N2.K, true); for (const t of T) s2.session.imp[t] = Object.assign({}, s2.session.imp[t], { d: '5', l: '8' }); r = await h.call('manager', 'surgFix', { id: Q.K, n: 1, session: s2.session, actual: s2.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok && r.moved === 4, 'K: both teeth changed to one new fixture', r);
      ok(T.every(t => h.sql(`select count(*) n from inv_moves where ref='${Q.K}' and type='use' and delta=-1 and note like '%مصرف اضافه — دندان ${t}'`)[0].n === 1), 'K: the correction wrote one row per tooth'); }
    // L: the file is deleted and restored
    r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: Q.L, by: 'مدیر' }); ok(r.ok && r.trash, 'L: file deleted', r);
    r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: r.trash, by: 'مدیر' }); ok(r.ok, 'L: file restored', r);
    ok(h.sql(`select count(*) n from inv_moves where ref='${Q.L}' and type='use' and note like 'بازگردانی%'`)[0].n > 0 && fixNet(Q.L) === 2, 'L: the restore took the items out of the store again («use» rows without a tooth)');
    R = await rep(d2, d4); t = truth(d2, d4); same(R, t, 'review cases, both days');
    ok(J(R.impOf(Q.G)) === J([`${d2} ${last} ${l0.d} ${l0.l} 1`]) && R.rcOf(Q.G).length === 0, 'G: the tooth that stayed is listed; reconciliation finds nothing (shared healing item)', [R.impOf(Q.G), R.rcOf(Q.G)]);
    ok(J(R.impOf(Q.H)) === J([`${d2} ${last} ${f0.d} ${f0.l} 1`]) && R.rcOf(Q.H).length === 0, 'H: the tooth that stayed is listed, not the removed one; reconciliation finds nothing', [R.impOf(Q.H), R.rcOf(Q.H)]);
    ok(J(R.impOf(Q.K)) === J([`${d4} ${first} 5 8 1`, `${d4} ${last} 5 8 1`].sort()) && R.rcOf(Q.K).length === 0, 'K: one row per tooth with its tooth; reconciliation finds nothing', [R.impOf(Q.K), R.rcOf(Q.K)]);
    ok(J(R.impOf(Q.L)) === J(two) && J(kind(Q.L)) === J(kind0) && R.rcOf(Q.L).length === 0, 'L (restored): the same fixtures, on the surgery day, with tooth and kind; reconciliation finds nothing', [R.impOf(Q.L), kind(Q.L), R.rcOf(Q.L)]);
    ok(J(R.matOf(N2.L)) === J(mat0), 'L (restored): the material list reads as before the deletion', R.matOf(N2.L));
    { const tr = {}; h.sql('select item, sum(delta) s from inv_moves group by item').forEach(x => { tr[x.item] = x.s }); const br = (await rep(d0, d4)).flow.filter(x => x.cq !== tr[x.item]); ok(!br.length, 'review cases: stock flow — closing count of every item = the sum of its moves', br.slice(0, 3)); }
    R = await rep(d2, d2); ok(J(R.impOf(Q.L)) === J(two) && R.rcOf(Q.L).length === 0 && J(R.impOf(Q.H)) === J([`${d2} ${last} ${f0.d} ${f0.l} 1`]) && R.rcOf(Q.H).length === 0 && R.rcOf(Q.G).length === 0 && R.rcOf(Q.K).length === 0, 'surgery day, read later: L as before the deletion, H the tooth that stayed, reconciliation clean', [R.impOf(Q.L), R.impOf(Q.H), R.rcOf(Q.L), R.rcOf(Q.H), R.rcOf(Q.G), R.rcOf(Q.K)]);
    R = await rep(d4, d4); t = truth(d4, d4); same(R, t, 'second correction day');
    ok(R.impOf(Q.L).length === 0 && R.matOf(N2.L).length === 0 && R.impOf(Q.H).length === 0 && R.impOf(Q.G).length === 0, 'second correction day: the restored file adds nothing (no fixture without a tooth, no material line)', [R.impOf(Q.L), R.matOf(N2.L)]);
    ok(J(R.impOf(Q.K)) === J([`${d4} ${first} 5 8 1`, `${d4} ${last} 5 8 1`].sort()) && R.recon.rows.length === 0, 'second correction day: the two new fixtures of K; reconciliation shows nothing', [R.impOf(Q.K), R.recon.rows.slice(0, 4)]);
    // ---- 8) review (money): old-shape rows — a use without price given back at a price, and a priced use given back without a value
    const it = h.sql(`select id from inv_items where kind='fix' and d='5' and l='8'`)[0].id, at = (dd, k) => new Date(Date.now() + dd * 864e5 + k * 1000).toISOString();
    const raw = o => { const d = new DatabaseSync(h.sql(`pragma database_list`)[0].file); d.prepare(`insert into inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,cost,val,day) values (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(uuid(), it, o.delta, 0, o.type, o.at, 'x', o.note, o.ref, o.name, o.val == null ? null : BIG, o.val == null ? null : o.val, o.day); d.close() };
    const tot = async (from, to) => { const x = await rep(from, to); ok(x.pl === x.mat.total && x.mat.rows.reduce((a, y) => a + (y.cost || 0), 0) === x.mat.total && x.mat.rows.reduce((a, y) => a + y.n, 0) === x.mat.n, 'old rows: pl = «مالی» and the list adds up (' + from + '…' + to + ')', [x.pl, x.mat.total, x.mat.n]); return x };
    const b4 = await tot(d4, d4), w4 = await tot(d2, d4);
    raw({ delta: -1, type: 'use', at: at(2, 1), note: 'دندان UL3', ref: 'old-1', name: 'قدیمی ۱', day: d2 }); // no price, two days before the give-back
    raw({ delta: 1, type: 'use', at: at(4, 2), note: 'ویرایش جلسه‌ی 1 جراحی — برگشت ثبت قبلی', ref: 'old-1', name: 'قدیمی ۱', val: BIG, day: d4 });
    raw({ delta: -1, type: 'use', at: at(4, 3), note: 'دندان UL4', ref: 'old-2', name: 'قدیمی ۲', day: d4 }); // no price, given back the same day
    raw({ delta: 1, type: 'ret', at: at(4, 4), note: 'حذف کامل پرونده — برگشت به انبار', ref: 'old-2', name: 'قدیمی ۲', val: BIG, day: d4 });
    let a4 = await tot(d4, d4), aw = await tot(d2, d4);
    ok(a4.mat.total === b4.mat.total && a4.pl === b4.pl && a4.m1.profit === b4.m1.profit, 'a use without price given back at a price: material cost and profit of the give-back day do not move (no phantom income)', [a4.mat.total, b4.mat.total]);
    ok(aw.mat.total === w4.mat.total && aw.mat.n === w4.mat.n && aw.mat.noCost === w4.mat.noCost && a4.mat.noCost === b4.mat.noCost, '…and over both days: cost, count and the «بدون قیمت» count are where they were', [aw.mat.total, w4.mat.total, aw.mat.n, w4.mat.n, aw.mat.noCost, w4.mat.noCost]);
    ok(!aw.matOf('قدیمی ۱').length && !aw.matOf('قدیمی ۲').length && !a4.matOf('قدیمی ۲').length && a4.matOf('قدیمی ۱').every(x => !x.cost), '…and no line with a negative cost in the list', [aw.matOf('قدیمی ۱'), a4.matOf('قدیمی ۱'), a4.matOf('قدیمی ۲')]);
    raw({ delta: -1, type: 'use', at: at(4, 5), note: 'دندان UL5', ref: 'old-3', name: 'قدیمی ۳', val: -BIG, day: d4 }); // priced, given back without a value
    raw({ delta: 1, type: 'ret', at: at(4, 6), note: 'حذف کامل پرونده — برگشت به انبار', ref: 'old-3', name: 'قدیمی ۳', day: d4 });
    let p4 = a4; a4 = await tot(d4, d4); ok(a4.mat.total === p4.mat.total && a4.pl === p4.pl && a4.mat.n === p4.mat.n && a4.mat.noCost === p4.mat.noCost && !a4.matOf('قدیمی ۳').length, 'a priced use given back without a value: the returned item costs nothing', [a4.mat.total, p4.mat.total, a4.mat.n, p4.mat.n, a4.matOf('قدیمی ۳')]);
    raw({ delta: -1, type: 'use', at: at(4, 7), note: 'دندان UL6', ref: 'old-4', name: 'قدیمی ۴', day: d4 }); // a use without price that stays is still counted as «بدون قیمت»
    p4 = a4; a4 = await tot(d4, d4); const ax = await tot(d2, d4); ok(a4.mat.total === p4.mat.total && a4.mat.n === p4.mat.n + 1 && ax.mat.total === aw.mat.total && ax.mat.n === aw.mat.n + 1 && ax.mat.noCost === aw.mat.noCost + 1, 'a use without price that was not given back: counted, marked «بدون قیمت», no cost', [a4.mat.n, p4.mat.n, ax.mat.n, aw.mat.n, ax.mat.noCost, aw.mat.noCost]);
    const pa = await tot(d2, d2), pw = await tot(d2, d4); ok(pa.pl + a4.pl === pw.pl && pa.mat.total + a4.mat.total === pw.mat.total, 'the two days add up to the period', [pa.pl, a4.pl, pw.pl]); }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
