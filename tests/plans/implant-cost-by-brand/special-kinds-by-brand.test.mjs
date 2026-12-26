// special-kinds-by-brand.test.mjs (the page's scripts, no browser): «ایمپلنت به تفکیک برند» (patient file and the text for the patient) knew the special teeth of another brand only. A zygoma /
// nasal / pterygoid implant was written with the plan's brand and its tariff («کره‌ای ۲ × ۱۴٬۵۰۰٬۰۰۰» for a plan with one zygoma of 35,000,000), so the line did not add up to
// the plan. The same for a zygoma placed on the surgery day. Now every kind has its line, and the sum is what the implants cost in the plan / the session.
import { loadPage } from '../../harness/page-in-vm.mjs';
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++; };
const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٬/g, ',');
try {
  const P = loadPage(await (await fetch(h.url)).text()); ok(P.scripts > 20 && !P.failed.length, 'the page loads', P.failed);
  /* implants without uncovering, so the surgery part is the implants only; Korean 14,500,000, Root 21,000,000 */
  const open = (teeth, sp) => { const d = JSON.parse(JSON.stringify(A.REC.toConsult[0].req.record.data)); d.s.ext.sel = []; d.s.crw.sel = []; d.s.imp.sel = teeth; d.s.imp.sp = sp.map(([k, b]) => ({ k, b, d: '', l: '' })); Object.assign(d.s.imp.ip, { m43: '1', spz: '35,000,000', spn: '33,000,000', spt: '31,000,000' }); d.pay = { ...d.pay, unc: '0' }; d.status = 'draft';
    P.set('__plan', d); P.run("currentRole='consultant';planForm=fromDoc('p1',__plan);planForm.brand='ko';currentPlanNumber=1"); };
  const plan = () => { const x = JSON.parse(P.run("(()=>{const G=planImplantsByBrand(planForm);return JSON.stringify({t:implantsByBrandText(G),sum:Object.values(G).reduce((a,x)=>a+x.n*x.p,0),row:calcSectionTotals(planForm,PLAN_SECTION_BY_ID.imp).brand.ko,ko:parseNumber(planForm.s.imp.bp.ko)})})()")); x.t = en(x.t); return x; };

  open(['UR6', 'LR6'], []); let x = plan(); const U = (x.row - x.sum) / 2; ok(x.t === 'کره‌ای 2 × 14,500,000' && U >= 0, 'no special tooth: the plan\'s brand only', x);
  open(['UR6', 'LR6'], [['UR6', 'روت']]); x = plan(); ok(x.t.includes('کره‌ای 1 × 14,500,000') && x.t.includes('Root 1 × 21,000,000') && x.sum + 2 * U === x.row, 'a Root tooth: as before', x);
  for (const [b, p] of [['زایگوما', 35000000], ['نازال', 33000000], ['تریگوئید', 31000000]]) { open(['UR6', 'LR6'], [['UR6', b]]); x = plan();
    ok(x.t.includes('کره‌ای 1 × 14,500,000') && x.t.includes(b + ' 1 × ' + p.toLocaleString('en-US')) && x.sum === 14500000 + p, `a «${b}» tooth: its own line, 14,500,000 + ${p.toLocaleString('en-US')}`, x); ok(x.sum + 2 * U === x.row, 'the sum is the cost of the implants in the plan', x); }
  open(['UR6', 'UR5', 'LR6'], [['UR6', 'زایگوما'], ['UR5', 'روت']]); x = plan(); ok(x.sum === 14500000 + 35000000 + 21000000 && x.sum + 3 * U === x.row, 'zygoma, Root and one of the plan\'s brand: 70,500,000', x);
  const L = en(P.run("addBrandSplitLine('الف\\nجمع کل: ۱')")).split('\n'); ok(L.length === 3 && L[1].includes('= 70,500,000') && L[1].includes('زایگوما 1 × 35,000,000'), 'the text for the patient has the same line', L);
  /* a plan agreed when two rows on one tooth were both priced: 41,500,000 for its one implant, which no «count × tariff» line says (it was 35,000,000 + 21,000,000): no line */
  const agreed = (teeth, sp) => { open(teeth, sp); P.run("(()=>{const d=JSON.parse(JSON.stringify(toDoc(planForm)));d.status='confirmed';delete d.s.imp.ip.spone;planForm=fromDoc('p1',d);planForm.brand='ko'})()"); };
  agreed(['UR6'], [['UR6', 'زایگوما'], ['UR6', 'روت']]); x = P.run("[planImplantsByBrand(planForm)===null,calcSectionTotals(planForm,PLAN_SECTION_BY_ID.imp).brand.ko,addBrandSplitLine('الف\\nجمع کل: ۱').split('\\n').length].join('|')");
  ok(x === 'true|' + (41500000 + U) + '|2', 'agreed with both rows of its one tooth priced: no line by brand instead of 56,000,000', x);
  agreed(['UR6', 'LR6', 'LR5'], [['UR6', 'زایگوما'], ['UR6', 'روت']]); x = plan(); ok(x.sum === 14500000 + 35000000 + 21000000 && x.sum + 3 * U === x.row, 'agreed so with two more implants: the line adds up to what the plan charges', x);

  /* the surgery day: the line of a session is what surgActual charges for its implants */
  const session = im => { P.set('__s', { n: 1, s: { imp: { sel: Object.keys(im) } }, imp: im }); return JSON.parse(P.run("(()=>{const o=sessionImplantsByBrand(planForm,__s);return JSON.stringify({t:implantsByBrandText(o.G),sum:Object.values(o.G).reduce((a,x)=>a+x.n*x.p,0),cost:Object.keys(__s.imp).reduce((a,k)=>a+surgeryToothImplantPrice(planForm.s.imp,__s.imp[k],'ko',planSpecialImplantType(planForm.s.imp,k)),0)})})()")); };
  open(['UR6', 'LR6'], [['UR6', 'زایگوما']]);
  let s = session({ UR6: { b: 'زایگوما', d: '4', l: '45' }, LR6: { b: 'DIO', g: 'ko' } }); ok(s.sum === 49500000 && s.sum === s.cost && en(s.t).includes('زایگوما 1 × 35,000,000'), 'a zygoma placed: its own line, 49,500,000 as charged', s);
  s = session({ UR6: {}, LR6: { b: 'DIO', g: 'ko' } }); ok(s.sum === 49500000 && s.sum === s.cost, 'the planned zygoma without a recorded fixture: as charged', s);
  s = session({ UR6: { b: 'Root', g: 'rt' }, LR6: { b: 'DIO', g: 'ko' } }); ok(s.sum === 35500000 && s.sum === s.cost && en(s.t).includes('Root 1 × 21,000,000'), 'a Root placed instead: 35,500,000 as charged', s);
  P.run("delete planForm.s.imp.bp.rt"); s = session({ UR6: { b: 'Root', g: 'rt' } }); ok(s.sum === 21000000 && s.sum === s.cost && en(s.t).includes('Root 1 × 21,000,000'), 'a plan older than the Root tariff: Root at 21,000,000, as charged', s);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
