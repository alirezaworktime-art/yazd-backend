// old-debt-collected-with-sheet.test.mjs (server + the paper form's figures): the settlement sheet of the consultant («دریافت مانده‌ی نقد و چک‌ها») and «فقط بیعانه» of reception send every payment as a deposit (id dep-…,
// note «بیعانه»), also when they collect the rest of the old course of a paper file. That money pays the old course, exactly as the same money entered in the payment form does: «settled» or a remaining debt saved after it
// gives no credit, a new plan (51,000,000; surgery part 30,000,000) is owed in full, and «settled» saved after the plan lets nothing of the plan go. Run: node scripts/run-test.mjs <this file>
import { open, M } from '../paper-file-stated-balance/setup.mjs';
const { h, ok, paper, resave, bal, payAdd, form, end, fail } = await open();
const WORK = { open: true, type: 'fix', stage: 'impw' };
let n = 0;
/* the page's own request: its id is the file and the time the sheet was opened */
const sheet = role => async (id, amount) => h.must(role, 'payAdd', { id, pid: 'dep-' + id.slice(0, 36) + '-' + (Date.now() + h.off() * 864e5 + ++n).toString(36), pay: { kind: 'cash', pos: '', part: 's', amount, by: 'مشاور', note: 'بیعانه', acct: '' } });
try {
  const other = await h.add('نمونه دوم'); await h.plan(other, 'نمونه دوم'); await h.confirm(other, 'نمونه دوم', 'book');
  const owedSurgery = async id => (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [id, other] })).files[0].sOwe;
  for (const [t, collect] of [['the consultant\'s sheet', sheet('consultant')], ['«فقط بیعانه» of reception', sheet('staff')], ['the payment form', (id, a) => payAdd(id, a)]]) {
    { const f = await paper('نمونه ' + (++n), 10 * M, [[5 * M, -30]]); await h.travel(1); await collect(f.id, 5 * M); const F = await form(f.id, { settled: true, rem: '' }), r = await resave(f, { settled: true, rem: '' }), b = await bal(f.id);
      ok(r.ok && F.bal === 0 && b.rest === 0 && !b.credit && !b.listCredit, t + ': the old debt collected, then «settled»: no debt and no credit', [F, b]) }
    { const f = await paper('نمونه ' + (++n), 10 * M, [[5 * M, -30]]); await h.travel(1); await collect(f.id, 3 * M); const F = await form(f.id, { rem: '2000000' }); await resave(f, { settled: false, rem: '2000000' }); let b = await bal(f.id);
      ok(F.bal === 2 * M && b.rest === 2 * M && b.listDebt === 2 * M, t + ': 3,000,000 collected, then «remaining debt 2,000,000»: 2,000,000 owed', [F, b]); await collect(f.id, 2 * M); b = await bal(f.id); ok(b.rest === 0 && !b.credit, t + ': the last 2,000,000 collected, nothing left', b) }
    { const name = 'نمونه ' + (++n), f = await paper(name, 10 * M, [[5 * M, -30]], WORK); await h.travel(1); await collect(f.id, 5 * M); await h.travel(1); await h.confirm(f.id, name, 'book'); let b = await bal(f.id), s = await owedSurgery(f.id);
      ok(b.rest === 51 * M && s === 30 * M, t + ': a new plan after it is owed in full', [b, s]); const F = await form(f.id, { settled: true, rem: '' }); await resave(f, { settled: true, rem: '' }); b = await bal(f.id); s = await owedSurgery(f.id);
      ok(F.bal === 51 * M && b.rest === 51 * M && s === 30 * M, t + ': «settled» after the plan lets nothing of it go', [F, b, s]) } }
} catch (e) { fail(e) }
end();
