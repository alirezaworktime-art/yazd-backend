// counted-payment-day-corrected.test.mjs (server): an earlier cheque that the statement of a paper file («حساب تسویه است» or a remaining debt) counted, whose day is
// corrected afterwards to a day after the file was entered. Only the day moved, no money did: the balance stays as stated, while the cheque is in hand, once it is cashed
// or corrected to cash, and it is owed when it bounces. A cheque recorded only after the statement, with a day after the entry, is money that came later, as always.
// Run: node scripts/run-test.mjs <this file>
import { open, M } from './setup.mjs';
const { h, ok, day, paper, resave, bal, payAdd, cheque, form, same, end, fail } = await open();
let no = 30; const next = () => '1234567890123' + (++no);
const fix = (pid, d, pay = {}) => h.call('accountant', 'payEdit', { pid, reason: 'تاریخ اشتباه بود', by: 'حسابدار', day: d, pay: Object.assign({ kind: 'chq', part: 's', amount: 3 * M, due: day(30), no: next(), bank: 'ملی', ctype: 'sayad', payee: 'نگارین', note: '' }, pay) });
const CASH = { kind: 'cash', no: '', bank: '', due: '', ctype: '', payee: '' };
try {
  for (const [nm, st, owed] of [['«settled»', { settled: true }, 0], ['remaining debt 1,000,000', { rem: '1000000' }, 1 * M]]) {
    const counted = async () => { const f = await paper('نمونه تاریخ ' + (++no), 10 * M, [[5 * M, -30]]); await h.travel(5); const c = await payAdd(f.id, 3 * M, Object.assign(cheque(3 * M, -15, 0), { no: next() })); if (!c.ok) throw new Error(JSON.stringify(c));
      const r = await resave(f, st), b = await bal(f.id); ok(r.ok && b.rest === owed && b.credit === 0, nm + ' saved, an earlier cheque of 3,000,000 counted: owes ' + owed, [r, b]); return { f, c: c.id } };
    const stays = async (x, r, t) => { const b = await bal(x.f.id); ok(r.ok && b.rest === owed && b.credit === 0 && b.listCredit === 0 && b.listDebt === owed && b.paid + b.wait === 8 * M, nm + ', ' + t + ': still ' + owed, [r, b]); await same(x.f.id, nm + ', ' + t) };
    let x = await counted(); await stays(x, await fix(x.c, day(-2)), 'its day corrected to a day between the entry and the statement');
    await stays(x, await fix(x.c, h.today()), 'and to today');
    await stays(x, await h.call('accountant', 'paySet', { pid: x.c, st: 'ok' }), 'cashed');
    await stays(x, await resave(x.f, {}), 'the form saved again');
    await stays(x, await fix(x.c, day(-20)), 'and its day corrected back to before the entry');
    x = await counted(); await stays(x, await fix(x.c, day(-2), CASH), 'corrected to cash of that later day');
    x = await counted(); await fix(x.c, day(-2)); await h.must('accountant', 'paySet', { pid: x.c, st: 'bounce' }); let b = await bal(x.f.id); ok(b.rest === owed + 3 * M && b.credit === 0, nm + ', the day corrected, then it bounces: the 3,000,000 is owed', b); await same(x.f.id, nm + ', bounced after the correction');
    /* the statement saved anew after that correction counts it as money received on the site: once */
    x = await counted(); await fix(x.c, day(-2)); const F = await form(x.f.id, { settled: false, rem: '500000' }), r = await resave(x.f, { settled: false, rem: '500000' }); b = await bal(x.f.id); ok(r.ok && b.rest === 5e5 && F.bal === 5e5, nm + ', then a new remaining debt of 500,000: owes that, as the form showed', [F, b]);
  }
  // ---- recorded only after the statement: with an earlier day it is an earlier payment, with a day after the entry it is money that came later
  const f = await paper('نمونه بعد از اعلام', 10 * M, [[5 * M, -30]], { settled: true }); await h.travel(5); const c = await payAdd(f.id, 3 * M, Object.assign(cheque(3 * M, -15, 0), { no: next() })); let b = await bal(f.id); ok(c.ok && b.rest === 0, 'settled at the entry, an earlier cheque recorded 5 days later: balance 0', [c, b]);
  const r = await fix(c.id, day(-2), CASH); b = await bal(f.id); ok(r.ok && b.credit === 3 * M, 'it was cash received after the entry: a later payment, credit 3,000,000 as when it is recorded so', [r, b]); await same(f.id, 'a payment recorded after the statement');
  // ---- which payments the statement counted is not sent to the roles that see no money
  const x = await paper('نمونه نقش‌ها', 10 * M, [[5 * M, -30]]); await h.travel(1); await payAdd(x.id, 3 * M, Object.assign(cheque(3 * M, -15, 0), { no: next() })); await resave(x, { settled: true });
  { const g = await h.call('accountant', 'get', { id: x.id }); ok((g.data.arc.se || []).length === 1, 'the file keeps which earlier cheque its statement counted', g.data.arc.se) }
  for (const role of ['doctor', 'surgery']) { const g = await h.call(role, 'get', { id: x.id }), a = (g.data || {}).arc || {}; ok(g.ok !== false && a.v6 && a.se === undefined, role + ': comes without it', { ok: g.ok, se: a.se }) }
} catch (e) { fail(e) }
end();
