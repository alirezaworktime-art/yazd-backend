// repeated-jaw-uncovery-and-typed-counts.test.mjs (the page's own count + server): 1. the bases of an All on X or an overdenture recorded in two sessions of one day are uncovered once, as
// an implant is: in the patient's cost, on the invoices and in the ledger, also when only part of the jaw is a repeat or the later session has another jaw too; 2. the uncovery and the
// healing number of a session with a repeat are shown and typed the same way: both without the repeat, and a typed number is charged as typed. A file with a session recorded before the
// repeats were counted once keeps its cost and its invoices. Run: WORKER=<bundle> node repeated-jaw-uncovery-and-typed-counts.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
const UNC = 500000; let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w;
const plan = (sec, chips) => d => { d.brand = sec === 'aox' ? 'it' : 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.h.iOnly = 1; d.s.imp.ip = { ioh: '1000000', hlc: '1', hlm: 'c' }; Object.assign(d.pay, { exact: 1, unc: String(UNC) }); if (sec === 'imp') d.s.imp.sel = chips; else Object.assign(d.s[sec], { sel: chips }, sec === 'aox' ? { price: '6000000' } : {}) };
const UP = ['UR6', 'UR4', 'UL4', 'UL6'], LOW = ['LR6', 'LR4', 'LL4', 'LL6'], bases = (sec, chips, teeth, ht = 'cover') => ({ [sec]: { chips, fx: Object.fromEntries(teeth.map(k => [k, { ht, g: sec === 'aox' ? 'it' : 'ko' }])) } });
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l where l.live=1 and l.acc='1106' and l.party='p:${id}'`)[0].b);
const rec = async (f, L, o = {}) => { const id = await w.file('بیمار آزمون', f); let x; for (let i = 0; i < L.length; i++) { if (i) await w.toSurgery(id); x = await w.record(id, L[i], i === L.length - 1, o); if (!x.r.ok) ok(false, 'recorded', x.r) } return { id, counts: x.counts } };
const all = async id => { await h.call('accountant', 'finSync', {}); const { sg } = w.row(id); return { cost: sg.actual, invoices: w.net(id), ledger: owed(id), uncoveries: w.qty(id, /^آنکاوری/), healings: w.qty(id, /هیلینگ/) } };
const one = a => a.cost === a.invoices && a.cost === a.ledger, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
try {
  await h.call('accountant', 'finSync', {});
  for (const [sec, nm] of [['aox', 'All on X'], ['ovd', 'overdenture']]) { const jaw = bases(sec, ['0:4'], UP), f = plan(sec, ['0:4']), want = await all((await rec(f, [jaw])).id);
    ok(one(want) && want.uncoveries === 4 && want.healings === 4, nm + ' recorded once: four uncoveries and four healings', want);
    const t = await rec(f, [jaw, jaw]); let a = await all(t.id); ok(same(a, want) && t.counts.ua === 0 && t.counts.ha === 0, nm + ' in two sessions of the day: the same cost, invoices, ledger, uncoveries and healings', { a, want, c: t.counts });
    const j = () => { const r = w.row(t.id); return { id: t.id, data: r.d, surg: r.sg } }, shown = w.run(j => { const S = j.surg.sessions; return S.map((x, i) => recordedSessionCounts(x, S.slice(0, i))).map(c => [c.auto, c.unc, c.ha, c.heal]) }, j()); ok(same(shown, [[4, 4, 4, 4], [0, 0, 0, 0]]), nm + ': the file shows them in the first session only', shown);
    await h.must('manager', 'm43Apply', { by: 'مدیر' }); a = await all(t.id); ok(same(a, want), nm + ': the same after the manager\'s rebuild of the invoices', { a, want });
    const both = bases(sec, ['0:4', '1:4'], UP.concat(LOW)), g = plan(sec, ['0:4', '1:4']), w2 = await all((await rec(g, [both])).id); a = await all((await rec(g, [jaw, both])).id); ok(one(w2) && w2.uncoveries === 8 && same(a, w2), nm + ': the other jaw added in the later session is charged, the repeated one not', { a, w2 });
    a = await all((await rec(f, [bases(sec, ['0:2'], UP.slice(0, 2)), jaw])).id); ok(same(a, want), nm + ': half of the jaw a repeat', { a, want });
    a = await all((await rec(f, [jaw, bases(sec, ['0:4'], UP, 'heal')])).id); ok(same(a, want), nm + ': closed with healings in the repeat: nothing more comes off', { a, want }) }
  /* recorded before the repeats were counted once: as it was */
  { const jaw = bases('aox', ['0:4'], UP), { id } = await rec(plan('aox', ['0:4']), [jaw, jaw], { change: s => { delete s.gdp } }), a = await all(id), n = a.invoices; await h.must('manager', 'm43Apply', { by: 'مدیر' }); ok(a.uncoveries === 8 && w.net(id) === n, 'an earlier file keeps its invoices, also when they are built again', { a, n: w.net(id) }) }
  /* the two numbers of a session with a repeat */
  { const imp = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, {}])) }), f = plan('imp', ['UR6', 'UR5', 'UR4']), t = await rec(f, [imp('UR6'), imp('UR6', 'UR5')]), id = t.id, was = await all(id), j = () => { const r = w.row(id); return { id, data: r.d, surg: r.sg } }, shown = () => w.run(j => { const S = j.surg.sessions, c = recordedSessionCounts(S[1], S.slice(0, 1)); return [c.auto, c.unc, c.ha, c.heal] }, j());
    ok(was.cost === 32000000 && one(was) && t.counts.ua === 1 && t.counts.ha === 1 && same(shown(), [1, 1, 1, 1]), 'two implants, one of them in both sessions: the later session shows one uncovery and one healing', { was, c: t.counts, s: shown() });
    const set = async (uc, hl) => { const q = j(), S = q.surg.sessions, r = await h.call('staff', 'surgCounts', { id, n: 2, ...(uc === undefined ? {} : { uc }), ...(hl === undefined ? {} : { hl }), delta: w.run((j, uc, hl) => calcSessionCountsDifference(j, 2, uc === undefined ? (j.surg.sessions[1].ucn == null ? null : j.surg.sessions[1].ucn) : uc, hl), q, uc, hl), exact: 1, by: 'پذیرش', seen: { s: w.run(S => surgerySessionMarks(S), S), v: q.data.updatedAt }, sendId: uuid() }); return { r, a: await all(id) } };
    let x = await set(1, 1); ok(x.r.ok && same(x.a, was) && same(shown(), [1, 1, 1, 1]), 'one and one typed, the numbers shown: nothing changes', { x, s: shown() });
    x = await set(3); ok(x.r.ok && x.r.uc === 3 && x.a.cost === was.cost + 2 * UNC && one(x.a) && x.a.uncoveries === 4 && shown()[1] === 3, 'three uncoveries typed: three charged', { x, s: shown() });
    const c = await w.correct(id, 1, imp('UR4')); x = await all(id); ok(c.ok && one(x) && shown()[1] === 3 && x.uncoveries === 4, 'the first session corrected, no repeat any more: the typed number stays', { c, x, s: shown() }); await w.correct(id, 1, imp('UR6'));
    x = await set(0, 0); ok(x.r.ok && x.a.cost === was.cost - UNC - 1000000 && one(x.a) && same(shown(), [1, 0, 1, 0]), 'none and none typed: the later session has neither', { x, s: shown() });
    x = await set(null, null); ok(x.r.ok && same(x.a, was), 'automatic again: the first amounts', { x, was }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
