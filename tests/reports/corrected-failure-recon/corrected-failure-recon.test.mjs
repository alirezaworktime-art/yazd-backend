// corrected-failure-recon.test.mjs (server): a session recorded with a failed and replaced fixture on one tooth and corrected later to a plain implant gives back the second fixture of that tooth, not the
// fixture of its neighbour: «مغایرت انبار» stays empty and every implant has its own unit in the list of used implants. A real mismatch is still shown.
// Run: node scripts/run-test.mjs tests/reports/corrected-failure-recon/corrected-failure-recon.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const inv = (a, b) => h.must('inventory', a, { by: 'انباردار', sendId: uuid(), ...b }), recv = async (b, d, n, price) => (await inv('invMove', { type: 'in', spec: { kind: 'fix', b, d, l: '10' }, n, price })).id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, fail = []) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  Object.keys(q.session.imp).forEach((t, i) => { Object.assign(q.session.imp[t], { b: 'RC', sys: '', d: '4', l: '10' }); if (fail.includes(i)) Object.assign(q.session.imp[t], { rs: 'fail', rep: 1 }) }); return q };
const fix = (id, name, fail) => { const q = body(id, name, fail); return h.must('manager', 'surgFix', { id, n: 1, session: q.session, actual: q.actual, by: 'مدیر', sendId: uuid() }) };
const recon = async id => (await h.must('manager', 'invReport', { kind: 'recon', from: '2026-01-01', to: h.today() })).rows.filter(r => r.ref === id);
const out = id => -h.sql(`select coalesce(sum(delta),0) n from inv_moves where ref='${id}'`)[0].n, N = Object.keys(REC.surgSave[0].req.session.imp).length;
try {
  const item = await recv('RC', '4', 60, 1000000); ok(N >= 2, 'the recorded session has at least two implants', N);
  for (let i = 0; i < N; i++) { const nm = 'بیمار ' + 'الف ب پ ت ث ج'.split(' ')[i], id = await mk(nm); await h.must('surgery', 'surgSave', body(id, nm, [i])); ok(out(id) === N + 1 && !(await recon(id)).length, `tooth ${i + 1} failed and replaced: two units, no mismatch`, [out(id), await recon(id)]);
    await fix(id, nm, []); ok(out(id) === N && !(await recon(id)).length, `tooth ${i + 1} corrected to plain: one unit each, no mismatch`, [out(id), await recon(id)]);
    await fix(id, nm, [i]); ok(out(id) === N + 1 && !(await recon(id)).length, 'corrected back: the second fixture again', [out(id), await recon(id)]); }
  { const nm = 'بیمار همه', id = await mk(nm); await h.must('surgery', 'surgSave', body(id, nm, [0, 1])); await fix(id, nm, [1]); ok(out(id) === N + 1 && !(await recon(id)).length, 'two failures, one of them corrected', [out(id), await recon(id)]); await h.travel(1); await fix(id, nm, []); ok(out(id) === N && !(await recon(id)).length, 'the other one a day later', await recon(id));
    const f = (await h.must('manager', 'invReport', { kind: 'margin', from: '2026-01-01', to: h.today() })).rows.find(r => r.ref === id); ok(f && f.cost === N * 1000000, 'material cost: one fixture for each implant', f);
    h.sql(`delete from inv_moves where rowid=(select max(rowid) from inv_moves where ref='${id}' and delta<0)`); const R = await recon(id); ok(R.length === 1 && R[0].st === 'miss', 'a stock row that is really missing is shown', R) }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
