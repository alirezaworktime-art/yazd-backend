// reimplant-inside-all-on-x.test.mjs (the page's own amounts + server): a base of All on X («لانگ» too) or of an overdenture placed again after a failure is free for the patient, as a re-implanted
// implant is — whatever number is ticked for its jaw — and the surgery of its tooth is at half tariff; the file, the invoice and the ledger agree to the toman. A session recorded before the rule keeps
// its amount, also when it is corrected; a page of before is refused beside a session of the rule.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/reimplant-half-tariff/reimplant-inside-all-on-x.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row, run } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], UNC = 0.5 * M;
/* the uncovery of a re-implanted base: a page with the free one charges nothing for it (freeReimplantUncoveries) */
const REUNC = run(() => typeof freeReimplantUncoveries === 'function') ? 0 : UNC;
const N = v => Number(String(v || '').replace(/[^0-9]/g, '')) || 0;
const plan = (f, only = 1) => d => { d.brand = 'ko'; if (only) d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } d.s.aox.sel = ['0:4', ...J]; d.s.imp.ip = { ...d.s.imp.ip, ioh: '', hlc: '0' }; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; if (f) f(d); };
const FX = { ht: 'cover' }, REDO = { ht: 'cover', rs: 'redo', ri: 1, rp: 0 }, all = (keys, m) => Object.fromEntries(keys.map(k => [k, m]));
const ledger = async id => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(dr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b); };
const rec = async (id, work, fin, o) => { const x = await w.record(id, work, fin, o); if (!x.r.ok) throw Error(JSON.stringify(x.r)); return x; };
/* session 1 (first), the next day session 2 (second): { cost of each, invoices, what session 2 added } */
const two = async (nm, f, first, second, o = {}) => { const id = await w.file(nm, f); await rec(id, first, false); const a = row(id).sg.actual, inv = Number(w.net(id)); await h.travel(1); await w.toSurgery(id); await rec(id, second, true, o); const r = row(id); return { id, a, b: r.sg.actual, add: r.sg.actual - a, prs: r.sg.prs || 0, inv: Number(w.net(id)), invAdd: Number(w.net(id)) - inv, r }; };
const sections = id => run((d, id, S) => { const rec = fromDoc(id, d), C = calcSessionCostBySection(rec, S), out = {}; for (const k of Object.keys(C)) out[k] = C[k].done - C[k].plan; return out }, row(id).d, id, row(id).sg.sessions);
try {
  /* 1: the three shapes a second session can have */
  for (const [t, chips] of [['the count of the jaw not ticked', []], ['the count 1', ['0:1']], ['the count 4', ['0:4']]]) { const x = await two('نمونه ' + chips.join('') + 'ا', plan(), { aox: { chips: ['0:4'], fx: all(J, FX) } }, { aox: { chips, fx: { UR2: REDO } } });
    ok(x.a === 60 * M && x.add === REUNC && x.inv === x.b, `Korean All on X of 4 bases, UR2 placed again, ${t}: the file stays 60,000,000 (its uncovery apart) and the invoices agree`, x.r.sg.actual + ' ' + x.inv);
    ok(await ledger(x.id) === x.b, '  the ledger too', [await ledger(x.id), x.b]); ok(JSON.stringify(sections(x.id)) === JSON.stringify(REUNC ? { aox: REUNC } : {}), '  and the sections of the settlement sheet', sections(x.id));
    const s = x.r.sg.sessions[1], c = s.s.aox.sel.filter(k => /:/.test(k)); ok(c.join() === '0:1' && s.rhb === 1, '  the session is recorded with one base', { c, rhb: s.rhb }); }
  /* 2: the whole jaw: one new base beside three placed again; all four again */
  { const x = await two('نمونه دو', plan(), { aox: { chips: ['0:4'], fx: all(J, FX) } }, { aox: { chips: ['0:4'], fx: { ...all(J.slice(1), REDO), UR6: FX } } }); ok(x.add === 15 * M + 3 * REUNC && x.inv === x.b, 'four bases, three of them placed again: one new fixture', [x.add, x.inv, x.b]);
    const y = await two('نمونه سه', plan(), { aox: { chips: ['0:4'], fx: all(J, FX) } }, { aox: { chips: ['0:4'], fx: all(J, REDO) } }); ok(y.add === 4 * REUNC && y.inv === y.b, 'all four placed again: nothing for the fixtures', [y.add, y.inv, y.b]); }
  /* 3: the surgery of its tooth at half, its healing at half, the typed re-implant tariff */
  { for (const [n, a] of [['هزینه جراحی کره ای', 2 * M], ['GBR 1', M]]) h.sql(`insert or replace into fin_fee (svc,payee,amount) select s.id, p.id, ${a} from fin_svc s, fin_payee p where s.name='${n}'`);
    const x = await two('نمونه چهار', plan(d => { d.s.gbr.price = '2,000,000'; d.s.ext.price = '1,000,000'; d.s.imp.ip = { ...d.s.imp.ip, ioh: '600,000', hlc: '1', hlm: 'c' }; }), { aox: { chips: ['0:4'], fx: all(J, FX) } }, { aox: { chips: ['0:4'], fx: { UR2: { ...REDO, rp: 3 * M } } }, gbr: ['UR2', 'UL6'], ext: ['UR2'] });
    ok(x.a === 60 * M + 4 * 0.6 * M && x.add === REUNC + 3 * M + 3 * M + 0.5 * M + 0.3 * M && x.inv === x.b, 'GBR, extraction and healing of the tooth at half, another tooth in full, 3,000,000 typed for the re-implant', [x.a, x.add, x.inv, x.b, w.lines(x.id).map(l => [l.name, l.qty, l.amt])]);
    const L = w.lines(x.id).filter(l => /کاشت مجدد$/.test(l.name) && l.name !== 'کاشت مجدد'); ok(L.length === 3 && L.every(l => Number(l.qty) === 1), '  their half lines on the invoice', L.map(l => [l.name, l.qty, l.amt]));
    const F = {}; for (const l of w.lines(x.id)) F[l.name] = (F[l.name] || 0) + (Number(l.fee) || 0); ok(F['هزینه جراحی کره ای'] === 8 * M && !F['کاشت مجدد'] && F['GBR 1'] === M && F['GBR 1 · کاشت مجدد'] === 0.5 * M, '  the doctor: no share of the fixture placed again, half of the GBR of its tooth', F); h.sql('delete from fin_fee'); }
  /* 4: with a prosthesis: it is made once */
  { const x = await two('نمونه پنج', plan(null, 0), { aox: { chips: ['0:4'], fx: all(J, FX) } }, { aox: { chips: ['0:1'], fx: { UR2: REDO } } }), T = x.r.total; ok(x.a === T && x.add === REUNC && x.prs === T - 60 * M && x.prs > 0, 'All on X with its prosthesis: neither the fixture nor the prosthesis again', [T, x.a, x.add, x.prs]); }
  /* 5: Italian with «کره‌ای هم مجاز»: a zygoma base placed again beside a new Korean one */
  { const p = d => { d.brand = 'it'; d.s.aox.isel = ['ko:ok']; d.s.aox.icnt = { 'mx:U:z': '1' }; }, z = { b: 'زایگوما', g: 'it' }, it = { b: 'JD', g: 'it' };
    const x = await two('نمونه شش', plan(p), { aox: { chips: ['0:4'], fx: { UR5: { ...FX, ...z }, UR2: { ...FX, ...it }, UL2: { ...FX, ...it }, UL5: { ...FX, ...it } } } }, { aox: { chips: ['0:2'], fx: { UR5: { ...REDO, ...z }, UL6: FX } } }, { change: s => { s.s.aox.icnt = { 'mx:U:z': '1' }; } });
    ok(x.add === N(x.r.d.s.imp.bp.ko) + UNC + REUNC && x.invAdd === x.add, 'a zygoma placed again is free, the new Korean base beside it at its tariff', [x.add, x.invAdd, x.r.d.s.imp.bp.ko]); }
  /* 6: «لانگ» */
  { const x = await two('نمونه هفت', plan(d => { d.brand = 'it'; d.s.aox.isel = ['t:long']; d.s.aox.ip = { ...d.s.aox.ip, lt: '90,000,000', lq: '50,000,000' }; }), { aox: { chips: ['0:4'], fx: all(J, { ...FX, g: 'it' }) } }, { aox: { chips: ['0:4'], fx: { UR2: { ...REDO, g: 'it' } } } }); ok(x.add === REUNC && x.invAdd === x.add, '«لانگ»: its price once', [x.a, x.add, x.invAdd]); }
  /* 7: overdenture: the fixture, and the prosthesis of the jaw once */
  for (const chips of [[], ['1:2']]) { const x = await two('نمونه هشت' + chips.length, plan(d => { d.s.aox.sel = []; d.s.ovd.sel = ['1:2', 'LR3', 'LL3']; }, 0), { ovd: { chips: ['1:2'], fx: all(['LR3', 'LL3'], FX) } }, { ovd: { chips, fx: { LR3: REDO } } });
    ok(x.a === x.r.total && x.add === REUNC && x.prs === x.r.total - 2 * (14.5 * M + UNC) && x.prs > 0, 'overdenture, LR3 placed again' + (chips.length ? ', the count ticked again' : '') + ': neither its fixture nor the prosthesis of the jaw', [x.r.total, x.a, x.add, x.prs]); }
  /* 8: corrections, the counts card, the typed tariff at the reception */
  { const id = await w.file('نمونه نه', plan()); await rec(id, { aox: { chips: ['0:4'], fx: all(J, FX) } }, false); await h.travel(1); await w.toSurgery(id); await rec(id, { aox: { chips: ['0:4'], fx: { ...all(J.slice(1), REDO), UR5: FX } } }, true);
    let r = await w.correct(id, 2, { aox: { chips: ['0:1'], fx: { UR2: REDO } } }), g = row(id).sg; ok(r.ok && g.actual === 60 * M + REUNC && Number(w.net(id)) === g.actual && g.sessions[1].rhb === 1, 'the session corrected to one base placed again: its new fixture comes off the file and the invoice', [r, g.actual, w.net(id)]);
    const q = { id, n: 2, k: 'UR2', rp: 2 * M, delta: 2 * M, exact: 2, by: 'پذیرش' }, sheet = run((d, id, sg) => listReimplantedTeeth({ surg: sg }).map(x => x.k), row(id).d, id, g); r = await h.call('staff', 'rcmRedo', { ...q, sendId: uuid() }); g = row(id).sg;
    ok(sheet.join() === 'UR2' && r.ok && g.actual === 62 * M + REUNC && Number(w.net(id)) === g.actual, 'the reception types 2,000,000 for the re-implant: the file and the invoice follow', [sheet, r, g.actual, w.net(id)]);
    ok(w.amounts(id, g.sessions).actual === g.actual, '  counted again from the record: the same', w.amounts(id, g.sessions).actual); }
  /* 9: a session recorded before the rule keeps its amount: 75,000,000 with the count 1 */
  { const id = await w.file('نمونه ده', plan()), old = () => { const r = row(id), s = r.sg.sessions[1]; delete s.rhb; s.rh = 2; r.sg.actual = w.amounts(id, r.sg.sessions).actual; w.put(id, 'surg', r.sg); }; await rec(id, { aox: { chips: ['0:4'], fx: all(J, FX) } }, false); await h.travel(1); await w.toSurgery(id); await rec(id, { aox: { chips: ['0:1'], fx: { UR2: REDO } } }, false); old(); let g = row(id).sg;
    ok(g.actual === 75 * M && !('rhb' in g.sessions[1]), 'a session of before the rule: as it was counted', g.actual); const v = Number(w.net(id));
    await h.travel(1); await w.toSurgery(id); await rec(id, { fgg: ['UR'] }, false); const f = row(id).sg.actual - 75 * M; ok(f >= 0 && w.amounts(id, row(id).sg.sessions.slice(0, 2)).actual === 75 * M, '  another session after it leaves it so', f);
    const r = await w.correct(id, 2, { aox: { chips: ['0:1'], fx: { UR2: { ...REDO, l: '12' } } } }); g = row(id).sg; ok(r.ok && g.actual === 75 * M + f && !('rhb' in g.sessions[1]) && Number(w.net(id)) >= v, '  and so does a correction of its fixture', [r, g.actual, g.sessions[1].rhb]); }
  /* 10: a page of before (it does not say which plan it read) beside a session of the rule */
  { const x = await two('نمونه یازده', plan(), { aox: { chips: ['0:4'], fx: all(J, FX) } }, { aox: { chips: [], fx: { UR2: REDO } } }), g = x.r.sg, S = g.sessions; await h.travel(1); await w.toSurgery(x.id); const s = w.sheet(x.id, { fgg: ['UR'] });
    const seen = { s: run(S => surgerySessionMarks(S), S) }, q = { id: x.id, session: { ...s.ses }, finish: true, ...s.amounts, pm: 1, cnt: 1, exact: 2, brand: 'ko', dupOk: 1 }; delete q.session.gdp; let r = await h.call('surgery', 'surgSave', { ...q, seen, sendId: uuid() }); ok(!r.ok && /صفحه را تازه کنید/.test(r.error) && row(x.id).sg.sessions.length === 2, 'its session is refused, nothing is recorded', r);
    r = await h.call('manager', 'surgFix', { id: x.id, n: 2, session: S[1], actual: 75 * M, cnt: 1, exact: 2, seen: { ...seen, a: g.actual }, by: 'مدیر', sendId: uuid() }); ok(!r.ok && row(x.id).sg.actual === g.actual, 'and its correction', r); }
  /* 11: the surgery sheet: a tooth of a jaw placed earlier can be picked without the count, only as a re-implant */
  { const id = await w.file('نمونه دوازده', plan()); const ui = prev => run((id, d, prev) => { const rec = fromDoc(id, d); surgeryDay = { id, rec, prev, plan: rec.s, s: restorePlanSections({}), imp: {}, sa: {}, sa2: {}, st: {}, hlT: null, ucT: null }; const out = [], s = surgeryDay.s.aox, off = k => / disabled/.test(toothButtonHtml('aox', k, '2'));
      const put = (k, rs) => { if (rs) { surgeryDay.imp[k] = { b: 'x', rs }; s.sel[k] = true } else { delete surgeryDay.imp[k]; s.sel[k] = false } countJawOfReimplants('aox', k[0]) }, now = () => [Object.keys(s.sel).filter(k => s.sel[k] && !isTooth(k)).join(), getRequiredToothCount('aox', 'U'), listBasesOfPlacedJaw('aox', 'U').filter(k => surgeryDay.imp[k].rs !== 'redo').join()];
      out.push(off('UR2'), off('LR2')); put('UR2', 'redo'); out.push(now()); put('UL2', 'redo'); out.push(now()); put('UL2', 'new'); out.push(now()); put('UL2'); put('UR2'); out.push(now()); return out }, id, row(id).d, prev);
    const ses = w.sheet(id, { aox: { chips: ['0:4'], fx: all(J, FX) } }).ses, a = ui([]), b = ui([ses]);
    ok(a[0] && a[1], 'before the first surgery the teeth wait for the count of the jaw', a); ok(!b[0] && b[1], 'after it the teeth of that jaw are open, those of the other jaw not', b);
    ok(JSON.stringify(b.slice(2)) === JSON.stringify([['0:1', 1, ''], ['0:2', 2, ''], ['0:2', 2, 'UL2'], ['', 0, '']]), 'the number of the jaw follows the teeth placed again; a new base there needs the count (the save names it)', b); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
