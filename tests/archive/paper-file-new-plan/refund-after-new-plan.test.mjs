// refund-after-new-plan.test.mjs (server): money given back after the new plan (30,000,000 surgery + 21,000,000 prosthesis) of a paper file, one implant of two placed and its 25,500,000 given back, then the
// second one in the file again. The old course of the file and what was given back or moved away before that plan are of no part of it: at every step the file says what the one that had paid its old
// course exactly says. The mark «مغایرت» of a cheque that is less than the surgery part is the amount that is missing, as for a patient without a paper file. Run: node scripts/run-test.mjs <this file>
import { open, uuid, M } from '../paper-file-stated-balance/setup.mjs';
import { REC } from '../../harness/audit/A.mjs';
const { h, ok, J, paper, payAdd, cheque, refund, end, fail } = await open();
const OLD = REC.queueAdd[0].req.id, now = () => new Date(Date.now() + h.off() * 864e5).toISOString();
const sheet = (id, name, cost, crowns) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = now(); q.session.oth = undefined; return Object.assign(q, { sendId: uuid(), pm: 1, dupOk: 1, finish: true, planned: 51 * M, actual: cost * M, prs: crowns * M }) };
try {
  const other = await h.add('نمونه دوم'); await h.plan(other, 'نمونه دوم'); await h.confirm(other, 'نمونه دوم', 'book'); let seq = 0;
  const figures = async id => { const g = await h.must('staff', 'get', { id }), x = (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [id, other] })).files[0], o = g.owe || {}, L = v => (v || []).map(y => [y.k, y.a / M]);
    return { rest: g.bal.rest / M, credit: g.bal.credit / M, held: g.bal.part.held ? [g.bal.part.held.s / M, g.bal.part.held.p / M] : null, now: (o.d || 0) / M, why: L(o.why), later: L(o.later), sOwe: x.sOwe / M } };
  const marked = async id => (((await h.must('staff', 'queue', { ver: '', qh: '' })).m12 || {})[id] || 0) / M;
  const cheque25 = id => payAdd(id, 25 * M, Object.assign(cheque(25 * M, 0, 1), { day: undefined, no: '7712345678901' + String(100 + seq), note: '(مغایرت)' }));
  { const name = 'نمونه عادی', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await cheque25(id); ok(await marked(id) === 5, 'without a paper file: 5,000,000 is missing', await marked(id)); }
  const old = (pays, before = async () => { }) => async name => { const f = await paper(name, 10 * M, pays, { open: true, type: 'fix', stage: 'impw' }); await h.travel(1); await before(f.id); return f.id };
  const FILES = [['10,000,000 paid before the entry', old([[10 * M, -30]])], ['5,000,000 of it paid on the site', old([[5 * M, -30]], id => payAdd(id, 5 * M))], ['13,000,000 paid, 3,000,000 given back before the plan', old([[13 * M, -30]], id => refund(id, 3 * M))],
    ['13,000,000 paid, 3,000,000 moved away before the plan', old([[13 * M, -30]], id => h.must('staff', 'creditMove', { from: id, to: other, amount: 3 * M, mid: 'mw' + uuid().slice(0, 8), by: 'منشی', note: 'x', sendId: uuid() }))]];
  const WANT = {}; for (const [t, make] of FILES) {
    const name = 'نمونه پس‌دادن ' + (++seq), id = await make(name); await h.confirm(id, name, 'book');
    const same = async (step, check) => { const x = await figures(id), s = J(x); WANT[step] = WANT[step] || s; ok(check(x) && s === WANT[step], `${t}, ${step}`, [x, WANT[step]]) };
    await cheque25(id); ok(await marked(id) === 5, `${t}, a cheque of 25,000,000: 5,000,000 is missing`, await marked(id)); await same('a cheque of 25,000,000', x => x.sOwe === 5 && x.rest === 26);
    await payAdd(id, 5 * M); await payAdd(id, 21 * M, { part: 'p' }); ok(await marked(id) === 0, `${t}, the whole plan paid: no mark`); await same('the whole plan paid', x => x.rest === 0 && x.now === 0);
    for (const p of h.sql(`select id from pays where plan='${id}' and st='wait'`)) await h.must('accountant', 'paySet', { pid: p.id, st: 'ok', by: 'حسابدار' });
    await h.must('staff', 'toSurgery', { id }); await h.must('surgery', 'surgSave', sheet(id, name, 25.5, 10.5)); await same('one implant of two placed', x => x.credit === 25.5 && x.now === 0);
    await refund(id, 25.5 * M); await same('its 25,500,000 given back', x => x.rest === 0 && x.credit === 0 && x.held[0] + x.held[1] === 25.5 && x.now === 0);
    const n = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions.length; await h.must('manager', 'surgFix', { ...sheet(id, name, 51, 21), n, at0: 1, by: 'مدیر', cnt: 1 }); await same('both implants in the file again', x => x.rest === 25.5 && x.held[0] + x.held[1] === 25.5 && x.now >= 15);
    await payAdd(id, 25.5 * M); await same('paid again', x => x.rest === 0 && x.now === 0 && x.sOwe === 0) }
} catch (e) { fail(e) }
end();
