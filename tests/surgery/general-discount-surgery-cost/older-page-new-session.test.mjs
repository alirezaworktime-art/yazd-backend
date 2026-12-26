// older-page-new-session.test.mjs (the page's own count + server): a page left open from before the discounts were counted by plan part sends a NEW session, or a settlement counted again, for
// a file recorded on that count. Its amount is on the earlier formula, so it is not recorded: the page is asked to count again. A session it kept on the device goes up from the page of now,
// counted again. Every way the file, the invoices, the ledger and the plan are one amount, with a general discount, with 100% cash and 5% too, and with a discount in percent.
// Run: WORKER=<bundle> node older-page-new-session.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, REFRESH = /صفحه را تازه کنید و دوباره ثبت کنید/, AGAIN = /^جلسه‌های قبلی این بیمار در این فاصله اصلاح شده است/, GD = { gdm: 'a', gdv: '5100000', gdw: 'c', gdwhy: 'آزمون' };
const KINDS = { 'general discount': GD, 'general discount and 5% cash': { ...GD, opt: '1', cs: '100', disc: '5' }, 'discount in percent': { gdm: 'p', gdv: '10', gdw: 'd', gdwhy: 'آزمون' } };
const plan = pay => d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = [] }); d.s.imp.sel = ['UR6', 'UR5', 'UR4']; d.s.crw.sel = ['UR6', 'UR5', 'UR4']; d.s.imp.ip = { ioh: '1000000', hlc: '1', hlm: 'c' }; Object.assign(d.pay, { exact: 1, unc: '500000' }, pay);
  const x = w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); if (x) Object.assign(d.pay, { gdAmt: String(x.d), gdS: String(x.dS), gdP: String(x.dP) }) };
const imp = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, {}])) }), owed = id => h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l where l.live=1 and l.acc='1106' and l.party='p:${id}'`)[0].b;
const all = async id => { await h.call('accountant', 'finSync', {}); const r = w.row(id); return { file: r.sg.actual, surgery: r.sg.actual - (r.sg.prs || 0), invoices: w.net(id), ledger: owed(id), plan: r.total, n: r.sg.sessions.length } };
const one = a => a.file === a.plan && a.surgery === a.invoices && a.invoices === a.ledger;
/* the session as the page of before records it: no mark of the count, the healing number alone */
const older = ses => { const x = JSON.parse(JSON.stringify(ses)); delete x.gdp; if (x.hla) { x.hl = Object.keys(x.imp).length; delete x.hla } return x };
const olderRequest = (id, x) => { const S = w.row(id).sg.sessions, ses = older(x); return { id, session: ses, finish: true, ...w.amounts(id, S.concat([ses])), pm: 1, cnt: 1, exact: 1, brand: w.row(id).d.brand, dupOk: 1, sendId: uuid(), seen: { s: w.run(S => surgerySessionMarks(S), S) } } };
const send = async (action, p) => { const r = await h.call('surgery', action, JSON.parse(JSON.stringify(p))); if (!r.ok) throw new Error(r.error); return r };
try {
  await h.call('accountant', 'finSync', {});
  for (const [kind, pay] of Object.entries(KINDS)) {
    const id = await w.file('بیمار اول', plan(pay)), a = await w.record(id, imp('UR6'), false); await w.toSurgery(id); const before = JSON.stringify(w.row(id).sg), x = w.sheet(id, imp('UR5', 'UR4')), q = olderRequest(id, x.ses);
    const r1 = await h.call('surgery', 'surgSave', { ...q, rc: 1 }), r2 = await h.call('surgery', 'surgSave', q);
    ok(a.r.ok && !r1.ok && AGAIN.test(r1.error), kind + ': a page that can count again is asked to', r1); ok(!r2.ok && REFRESH.test(r2.error), kind + ': another is asked to be refreshed', r2);
    ok(JSON.stringify(w.row(id).sg) === before && w.row(id).queue === 'surgery', kind + ': nothing is recorded, the patient stays in the surgery list');
    const y = await w.record(id, imp('UR5', 'UR4'), true), now = await all(id); ok(y.r.ok && now.n === 2 && one(now), kind + ', recorded by the page of now: the file is the plan, the surgery part is the invoices and the ledger', { y: y.r, now });
    /* the same session kept on the device by the older page: the queue of the page of now sends it */
    const k = await w.file('بیمار دوم', plan(pay)); await w.record(k, imp('UR6'), false); await w.toSurgery(k); const kq = olderRequest(k, w.sheet(k, imp('UR5', 'UR4')).ses);
    const z = await w.page.runWith((send, p) => recordSurgerySession(p, {}, send), send, kq).catch(e => ({ ok: false, error: e.message })), kept = await all(k);
    ok(z.ok && JSON.stringify(kept) === JSON.stringify(now), kind + ', kept on the device by the older page: counted again, the same amounts', { z, kept, now });
    /* a number the older page typed stays the number typed */
    if (pay === GD) { const t = await w.file('بیمار سوم', plan(pay)); await w.record(t, imp('UR6'), false); await w.toSurgery(t); const s = w.sheet(t, imp('UR5', 'UR4')).ses; delete s.hla; s.hl = 1; const tq = olderRequest(t, s); await w.page.runWith((send, p) => recordSurgerySession(p, {}, send), send, tq).catch(e => ok(false, 'typed', e.message));
      const c = w.row(t).sg.sessions[1] || {}; ok(c.gdp === 1 && c.hl === 1 && !c.hla, 'a healing number typed on the older page is kept as typed', c) }
  }
  /* the first session of a file is on the count of the page that records it, as before */
  { const id = await w.file('بیمار چهارم', plan(GD)), r = await h.call('surgery', 'surgSave', olderRequest(id, w.sheet(id, imp('UR6', 'UR5', 'UR4')).ses)); ok(r.ok && w.row(id).sg.sessions.length === 1, 'the first session of a file by an older page is recorded', r) }
  /* a settlement counted again by an older page */
  { const id = await w.file('بیمار پنجم', plan(GD)); await w.record(id, imp('UR6'), false); await w.toSurgery(id); await w.record(id, imp('UR6', 'UR5', 'UR4', 'UR3'), true); const was = w.row(id), S = was.sg.sessions, old = w.amounts(id, S.map(older)).actual, right = w.amounts(id, S).actual;
    const settle = (actual, x) => h.call('consultant', 'settleDone', { id, actual, cnt: 1, exact: 1, by: 'مشاور', refund: null, pays: [], sendId: uuid(), ...x });
    ok(was.settle === 'pending' && right === was.sg.actual && old !== right, 'a tooth in two sessions of the day and a fourth implant: the older count of the same work is another amount', { s: was.settle, old, right, a: was.sg.actual });
    const r = await settle(old); ok(!r.ok && REFRESH.test(r.error) && JSON.stringify(w.row(id).sg) === JSON.stringify(was.sg), 'the settlement of an older page is refused, nothing changes', r);
    const s = await settle(right, { byPart: 1 }); ok(s.ok && w.row(id).settle === 'done' && w.row(id).sg.actual === right, 'the page of now settles it at the recorded cost', s) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
