// percent-counted-as-typed.test.mjs (the page's scripts, no browser): the two percents of the payment terms that may have a decimal part, «تخفیف کلی» in percent and the cash percent
// of option 3, are counted as they are typed. «۲/۵», «۲٫۵» and «2,5» were read as 25, and «۶۲/۵» fell back to 70 without a word. A percent the count takes for another one
// (above 100: the whole plan off, or option 3's default 70, as for 0) is refused at the final confirmation. The texts beside an amount name the percent it was counted with.
import { loadPage } from '../../harness/page-in-vm.mjs';
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++; };
const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٬/g, ',');
try {
  const P = loadPage(await (await fetch(h.url)).text()); ok(P.scripts > 20 && !P.failed.length, 'the page loads', P.failed);
  /* two Korean implants with their crowns: surgery part 30,000,000, prosthesis part 21,000,000 */
  const open = terms => { const d = JSON.parse(JSON.stringify(A.REC.toConsult[0].req.record.data)); d.s.ext.sel = []; d.status = 'draft'; P.set('__plan', d); P.run("currentRole='consultant';planForm=fromDoc('p1',__plan);planForm.brand='ko';currentPlanNumber=1;" + terms); };
  const view = () => JSON.parse(P.run("(()=>{const T=calcPlanTotals(planForm);return JSON.stringify({S:T.surg.ko,P:T.pros,total:planTotal(planForm),gd:T.gd?T.gd.d:0,cash:isPartialCashOption(planForm)?calcAgreedSurgeryCash(planForm,T.surg.ko):null,terms:buildPaymentTermsText(planForm).surg,first:(listSuggestedPayments(planForm)[0]||[])[3]})})()"));
  const refused = () => P.click('confirmBtn').stopped;

  open(''); ok(view().total === 51000000 && !refused(), 'the plan: 51,000,000, the confirm button goes on', view());
  for (const [t, off] of [['2.5', 1275000], ['۲/۵', 1275000], ['۲٫۵', 1275000], ['2,5', 1275000], ['۷/۵', 3825000], ['25', 12750000], ['100', 51000000]]) { open("planForm.pay.gdm='p'"); P.type('p_gdv', t); const v = view(); ok(v.gd === off && v.total === 51000000 - off && !refused(), `«${t}» as the general discount percent: ${off.toLocaleString('en-US')} off`, v); }
  for (const [t, pct, cash] of [['62.5', 62.5, 18750000], ['۶۲/۵', 62.5, 18750000], ['۶۲٫۵', 62.5, 18750000], ['62,5', 62.5, 18750000], ['7/5', 7.5, 2250000], ['80', 80, 24000000], ['', 70, 21000000]]) { open("planForm.pay.opt='3'"); P.type('p_c3', t); const v = view(), L = [v.terms, v.first].map(en);
    ok(v.cash === cash && v.total === 51000000 && !refused(), `option 3 with «${t}»: ${cash.toLocaleString('en-US')} before the surgery`, v); ok(L.every(x => x.includes(pct + '٪')), `the terms and the proposed payment name ${pct}%`, L); }

  for (const t of ['150', '100.5', '500']) { open("planForm.pay.gdm='p'"); P.type('p_gdv', t); ok(refused(), `general discount of «${t}» percent: the confirmation is refused (it would take the whole plan off)`, view()); }
  for (const t of ['150', '625', '0']) { open("planForm.pay.opt='3'"); P.type('p_c3', t); ok(refused(), `option 3 with «${t}»: the confirmation is refused (it would count 70%)`, view()); }
  open("planForm.pay.gdm='a'"); P.type('p_gdv', '1275000'); ok(view().total === 49725000 && !refused(), 'a discount in toman: 1,275,000 off, not refused', view());
  P.click({ pk1m: 'p' }); ok(P.run('planForm.pay.gdm') === 'p' && refused(), '«تومان» changed to «درصد» with that amount in the box: refused until a percent is typed', view());
  P.type('p_gdv', '2.5'); ok(view().total === 49725000 && !refused(), 'the percent typed: goes on', view());
  open("planForm.pay.opt='1'"); P.run("planForm.pay.c3='150'"); ok(!refused(), 'a percent left in the box of option 3 while option 1 is chosen does not stop it');

  /* the file of an agreed plan: what is owed after the surgery is named with the rest of that percent (100 − 64.1 was written ۳۵.۹۰۰۰۰۰۰۰۰۰۰۰۰۰۶) */
  for (const [t, rest, later] of [['64.1', '35.9', 10770000], ['62.5', '37.5', 11250000], ['80', '20', 6000000]]) { const nm = 'بیمار بقیه‌ی درصد', id = await h.add(nm); await h.plan(id, nm); const q = JSON.parse(JSON.stringify(A.REC.confirm[0].req).split(A.REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(nm)), d = q.record.data; delete q.action;
    await h.must('consultant', 'queueOpen', { id }); d.updatedAt = new Date(Date.now() + 1000).toISOString(); d._v = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).updatedAt; Object.assign(d.pay, { opt: '3', c3: t, exact: 1 }); d.s.ext.sel = []; Object.assign(q, { next: 'book', sendId: A.uuid() }); Object.assign(q.record, { total: 51000000, healUnits: 1, exact: 2, spone: 1 });
    await h.must('consultant', 'confirm', q); const o = (await h.must('consultant', 'get', { id })).owe || {}, L = (o.later || []).map(x => en(JSON.stringify(x))); ok(L.some(x => x.includes('"' + rest + '٪ پارت جراحی') && x.includes(String(later))), `option 3 with ${t}%: ${later.toLocaleString('en-US')} later, named ${rest}%`, o); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
