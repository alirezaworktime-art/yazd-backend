// cheque-type-and-bank.test.mjs (server): the kind «سنتی» and a bank typed by hand are stored, noted, corrected and shared between two files like the others.
// Run: node scripts/run-test.mjs tests/finance/cheque-type-and-bank/cheque-type-and-bank.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 600))); if (!c) bad++; };
const h = await start(), M = 1e6, BANK = 'بانک نمونه‌ی دستی';
const plan = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id; };
const row = id => h.sql(`select * from pays where id='${id}'`)[0];
const chq = (ctype, no, x = {}) => ({ kind: 'chq', part: 's', amount: 5 * M, due: h.today(), no, bank: BANK, ctype, payee: 'نگارین', by: 'م', note: 'توضیح دستی', ...x });
try {
  const a = await plan('بیمار چک سنتی'), b = await plan('بیمار چک سنتی دوم');
  const id = (await h.must('staff', 'payAdd', { id: a, pay: chq('sonnati', '1001'), sendId: uuid() })).id; let r = row(id);
  ok(r.ctype === 'sonnati' && r.bank === BANK && r.note === 'چک سنتی · در وجه نگارین · توضیح دستی', 'a «سنتی» cheque of a typed bank: kind, bank and note', r);
  const edit = (pay, reason) => h.must('accountant', 'payEdit', { pid: id, reason, pay: chq('sonnati', '1001', { note: row(id).note, ...pay }), sendId: uuid() });
  await edit({ amount: 6 * M }, 'مبلغ اشتباه بود'); r = row(id);
  ok(r.amount === 6 * M && r.ctype === 'sonnati' && r.bank === BANK && r.note === 'چک سنتی · در وجه نگارین · توضیح دستی', 'a correction keeps kind and bank, and does not repeat «چک سنتی» in the note', r);
  await edit({ amount: 6 * M, ctype: 'digi', bank: 'ملت' }, 'نوع اشتباه بود'); r = row(id);
  ok(r.ctype === 'digi' && r.bank === 'ملت' && r.note === 'چک دیجیتال · در وجه نگارین · توضیح دستی', 'the kind and the bank can be corrected', r);
  const jid = 'jid' + uuid().replace(/-/g, '').slice(0, 14), j = await h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows: [{ ...chq('sonnati', '1002', { amount: 7 * M }), part: undefined }], by: 'م', sendId: uuid() });
  const J = h.sql(`select * from pays where id like 'jt-${jid}%'`); ok(j.ok && J.length > 0 && J.every(x => x.ctype === 'sonnati' && x.bank === BANK && /چک سنتی/.test(x.note)), 'joint payment: the same kind and bank on every share', J);
  const s = (await h.must('staff', 'get', { id: a })).pays.find(p => p.id === id); ok(s && s.ctype === 'digi', 'the page reads the kind back', s);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
