// repeated-implant-question.test.mjs (the page's own functions + server): the question about a tooth that has an implant already and is recorded as a new one again says what happens to its cost, and
// the cost does so: on another day the implant is charged again in full, on the same day once, and beside a re-implanted base of its jaw not again.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/surgery/same-day-repeat-one-cost/repeated-implant-question.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row, run } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], N = { ht: 'cover' }, RE = { ht: 'cover', rs: 'redo', ri: 1, rp: 0 };
const plan = d => { d.brand = 'ko'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } d.s.aox.sel = ['0:4', ...J]; d.s.imp.ip = { ...d.s.imp.ip, ioh: '', hlc: '0' }; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000' }; };
const jaw = m => ({ aox: { chips: ['0:4'], fx: Object.fromEntries(J.map(k => [k, m[k] || N])) } });
/* the question the sheet asks for the session x, the day after the recorded ones or the same day; then the session is recorded */
const second = async (days, work) => { const id = await w.file('بیمار نمونه', plan), a = await w.record(id, jaw({}), false, { at: new Date(Date.now() - days * 864e5).toISOString() }); if (!a.r.ok) throw Error(JSON.stringify(a.r)); await w.toSurgery(id); const first = row(id).sg.actual, x = w.sheet(id, work);
  const said = run(() => { let q = ''; const ask = askDialog; askDialog = o => { q = o.msg; return new Promise(() => {}); }; try { askAboutRepeatedImplant(null); } finally { askDialog = ask; } return q; }); const r = await w.record(id, work, false); return { said, ok: r.r.ok, n: x.ses.n, add: row(id).sg.actual - first, invoices: Number(w.net(id)), cost: row(id).sg.actual }; };
try {
  const FULL = /یک بار دیگر کامل برای بیمار حساب می‌شود/, ONCE = /در جلسه‌ی قبلی همین روز هم ثبت شده و یک بار حساب می‌شود/, NOT = /کنار کاشت مجدد همین فک دوباره حساب نمی‌شود/;
  let x = await second(1, jaw({})); ok(x.ok && FULL.test(x.said) && !ONCE.test(x.said) && !NOT.test(x.said) && x.add === 60 * M && x.cost === x.invoices, 'the same jaw on another day: the question says it is charged again in full, and it is: 60,000,000 more', x);
  x = await second(0, jaw({})); ok(x.ok && ONCE.test(x.said) && !FULL.test(x.said) && x.add === 0 && x.cost === x.invoices, 'the same day: once', x);
  x = await second(1, jaw({ UR2: RE })); ok(x.ok && NOT.test(x.said) && !FULL.test(x.said) && x.add <= 0.5 * M && x.cost === x.invoices, 'beside a re-implanted base of the jaw: not again', x);
  x = await second(1, { imp: { UR2: RE } }); ok(x.ok && x.said === '' && x.cost === x.invoices, 'a re-implant alone: no question', x);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
