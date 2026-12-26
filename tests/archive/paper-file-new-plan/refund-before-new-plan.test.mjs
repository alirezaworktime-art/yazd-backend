// refund-before-new-plan.test.mjs (server): a paper file whose 10,000,000 course was paid too much, the 3,000,000 above it given back (or moved to another file) before a new plan (51,000,000; surgery part
// 30,000,000) is confirmed; the plan is paid with 48,000,000 (45,000,000) and then its surgery costs 3,000,000 more. That money is not in the file any more: every file shows the same parts as the one that
// had paid exactly 10,000,000: the 3,000,000 of the surgery difference is owed today, as in a file without an old course, and the rest with the prosthesis. Run: node scripts/run-test.mjs <this file>
import { open, uuid, M } from '../paper-file-stated-balance/setup.mjs';
import { REC } from '../../harness/audit/A.mjs';
const { h, ok, paper, bal, payAdd, refund, end, fail } = await open();
const OLD = REC.queueAdd[0].req.id, E5 = [[5 * M, -30]], sub = (o, id, name) => { const q = JSON.parse(JSON.stringify(o).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; return q }, now = (ms = 0) => new Date(Date.now() + h.off() * 864e5 + ms).toISOString();
try {
  const other = await h.add('نمونه دوم'); await h.plan(other, 'نمونه دوم'); await h.confirm(other, 'نمونه دوم', 'book');
  /* the plan confirmed, 24,000,000 of its surgery part agreed in cash (cash) or nothing agreed */
  const confirm = async (id, name, cash) => { if (!cash) return h.confirm(id, name, 'book'); const q = sub(REC.confirm[0].req, id, name); q.record.data.pay = Object.assign({}, q.record.data.pay, { opt: '1', cash }); q.record.data.updatedAt = now(1000); q.next = 'book'; q.sendId = uuid();
    await h.must('consultant', 'queueOpen', { id }); q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; return h.must('consultant', 'confirm', q) };
  const surgery = (id, name, more) => { const q = sub(REC.surgSave[0].req, id, name); q.session.at = now(); q.sendId = uuid(); q.finish = true; q.actual = Number(q.planned) + more; q.session.oth = undefined; return h.must('surgery', 'surgSave', q) };
  const figures = async id => { const x = (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [id, other] })).files[0], o = (await h.must('staff', 'get', { id })).owe || {}, L = v => (v || []).map(y => [y.k, y.a]); return { rest: (await bal(id)).rest, sOwe: x.sOwe, surg: x.surg, now: o.d, why: L(o.why), later: L(o.later) } };
  const WAYS = [['10,000,000 paid', [[10 * M, -30]], async () => { }], ['13,000,000 paid, 3,000,000 given back', [[13 * M, -30]], id => refund(id, 3 * M)], ['5,000,000 and 8,000,000 on the site, 3,000,000 given back', E5, async id => { await payAdd(id, 8 * M); await refund(id, 3 * M) }],
    ['13,000,000 paid, 3,000,000 moved to another file', [[13 * M, -30]], id => h.must('staff', 'creditMove', { from: id, to: other, amount: 3 * M, mid: 'mw' + uuid().slice(0, 8), by: 'منشی', note: 'x', sendId: uuid() })]];
  let n = 0; for (const cash of ['', '24,000,000']) for (const paid of [45, 48]) { let A = ''; for (const [t, pays, before] of WAYS) {
    const name = 'نمونه استرداد ' + (++n), f = await paper(name, 10 * M, pays, { open: true, type: 'fix', stage: 'impw' }); await h.travel(1); await before(f.id); await confirm(f.id, name, cash); await payAdd(f.id, paid * M); await h.must('staff', 'toSurgery', { id: f.id }); await surgery(f.id, name, 3 * M);
    const x = await figures(f.id), left = (54 - paid) * M, T = `${cash || 'nothing'} agreed in cash, ${paid},000,000 for the plan, ${t}`;
    ok(x.rest === left && x.sOwe === (cash ? 3 * M : 0) && x.surg === 0 && x.now === 3 * M && JSON.stringify([x.why, x.later]) === JSON.stringify([[['diff', 3 * M]], [['pros', left - 3 * M]]]), T + ': the surgery difference is owed now, the prosthesis later', x); A = A || JSON.stringify(x); ok(JSON.stringify(x) === A, T + ': like the file that paid exactly', x) } }
} catch (e) { fail(e) }
end();
