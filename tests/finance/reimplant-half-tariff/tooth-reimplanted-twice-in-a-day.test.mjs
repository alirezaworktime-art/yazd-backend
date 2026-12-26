// tooth-reimplanted-twice-in-a-day.test.mjs (the page's own count + server): the same tooth recorded as a re-implant with a typed tariff in two sessions of one day is two works: the cost of
// the file has both tariffs, so the invoice of the day and the ledger have a line for each, at its own tariff; also after the tariff of one of them is changed at reception, a session is
// corrected (in a closed period too) or removed. Sessions recorded before that (without ses.rit) keep the one line their invoice was recorded with.
// Run: WORKER=<bundle> node tooth-reimplanted-twice-in-a-day.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, M = 1e6, nm = 'بیمار کاشت مجدد';
const plan = d => { d.brand = 'ko'; d.h = Object.assign({}, d.h, { iOnly: 1 }); Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'UR5', 'UR4']; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1000000', hlc: '1', hlm: 'c' }); d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000' } };
const redo = (rp, more) => ({ imp: { UR6: { rs: 'redo', ri: 1, rp: String(rp) }, ...more } }), owed = id => Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b);
const tariffs = id => w.lines(id).filter(l => l.name === 'کاشت مجدد' && Number(l.qty)).map(l => Number(l.amt)).sort((a, b) => a - b);
const agree = (id, t, T) => { const x = { cost: w.row(id).sg.actual, invoices: Number(w.net(id)), ledger: owed(id), tariffs: tariffs(id) }; ok(x.invoices === x.cost && x.ledger === x.cost && (!T || JSON.stringify(x.tariffs) === JSON.stringify(T)), t, x) };
const tariff = (id, n, rp) => { const r = w.row(id), j = { id, data: r.d, surg: r.sg }; return h.call('staff', 'rcmRedo', { id, n, k: 'UR6', rp, delta: w.run((j, n, rp) => { Object.assign(patientBalanceState, { id: j.id, j }); return calcReimplantTariffDelta(n, 'UR6', rp) }, j, n, rp), prs: 0, prs0: 0, exact: 1, by: 'منشی', sendId: uuid() }) };
const twice = async (a, b, at) => { const id = await w.file(nm, plan); let x = await w.record(id, redo(a), false, at); if (!x.r.ok) throw new Error(JSON.stringify(x.r)); await w.toSurgery(id); x = await w.record(id, redo(b, { UR5: {} }), true, at); if (!x.r.ok) throw new Error(JSON.stringify(x.r)); return id };
try {
  await h.call('accountant', 'finSync', {});
  { const id = await twice(3 * M, 2 * M); agree(id, 'two re-implants of the tooth in one day: both tariffs', [2 * M, 3 * M]);
    let q = await tariff(id, 1, 5 * M); ok(q.ok, 'the first one\'s tariff changed at reception', q); agree(id, 'its own line follows', [2 * M, 5 * M]); q = await tariff(id, 2, 0); ok(q.ok, 'the second one free', q); agree(id, 'the second line follows');
    q = await tariff(id, 2, 2 * M); q = await w.correct(id, 2, redo(4 * M)); ok(q.ok, 'the second session corrected', q); agree(id, 'the correction is in the books', [4 * M, 5 * M]); q = await w.drop(id); ok(q.ok, 'the second session removed', q); agree(id, 'the first one stays', [5 * M]) }
  { const id = await twice(3 * M, 3 * M); agree(id, 'the same tariff twice', [3 * M, 3 * M]) }
  { const id = await w.file(nm, plan), x = await w.record(id, redo(3 * M), true); ok(x.r.ok, 'one re-implant'); agree(id, 'one line', [3 * M]) }
  /* recorded before: one line, the last tariff, also when the invoice is built again */
  { const id = await w.file(nm, plan), rit = () => { const sg = w.row(id).sg; sg.sessions.forEach(s => { delete s.rit }); w.put(id, 'surg', sg) }; await w.record(id, redo(3 * M), false); rit(); await w.toSurgery(id); await w.record(id, redo(2 * M), true); rit(); const q = await tariff(id, 2, 2500000); ok(q.ok, 'sessions recorded before: a tariff changed', q); ok(JSON.stringify(tariffs(id)) === '[2500000]', 'the one line they were recorded with', tariffs(id)) }
  /* a closed period */
  { const id = await twice(3 * M, 2 * M); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: h.today() } }); await h.travel(1); const q = await w.correct(id, 1, redo(6 * M)); ok(q.ok, 'the first session corrected after the day was closed', q); agree(id, 'closed period: the difference is in the books') }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
