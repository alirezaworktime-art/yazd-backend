// booking-card-debt.test.mjs (server): the amount on reception's booking list is the one the referral to surgery asks for — a service outside the plan counts on both
//  sides (its invoice and its payment), an earlier plan's small rounding gap is not shown, a plan without parts asks for the whole plan.
// Run: WORKER=<bundle> node booking-card-debt.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = x => JSON.stringify(x).slice(0, 500);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start();
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) };
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const card = async id => ((await h.must('staff', 'queue', { ver: '', qh: '' })).tasks || []).filter(t => t.plan === id && t.kind === 'book').map(t => Number(t.owe) || 0)[0];
/* what the gate asks for; asked last (it refers the patient when nothing is missing) */
const gate = async id => { const r = await h.call('staff', 'toSurgery', { id }), n = /\(([^ ]+) تومان مانده\)/.exec(String(r.error || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))); return r.ok ? 0 : n ? Number(n[1].replace(/\D/g, '')) : r.error };
const both = async id => { const c = await card(id); return { card: c, gate: await gate(id) } }, is = (x, a) => x.card === a && x.gate === a;
try {
  const svc = h.sql("select id from fin_svc where cat='o' and active=1 limit 1")[0], payee = h.sql("select id from fin_payee where kind='clinic' limit 1")[0];
  const mk = async (name, paid, inv) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (paid) await pay(id, paid);
    if (inv) await h.must('accountant', 'finInvSave', { inv: { id: '', sendId: uuid(), day: h.today(), plan: id, lines: [{ svc: svc.id, payee: payee.id, qty: 1, price: 2 * M }], discC: 0, discD: 0, parts: 0, note: '', pays: inv.paid ? [{ kind: 'cash', amount: 2 * M }] : [] } }); return id };
  /* the surgery part is 30,000,000; the service outside the plan 2,000,000 */
  const a = await mk('بیمار اول', 30 * M, { paid: 1 }), b = await mk('بیمار دوم', 30 * M, {}), c = await mk('بیمار سوم', 28 * M, { paid: 1 });
  const d = await mk('بیمار چهارم', 29.3 * M), e = await mk('بیمار پنجم', 0), f = await mk('بیمار ششم', 20 * M);
  setData(d, x => { delete x.fx6b }); setData(e, x => { delete x.parts });
  await new Promise(r => setTimeout(r, 62000)); /* the services outside the plan are read once a minute */
  let r = await both(a); ok(is(r, 0), 'surgery part and outside service paid: nothing on both', r);
  r = await both(b); ok(is(r, 2 * M), 'outside service not paid: 2,000,000 on both', r);
  r = await both(c); ok(is(r, 2 * M), 'surgery part 2,000,000 short, outside service paid: 2,000,000 on both', r);
  r = await both(d); ok(is(r, 0), 'an earlier plan 700,000 short (its rounding): nothing on both', r);
  r = await both(e); ok(is(r, 51 * M), 'a plan without parts: the whole plan on both', r);
  r = await both(f); ok(is(r, 10 * M), 'a plain plan: 10,000,000 left of the surgery part on both', r);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
