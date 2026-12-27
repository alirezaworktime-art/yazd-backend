// older-page-reimplanted-base.test.mjs (the page's own amounts + server): a page left open from before the rule of a re-implanted All on X or overdenture base sends a new session that has one. It
// charges the fixture, or the whole jaw, again, so nothing is recorded: the page is asked to count again, or to be refreshed. A session it kept on the device goes up from the page of now, counted
// with the rule. A session recorded before the rule can still be corrected and keeps its amount.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/reimplant-half-tariff/older-page-reimplanted-base.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row, run } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], REFRESH = /صفحه را تازه کنید و دوباره ثبت کنید/, AGAIN = /^جلسه‌های قبلی این بیمار در این فاصله اصلاح شده است/;
const N = { ht: 'cover' }, RE = { ht: 'cover', rs: 'redo', ri: 1, rp: 0 }, HEAL = 0.6 * M;
const plan = (sec, sel, healing) => d => { d.brand = 'ko'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } d.s[sec].sel = sel; d.s.imp.ip = { ...d.s.imp.ip, ...(healing ? { ioh: '600,000', hlc: '1', hlm: 'c' } : { ioh: '', hlc: '0' }) }; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000' }; };
const jaw = (sec, chip, K, m = {}) => ({ [sec]: { chips: chip ? [chip] : [], fx: Object.fromEntries(K.map(k => [k, m[k] || N])) } });
/* as the release before recorded it: no mark of the rule and of the count, the healing number of every implant of the jaw */
const older = ses => { const x = JSON.parse(JSON.stringify(ses)); delete x.rhb; delete x.gdp; if (x.hla !== undefined) { x.hl = run(x => planImplantCount(restorePlanSections(x.s)), x); delete x.hla; } return x; };
const request = (id, ses) => { const S = row(id).sg.sessions; return { id, session: ses, finish: false, ...w.amounts(id, S.concat([ses])), pm: 1, cnt: 1, exact: 1, brand: 'ko', dupOk: 1, seen: { s: run(S => surgerySessionMarks(S), S), v: row(id).d.updatedAt }, sendId: uuid() }; };
const send = async (action, p) => { const r = await h.call('surgery', action, JSON.parse(JSON.stringify(p))); if (!r.ok) throw new Error(r.error); return r; };
const money = async id => { await h.must('accountant', 'finSync', {}); return { cost: row(id).sg.actual, invoices: Number(w.net(id)), ledger: Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) }; };
const first = async (sec, sel, w1, healing, mark) => { const id = await w.file('بیمار نمونه', plan(sec, sel, healing)), a = await w.record(id, w1, false, mark ? { change: s => { delete s.gdp; } } : {}); if (!a.r.ok) throw Error(JSON.stringify(a.r)); await w.toSurgery(id); return id; };
try {
  await h.must('accountant', 'finSync', {});
  for (const [t, sec, sel, w1, w2, healing] of [
    ['the whole jaw ticked', 'aox', ['0:4', ...J], jaw('aox', '0:4', J), jaw('aox', '0:4', J, { UR2: RE })],
    ['the count 4 and one tooth', 'aox', ['0:4', ...J], jaw('aox', '0:4', J), jaw('aox', '0:4', ['UR2'], { UR2: RE })],
    ['the count 4 and one tooth, with healings', 'aox', ['0:4', ...J], jaw('aox', '0:4', J), jaw('aox', '0:4', ['UR2'], { UR2: RE }), 1],
    ['the whole jaw ticked, with healings', 'aox', ['0:4', ...J], jaw('aox', '0:4', J), jaw('aox', '0:4', J, { UR2: RE }), 1],
    ['an overdenture', 'ovd', ['1:2', 'LR3', 'LL3'], jaw('ovd', '1:2', ['LR3', 'LL3']), jaw('ovd', '1:2', ['LR3', 'LL3'], { LR3: RE })]]) for (const mark of [1, 0]) {
    const nm = t + (mark ? ', the first session of before' : ''), id = await first(sec, sel, w1, healing, mark), before = JSON.stringify(row(id).sg), was = row(id).sg.actual, q = request(id, older(w.sheet(id, w2).ses));
    const r1 = await h.call('surgery', 'surgSave', { ...q, rc: 1 }), r2 = await h.call('surgery', 'surgSave', { ...q, sendId: uuid() }); ok(!r1.ok && AGAIN.test(r1.error) && !r2.ok && REFRESH.test(r2.error) && JSON.stringify(row(id).sg) === before, nm + ': not recorded, the page is asked to count again or to be refreshed', [r1, r2, q.actual, was]);
    /* the page of now; and the same session kept on the device by the older page */
    const y = await w.record(id, w2, false), now = await money(id), k = await first(sec, sel, w1, healing, mark), z = await w.page.runWith((send, p) => recordSurgerySession(p, {}, send), send, request(k, older(w.sheet(k, w2).ses))).catch(e => ({ ok: false, error: e.message })), kept = await money(k), s = row(k).sg.sessions[1] || {};
    ok(y.r.ok && now.cost === now.invoices && now.cost === now.ledger && now.cost - was <= 0.5 * M + (healing ? HEAL : 0), nm + ', recorded by the page of now: no fixture again, the invoices and the ledger agree', { y: y.r, now, was });
    ok(z.ok && s.rhb === 1 && JSON.stringify(kept) === JSON.stringify(now), nm + ', kept on the device by the older page: counted again, the same amounts', { z, kept, now, s: [s.rhb, s.hl, s.hla] });
    /* and one kept by version 2.7.0: no mark of the rule, the automatic healing number (ses.hla) of the whole jaw count */
    const v = await first(sec, sel, w1, healing, mark), a = w.sheet(v, w2).ses; delete a.rhb; if (Number(a.hla)) a.hl = run(x => planImplantCount(restorePlanSections(x.s)), a); const b = await w.page.runWith((send, p) => recordSurgerySession(p, {}, send), send, { ...request(v, a), cnt: 2 }).catch(e => ({ ok: false, error: e.message })), left = await money(v), c = row(v).sg.sessions[1] || {};
    ok(b.ok && c.rhb === 1 && JSON.stringify(left) === JSON.stringify(now), nm + ', kept on the device by version 2.7.0: the same amounts', { b, left, now, s: [c.rhb, c.hl, c.hla] }); }
  /* a correction of a session recorded before the rule: it keeps its amount; one of the page of now is not corrected by an older page */
  { const id = await first('aox', ['0:4', ...J], jaw('aox', '0:4', J)); await w.record(id, jaw('aox', '0:4', J, { UR2: RE }), false); const own = row(id).sg.actual, r0 = await h.call('manager', 'surgFix', { ...request(id, older(row(id).sg.sessions[1])), n: 2, by: 'مدیر' }); ok(!r0.ok && row(id).sg.actual === own, 'a correction without the mark of a session that has it is refused', r0);
    const g = row(id).sg; delete g.sessions[1].rhb; g.actual = w.amounts(id, g.sessions).actual; w.put(id, 'surg', g); const r = await w.correct(id, 2, jaw('aox', '0:4', J, { UR2: { ...RE, l: '12' } })); ok(r.ok && row(id).sg.actual === g.actual && !('rhb' in row(id).sg.sessions[1]), 'a session recorded before the rule is corrected and keeps its amount', [r, g.actual, row(id).sg.actual]); }
  /* a re-implant of the implant section needs no mark */
  { const id = await first('aox', ['0:4', ...J], jaw('aox', '0:4', J), 0, 1), r = await h.call('surgery', 'surgSave', request(id, older(w.sheet(id, { imp: { UR2: RE } }).ses))); ok(r.ok && row(id).sg.sessions.length === 2, 'a re-implant in the implant section by the older page is recorded', r); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
