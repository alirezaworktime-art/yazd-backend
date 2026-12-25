// moved-fixture-own-value.test.mjs (server): a fixture recorded on the wrong tooth is moved to another tooth by a correction (nothing moves in the store), then the first tooth gets
// a fixture of the same size at another cost. Whichever of the two leaves later, by a correction of the manager or the same-day edit, its own value comes back and the other keeps its cost.
// Run: node scripts/run-test.mjs tests/inventory/moved-fixture-own-value/moved-fixture-own-value.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, M = 1000000, inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b });
const item = id => { const i = h.sql(`select qty, avg, coalesce(val,0) val from inv_items where id='${id}'`)[0]; return [i.qty, Math.round(i.avg), i.val] };
const moves = id => h.sql(`select type, delta, val, note from inv_moves where item='${id}' order by at, rowid`).map(m => [m.delta, m.val, (/دندان (\S+)/.exec(m.note || '') || [])[1] || '']);
const cost = (id, p) => h.sql(`select coalesce(-sum(val),0) v from inv_moves where item='${id}' and ref='${p}'`)[0].v; /* what the patient's fixtures of that size cost */
const newItem = async d => { const id = (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'IZEN', sys: '', d, l: '8' }, n: 1, sendId: uuid() })).id; await inv('invMove', { type: 'adj', item: id, n: 0, sendId: uuid() }); return id };
const recv = (id, n, price) => inv('invMove', { type: 'in', item: id, n, price, day: h.today(), sendId: uuid() });
const surg = async (name, d) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60 * M, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = false; q.session.last = 0; q.last = 0;
  q.session.imp = { UR6: { b: 'IZEN', sys: '', g: 'ko', d, l: '8', ht: '', hs: '', rs: 'new' } }; for (const x of Object.values(q.session.s || {})) if (x && Array.isArray(x.sel)) x.sel = x.sel.filter(k => k === 'UR6');
  await h.must('surgery', 'surgSave', q); return id };
const change = async (p, how, f) => { const g = JSON.parse(h.sql(`select surg from plans where id='${p}'`)[0].surg), s = JSON.parse(JSON.stringify(g.sessions[0])); f(s.imp);
  await h.must(how === 'surgFix' ? 'manager' : 'surgery', how, { id: p, n: 1, session: s, actual: g.actual, planned: g.planned, prs: g.prs, cnt: g.cnt, by: 'همکار', sendId: uuid() }) };
const copy = x => JSON.parse(JSON.stringify(x));
try {
  const sizes = ['4', '4.1', '4.2', '4.3', '4.4', '4.5']; await h.must('manager', 'settings', { settings: { catalog: [{ b: 'IZEN', sys: '', g: 'ko', d: [...sizes, '9'], l: ['8'], h: [] }] } }); await recv(await newItem('9'), 40, 9 * M);
  let i = 0;
  // the box of 10,000,000 went from UR6 to UL6, the box of 14,000,000 to UR6; last = the way of the correction that takes one off
  for (const [how, last] of [['surgFix', 'surgFix'], ['surgEdit', 'surgEdit'], ['surgFix', 'surgEdit']]) for (const [first, then, v] of [['UR6', 'UL6', 14], ['UL6', 'UR6', 10]]) {
    const d = sizes[i++], t = `${i}. moved by ${how}, ${first} leaves by ${last}: `, id = await newItem(d); await recv(id, 1, 10 * M); const p = await surg('بیمار ' + d, d);
    await change(p, how, x => { x.UL6 = x.UR6; delete x.UR6 }); await recv(id, 1, 14 * M); await change(p, how, x => { x.UR6 = copy(x.UL6) }); ok(cost(id, p) === 24 * M && item(id)[0] === 0, t + 'both cost 24,000,000', [item(id), moves(id)]);
    await change(p, last, x => { x[first].d = '9' }); ok(J(item(id)) === J([1, v * M, v * M]) && cost(id, p) === (24 - v) * M, t + `its ${v},000,000 is back, the other still costs ${24 - v},000,000`, [item(id), cost(id, p), moves(id)]);
    await change(p, last, x => { x[then].d = '9' }); ok(J(item(id)) === J([2, 12 * M, 24 * M]) && cost(id, p) === 0, t + 'the other leaves too: 24,000,000 on the shelf, the patient carries nothing', [item(id), cost(id, p), moves(id)]); }
  // three of one size: two moved on, one after the other
  { const id = await newItem('5'); await recv(id, 1, 10 * M); const p = await surg('بیمار پنج', '5'); await change(p, 'surgFix', x => { x.UL6 = x.UR6; delete x.UR6 }); await recv(id, 1, 14 * M); await change(p, 'surgFix', x => { x.UR6 = copy(x.UL6) });
    await change(p, 'surgFix', x => { x.LR6 = x.UR6; delete x.UR6 }); await recv(id, 1, 17 * M); await change(p, 'surgFix', x => { x.UR6 = copy(x.UL6) }); ok(cost(id, p) === 41 * M, '7.0 UL6 at 10,000,000, LR6 at 14,000,000, UR6 at 17,000,000', moves(id));
    await change(p, 'surgFix', x => { x.LR6.d = '9' }); ok(J(item(id)) === J([1, 14 * M, 14 * M]) && cost(id, p) === 27 * M, '7.1 LR6 leaves: its 14,000,000 is back', [item(id), moves(id)]);
    await change(p, 'surgFix', x => { x.UR6.d = '9' }); ok(J(item(id)) === J([2, 15500000, 31 * M]) && cost(id, p) === 10 * M, '7.2 UR6 leaves: its 17,000,000 is back, UL6 still costs 10,000,000', [item(id), moves(id)]); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
