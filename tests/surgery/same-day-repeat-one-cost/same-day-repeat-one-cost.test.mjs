// same-day-repeat-one-cost.test.mjs (the page's own count + server): one tooth, one row. A tooth recorded as a new implant in two sessions of one day, and an extraction recorded in
// both, are counted once in the patient's cost, with one crown, as the day's invoice bills them once: the surgery part of the cost and the invoices of the day are one amount.
// Another day, a re-implant and a file with a session of the earlier count are counted as before. Run: WORKER=<bundle> node same-day-repeat-one-cost.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
const UNC = 500000, HEAL = 1000000, EXT = 900000; let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, plan = d => { d.brand = 'ko'; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'UR5']; d.s.ext.price = String(EXT); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: String(HEAL), hlc: '1', hlm: 'c' }) };
const same = (id, t) => { const r = w.row(id); ok(w.net(id) === r.sg.actual - r.sg.prs, t + ': the invoices and the surgery part of the cost are the same amount', { invoices: w.net(id), cost: r.sg.actual - r.sg.prs, L: w.lines(id).map(l => [l.name, l.qty, l.amt]) }) };
const two = async (nm, a, b, o = {}) => { const id = await w.file(nm, plan), x = await w.record(id, a, false, o.first), one = w.row(id).sg; await w.toSurgery(id); const y = await w.record(id, b, true, o.second), r = w.row(id); return { id, x, y, one, r, sg: r.sg } };
try {
  await h.call('accountant', 'finSync', {}); ok(!w.page.errors.length, 'the page\'s scripts load', w.page.errors);
  /* 1. the same tooth and the same extraction again on the same day */
  const a = await two('بیمار دندان تکراری', { imp: { UR6: {} }, ext: ['LL7'] }, { imp: { UR6: {}, UR5: {} }, ext: ['LL7'] });
  ok(a.x.r.ok && a.y.r.ok && a.sg.sessions.length === 2, 'two sessions of one day, UR6 and the extraction LL7 in both', { x: a.x.r, y: a.y.r });
  ok(a.one.actual === a.r.total / 2 + EXT, 'the first session alone: half of the plan and the extraction', { actual: a.one.actual, total: a.r.total });
  ok(a.sg.actual === a.r.total + EXT, 'the cost: the plan (two implants, two crowns) and one extraction', { actual: a.sg.actual, total: a.r.total });
  ok(a.sg.prs === a.r.d.parts.P, 'the prosthesis share: two crowns, not three', { prs: a.sg.prs, P: a.r.d.parts.P });
  ok(a.y.counts.ha === 1 && w.qty(a.id, /^هیلینگ$/) === 2 && w.qty(a.id, /^آنکاوری$/) === 2, 'the automatic healing of the second session: the new tooth only; the invoices have two healings and two uncoveries', { c: a.y.counts, L: w.lines(a.id).map(l => [l.name, l.qty, l.amt]) });
  same(a.id, 'same day');
  const note = w.run((d, S) => typeof sameDayRepeatsReviewHtml === 'function' ? sameDayRepeatsReviewHtml(S) : '', a.r.d, a.sg.sessions);
  ok(/یک بار حساب می‌شود/.test(note) && /ایمپلنت/.test(note), 'the review of the second session says what is counted once', note);
  /* both sessions were yesterday, the second one is corrected today without a change: it is priced on its own day */
  const late = w.run((id, d, S, recorded) => { const Y = S.map(s => Object.assign({}, s, { at: new Date(Date.parse(s.at) - 864e5).toISOString() })), rec = fromDoc(id, d); let sent; recordCorrectedSession = (action, p) => { sent = p; return Promise.resolve() };
    surgeryDay = { id, rec, prev: Y.slice(0, 1), plan: rec.s, s: restorePlanSections(Y[1].s), imp: Y[1].imp }; surgerySessionCorrection.edit = { id, n: 2, old: Y[1], after: [], recorded, seen: {} };
    sendSurgerySessionCorrection('surgSave', { id, session: Object.assign({}, Y[1], { at: new Date().toISOString() }), actual: 0 }, {}, () => null); surgerySessionCorrection.edit = null; return { actual: sent.actual, prs: sent.prs } }, a.id, a.r.d, a.sg.sessions, a.sg.actual);
  ok(late.actual === a.sg.actual && late.prs === a.sg.prs, 'corrected on a later day without a change: the same cost and prosthesis share', { late, actual: a.sg.actual, prs: a.sg.prs });
  /* the whole second session is a repeat (no healing count of its own) */
  const b = await two('بیمار جلسه تکراری', { imp: { UR6: {} } }, { imp: { UR6: {} } });
  ok(b.y.r.ok && b.sg.actual === b.one.actual && b.sg.prs === b.one.prs, 'the same session twice in one day: the cost of one', { r: b.y.r, one: b.one.actual, actual: b.sg.actual }); same(b.id, 'the same session twice');
  /* 2. a re-implant the same day is a work of its own */
  const c = await two('بیمار کاشت مجدد', { imp: { UR6: { rs: 'fail', rep: 0 } } }, { imp: { UR6: {} } });
  ok(c.y.r.ok && c.sg.actual > c.one.actual && c.y.counts.ha === 1, 'a new fixture later the same day, after one that failed: not a repeat', { one: c.one.actual, actual: c.sg.actual, c: c.y.counts });
  /* 3. another day: counted, as before */
  const y1 = new Date(Date.now() - 864e5).toISOString(), d = await two('بیمار روز دیگر', { imp: { UR6: {} } }, { imp: { UR6: {} } }, { first: { at: y1, change: s => { s.at = y1 } } });
  const S = JSON.parse(JSON.stringify(d.sg.sessions)); S[0].at = y1;
  ok(w.amounts(d.id, S).actual === 2 * d.one.actual && w.amounts(d.id, S).prs === 2 * d.one.prs, 'the same tooth on another day is counted again, as before', { one: d.one.actual, two: w.amounts(d.id, S) });
  /* 4. a file with a session of the earlier count (without the mark of the present one) */
  const e = await two('بیمار شمارش قبلی', { imp: { UR6: {} } }, { imp: { UR6: {} } }, { first: { change: s => { delete s.gdp } } });
  ok(w.amounts(e.id, e.sg.sessions).actual === 2 * e.one.actual && e.y.counts.ha === 1, 'a file with a session of the earlier count keeps that count', { one: e.one.actual, two: w.amounts(e.id, e.sg.sessions), c: e.y.counts });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
