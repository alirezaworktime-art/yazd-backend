// shown-service-names.test.mjs (logic + server), owner 2026-12-29: accounting SHOWS «EXT IMPLANT» as «EXPLANT» and the half-tariff rows of a re-implant as «GBR … مجدد» / «X (نصف تعرفه)»;
// the stored names (identity of a service) stay. Covers every service the server makes a half row of, the server texts that hold names, and saving from the editor's shown name.
import fs from 'node:fs';
import { start } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const h = await start();
try {
  const page = await (await fetch(h.url)).text(), a = page.indexOf('function shownServiceName('), b = page.indexOf('\n', page.indexOf('function isServiceNameTaken('));
  ok(a > 0 && b > a, 'the page holds the shown-name functions');
  const F = new Function('normalizePersonName', page.slice(a, b) + ';return{shownServiceName,isHalfTariffRow,offeredInInvoiceForm,storedServiceName,isServiceNameTaken}')(s => String(s || '').trim());
  const src = fs.readFileSync(new URL('../../../src/server/finance/reimplant-half-tariff.js', import.meta.url), 'utf8');
  const HALF = [...src.match(/REIMPLANT_HALF_SERVICES\s*=\s*\[([^\]]*)\]/)[1].matchAll(/'([^']*)'/g)].map(m => m[1]);
  ok(HALF.length >= 11 && HALF.includes('EXT IMPLANT'), 'the server list of half-tariff services is read', HALF);
  const s = F.shownServiceName;
  ok(s('EXT IMPLANT') === 'EXPLANT', 'EXT IMPLANT is shown as EXPLANT');
  for (const n of HALF) { const row = n + ' · کاشت مجدد', base = s(n), want = /^GBR/.test(n) ? n + ' مجدد' : base + ' (نصف تعرفه)';
    ok(s(row) === want && s(s(row)) === want, 'row «' + row + '» → «' + want + '»', s(row));
    ok(s(row + ' (نصف تعرفه) (دندان)') === (/^GBR/.test(n) ? want + ' (نصف تعرفه) (دندان)' : want + ' (دندان)'), 'the line note of «' + row + '» says the half once', s(row + ' (نصف تعرفه) (دندان)'));
    ok(F.isHalfTariffRow(row) === !/^GBR/.test(n), 'left out of the picker: ' + row); }
  for (const n of ['کاشت مجدد', 'GBR 1', 'آنکاوری', 'سهم آنکاوری دندان ۱۶ · کاشت مجدد (هزینه با جراحی گرفته شده)', '']) ok(s(n) === n, 'unchanged: «' + n + '»', s(n));
  ok(s('دندان ۱۶ · EXT IMPLANT · کار امروز') === 'دندان ۱۶ · EXPLANT · کار امروز', 'a work label of the server');
  const keep = F.offeredInInvoiceForm({ lines: [{ svc: 'a' }], works: [{ svc: 'b' }] }), half = id => ({ id, name: 'نسج سخت 1 · کاشت مجدد' });
  ok(keep(half('a')) && keep(half('b')) && !keep(half('c')), 'a half row is offered only when the invoice or a work of the day has a line of it');
  await h.must('accountant', 'finSync', {});
  const names = h.sql('select id, name from fin_svc'), L = names.map(x => x.name);
  ok(L.includes('EXT IMPLANT') && !L.some(n => /EXPLANT|نصف تعرفه/.test(n)), 'the stored names are the same as before', L);
  ok(names.every(x => F.storedServiceName(s(x.name), x.name) === x.name), 'an editor box left as shown saves the stored name');
  ok(F.storedServiceName('خدمت دیگر', 'EXT IMPLANT') === 'خدمت دیگر', 'a typed new name is saved as typed');
  const all = names.map(x => ({ id: x.id, name: x.name }));
  ok(F.isServiceNameTaken('EXPLANT', 'new', all) && F.isServiceNameTaken('EXT IMPLANT', 'new', all) && !F.isServiceNameTaken('خدمت تازه', 'new', all), 'a shown name counts as taken');
  const shown = L.map(s); ok(new Set(shown).size === shown.length, 'no two services are shown with one name', shown);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
