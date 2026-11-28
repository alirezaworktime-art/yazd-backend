// Compare the page→server request traces of two regression runs (API_TRACE_DIR of scripts/reg-all.mjs), test by test.
//   node scripts/fe-safety/tracecmp.mjs <golden-dir> <new-dir>
// Writes (saving) requests must be identical in content and count; read requests (polling, lists) only need the same set
// (their count depends on timing). Ids, timestamps and cache hashes are normalised. Differences in a request that carries an
// amount are marked MONEY. Exit code 1 if anything differs.
import fs from 'node:fs'; import path from 'node:path';
const [A, B] = process.argv.slice(2).map(x => path.resolve(x));
const norm = s => s.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>').replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z?/g, '<ts>')
  .replace(/\b1\d{12}\b/g, '<ms>').replace(/"qh":"[^"]*"/g, '"qh":"<qh>"').replace(/"(sendId|nonce|rid|reqId)":"[^"]*"/g, '"$1":"<id>"')
  .replace(/"d":"[A-Za-z0-9+\/=]{200,}"/g, '"d":"<b64>"').replace(/"size":\d+/g, '"size":<n>')
  .replace(/(شماره پرونده: )[0-9۰-۹]+/g, '$1<no>').replace(/"(file|fno|no)":"?[0-9]+"?/g, '"$1":<no>')
  .replace(/"(id|lid|aid|sid)":"(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{8,16}"/g, '"$1":"<rid>"');   // test-random file numbers and local ids, run day, image bytes
   // never mask numbers: amounts must be compared as they are
const READ = /^(ping|queue|.*list|.*get|get.*|list.*|load.*|.*load|.*stats|stats.*|.*search|search.*|.*info|.*view|.*peek|.*count|.*poll|.*sum|whoami|me|settings|.*rep|rep.*|report.*)$/i;
const MONEY = /"(amount|pay|cash|chq|cheque|price|fee|disc|total|share|tariff|deposit|rcv|bdel|credit|debt|refund|paid|rest)\w*"\s*:/i;
const act = s => { try { return JSON.parse(s).action || '' } catch { return '' } };
const load = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean) : [];
const files = [...new Set([...fs.readdirSync(A), ...fs.readdirSync(B)])].filter(f => f.endsWith('.trace')).sort();
let bad = 0, money = 0;
for (const f of files) {
  const a = load(path.join(A, f)).map(norm), b = load(path.join(B, f)).map(norm);
  const W = L => { const m = {}; L.filter(x => !READ.test(act(x))).forEach(x => m[x] = (m[x] || 0) + 1); return m };
  const Rs = L => new Set(L.filter(x => READ.test(act(x))).map(x => act(x) + ' ' + x.replace(/"password":"[^"]*",?/, '')));
  const wa = W(a), wb = W(b), ra = Rs(a), rb = Rs(b), D = [];
  for (const k of new Set([...Object.keys(wa), ...Object.keys(wb)])) if ((wa[k] || 0) !== (wb[k] || 0)) D.push(`${MONEY.test(k) ? 'MONEY ' : ''}write ${wa[k] || 0} → ${wb[k] || 0}  ${k.replace(/"password":"[^"]*",?/, '').slice(0, 400)}`);
  const onlyA = Object.keys(wa).filter(k => (wa[k] || 0) > (wb[k] || 0)), onlyB = Object.keys(wb).filter(k => (wb[k] || 0) > (wa[k] || 0));
  for (const x of onlyA) { const y = onlyB.find(z => act(z) === act(x)); if (!y) continue; let i = 0; while (i < x.length && x[i] === y[i]) i++; D.push(`   first difference (${act(x)}) at ${i}: golden «${x.slice(Math.max(0, i - 60), i + 80)}» new «${y.slice(Math.max(0, i - 60), i + 80)}»`); }
  for (const k of ra) if (!rb.has(k)) D.push(`read only in golden  ${k.slice(0, 300)}`);
  for (const k of rb) if (!ra.has(k)) D.push(`read only in new     ${k.slice(0, 300)}`);
  if (D.length) { bad++; money += D.filter(x => x.startsWith('MONEY')).length; console.log(`== ${f}: ${D.length} difference(s)`); D.slice(0, 15).forEach(x => console.log('   ' + x)); }
}
console.log(`traces: ${files.length} tests, ${bad} with differences, ${money} money difference(s)`);
process.exit(bad ? 1 : 0);
