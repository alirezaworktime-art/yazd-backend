// repeated-base-with-reimplant-uncovery.test.mjs (the page's own count + server): an All on X or overdenture jaw recorded in two sessions of one day, the second with a base of the first again,
// a re-implanted base and fewer bases placed than the number of the jaw. The uncovery of the re-implanted base and of the units not placed is free, and the repeated base is charged once: the
// uncovery in the cost of the file is the uncovery in its invoices, for an automatic number and for a typed one. Measured as the cost with the uncovery tariff less the cost without it.
// Run: WORKER=<bundle> node repeated-base-with-reimplant-uncovery.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 500))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, UNC = 500000, REDO = { rs: 'redo', ri: 1, rp: 0 };
const plan = (sec, brand) => d => { d.h.iOnly = 1; d.brand = brand; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.ip = { ioh: '1000000' }; Object.assign(d.pay, { exact: 1, unc: String(UNC) }); d.s[sec].sel = ['0:4']; if (sec === 'aox') d.s.aox.price = '6000000' };
const inInvoices = id => w.lines(id).filter(l => /^آنکاوری/.test(l.name)).reduce((a, l) => a + Number(l.amt), 0);
const inFile = id => { const { d, sg } = w.row(id), at = unc => w.amounts(id, sg.sessions) && w.run((id, d, S, unc) => { const rec = fromDoc(id, d); rec.pay.unc = unc; return surgActual(rec, S) }, id, d, sg.sessions, unc); return { recorded: sg.actual === at(String(UNC)), uncovery: at(String(UNC)) - at('') } };
try {
  await h.call('accountant', 'finSync', {});
  for (const [sec, brand, nm] of [['aox', 'it', 'All on X'], ['ovd', 'ko', 'overdenture']]) {
    const bases = o => Object.fromEntries(Object.entries(o).map(([k, m]) => [k, { g: brand, ...m }])), day = n => new Date(Date.now() + n * 864e5).toISOString();
    for (const [what, chips, typed, units] of [['the jaw number of the bases placed', '0:3', null, 4], ['one unit of the jaw not placed', '0:4', null, 4], ['one unit not placed, three uncoveries typed', '0:4', 3, 5]]) {
      const id = await w.file(`بیمار ${sec} ${chips} ${typed || ''}`, plan(sec, brand)), rec = async (c, fx, fin, change) => { const x = await w.record(id, { [sec]: { chips: [c], fx: bases(fx) } }, fin, { at: day(h.off()), change }); if (!x.r.ok) throw new Error(JSON.stringify(x.r)); await h.call('accountant', 'finSync', {}) };
      await rec('0:2', { UR6: {}, UR4: {} }, false); await h.travel(1); await w.toSurgery(id); await rec('0:1', { UL4: {} }, false);
      let a = inFile(id), b = inInvoices(id); ok(a.recorded && a.uncovery === 3 * UNC && b === 3 * UNC, `${nm}, ${what}: three bases before, three uncoveries`, { a, b });
      await w.toSurgery(id); await rec(chips, { UL4: {}, UR4: REDO, UL6: {} }, true, typed ? s => { s.ucn = typed } : undefined); a = inFile(id); b = inInvoices(id);
      ok(a.recorded && a.uncovery === units * UNC && b === units * UNC, `${nm}, ${what}: a repeated base, a re-implanted one and a new one: ${units * UNC} of uncovery in the file and in the invoices`, { a, b }); }
  }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
