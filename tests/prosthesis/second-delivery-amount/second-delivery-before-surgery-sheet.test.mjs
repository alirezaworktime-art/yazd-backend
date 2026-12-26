// second-delivery-before-surgery-sheet.test.mjs (server + the page's own functions, no browser): a paper file with a new confirmed plan whose surgery has
// not been done yet, and a second delivery of the old crowns with a typed amount. The settlement sheet proposes for the surgery part exactly what it
// proposes without the second delivery (option 3: the agreed 70% before the surgery, not the whole part) and asks for the second delivery with the
// prosthesis part. For all in cash, 70% in cash and a cheque, and option 3; nothing paid, or 5,000,000 of the surgery part paid.
// Fails on the code where such a sheet asked for the surgery part as after the surgery, and on the code where the typed amount never reached the file.
import { start, uuid } from '../../harness/audit/A.mjs';
import { FE } from '../../harness/frontend-dir.mjs';
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), M = 1e6, S = 30 * M, P = 21 * M, pt = { LR6: 'a', UR6: 'a' };
const heading = { insertAdjacentHTML() { } }, sheetBox = { querySelector: () => heading }, note = { innerHTML: '', classList: { toggle() { } } };
const page = vm.createContext({ console: { ...console, error: (...a) => ok(false, 'the page reports an error', a.map(String)) }, paymentSheet: null, fetchedPlansById: {}, document: { querySelectorAll: () => [], querySelector: () => null, addEventListener() { } }, $: id => id === 'pcSheet' ? sheetBox : id === 'pl11Note' && page.noteOn ? note : null, __onReady() { }, formatNumber: n => String(n), formatPlainPercent: n => String(n), esc: s => s, renderPaymentSheet() { }, arrangePaymentSheet() { } });
for (const f of ['registered-payments-deduction.js', 'payment-part-selection.js', 'amount-due-today.js']) vm.runInContext(fs.readFileSync(path.join(FE, 'src/app/scripts/finance', f), 'utf8'), page);
const TERMS = { cash: { pay: { opt: '1', cs: '100', cp: '100' }, cS: S, cP: P, chq: [] }, seventy: { pay: { opt: '1', cs: '70', cp: '30', n1: '1', n3: '1' }, cS: 21 * M, cP: 6.3 * M, chq: [{ part: 's', amount: 9 * M, i: 0 }, { part: 'p', amount: 14.7 * M, i: 0 }] }, option3: { pay: { opt: '3', pct: 70 }, cS: 21 * M, cP: 0, chq: [], o3: { pct: 70, S, P, C: 21 * M } } };
// the sheet opened as the page opens it, then each of its buttons: the proposed cash (and cheques) in millions
const openSheet = async (g, term) => { page.noteOn = 0; page.g = g; page.x = TERMS[term]; const r = JSON.parse(await vm.runInContext(`fetchedPlansById[g.id] = g; paymentSheet = { id: g.id, cash: x.cS + x.cP, cashS: x.cS, cashP: x.cP, chq: x.chq.slice(), _o3: x.o3 || null, _o: { cash: x.cS + x.cP, cashS: x.cS, cashP: x.cP, chq: x.chq.slice(), need: { s: ${S}, p: ${P} } } }; addPaymentPartButtons(g.id).then(() => { chooseUnpaidParts(); chooseBothPartsWhenSurgeryUnpaid(); const out = { part: paymentSheet.part }; for (const k of ['s', 'p', 'b']) { selectPaymentPart(k); out[k] = (paymentSheet.rcash || 0) / 1e6; out[k + 'chq'] = paymentSheet.chq.reduce((a, c) => a + c.amount, 0) / 1e6 } return JSON.stringify(out) })`, page));
  page.noteOn = 1; vm.runInContext("selectPaymentPart('s')", page); r.note = note.innerHTML; return r };
const terms = (id, pay) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, pay); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${S + P} where id='${id}'`) };
const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10), doc = 'د. اکبر پور';
const paper = async name => (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc, pfile: '', disc: {}, settled: false, rem: '', open: false, lines: [{ id: 'l' + uuid().slice(0, 10), k: 'imp', day: day(-200), doc, teeth: ['LR6', 'UR6'], n: 2, price: 10 * M, imp: { LR6: { b: 'Root', d: '4', l: '10' }, UR6: { b: 'Root', d: '4', l: '10' } } }], pays: [{ id: 'p' + uuid().slice(0, 12), amount: 20 * M, day: day(-195), meth: 'cash', note: '' }] } })).id;
let seq = 0;
try {
  for (const term of Object.keys(TERMS)) for (const paid of [0, 5]) {
    const name = 'بیمار ' + (++seq), id = await paper(name); await h.travel(1); await h.confirm(id, name, 'book'); terms(id, TERMS[term].pay);
    if (paid) await h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: paid * M, by: 'م', note: '' }, sendId: uuid() });
    await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); const a = await openSheet(await h.must('staff', 'get', { id }), term);
    await h.must('surgery', 'prosSess', { id, result: '', note: '', by: 'پزشک', sendId: uuid(), work: 'deliv2', pt: { LR6: 'a' }, amt: 2 * M }); const g = await h.must('staff', 'get', { id }), b = await openSheet(g, term);
    ok(a.s === (term === 'cash' ? 30 : 21) - paid && b.part === a.part && b.s === a.s && b.schq === a.schq, `${term}, ${paid} paid: ${a.s},000,000 of the surgery part is proposed with a second delivery as without it`, [a, b]);
    ok(b.p === a.p + 2 && b.b === a.b + 2 && b.pchq === a.pchq && b.bchq === a.bchq, `${term}, ${paid} paid: the 2,000,000 of the second delivery is with the prosthesis part`, [a, b]);
    if (term === 'option3') ok(b.note === a.note && b.note.includes('پیش از جراحی'), `${term}, ${paid} paid: the note names the amount before the surgery, as without it`, [a.note, b.note]);
  }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
