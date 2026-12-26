// second-delivery-without-surgery-sheet.test.mjs (server + the page's own functions, no browser): a patient of the prosthesis only (no surgery) with an
// owed second delivery. The settlement sheet opens on the prosthesis part and asks for what the file says is owed, not for 0; with option 3 as well,
// and with a part of it paid. Without a second delivery the sheet follows the terms of the plan as before.
// Fails on the code where the sheet asked for what is still owed only after a surgery, and on the code where the typed amount never reached the file.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { FE } from '../../harness/frontend-dir.mjs';
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, M = 1e6, P = 21 * M, pt = { LR6: 'a', UR6: 'a' };
const heading = { insertAdjacentHTML() { } }, sheetBox = { querySelector: () => heading };
const page = vm.createContext({ console: { ...console, error: (...a) => ok(false, 'the page reports an error', a.map(String)) }, paymentSheet: null, fetchedPlansById: {}, document: { querySelectorAll: () => [], querySelector: () => null, addEventListener() { } }, $: id => id === 'pcSheet' ? sheetBox : null, __onReady() { }, formatNumber: n => String(n), formatPlainPercent: n => String(n), esc: s => s, renderPaymentSheet() { }, arrangePaymentSheet() { } });
for (const f of ['registered-payments-deduction.js', 'payment-part-selection.js', 'amount-due-today.js']) vm.runInContext(fs.readFileSync(path.join(FE, 'src/app/scripts/finance', f), 'utf8'), page);
// the sheet of a file with a prosthesis part only, opened as the page opens it; option3 = the figures of «۷۰٪ نقد»
const openSheet = (g, option3) => { page.g = g; page.o3 = option3 ? { pct: 70, S: 0, P, C: 0 } : null; page.P = P; return vm.runInContext(`fetchedPlansById[g.id] = g; paymentSheet = { id: g.id, cash: P, cashS: 0, cashP: P, chq: [], _o3: o3, _o: { cash: P, cashS: 0, cashP: P, chq: [], need: { s: 0, p: P } } }; addPaymentPartButtons(g.id).then(() => { chooseUnpaidParts(); return { part: paymentSheet.part, asks: paymentSheet.rcash }; })`, page) };
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)) };
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 'p', amount, by: 'م', note: '' }, sendId: uuid() });
try {
  const name = 'بیمار پروتز', id = await h.add(name, { pOnly: 1 }); await h.plan(id, name); await h.must('consultant', 'queueOpen', { id }); const data = () => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
  const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.record.data.h = Object.assign({}, q.record.data.h, { pOnly: 1 }); q.record.data.updatedAt = new Date(Date.now() + 1000).toISOString(); q.record.data._v = data().updatedAt; q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'confirm', q);
  { const d = data(); d.parts = { S: 0, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${P} where id='${id}'`) }
  await pay(id, P); await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } }); await h.travel(1);
  await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await sess(id, { work: 'deliv', pt, noLabAck: 1 }); await h.travel(1); const file = () => h.must('staff', 'get', { id });
  { const g = await file(), a = await openSheet(g); ok(g.owe.d === 0 && a.asks === 0, 'the prosthesis part is paid: nothing is owed and nothing is asked for', [g.owe, a]) }
  await sess(id, { work: 'deliv2', pt, amt: 2 * M });
  { const g = await file(), a = await openSheet(g), b = await openSheet(g, 1); ok(g.owe.d === 2 * M && a.part === 'p' && a.asks === 2 * M, 'a second delivery of 2,000,000: the sheet opens on the prosthesis part and asks for 2,000,000', [g.owe, a]); ok(b.part === 'p' && b.asks === 2 * M, 'the same with payment option 3', b) }
  await pay(id, M / 2); { const g = await file(), a = await openSheet(g); ok(g.owe.d === 1.5 * M && a.asks === 1.5 * M, '500,000 of it paid: 1,500,000 is asked for', [g.owe, a]) }
  await pay(id, 1.5 * M); { const g = await file(), a = await openSheet(g); ok(g.owe.d === 0 && a.asks === 0, 'paid: nothing more is asked for', [g.owe, a]) }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
