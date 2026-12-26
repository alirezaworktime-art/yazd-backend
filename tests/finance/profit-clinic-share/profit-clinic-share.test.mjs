// profit-clinic-share.test.mjs (server): «سهم کلینیک» of a doctor's row is what the clinic keeps: the income of his services less the discounts on them and
// less his share. Three invoices of one service for two doctors: 2,000,000 with 600,000 «تخفیف سهم پزشک»; 2,000,000 with 500,000 «تخفیف سهم کلینیک»;
// 3,000,000 + 1,000,000 (one line each) with 400,000 «تخفیف سهم کلینیک» (300,000 and 100,000 by line amount).
// 1) accountant «سود»: the rows of «عملکرد مالی هر پزشک و همکار» carry their discounts, «سهم کلینیک» = درآمد − تخفیف − سهم, and the column adds up to the
//    same figure as «سود هر بیمار» (خدمات − تخفیف − سهم پزشکان)
// 2) management report «درآمد به تفکیک خدمت»: a discount from the doctor's share is in «تخفیف سهم پزشک», not in «سهم کلینیک»
// Run: node scripts/run-test.mjs tests/finance/profit-clinic-share/profit-clinic-share.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), td = h.today(), sum = (A, f) => A.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const file = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const inv = x => h.must('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', sendId: uuid(), day: td, plan: '', lines: [], discC: 0, discD: 0, parts: 0, note: '', pays: [], ...x } });
try {
  await h.must('accountant', 'finCatalog', {});
  /* a service with a share for two doctors */
  const F = h.sql(`select f.svc, f.payee, f.amount, p.name from fin_fee f join fin_payee p on p.id=f.payee join fin_svc s on s.id=f.svc where p.kind<>'clinic' and s.rule<>'clinic' and f.amount>=600000 and f.amount<=1000000 order by f.svc, f.payee`);
  const svc = (F.find(a => F.some(b => b.svc === a.svc && b.payee !== a.payee)) || {}).svc, [d1, d2] = F.filter(x => x.svc === svc), f1 = Number(d1.amount), f2 = Number(d2.amount);
  ok(svc && f1 >= 600000, 'a service with a share for two doctors, the first at least 600,000', [svc, f1, f2]);
  const a = await file('بیمار تخفیف سهم پزشک'), b = await file('بیمار تخفیف کلینیک'), c = await file('بیمار دو پزشک');
  await inv({ plan: a, lines: [{ svc, payee: d1.payee, qty: 1, price: 2 * M }], discD: 600000 });
  await inv({ plan: b, lines: [{ svc, payee: d2.payee, qty: 1, price: 2 * M }], discC: 500000 });
  await inv({ plan: c, lines: [{ svc, payee: d1.payee, qty: 1, price: 3 * M }, { svc, payee: d2.payee, qty: 1, price: 1 * M }], discC: 400000 });
  // ---- 1) accountant «سود»
  const fp = await h.must('accountant', 'finProfit', { from: td, to: td }), r1 = fp.docs.find(x => x.name === d1.name) || {}, r2 = fp.docs.find(x => x.name === d2.name) || {};
  ok(r1.rev === 5 * M && r1.disc === 900000 && r1.fees === 2 * f1 - 600000, '1 first doctor: income 5,000,000, discounts 600,000 + 300,000, share less his discount', r1);
  ok(r1.share === 5 * M - 900000 - (2 * f1 - 600000), '1 first doctor: «سهم کلینیک» = درآمد − تخفیف − سهم', [r1.share, 5 * M - 900000 - (2 * f1 - 600000)]);
  ok(r2.rev === 3 * M && r2.disc === 600000 && r2.fees === 2 * f2 && r2.share === 3 * M - 600000 - 2 * f2, '1 second doctor: discounts 500,000 + 100,000 of the clinic, «سهم کلینیک» less them', r2);
  const pa = fp.rows.find(x => x.party === 'p:' + a) || {};
  ok(pa.rev - pa.disc - pa.fees === 2 * M - 600000 - (f1 - 600000), '1 «سود هر بیمار» of the first invoice: the clinic keeps 2,000,000 − 600,000 − the share paid', pa);
  ok(sum(fp.docs, x => x.share) === sum(fp.rows, x => x.rev - x.disc - x.fees), '1 the column «سهم کلینیک» adds up to خدمات − تخفیف − سهم پزشکان of «سود هر بیمار»', [sum(fp.docs, x => x.share), sum(fp.rows, x => x.rev - x.disc - x.fees)]);
  ok(sum(fp.docs, x => x.disc) === 1500000 && sum(fp.rows, x => x.disc) === 1500000, '1 the discounts of the two tables are the same 1,500,000', [sum(fp.docs, x => x.disc), sum(fp.rows, x => x.disc)]);
  // ---- 2) management report «درآمد به تفکیک خدمت»
  const sr = await h.must('manager', 'mgrReport', { kind: 'svcrev', from: td, to: td }), g1 = sr.byDoc.find(x => x.k === d1.name) || {}, g2 = sr.byDoc.find(x => x.k === d2.name) || {};
  ok(g1.amt === 5 * M && g1.fee === 2 * f1 - 600000 && g1.dd === 600000 && g1.cl === 5 * M - 2 * f1, '2 by doctor: the discount from the share is «تخفیف سهم پزشک», «سهم کلینیک» = مبلغ − سهم کامل', g1);
  ok(g2.amt === 3 * M && g2.dd === 0 && g2.cl === 3 * M - 2 * f2, '2 by doctor: a doctor without such a discount is as before', g2);
  ok(sr.rows.length === 1 && sr.rows[0].amt === 8 * M && sr.rows[0].dd === 600000 && sr.rows[0].cl === 8 * M - 2 * f1 - 2 * f2 && sr.rows[0].amt === sr.rows[0].dd + sr.rows[0].fee + sr.rows[0].cl, '2 by service: مبلغ خدمت = تخفیف سهم پزشک + سهم پزشک + سهم کلینیک', sr.rows);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
