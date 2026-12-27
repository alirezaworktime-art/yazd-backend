// whole-jaw-beside-reimplant.test.mjs (the page's own amounts + server): a base of All on X or of an overdenture is placed again and the surgeon ticks the whole jaw, as the sheet asks: the bases an
// earlier session placed, on any day, are recorded a second time beside the re-implanted one and are not charged again. A base no session placed is charged. The file, the invoices and the ledger agree
// to the toman; also after a correction, a removal, typed counts and the manager's rebuild, and in a file whose first session was recorded before the discounts were counted by plan part.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/reimplant-half-tariff/whole-jaw-beside-reimplant.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row, run } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], FIX = 14.5 * M, UNC = 0.5 * M, HEAL = 0.6 * M;
/* the uncovery of a re-implanted base: a page with the free one charges nothing for it (freeReimplantUncoveries) */
const REUNC = run(() => typeof freeReimplantUncoveries === 'function') ? 0 : UNC;
const N = { ht: 'cover' }, RE = { ht: 'cover', rs: 'redo', ri: 1, rp: 0 };
const plan = (sec = 'aox', chips = ['0:4', ...J], f) => d => { d.brand = 'ko'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } d.s[sec].sel = chips; d.s.imp.ip = { ...d.s.imp.ip, ioh: '', hlc: '0' }; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; if (f) f(d); };
const heal = d => { d.s.imp.ip = { ...d.s.imp.ip, ioh: '600,000', hlc: '1', hlm: 'c' }; };
/* the jaw of the teeth K, m: the teeth that are not a new cover base */
const jaw = (K, m = {}, sec = 'aox', chip) => ({ [sec]: { chips: chip === null ? [] : [chip || (K[0][0] === 'U' ? '0:' : '1:') + K.length], fx: Object.fromEntries(K.map(k => [k, m[k] || N])) } });
const ledger = async id => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b); };
let day = 0; const at = () => new Date(Date.now() + day * 864e5).toISOString();
const next = async () => { await h.travel(1); day++; };
/* the sessions L of a file, a day apart, or the same day after 'same' */
const file = async (f, L, o = {}) => { const id = await w.file('بیمار نمونه', f); let i = 0, same = 0; for (const x of L) { if (x === 'same') { same = 1; continue; } if (i && !same) await next(); if (i) await w.toSurgery(id); same = 0; const r = await w.record(id, x, false, { at: at(), ...(o[i] || {}) }); if (!r.r.ok) throw Error(JSON.stringify(r.r)); i++; } return id; };
const money = async id => ({ cost: row(id).sg.actual, invoices: Number(w.net(id)), ledger: await ledger(id) });
const is = async (id, v, t) => { const a = await money(id); ok(a.cost === v && a.invoices === v && a.ledger === v, `${t}: ${v.toLocaleString('en')}`, a); };
try {
  await h.must('accountant', 'finSync', {});
  const ONE = FIX + UNC;
  /* 1: the jaw ticked again, one or two of its bases placed again; the next day and the same day; jaws of 4, 5, 6 and 8 */
  for (const [K, R] of [[J, ['UR2']], [J, ['UR2', 'UL5']], [['UR6', 'UR4', 'UR2', 'UL3', 'UL5'], ['UL3']], [['UR6', 'UR4', 'UR2', 'UL2', 'UL4', 'UL6'], ['UR4']], [['UR7', 'UR5', 'UR3', 'UR1', 'UL1', 'UL3', 'UL5', 'UL7'], ['UR1', 'UL7']]]) for (const same of [0, 1]) {
    const m = Object.fromEntries(R.map(k => [k, RE])), id = await file(plan('aox', ['0:' + K.length, ...K]), [jaw(K), ...(same ? ['same'] : []), jaw(K, m)]); await is(id, K.length * ONE + R.length * REUNC, `All on X of ${K.length}, ${R.join(' and ')} placed again with the whole jaw ticked, ${same ? 'the same' : 'the next'} day`); }
  /* 2: the lower jaw, and an overdenture */
  await is(await file(plan('aox', ['1:4', 'LR5', 'LR2', 'LL2', 'LL5']), [jaw(['LR5', 'LR2', 'LL2', 'LL5']), jaw(['LR5', 'LR2', 'LL2', 'LL5'], { LL2: RE })]), 4 * ONE + REUNC, 'the lower jaw');
  for (const K of [['LR3', 'LL3'], ['LR4', 'LR2', 'LL2', 'LL4']]) await is(await file(plan('ovd', ['1:' + K.length, ...K]), [jaw(K, {}, 'ovd'), jaw(K, { [K[0]]: RE }, 'ovd')]), K.length * ONE + REUNC, `an overdenture of ${K.length}`);
  /* 3: a base that is new in the second session, and one of the other jaw */
  await is(await file(plan(), [jaw(J), jaw([...J, 'UL6'], { UR2: RE })]), 5 * ONE + REUNC, 'a fifth base no session placed is charged');
  { const x = jaw(J, { UR2: RE }); x.aox.chips.push('1:2'); x.aox.fx.LR3 = N; x.aox.fx.LL3 = N; await is(await file(plan(), [jaw(J), x]), 6 * ONE + REUNC, 'two bases of the other jaw are charged'); }
  /* 4: the jaw placed over two sessions; the re-implant first and the rest of the jaw later; three sessions; the third on the day of the second */
  await is(await file(plan(), [jaw(['UR5', 'UR2']), jaw(['UL2', 'UL5']), jaw(J, { UR2: RE })]), 4 * ONE + REUNC, 'the jaw placed over two days, then ticked whole with a re-implant');
  await is(await file(plan(), [jaw(['UR5', 'UR2']), jaw(J, { UR2: RE })]), 4 * ONE + REUNC, 'half of the jaw first, then the whole jaw with a re-implant: the other half is new');
  await is(await file(plan(), [jaw(['UR5', 'UR2']), jaw(['UR2'], { UR2: RE }, 'aox', null), jaw(['UL2', 'UL5'])]), 4 * ONE + REUNC, 'the re-implant alone first, the rest of the jaw later');
  await is(await file(plan(), [jaw(J), jaw(J, { UR2: RE }), jaw(J, { UL5: RE })]), 4 * ONE + 2 * REUNC, 'two re-implants on two later days, the whole jaw each time');
  await is(await file(plan(), [jaw(J), jaw(J, { UR2: RE }), 'same', jaw(['UR5', 'UL2'])]), 4 * ONE + REUNC, 'two of them recorded once more the same day: nothing more');
  /* 5: an unmarked repeat without any re-implant on another day is charged, as before; a base that failed without a new fixture is a new one */
  await is(await file(plan(), [jaw(J), jaw(J)]), 8 * ONE, 'the same jaw on another day without a re-implant: as recorded');
  /* 6: the first session recorded before the discounts were counted by plan part */
  { const old = { change: s => { delete s.gdp; } }; await is(await file(plan(), [jaw(J), jaw(J, { UR2: RE })], { 0: old }), 4 * ONE + REUNC, 'a first session of before'); await is(await file(plan(), [jaw(J), 'same', jaw(J, { UR2: RE })], { 0: old }), 4 * ONE + REUNC, 'a first session of before, the same day'); }
  /* 7: healings: a base healed in the first session has no second one; a first healing in the second is charged */
  { const H = { ht: 'heal' }, all = Object.fromEntries(J.map(k => [k, H])), u = Object.fromEntries(['UR5', 'UL2', 'UL5'].map(k => [k, H]));
    const id = await file(plan('aox', undefined, heal), [jaw(J, all), jaw(J, { ...u, UR2: { ...RE, ht: 'heal' } })]), a = await money(id), half = a.cost - 4 * FIX - 4 * HEAL; ok(a.cost === a.invoices && a.cost === a.ledger && half === HEAL / 2, 'closed with healings: only the re-implanted base has a second one, at half', { a, half }); }
  /* 8: a zygoma among them, «کره‌ای هم مجاز» and «لانگ» */
  { const z = { ht: 'cover', b: 'زایگوما', g: 'it' }, it = { ht: 'cover', b: 'JD', g: 'it' }, fx = { UR5: z, UR2: it, UL2: it, UL5: it }, p = f => plan('aox', undefined, d => { d.brand = 'it'; f(d); }), kinds = isel => ({ change: s => { s.s.aox.icnt = { 'mx:U:z': '1' }; s.s.aox.isel = isel; } });
    for (const [t, I, f] of [['a zygoma in an Italian jaw', ['ko:ok'], d => { d.s.aox.isel = ['ko:ok']; d.s.aox.icnt = { 'mx:U:z': '1' }; d.s.aox.ip = { ...d.s.aox.ip, mz: '30,000,000' }; }], ['«لانگ»', ['t:long'], d => { d.s.aox.isel = ['t:long']; d.s.aox.ip = { ...d.s.aox.ip, lt: '90,000,000', lq: '50,000,000' }; }]]) for (const same of [0, 1]) {
      const a = await file(p(f), [jaw(J, fx)], { 0: kinds(I) }), one = await money(a), b = await file(p(f), [jaw(J, fx), ...(same ? ['same'] : []), jaw(J, { ...fx, UR2: { ...it, ...RE, b: 'JD' } })], { 0: kinds(I), 1: kinds(I) }); ok(one.cost === one.invoices, t + ' once', one); await is(b, one.cost + REUNC, t + (same ? ', the same day' : ', the next day')); } }
  /* 9: the doctor's share follows the works charged */
  { h.sql(`insert or replace into fin_fee (svc,payee,amount) select s.id, p.id, ${2 * M} from fin_svc s, fin_payee p where s.name='هزینه جراحی کره ای'`); const id = await file(plan(), [jaw(J), jaw(J, { UR2: RE })]), f = w.lines(id).filter(l => /جراحی کره/.test(l.name)).reduce((t, l) => t + Number(l.fee || 0), 0); ok(f === 8 * M, 'the doctor has the share of four fixtures', w.lines(id).map(l => [l.name, l.qty, l.fee])); h.sql('delete from fin_fee'); }
  /* 10: corrections: of the re-implant session; of the earlier one, which also changes the later one's day; the removal of the later one */
  { const id = await file(plan(), [jaw(J), jaw(J, { UR2: RE })]); let r = await w.correct(id, 2, jaw(J)); ok(r.ok, 'corrected', r); await is(id, 8 * ONE, 'the re-implant corrected to a new implant: the jaw as recorded'); r = await w.correct(id, 2, jaw(J, { UR2: RE, UL2: RE })); ok(r.ok, 'corrected', r); await is(id, 4 * ONE + 2 * REUNC, 'and to two re-implants');
    r = await w.correct(id, 1, jaw(['UR5', 'UR2', 'UL2'])); ok(r.ok, 'corrected', r); await is(id, 4 * ONE + 2 * REUNC, 'UL5 taken out of the first session: it is new in the second'); r = await w.correct(id, 1, jaw(J)); ok(r.ok, 'corrected', r); await is(id, 4 * ONE + 2 * REUNC, 'and put back');
    await h.must('manager', 'm43Apply', { by: 'مدیر' }); await is(id, 4 * ONE + 2 * REUNC, 'the manager\'s rebuild of the invoices'); r = await w.drop(id); ok(r.ok, 'removed', r); await is(id, 4 * ONE, 'the later session removed'); }
  /* the last session edited on its own day by the surgery login */
  { const id = await file(plan(), [jaw(J), jaw(J)]), S = row(id).sg.sessions, edit = async work => { const x = w.sheet(id, work, { prev: S.slice(0, 1), at: S[1].at }), now = row(id); return h.call('surgery', 'surgEdit', { id, n: 2, session: x.ses, finish: false, ...x.amounts, pm: 1, cnt: 2, exact: 1, rc: 1, brand: now.d.brand, seen: { s: run(S => surgerySessionMarks(S), now.sg.sessions), v: now.d.updatedAt }, sendId: uuid() }); };
    let r = await edit(jaw(J, { UR2: RE })); ok(r.ok, 'edited', r); await is(id, 4 * ONE + REUNC, 'the repeated jaw edited to a re-implant the same day'); r = await edit(jaw([...J.slice(0, 3), 'UL6'], { UR2: RE })); ok(r.ok, 'edited', r); await is(id, 5 * ONE + REUNC, 'and UL6 in the place of UL5: a new base'); }
  /* the same correction of the earlier session, when the days are in a closed period: the difference of both days is posted today */
  { const id = await file(plan(), [jaw(J), jaw(J, { UR2: RE })]), closed = h.today(); await next(); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: closed } }); let r = await w.correct(id, 1, jaw(['UR5', 'UR2'])); ok(r.ok, 'corrected', r); await is(id, 4 * ONE + REUNC, 'closed days: two bases taken out of the first session are new in the second');
    r = await w.correct(id, 1, jaw(J)); ok(r.ok, 'corrected', r); await is(id, 4 * ONE + REUNC, 'closed days: and put back'); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }); }
  /* 11: a typed uncovery number: the session charges its re-implanted base alone, whose uncovery is free, so nothing is charged above it either (freeReimplantUncoveries) */
  { const id = await file(plan(), [jaw(J), jaw(J, { UR2: RE })]), q = { id, data: row(id).d, surg: row(id).sg }, S = q.surg.sessions, c = run((x, S) => { const y = recordedSessionCounts(x, S); return [y.auto, y.unc]; }, S[1], S.slice(0, 1)); ok(c[0] === c[1] && c[0] <= 1, 'the file shows at most the uncovery of the re-implanted base', c);
    const r = await h.call('staff', 'surgCounts', { id, n: 2, uc: 2, delta: run((j) => calcSessionCountsDifference(j, 2, 2, undefined), q), exact: 1, by: 'پذیرش', seen: { s: run(S => surgerySessionMarks(S), S), v: q.data.updatedAt }, sendId: uuid() }), a = await money(id); ok(r.ok && a.cost === a.invoices && a.cost === a.ledger && (REUNC ? a.cost > 4 * ONE : a.cost === 4 * ONE), 'two uncoveries typed: the file, the invoices and the ledger agree', { r, a }); }
  /* 12: the jaw of a paper file, whose own cost is not in the sessions, stands there too */
  { const id = await file(plan(), [jaw(J), jaw(J, { UR2: RE })]), [a, b] = row(id).sg.sessions; ok(w.amounts(id, [{ ...a, arc: 1 }, b]).actual === REUNC, 'the first course on paper: only the re-implant is counted', w.amounts(id, [{ ...a, arc: 1 }, b]).actual); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
