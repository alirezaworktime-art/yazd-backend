// plan-changed-while-sheet-open.ui.test.mjs (browser + server): reception moves a plan to full cash, or back to the consultant's terms, while the surgery day has a sheet of that
// patient open. The page counts the surgery with the plan as it is when it is recorded: a new session, the edit of today's session and the manager's correction of a session cost
// what the same work costs from a sheet opened after the change. Run: WORKER=<bundle> node plan-changed-while-sheet-open.ui.test.mjs
import { planDay, W, A } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { h, ok } = w, T = ['UR6', 'LR6'];
try {
  const p = await w.login('consultant'), ps = await w.login('surgery'), pm = await w.login('manager'), N = ['بیمار نشانه یک', 'بیمار نشانه دو', 'بیمار نشانه سه'], ID = [];
  for (const nm of N) { const id = await w.sent(nm); ID.push(id); await w.openForm(p, id); await p.click('#brandTotals [data-brand="ko"]'); await w.type(p, 'p_n1', 2); await w.agree(p, id);
    /* paid: the plan in full cash, so both changes are open to reception */
    const q = await w.pagePlan(p, id); await w.book(id, nm, w.row(id).total - Math.round(q.S * 5 / 100)) }
  const P = await w.pagePlan(p, ID[0]), D = Math.round(P.S * 5 / 100), parts = { S: P.S, P: P.P };
  const cash = id => h.must('staff', 'm50PayMode', { id, mode: 'cash', total: P.total - D, parts: { S: P.S - D, P: P.P }, by: 'منشی' }), back = id => h.must('staff', 'm50PayMode', { id, mode: 'plan', total: P.total, parts, by: 'منشی' });
  ok(D > 0 && ID.every(id => w.row(id).total === P.total), 'three files with the same plan, not all in cash', { P, D });
  /* a new session: the sheet is open, then full cash */
  await w.openDay(ps, ID[0]); await w.place(ps, T); await cash(ID[0]); const m = await w.save(ps, true), a = w.row(ID[0]);
  ok(!m && a.total === P.total - D && (a.sg.sessions || []).length === 1 && a.sg.actual === a.total && a.sg.diff === 0 && !a.settle, 'a new session: surgery as planned costs the plan total of now, nothing waits for a settlement', { m, total: a.total, actual: a.sg.actual, settle: a.settle });
  /* the edit of today's session: recorded in full cash, its edit sheet is open, then back to the consultant's terms */
  const dayEdit = async id => { await ps.evaluate(() => { try { if (surgeryDay) surgeryDay.dirty = false } catch (e) { } showView('queue') }); await ps.evaluate(id => editSameDaySession(id, 1), id); await w.until(() => ps.evaluate(id => !!surgeryDay && surgeryDay.id === id && !!sameDaySessions.edit, id), 'the edit sheet'); await W(700) };
  await dayEdit(ID[0]); await back(ID[0]); const m2 = await w.save(ps, true), b = w.row(ID[0]);
  ok(!m2 && b.total === P.total && (b.sg.sessions || []).length === 1 && !!b.sg.sessions[0].edited && b.sg.actual === P.total && !b.settle, 'the edit of today\'s session: counted with the consultant\'s terms again', { m2, total: b.total, actual: b.sg.actual, settle: b.settle });
  /* the manager's correction (one implant taken out): opened before the change and opened after it */
  const fix = async (id, before) => { await cash(id); await W(300); const s = await w.session(ps, id, T, true, 'ko'); if (s) throw new Error('session: ' + s);
    if (!before) await back(id); await pm.evaluate(() => { try { if (surgeryDay) surgeryDay.dirty = false } catch (e) { } }); await pm.evaluate(id => openSessionCorrection(id), id); await w.until(() => pm.evaluate(id => !!surgeryDay && surgeryDay.id === id && !!surgerySessionCorrection.edit, id), 'the correction sheet'); await W(700);
    await w.place(pm, ['UR6']); if (before) await back(id); const r = await w.save(pm, false); if (r) throw new Error('correction: ' + r); await W(500); return w.row(id) };
  const after = await fix(ID[1], false), stale = await fix(ID[2], true);
  ok(Object.keys(after.sg.sessions[0].imp).join() === 'UR6' && Object.keys(stale.sg.sessions[0].imp).join() === 'UR6' && after.total === stale.total, 'the manager\'s correction of the two files: one implant left in each');
  ok(stale.sg.actual === after.sg.actual && stale.sg.diff === after.sg.diff, 'the correction opened before the change costs the same as the one opened after it', { stale: stale.sg.actual, after: after.sg.actual });
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
