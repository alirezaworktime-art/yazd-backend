// old-statement-day-corrected.test.mjs (server): a statement of a paper file («settled» or a remaining debt) saved before the statement kept what it counted has none of its marks. When the day of an earlier cheque
// it had counted is corrected to after the entry, the cheque is still counted once: the balance stays, also when the cheque was cashed or its amount was corrected since. A cheque recorded only after that
// statement was not counted by it: with its right day it is a payment of that day. Run: node scripts/run-test.mjs <this file>
import { open, M } from './setup.mjs';
const { h, ok, day, paper, resave, bal, payAdd, cheque, end, fail } = await open();
let n = 0;
/* the file as the earlier version stored its statement: the amounts without the marks */
const asBefore = id => h.sql(`update plans set data=json_remove(data,'$.arc.sd','$.arc.sb','$.arc.sx','$.arc.se','$.arc.sc') where id='${id}'`);
const moveDay = (pid, to, amount = 3 * M) => h.must('accountant', 'payEdit', { pid, reason: 'تاریخ اشتباه بود', by: 'حسابدار', day: to, pay: { kind: 'chq', part: 's', amount, due: day(30), no: '12345678901234' + String(++n).padStart(2, '0'), bank: 'ملی', ctype: 'sayad', payee: 'نگارین', note: '' } });
const file = async (name, st, before) => { const f = await paper(name, 10 * M, [[5 * M, -30]], before ? {} : st); await h.travel(5); const c = await payAdd(f.id, 3 * M, cheque(3 * M, -15, n++ % 10)); if (before) await resave(f, st); asBefore(f.id); return { f, c } };
try {
  for (const [st, rest] of [[{ settled: true }, 0], [{ rem: '1000000' }, 1 * M]]) { const T = rest ? 'a remaining debt of 1,000,000' : '«settled»';
    { const { f, c } = await file('نمونه ' + (++n), st, true), b0 = await bal(f.id); ok(b0.rest === rest, T + ': the balance stated', b0);
      await moveDay(c.id, day(-2)); let b = await bal(f.id); ok(b.rest === rest && b.total === b0.total && !b.credit && !b.listCredit, T + ': the day of the counted cheque corrected, the balance stays', b);
      await payAdd(f.id, 1000); b = await bal(f.id); ok(b.rest === rest - 1000, T + ': a later payment lowers it once', b); await moveDay(c.id, day(-15)); b = await bal(f.id); ok(b.rest === rest - 1000, T + ': the day corrected back, the same', b); await resave(f, {}); b = await bal(f.id); ok(b.rest === rest - 1000, T + ': the form saved again, the same', b) }
    { const { f, c } = await file('نمونه ' + (++n), st, true); await h.must('accountant', 'paySet', { pid: c.id, st: 'ok' }); await moveDay(c.id, day(-2)); const b = await bal(f.id); ok(b.rest === rest, T + ': the cheque cashed since, its day corrected, the balance stays', b) }
    { const { f, c } = await file('نمونه ' + (++n), st, false), b0 = await bal(f.id); ok(b0.rest === rest, T + ', a cheque with an earlier day recorded after it', b0); await moveDay(c.id, day(-2)); const b = await bal(f.id); ok(b.rest === rest - 3 * M, T + ': with its right day it is a payment made after the statement', b) } }
} catch (e) { fail(e) }
end();
