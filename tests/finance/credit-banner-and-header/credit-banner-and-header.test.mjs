// credit-banner-and-header.test.mjs (page code in node with the server's balances, no browser): the banner «بیمار … بستانکار است» of the payments tab names the
// same amount as «بستانکار» in the file header: money above the cost, cheques in hand above the cost, an open refund, and a patient who gave up with a cheque not
// cashed yet (the cheque goes back to him, it is no credit).
// The code is taken from the page the bundle serves. Run: WORKER=<bundle> node credit-banner-and-header.test.mjs
import vm from 'node:vm';
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
const h = await A.start(), M = 1e6; let bad = 0, sn = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const pay = (id, kind, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind, pos: '', acct: '', part: 's', amount, ...(kind === 'chq' ? { due: h.today(), no: '12345678901234' + (10 + ++sn), bank: 'ملی', ctype: 'sayad' } : {}), by: 'م', note: '' }, sendId: uuid() });
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const digits = s => Number(String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d]/g, '')) || 0;
try {
  const page = (await (await fetch(h.url)).text()).replace(/\r/g, '');
  const cut = (from, to) => { const i = page.indexOf(from), j = page.indexOf(to, i); if (i < 0 || j < 0) throw new Error('not in the page: ' + from); return page.slice(i, j + to.length) };
  const maybe = (from, to) => page.includes(from) ? cut(from, to) : '';
  const summary = cut('function getPaymentSummary(j){', 'rest:total-got-wait}}'), own = maybe('const creditBannerHtml=', '\n'); /* earlier pages: the banner is written inside the tab */
  const banner = own ? 'creditBannerHtml(j,getPaymentSummary(j))' : '(()=>{const N=getPaymentSummary(j);let h="";' + cut('if(N.rest<0)h+=`<div class="banner info">بیمار', '</div>`;') + 'return h})()';
  const ctx = vm.createContext({ currentRole: 'consultant', esc: s => String(s), waitingCreditText: () => '', formatNumber: n => String(Math.round(n)), formatToman: n => Math.round(n) + ' تومان' });
  vm.runInContext([summary, own, maybe('const openRefundInHand =', '\n'), maybe('const patientCreditAmount =', '\n'), cut('function patientBalanceSummaryHtml(j) {', "catch (e) { return '' } }")].join('\n'), ctx);
  const shown = async id => { ctx.j = await h.must('consultant', 'get', { id }); const run = x => String(vm.runInContext(x, ctx)), H = run('patientBalanceSummaryHtml(j)'), B = run(banner);
    return { header: digits((/بستانکار <span class="td2n">([^<]*)</.exec(H) || [])[1] || ''), banner: digits((/بیمار ([^<]*?) بستانکار/.exec(B) || [])[1] || ''), bal: ctx.j.bal } };
  const same = async (id, want, text) => { const s = await shown(id); ok(s.header === want && s.banner === want, text, s) };
  { const id = await file('بنر یک'); await pay(id, 'cash', total(id) + 9 * M); await same(id, 9 * M, 'cash 9,000,000 above the cost: 9,000,000 in both');
    await h.must('consultant', 'fx4Refund', { id, amount: 6 * M, note: 'آزمون', by: 'م' }); await same(id, 9 * M, '6,000,000 of it as an open refund: still 9,000,000 in both'); }
  { const id = await file('بنر دو'); await pay(id, 'cash', total(id) - 26 * M); await pay(id, 'chq', 36 * M); await same(id, 10 * M, 'cheques in hand 10,000,000 above the cost: 10,000,000 in both'); }
  { const id = await file('بنر سه'); await pay(id, 'cash', 5 * M); await pay(id, 'chq', 36 * M); await same(id, 0, 'part of the cost paid: no credit in either'); await h.must('staff', 'bookLost', { id, by: 'م' }); await same(id, 5 * M, 'the patient gave up with a cheque of 36,000,000 not cashed: the received 5,000,000 in both, not 41,000,000'); }
  { const id = await file('بنر چهار'); await pay(id, 'chq', 36 * M); await h.must('staff', 'bookLost', { id, by: 'م' }); await same(id, 0, 'only a cheque not cashed: no credit in either'); }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
