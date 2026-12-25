// type-change-sessions-priced.ui.test.mjs (browser + server): the treatment type changed at reception after a surgery session with one implant of the two planned.
// To «فقط پایه ایمپلنت» the crown leaves the cost of the session, back to «کامل» the page prices the crown of the implant placed: each time what is stored is what
// the page counts for the recorded session on the plan as it now stands. A plan agreed and operated as «فقط پایه», made complete later: the page prices the crown of the
// implant placed. Also with a general discount in toman, which moves between the parts with the type.
// Run: WORKER=<bundle> node type-change-sessions-priced.ui.test.mjs
import { planDay, W } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { ok, h } = w;
try {
  const p = await w.login('consultant'), s = await w.login('staff'), d = await w.login('surgery'); let n = 0;
  const change = async (id, on) => { await s.evaluate(id => openPatientInfoEdit(id), id); await W(1500); await s.evaluate(on => { const c = document.getElementById('rc_ionly'); c.checked = on; c.dispatchEvent(new Event('change', { bubbles: true })) }, on); await W(200); await s.click('#rcSend'); await W(1200);
    if (await s.evaluate(() => { const q = document.getElementById('uxAskSh'); return !!q && !q.hidden })) { await s.click('#uxAskOk'); await W(500) }
    await w.until(() => !!w.row(id).d.h.iOnly === on, 'type recorded'); await W(400); await s.evaluate(() => document.querySelectorAll('.sheet:not([hidden])').forEach(x => { x.hidden = true })); await W(300) };
  for (const V of [0, 5100000]) { const t = V ? 'with a discount: ' : '', nm = V ? 'بیمار تخفیف' : 'بیمار ساده', id = await w.sent(nm, x => { x.h.nid = String(4430000101 + n++) });
    await w.openForm(p, id); await p.click('#brandTotals [data-brand="ko"]'); if (V) await w.discount(p, 'a', V); await w.agree(p, id); await w.book(id, nm, w.row(id).d.parts.S); await w.session(d, id, ['UR6'], true, 'ko');
    const r0 = w.row(id), b0 = (await h.must('staff', 'get', { id })).bal; ok(r0.sg.finished && r0.sg.prs > 0 && b0.total === r0.sg.actual, t + 'one implant with its crown is the cost of the file', { sg: { a: r0.sg.actual, prs: r0.sg.prs }, b0 });
    await change(id, true); let r = w.row(id), c = await w.pageCost(s, id), b = (await h.must('staff', 'get', { id })).bal;
    ok(b.total === r0.sg.actual - r0.sg.prs && r.sg.prs === 0, t + '«فقط پایه»: the cost less its crown', { total: b.total, was: r0.sg.actual, crown: r0.sg.prs }); if (!V) ok(c.cost === b.total, t + '«فقط پایه»: as the page counts it', { c, b });
    await change(id, false); r = w.row(id); b = (await h.must('staff', 'get', { id })).bal; c = await w.pageCost(s, id);
    ok(r.total === r0.total && b.total === r0.sg.actual && r.sg.actual === r0.sg.actual && r.sg.prs === r0.sg.prs && r.sg.diff === r0.sg.diff, t + 'back to «کامل»: the plan, the cost and the crown as before the two changes', { now: { T: r.total, a: r.sg.actual, prs: r.sg.prs }, before: { T: r0.total, a: r0.sg.actual, prs: r0.sg.prs }, c });
    const nm2 = nm + ' دو', i2 = await w.sent(nm2, x => { x.h.iOnly = 1; x.h.nid = String(4430000101 + n++) }); await w.openForm(p, i2); await p.click('#brandTotals [data-brand="ko"]'); if (V) await w.discount(p, 'a', V); await w.agree(p, i2); await w.book(i2, nm2, w.row(i2).d.parts.S); await w.session(d, i2, ['UR6'], true, 'ko');
    const q0 = w.row(i2); ok(q0.sg.finished && q0.sg.prs === 0, t + 'operated as «فقط پایه»: no crown in the session', { a: q0.sg.actual, prs: q0.sg.prs }); await change(i2, false); r = w.row(i2); b = (await h.must('staff', 'get', { id: i2 })).bal; c = await w.pageCost(s, i2);
    ok(r.sg.prs > 0 && r.sg.actual === c.cost && b.total === c.cost && r.total === r0.total, t + 'made complete: the implant with its crown, as the page counts it and as the first patient', { a: r.sg.actual, prs: r.sg.prs, c, b: b.total, T: r.total, first: r0.sg.actual }) }
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
