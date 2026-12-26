// one-special-price-page.test.mjs (the page's scripts, no browser): two «موارد خاص» rows on one tooth. In a plan not agreed yet the first row with a known price counts, in every brand column
// and in the PDF lines; a plan agreed before that rule (stored without the mark imp.ip.spone) is counted as it was agreed. See one-special-row-per-tooth.ui.test.mjs for the real form.
import { loadPage } from '../../harness/page-in-vm.mjs';
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++; };
const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٬/g, ',').replace(/\u200e/g, '');
try {
  const P = loadPage(await (await fetch(h.url)).text()); ok(P.scripts > 20 && !P.failed.length, 'the page loads', P.failed);
  /* one implant UR6 with its crown 10,500,000 and uncovering 500,000; zygoma 35,000,000, Root 21,000,000 */
  const doc = (rows, status, ip) => { const d = JSON.parse(JSON.stringify(A.REC.toConsult[0].req.record.data)); d.s.ext.sel = []; d.s.imp.sel = ['UR6']; d.s.crw.sel = ['UR6']; d.s.imp.sp = rows.map(b => ({ k: 'UR6', b, d: '', l: '' })); delete d.s.imp.ip.spone; Object.assign(d.s.imp.ip, { m43: '1', spz: '35,000,000' }, ip); d.status = status; return d; };
  const count = d => { P.set('__plan', d); P.run("currentRole='consultant';planForm=fromDoc('p1',__plan);planForm.brand='ko';currentPlanNumber=1"); const x = JSON.parse(P.run("(()=>{const T=calcPlanTotals(planForm);return JSON.stringify({s:Object.values(T.surg),ko:T.surg.ko,total:planTotal(planForm),pdf:priceLines(getPlanView(planForm,1),PLAN_SECTION_BY_ID.imp).map(x=>x.t).filter(t=>/^خاص/.test(t)),mark:planForm.s.imp.ip.spone})})()")); x.pdf = x.pdf.map(en); return x; };
  for (const [rows, S, name] of [[['زایگوما'], 35500000, 'zygoma'], [['زایگوما', 'روت'], 35500000, 'zygoma, then Root'], [['روت', 'زایگوما'], 21500000, 'Root, then zygoma'], [['', 'زایگوما'], 35500000, 'a row without a kind, then zygoma']]) { const x = count(doc(rows, 'draft'));
    ok(x.s.length === 5 && x.s.every(v => v === S) && x.total === S + 10500000 && x.mark === '1', `draft, ${name}: ${S.toLocaleString('en-US')} in every brand column`, x); ok(x.pdf.length === 1, 'one special line in the PDF', x.pdf);
    /* the surgery day charges a planned tooth without a recorded fixture as the plan does */
    P.set('__s', { s: { imp: { sel: ['UR6'] }, crw: { sel: ['UR6'] } }, imp: { UR6: {} } }); const a = P.run('surgActual(planForm,[__s])'), p = P.run("surgeryToothImplantPrice(planForm.s.imp,{},'ko',planSpecialImplantType(planForm.s.imp,'UR6'))"); ok(p === S - 500000 && a - x.total === 0, `the surgery day: ${(S - 500000).toLocaleString('en-US')} for that implant too`, { a, p, total: x.total }); }
  let x = count(doc(['زایگوما', 'روت'], 'confirmed')); ok(x.ko === 42000000 && x.total === 52500000 && !x.mark, 'agreed before the rule: still 42,000,000 and 52,500,000, as it was agreed', x);
  x = count(doc(['زایگوما', 'روت'], 'modified', { spone: '1' })); ok(x.ko === 35500000 && x.total === 46000000 && x.mark === '1', 'agreed by the rule: 35,500,000 and 46,000,000', x);
  /* «بازگرداندن» of «طرح‌های دیگر»: the plan that comes back was never the agreed one, so it is counted by the rule at once, not only after save and reopen */
  for (const status of ['confirmed', 'draft']) { const two = doc(['زایگوما', 'روت'], status), d = doc([], status, status === 'confirmed' ? {} : { spone: '1' }), copy = s => JSON.parse(JSON.stringify(s)); d.alt = { mode: 'none', text: '' }; d.alts = { at: '2026-12-20T08:00:00.000Z', pick: 1, mode: 'full', text: '', plans: [{ no: 1, s: copy(d.s) }, { no: 2, s: copy(two.s) }] };
    const first = count(d); P.click('q7Restore'); const back = JSON.parse(P.run("(()=>{const t=(r,s)=>planTotal(Object.assign({},r,{s,sx:[],s2:null})),L=planForm.sx,r=fromDoc('p1',JSON.parse(JSON.stringify(toDoc(planForm)))),q=(r.sx&&r.sx[0])||r.s2;return JSON.stringify({n:L.length,now:t(planForm,L[0]),one:planTotal(Object.assign({},planForm,{sx:[],s2:null})),reopened:t(r,q),alts:!!planForm.alts})})()"));
    ok(back.n === 1 && !back.alts && back.now === 46000000 && back.reopened === 46000000 && back.one === first.total, `a ${status} file, a plan with two rows on one tooth put back from «طرح‌های دیگر»: 46,000,000, the same after save and reopen; plan 1 as it was`, { first, back }); }
  /* what the page stores of it keeps the mark */
  x = JSON.parse(P.run('JSON.stringify(toDoc(planForm).s.imp.ip.spone)')); ok(x === '1', 'the mark is stored with the plan', x); ok(P.run('PLAN_TOTAL_MARK.spone') === 1, 'the total is sent with the mark of the rule');
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
