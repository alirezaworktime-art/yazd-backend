// plan-healing-charge.ui.test.mjs (UI + server chain): td4 #4 — «هزینه هیلینگ» tick in the plan of an overdenture / «فقط پایه» patient (4 bases, tariff 1,000,000):
// a plan not agreed yet starts ticked (owner, 2026-12-23; before: unticked); unticked and ticked again → +4,000,000 in the surgery part, plan total, down payment and the plan PDF line; the surgery day with 3 healings + 1 cover
// charges 3,000,000 (surgActual, ses.hl 3) → difference −1,000,000, invoice «هیلینگ امانی» × 3, return of 3 → refund, not in debt after; unticked → no healing in the
// plan nor on the surgery day (hl 0, no invoice line) even with healing bases; a confirmed plan saved before td4 (no mark) keeps td3 (estimate outside, deposit charged).
// Consultant form 1280 and 390, with screenshots.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const getData = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const setData = (id, f) => { const d = getData(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const HP = 1000000, BASES = ['UR3', 'UR1', 'UL1', 'UL3'], HT = { UR3: 'heal', UR1: 'chl', UL1: 'heal', UL3: 'cover' };
const ovd = d => { d.pay.unc = ''; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); };
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const lines = id => { const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name, q: Number(l.qty), price: Number(l.price), amt: Number(l.amt) }); return L };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: A.uuid() });
/* a confirmed overdenture plan; mark: '1' / '0' / null (no mark: saved before td4). The stored total is what the consultant's page computes for that plan (planTotal). */
const mk = async (nm, mark, pc) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); setData(id, d => { ovd(d); if (mark) d.s.imp.ip.hlc = mark; });
  const t = await pc.evaluate(async id => { const j = await api('get', { id }); return planTotal(fromDoc(id, j.data)) }, id); h.sql(`update plans set total=${t} where id='${id}'`);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await pay(id, T(id)); await h.must('staff', 'toSurgery', { id }); return id };
/* the surgery day of a plan, the page's own numbers: the session fields and surgActual */
const surgDay = async (ps, id) => { await ps.evaluate(() => pollQueue(true)); await W(1500); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(2500);
  return ps.evaluate(([B, HT]) => { const x = surgeryDay.s.ovd; B.forEach(k => { x.sel[k] = true; surgeryDay.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' } }); x.sel['U:4'] = true; renderImps();
    const f = surgeryHealingSessionFields(), ses = Object.assign({ s: serializePlanSections(surgeryDay.s), imp: JSON.parse(JSON.stringify(surgeryDay.imp)), ucv: 1 }, f), a = surgeryNetAfterCashDiscount(surgeryDay.rec, surgActual(surgeryDay.rec, [ses]));
    return { f, actual: a, planned: planTotal(surgeryDay.rec), sum: document.getElementById('sgHlW').textContent.replace(/\s+/g, ' '), ses } }, [BASES, HT]) };
const save = async (id, nm, d) => { const OLD = A.REC.queueAdd[0].req.id; const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.session = Object.assign({}, q.session, d.ses, { at: new Date(Date.now() + h.off() * 864e5).toISOString(), st: {}, fu: [] }); q.session.s.ext = Object.assign({}, q.session.s.ext || {}, { sel: [] }); q.sendId = A.uuid(); q.finish = true; q.pm = 1; q.planned = d.planned; q.actual = d.actual;
  return h.call('surgery', 'surgSave', q) };
let s;
try {
  const pc = await login('consultant');
  /* 1. the form: a plan not agreed yet starts ticked, as a deposit (overdenture bases); unticking and ticking moves the surgery part, the total, the down payment and the PDF line by 4 × 1,000,000 */
  const fp = await h.add('بیمار طرح هیلینگ'); await h.plan(fp, 'بیمار طرح هیلینگ'); setData(fp, ovd);
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 800 }]]) {
    const pf = tag === 'desk' ? pc : await login('consultant', vp); await pf.evaluate(async id => { openForm(await fetchRecord(id)) }, fp); await W(1500);
    s = await pf.evaluate(() => ({ on: document.querySelector('#cl15Heal [data-cl15h="on"]').checked, mark: planForm.s.imp.ip.hlc, mode: planForm.s.imp.ip.hlm })); ok(s.on && s.mark === '1' && s.mode === 'd', tag + ': the plan starts ticked («1»), a deposit', s);
    await pf.click('#cl15Heal [data-cl15h="on"]'); await W(400);
    s = await pf.evaluate(() => { const e = document.getElementById('cl15Heal'); return { has: !!e, on: e && e.querySelector('[data-cl15h="on"]').checked, mark: planForm.s.imp.ip.hlc, t: planTotal(planForm), S: calcPlanTotals(planForm).surg[getEffectiveBrand(planForm)], c: cashFor(planForm, calcPlanTotals(planForm).surg[getEffectiveBrand(planForm)], calcPlanTotals(planForm).pros), line: implantOnlyHealingLine(planForm) } });
    ok(s.has && !s.on && s.mark === '0' && s.line === '', tag + ': unticked («0»): no healing line', s); const t0 = s;
    await pf.click('#cl15Heal [data-cl15h="on"]'); await W(400);
    s = await pf.evaluate(() => { const e = document.getElementById('cl15Heal'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), q = e.parentElement.getBoundingClientRect(); return { on: e.querySelector('[data-cl15h="on"]').checked, mark: planForm.s.imp.ip.hlc, t: planTotal(planForm), S: calcPlanTotals(planForm).surg[getEffectiveBrand(planForm)], c: cashFor(planForm, calcPlanTotals(planForm).surg[getEffectiveBrand(planForm)], calcPlanTotals(planForm).pros), line: implantOnlyHealingLine(planForm), txt: e.textContent.replace(/\s+/g, ' '), over: r.left < q.left - 1 || r.right > q.right + 1, sw: document.documentElement.scrollWidth, vw: innerWidth } });
    ok(s.on && s.mark === '1' && s.S - t0.S === 4 * HP && s.t - t0.t === 4 * HP, tag + ': ticked → surgery part and plan total + 4,000,000', { before: t0, after: s });
    ok(s.c > t0.c, tag + ': the down payment (cash part) grows with it', { before: t0.c, after: s.c });
    ok(/هزینه هیلینگ: ۴ عدد × ۱٬?۰۰۰٬?۰۰۰ = ۴٬?۰۰۰٬?۰۰۰/.test(s.line) && /جزو هزینه‌ی درمان/.test(s.line), tag + ': the plan PDF line says it is in the treatment cost', s.line);
    ok(!s.over && s.sw <= s.vw + 1 && /۴٬?۰۰۰٬?۰۰۰/.test(s.txt), tag + ': the healing box is laid out inside the form', s);
    if (process.env.OUT) await (await pf.$('#cl15Heal')).screenshot({ path: process.env.OUT + '/td4-plan-healing-' + tag + '.png' });
    await pf.click('#cl15Heal [data-cl15h="on"]'); await W(300); s = await pf.evaluate(() => ({ mark: planForm.s.imp.ip.hlc, t: planTotal(planForm) }));
    ok(s.mark === '0' && s.t === t0.t, tag + ': unticked again → back to the first total', s);
    if (tag !== 'desk') await pf.context().close();
  }
  /* the plan doctor ticks it too */
  { const pd = await login('doctor'); await pd.evaluate(async id => { openForm(await fetchRecord(id)) }, fp); await W(1500);
    s = await pd.evaluate(() => { const c = document.querySelector('#cl15Heal [data-cl15h="on"]'); return { has: !!c, dis: c ? c.disabled : null } }); ok(s.has && s.dis === false, 'doctor: the «هزینه هیلینگ» tick is shown and can be ticked', s); await pd.context().close(); }
  const ps = await login('surgery');
  /* 2. ticked plan: 3 healings closed (2 heal + 1 custom), 1 cover */
  const n1 = 'بیمار هیلینگ زده', P1 = await mk(n1, '1', pc); const tot1 = T(P1); const d1 = await surgDay(ps, P1);
  ok(d1.f.hl === 3 && d1.planned === tot1, 'ticked: the session records 3 healings; planned = the stored total', { f: d1.f, planned: d1.planned, tot1 });
  let r = await save(P1, n1, d1); ok(r.ok, 'ticked: surgery saved (finished)', r);
  const diff1 = sg(P1).diff;
  await h.must('accountant', 'finSync', {}); let H = lines(P1).filter(l => l.n === 'هیلینگ امانی'); ok(H.length === 1 && H[0].q === 3 && H[0].price === HP, 'ticked: invoice «هیلینگ امانی» × 3 at 1,000,000', H);
  let b = await bal(P1); const cr1 = b.credit;
  r = await h.must('staff', 'hlReturn', { id: P1, n: 3, by: 'پذیرش', sendId: A.uuid() }); ok(r.amount === 3 * HP, 'ticked: return of 3 healings → 3,000,000 off the file', r);
  b = await bal(P1); ok(!(b.rest > 0), 'ticked: after the return the patient owes nothing', b);
  /* 3. unticked plan: healing bases chosen, nothing charged */
  const n2 = 'بیمار هیلینگ نزده', P2 = await mk(n2, '0', pc); const tot2 = T(P2); const d2 = await surgDay(ps, P2);
  ok(d2.f.hl === 0 && d2.f.hlk.length === 0 && /زده نشده/.test(d2.sum), 'unticked: the session records no healing; the summary says it is not charged', d2);
  /* the recorded plan has more work than this session (extraction …), the same in every plan here: compare the plans with each other */
  ok(d1.actual - d2.actual === 3 * HP, 'surgery amount: ticked = unticked + 3 closed healings × 1,000,000', { d1: d1.actual, d2: d2.actual });
  r = await save(P2, n2, d2); ok(r.ok, 'unticked: saved', r);
  ok(diff1 === sg(P2).diff - HP, 'ticked: the surgery difference is 1,000,000 lower (4 in the plan, 3 closed)', { diff1, diff2: sg(P2).diff });
  { const b2 = await bal(P2); ok(cr1 === b2.credit + HP, 'ticked: 1,000,000 more credit after the surgery (the healing not closed)', { cr1, cr2: b2.credit }); }
  await h.must('accountant', 'finSync', {}); ok(!lines(P2).some(l => l.n === 'هیلینگ امانی'), 'unticked: no «هیلینگ امانی» invoice line', lines(P2));
  ok(tot2 === tot1 - 4 * HP, 'unticked plan total = ticked plan total − 4,000,000', { tot1, tot2 });
  /* 4. a confirmed plan saved before td4 (no mark): td3 — estimate outside the total, the surgery day charges the 3 closed healings */
  const n3 = 'بیمار طرح قدیمی', P3 = await mk(n3, null, pc); const tot3 = T(P3); const d3 = await surgDay(ps, P3);
  ok(tot3 === tot2 && d3.f.hl === 3 && d3.actual === d2.actual + 3 * HP, 'no mark (before td4): plan total without healing, surgery day + 3,000,000', { tot3, f: d3.f, actual: d3.actual });
  s = await pc.evaluate(async id => { const j = await api('get', { id }); return implantOnlyHealingLine(fromDoc(id, j.data)) }, P3); ok(/امانت هیلینگ \(برآورد\)/.test(s), 'no mark: the PDF keeps the td3 estimate line', s);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
