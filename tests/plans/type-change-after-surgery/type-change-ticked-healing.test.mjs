// type-change-ticked-healing.test.mjs (the page's own amounts + server): «فقط پایه ایمپلنت» chosen after a surgery session on a plan whose «هزینه هیلینگ» is ticked without a charge type
//  (imp.ip.hlc, no imp.ip.hlm: plans ticked before the charge type). Such a healing is charged on every implant of an implant-only file and not of a complete one, so it comes into the cost
//  of the work with the type: the file costs what the page counts for the recorded sessions, nobody becomes a creditor, and saving the same session again moves nothing. Back to «کامل»: as before.
//  A difference that waits for its settlement still waits after the type went there and back.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/plans/type-change-after-surgery/type-change-ticked-healing.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 500))); if (!c) bad++; };
const w = await surgeryPage(), { h, run, row, file } = w;
/* the request of reception's form: the page's amounts of the plan with both types and of the recorded sessions */
const amounts = (id, iOnly) => run((id, d0, iOnly, sg) => { const d1 = JSON.parse(JSON.stringify(d0)); d1.h = Object.assign({}, d1.h, { iOnly }); const r0 = fromDoc(id, d0), r1 = fromDoc(id, d1);
  return { was: { S: getSurgeryPartTotal(r0), P: getProsthesisPartTotal(r0) }, parts: { S: getSurgeryPartTotal(r1), P: getProsthesisPartTotal(r1) }, total: planTotal(r1), ...(typeof surgeryTypeAmounts === 'function' ? { surg: surgeryTypeAmounts(r0, r1, sg) } : {}), ...PLAN_TOTAL_MARK, exact: countedExact(r1) } }, id, row(id).d, iOnly, row(id).sg);
const page = id => w.amounts(id, row(id).sg.sessions).actual, bal = async id => (await h.must('staff', 'get', { id })).bal;
let no = 512345670; const ownNid = id => { const d = String(++no).split('').map(Number), r = d.reduce((a, x, i) => a + x * (10 - i), 0) % 11, n = d.join('') + (r < 2 ? r : 11 - r); h.sql(`update plans set nid='${n}', data=json_set(data,'$.h.nid','${n}') where id='${id}'`); };
const type = (id, iOnly, a) => { const { d } = row(id), x = d.h; return h.call('staff', 'queueUpdate', { id, dupOk: 1, patient: { name: x.name, nid: x.nid, date: x.date, phone: x.phone, age: x.age, asst: x.asst, city: x.city, ref: x.ref, note: '', med: d.med, pOnly: 0, oOnly: 0, iOnly }, type: a }); };
const ticked = d => { Object.assign(d.s.imp.ip, { ioh: String(2 * M), hlc: '1' }); delete d.s.imp.ip.hlm; }, IMP = { UR6: {}, UL6: {} };
const settled = id => { const s = row(id).sg, o = h.sql(`select settle from plans where id='${id}'`)[0]; return { settle: o.settle || '', diff: Number(s.diff) || 0, sd: Number(s.settledDiff) || 0, a: s.actual, prs: s.prs }; };
const open = async id => ((await h.must('staff', 'queue', { ver: '', qh: '' })).settle || []).find(x => x.id === id);
try {
  for (const [t, imp, n] of [['both implants', IMP, 2], ['one implant of two', { UR6: {} }, 1]]) {
    const id = await file('بیمار هیلینگ ' + n, ticked); ownNid(id); const s = await w.record(id, { imp }, true); ok(s.r.ok, t + ': the surgery is recorded', s.r); const s0 = settled(id), T0 = row(id).total;
    const r = await type(id, 1, amounts(id, 1)), s1 = settled(id), b = await bal(id); ok(r.ok && b.total === page(id) && s1.a === page(id), '  «فقط پایه»: the file costs what the page counts for the work, its healing in it', { r, b: b.total, page: page(id), s1 });
    ok(s1.a === s0.a - s0.prs + n * 2 * M, '  the cost less the crowns, with ' + n + ' healing', { s0, s1 }); ok(s1.diff === s1.a - row(id).total && s1.sd === 0 && s1.settle === (n === 2 ? '' : 'pending'), '  the difference from the plan is the implants not placed, not settled by the change', s1);
    if (n === 1) { const q = amounts(id, 1); q.surg = undefined; const x = await file('بیمار صفحه‌ی قدیمی', ticked); ownNid(x); await w.record(x, { imp }, true); const e = await type(x, 1, Object.assign(amounts(x, 1), { surg: undefined })); ok(!e.ok && !row(x).d.h.iOnly, '  a page that does not price the sessions is refused, nothing changed', e);
      const y = amounts(x, 1); y.surg.d += 5 * M; const e2 = await type(x, 1, y); ok(!e2.ok && !row(x).d.h.iOnly, '  and a price above the healing of the work', e2); }
    const back = await type(id, 0, amounts(id, 0)), s2 = settled(id); ok(back.ok && row(id).total === T0 && JSON.stringify(s2) === JSON.stringify(s0), '  back to «کامل»: the plan, the cost, the crowns and the settlement as they were', { back, s0, s2 }); }
  { const id = await file('بیمار تسویه', ticked); ownNid(id); await w.record(id, { imp: IMP }, true); await h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: row(id).sg.actual - row(id).sg.prs + 4 * M, by: 'م', note: '' }, sendId: uuid() });
    await type(id, 1, amounts(id, 1)); const b = await bal(id); ok(b.rest === 0 && b.credit === 0, 'the implants and their healing paid, then «فقط پایه»: no credit', b); const f = await h.call('consultant', 'fx4Refund', { id, amount: String(4 * M), note: 'آزمون استرداد', by: 'م' }); ok(!f.ok, '  and nothing to give back', f); }
  /* only a crown is missing: the settlement waits, before and after */
  { const id = await file('بیمار بدون روکش', () => {}); ownNid(id); const r = await w.record(id, { imp: IMP }, true); ok(r.r.ok, 'a plan without a healing', r.r); const T = row(id).total, prs = row(id).sg.prs, less = Math.round(prs / 2);
    await h.must('manager', 'surgFix', { id, n: 1, session: row(id).sg.sessions[0], actual: T - less, planned: T, prs: prs - less, pm: 1, cnt: 1, exact: 1, by: 'مدیر', sendId: uuid() }); const s0 = settled(id); ok(s0.settle === 'pending' && (await open(id) || {}).diff === -less, '  one crown less: the settlement waits', s0);
    await type(id, 1, amounts(id, 1)); const s1 = settled(id); ok(s1.diff === 0 && s1.settle === '' && !await open(id), '  «فقط پایه»: the implants as planned, nothing waits', s1);
    await type(id, 0, amounts(id, 0)); const s2 = settled(id); ok(JSON.stringify(s2) === JSON.stringify(s0) && (await open(id) || {}).diff === -less, '  back to «کامل»: it waits again, nobody settled it', { s0, s2 }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
