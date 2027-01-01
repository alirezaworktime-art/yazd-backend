// healing-paid-before-forgiven.test.mjs (server): the healing deposit was paid with one settlement; a later correction made the surgery cost more and that new difference was forgiven.
// The forgiveness is of the new work, so the healing gives its whole price back when it is returned. Healing added by the correction and forgiven gives nothing back.
// Run: node scripts/run-test.mjs tests/finance/healing-deposit/healing-paid-before-forgiven.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
/* a «فقط پایه» patient who paid his plan; the surgery closed n healings of 1M and cost «other» more */
const file = async (name, n, other = 0) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.h = d.h || {}; d.h.iOnly = 1; d.s.imp = d.s.imp || {}; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total); await pay(id, T); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.hl = n; q.planned = T; q.actual = T + n * M + other; await h.must('surgery', 'surgSave', q); return { id, T } };
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const settle = (id, amount, hl) => h.call('consultant', 'settleDone', { id, waive: Object.assign({ amount, note: 'رایگان آزمون' }, hl === undefined ? {} : { hl }), pays: [], by: 'مشاور', sendId: uuid() });
const back = (id, n) => h.must('staff', 'hlReturn', { id, n, by: 'پذیرش', sendId: uuid() }), info = id => h.must('staff', 'hlReturn', { id, op: 'info' });
const bal = async id => (await h.must('consultant', 'get', { id })).bal, open = id => Number(h.sql(`select coalesce(sum(amount),0) s from refunds where plan='${id}' and st='open'`)[0].s), vou = id => h.sql(`select count(*) n from fin_doc where src='hlr' and st='ok' and ref like '${id}:%'`)[0].n;
const surg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg);
/* the manager corrects the session: n healings of 1M, the other work «other» more than the plan */
const correct = (id, name, T, n, other) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.finish = true; q.session.hl = n; q.planned = T; q.actual = T + n * M + other; return h.must('manager', 'surgFix', { ...q, n: 1, cnt: 1, by: 'مدیر', sendId: uuid() }); };
const settlePaid = (id, amount) => h.must('consultant', 'settleDone', { id, pays: [{ kind: 'cash', amount, by: 'م' }], by: 'مشاور', sendId: uuid() });
try {
  for (const old of [0, 1]) { const N = 'بیمار هیلینگ اول ' + old, { id, T } = await file(N, 2); await settlePaid(id, 2 * M); ok(surg(id).hlSet === 2 * M, (old ? '2' : '1') + ' two healings paid in the settlement: the file keeps how much of it was healing', surg(id).hlSet);
    if (old) { const s = surg(id); delete s.hlSet; h.sql(`update plans set surg='${JSON.stringify(s).replace(/'/g, "''")}' where id='${id}'`); }
    await correct(id, N, T, 2, M); let r = await info(id); ok(r.due === 0, '  a new 1M of other work: none of the open difference is healing' + (old ? ' (a file settled before this was kept)' : ''), r);
    r = await settle(id, M); ok(r.ok, '  it is forgiven', r); r = await info(id); ok(r.fg === 0 && r.amts.join() === M + ',' + 2 * M, '  no healing was forgiven', r);
    r = await back(id, 2); const b = await bal(id); ok(r.amount === 2 * M && r.refund === 2 * M && open(id) === 2 * M && b.total === T, '  both returned: the 2M he paid goes back', { r, b, o: open(id) }); }
  { const N = 'بیمار هیلینگ افزوده', { id, T } = await file(N, 2); await settlePaid(id, 2 * M); await correct(id, N, T, 3, 0); let r = await info(id); ok(r.due === M, '3 the correction added a healing: the open 1M is healing', r);
    r = await settle(id, M); ok(r.ok, '  it is forgiven', r); r = await back(id, 3); const b = await bal(id); ok(r.amount === 2 * M && open(id) === 2 * M && b.total === T, '  the three returned: only the 2M he paid goes back', { r, b, o: open(id) }); }
  { const N = 'بیمار هیلینگ از برگه', { id, T } = await file(N, 2); await pay(id, 2 * M); let s = surg(id); ok(s.hlSet === 2 * M && s.settledDiff === 2 * M, '4 paid in the payment sheet: kept too', { h: s.hlSet, d: s.settledDiff }); await correct(id, N, T, 2, M); { const r = await settle(id, M); ok(r.ok, '  new work forgiven', r); } const r = await back(id, 2); ok(r.amount === 2 * M && open(id) === 2 * M, '  the 2M goes back', r); }
  { const j = await h.must('surgery', 'get', { id: h.sql("select id from plans where surg like '%hlSet%' limit 1")[0].id }); ok(!JSON.stringify(j).includes('hlSet'), '5 the surgery login does not receive the amount'); }
} catch (e) { ok(false, 'run', e.stack) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
