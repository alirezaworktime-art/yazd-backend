// credit-with-waiting-cheques.test.mjs (server; owner, 2026-12-24): received money and cheques together above the cost: the surplus is the patient's credit in the file, the
// badge and the credit list; the part that stands on cheques still waiting is refunded or moved only after they are cashed, and a bounced cheque takes it away.
// Run: WORKER=<bundle> node credit-with-waiting-cheques.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0, sn = 0; const M = 1e6; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const h = await start(), total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const pay = (id, kind, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind, pos: '', acct: '', part: 's', amount, ...(kind === 'chq' ? { due: h.today(), no: '12345678901234' + (10 + ++sn), bank: 'ملی', ctype: 'sayad' } : {}), by: 'م', note: '' }, sendId: uuid() });
const file = async (name, cash, chq) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const T = total(id); if (cash(T)) await pay(id, 'cash', cash(T)); if (chq) await pay(id, 'chq', chq); return id };
const get = async id => { const j = await h.must('consultant', 'get', { id }); return { b: j.bal, o: j.owe } }, cred = async id => { const j = await h.must('accountant', 'accReport', { from: h.today(), to: h.today() }); return { r: (j.cred || []).find(x => x.id === id), s: j.credSum, d: (j.debt || []).some(x => x.id === id) } };
const refund = (id, amount) => h.call('consultant', 'fx4Refund', { id, amount, note: 'آزمون', by: 'م' }), chq = (id, st) => h.call('accountant', 'paySet', { pid: h.sql(`select id from pays where plan='${id}' and kind='chq'`)[0].id, st, by: 'ح' });
try {
  const a = await file('بستانکار چک یک', T => T - 26 * M, 36 * M); let g = await get(a); ok(g.b.credit === 0 && g.b.creditW === 10 * M && g.o.c === 10 * M && g.o.cw === 10 * M, '1 cheques of 36M over a rest of 26M: 10M credit, waiting for the cheques', g);
  let c = await cred(a); ok(c.r && c.r.creditW === 10 * M && c.s >= 10 * M && !c.d, '  in the credit list and its sum', c); let r = await refund(a, 10 * M); ok(!r.ok && /۱۰٬۰۰۰٬۰۰۰/.test(r.error) && /بعد از وصول چک/.test(r.error) && !/ {2}/.test(r.error), '  a refund waits for the cheques, and says so', r);
  const z = await file('گیرنده چک', () => 0, 0); r = await h.call('staff', 'creditMove', { from: a, to: z, amount: 10 * M, mid: 'waiting00001', note: 'آزمون' }); ok(!r.ok && /بعد از وصول چک/.test(r.error), '  a transfer too', r);
  r = await chq(a, 'ok'); g = await get(a); ok(r.ok && g.b.credit === 10 * M && !g.b.creditW, '  the cheque cashed: 10M can be given back', [r, g.b]); r = await refund(a, 10 * M); ok(r.ok, '  and is', r);
  const b = await file('بستانکار چک دو', T => T + 4 * M, 6 * M); g = await get(b); ok(g.b.credit === 4 * M && g.b.creditW === 6 * M && g.o.c === 10 * M, '2 4M in hand and 6M on a cheque', g); r = await refund(b, 10 * M); ok(!r.ok && /۴٬۰۰۰٬۰۰۰/.test(r.error), '  no more than the 4M now', r); r = await refund(b, 4 * M); g = await get(b); ok(r.ok && g.b.credit === 0 && g.b.creditW === 6 * M, '  the 4M is given back, the 6M waits', [r, g.b]);
  const d = await file('بستانکار چک سه', T => T - 26 * M, 36 * M); await chq(d, 'bounce'); g = await get(d); ok(!g.b.credit && !g.b.creditW && g.b.rest === 26 * M, '3 the cheque bounced: no credit, 26M owed', g.b);
} catch (e) { ok(false, 'run', e.stack) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
