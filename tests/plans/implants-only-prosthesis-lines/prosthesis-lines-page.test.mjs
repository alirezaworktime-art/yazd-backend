// prosthesis-lines-page.test.mjs (the page's scripts, no browser): the prosthesis line of a plan row is printed only when the row has a prosthesis amount. A plan of «فقط پایه ایمپلنت» with an
// overdenture showed «پروتز: ۱ فک × ۴۵٬۰۰۰٬۰۰۰» in the form and in the PDF beside a prosthesis part of 0. See implants-only-prosthesis-lines.ui.test.mjs for the real form.
import { loadPage } from '../../harness/page-in-vm.mjs';
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++; };
const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٬/g, ',').replace(/\u200e/g, '').replace(/<[^>]*>/g, '');
try {
  const P = loadPage(await (await fetch(h.url)).text()); ok(P.scripts > 20 && !P.failed.length, 'the page loads', P.failed);
  const open = (sec, sel, io, more) => { const d = JSON.parse(JSON.stringify(A.REC.toConsult[0].req.record.data)); for (const k of ['ext', 'imp', 'crw']) d.s[k].sel = []; d.s[sec].sel = sel; if (more) more(d.s[sec]); d.h.iOnly = io ? 1 : 0; d.status = 'draft'; P.set('__plan', d); P.run("currentRole='consultant';planForm=fromDoc('p1',__plan);planForm.brand='ko';currentPlanNumber=1;showPlanAmounts()"); try { P.run('showSectionCalcLines()'); } catch (e) { }
    const x = JSON.parse(P.run(`(()=>{const T=calcPlanTotals(planForm);return JSON.stringify({S:T.surg.ko,P:T.pros,total:planTotal(planForm),pdf:priceLines(getPlanView(planForm,1),PLAN_SECTION_BY_ID.${sec}).map(x=>x.t)})})()`)); x.pdf = x.pdf.map(en).filter(t => /پروتز|روکش/.test(t)); x.form = en(P.el('pcalc_' + sec).innerHTML); x.card = en(P.el('calc_' + sec).innerHTML); return x; };
  let x = open('ovd', ['1:4'], true); ok(x.S === 60000000 && x.P === 0 && x.total === 60000000, 'implants only, overdenture: 60,000,000, no prosthesis part', x); ok(!x.pdf.length && x.form === '', 'no prosthesis line in the PDF row and in the form', x);
  x = open('ovd', ['1:4'], false); ok(x.P === 45000000 && x.total === 105000000 && x.pdf.length === 1 && x.pdf[0].includes('45,000,000') && x.form.includes('45,000,000'), 'complete plan: the line is there, 45,000,000', x); ok(!x.card.includes('روکش روی پایه‌ها'), 'complete plan: not written again as crowns on the bases', x);
  x = open('aox', ['1:4'], true); ok(x.P === 0 && !x.pdf.length && x.form === '', 'implants only, All on X: no prosthesis line (it read «= ۰»)', x);
  x = open('aox', ['1:4'], false); ok(x.P > 0 && x.pdf.length === 1 && x.form.endsWith('= ' + x.P.toLocaleString('en-US')), 'complete plan, All on X: the line and its amount', x);
  const long = s => { s.isel = ['t:long']; Object.assign(s.ip, { lt: '150,000,000', lq: '100,000,000' }); };
  x = open('aox', ['1:6'], true, long); ok(x.P === 0 && !x.pdf.length && !x.form.includes('پروتز') && x.form.includes('پایه‌ها'), 'implants only, long All on X: the bases only', x);
  x = open('aox', ['1:6'], false, long); ok(x.P === 100000000 && x.form.includes('پروتز 100,000,000'), 'complete plan, long All on X: bases and prosthesis', x);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
