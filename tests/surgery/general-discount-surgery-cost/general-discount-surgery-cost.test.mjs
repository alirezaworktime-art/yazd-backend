// general-discount-surgery-cost.test.mjs (page + server; audit page/0): a plan with the consultant's «تخفیف کلی» and a prosthesis part. Finishing surgery with exactly the planned
// treatment gives «اختلاف هزینه‌ی جراحی» = 0: the real surgery cost (surgActual) carries the same discount as the plan total (planTotal), so the
// prosthesis share of the discount does not come back as a difference. Plans without a general discount and real differences (fewer / more implants,
// another brand) give the same numbers as before. The page functions run in the built page served by the local harness.
// Run: node scripts/run-test.mjs tests/surgery/general-discount-surgery-cost/general-discount-surgery-cost.test.mjs
import { createRequire } from 'node:module';
import { start, uuid, PW, REC } from '../../harness/audit/A.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const W = ms => new Promise(r => setTimeout(r, ms)), M = 1e6;
/* in the full regression four streams start servers at once: a server that is not up in time (or a taken port) gets one more try */
const h = await start().catch(async () => { await W(3000); return start() });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('dialog', d => d.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="consultant"]'); await p.fill('#lg_pw', PDF_PAGE_WIDTH.consultant); await p.click('#lgGo'); await W(3000);
  /* plan: 2 Korean implants (20m each) + crown 5m on each = 50m. ses: what the sessions hold (teeth + the brand group of each implant) */
  const r = await p.evaluate(() => {
    const mk = (pay, ses, crown = '5,000,000') => { const S = blankSections(); ['UR6', 'LR6'].forEach(k => S.imp.sel[k] = true);
      S.imp.bp = { ir: '10,000,000', ko: '20,000,000', it: '25,000,000', sw: '30,000,000', rt: '21,000,000' }; S.crw.price = crown;
      const rec = { s: S, brand: 'ko', pay, h: {} };
      const L = (ses || [{ UR6: 'ko', LR6: 'ko' }]).map(o => { const X = JSON.parse(JSON.stringify(S)); X.imp.sel = {}; const imp = {}; Object.keys(o).forEach(k => { X.imp.sel[k] = true; imp[k] = { g: o[k] } }); return { s: serializePlanSections(X), imp } });
      const T = calcPlanTotals(rec), a0 = surgActual(rec, L), actual = surgeryNetAfterCashDiscount(rec, a0), planned = planTotal(rec); /* cl15 #9: surgery part only */
      return { gd: T.gd ? { d: T.gd.d, dS: T.gd.dS, dP: T.gd.dP } : null, cash: discOn(rec), planned, actual, diff: actual - planned } };
    const NO = {}, AMT = { gdv: '3000000', gdm: 'a', gdw: 'c', gdwhy: 'x' }, PCT = { gdv: '10', gdm: 'p', gdw: 'c', gdwhy: 'x' }, CASH = { cs: '100', cp: '100' };
    const FEW = [{ UR6: 'ko' }], BR = [{ UR6: 'it', LR6: 'it' }], MORE = [{ UR6: 'ko', LR6: 'ko', UL6: 'ko' }], TWO = [{ UR6: 'ko' }, { LR6: 'ko' }];
    const o = {}; Object.entries({ NO, AMT, PCT }).forEach(([n, pay]) => Object.entries({ same: null, two: TWO, few: FEW, br: BR, more: MORE }).forEach(([k, ses]) => o[n + '_' + k] = mk(pay, ses)));
    o.CASH_same = mk(CASH); o.CASHAMT_same = mk({ ...CASH, ...AMT }); o.CASHPCT_same = mk({ ...CASH, ...PCT });
    o.NOPROS_NO = mk(NO, null, ''); o.NOPROS_AMT = mk(AMT, null, ''); o.NOPROS_PCT = mk(PCT, null, '');
    /* review: 2 Korean implants 40m + GBR 6m on one tooth + crown 5m each = 56m; ses: the implants and GBR teeth each session really holds */
    const mk2 = (pay, ses) => { const S = blankSections(); ['UR6', 'LR6'].forEach(k => S.imp.sel[k] = true); S.gbr.sel.UR6 = true;
      S.imp.bp = { ir: '10,000,000', ko: '20,000,000', it: '25,000,000', sw: '30,000,000', rt: '21,000,000' }; S.crw.price = '5,000,000'; S.gbr.price = '6,000,000';
      const rec = { s: S, brand: 'ko', pay, h: {} };
      const L = ses.map(o => { const X = blankSections(), imp = {}; (o.imp || []).forEach(k => { X.imp.sel[k] = true; imp[k] = { g: 'ko' } }); (o.gbr || []).forEach(k => X.gbr.sel[k] = true); return { s: serializePlanSections(X), imp } });
      const T = calcPlanTotals(rec); return { gd: T.gd ? { d: T.gd.d, dS: T.gd.dS, dP: T.gd.dP } : null, planned: planTotal(rec), actual: surgActual(rec, L) } };
    const P50 = { gdv: '50', gdm: 'p', gdw: 'c', gdwhy: 'x' }, ALL = [{ imp: ['UR6', 'LR6'], gbr: ['UR6'] }], ONE = [{ imp: ['UR6'], gbr: ['UR6'] }];
    o.G_all = mk2(PCT, ALL); o.G_one = mk2(PCT, ONE); o.G_one_no = mk2(NO, ONE); o.G_gbr = mk2(PCT, [{ gbr: ['UR6'] }]); o.G_two = mk2(PCT, [ONE[0], { imp: ['LR6'] }]);
    o.G50_all = mk2(P50, ALL); o.G50_one = mk2(P50, [{ imp: ['UR6'] }]);
    return o });
  console.log('page', JSON.stringify(r));
  // ---- the defect: planned treatment done as planned, with a general discount → no difference
  ok(r.AMT_same.gd && r.AMT_same.gd.dS === 2.4 * M && r.AMT_same.gd.dP === 0.6 * M, 'discount 3,000,000: split 2,400,000 surgery / 600,000 prosthesis', r.AMT_same);
  ok(r.AMT_same.planned === 47 * M && r.AMT_same.actual === 47 * M && r.AMT_same.diff === 0, 'discount 3,000,000: planned 47m, real 47m, difference 0', r.AMT_same);
  ok(r.PCT_same.planned === 45 * M && r.PCT_same.actual === 45 * M && r.PCT_same.diff === 0, 'discount 10%: planned 45m, real 45m, difference 0', r.PCT_same);
  ok(r.AMT_two.diff === 0 && r.PCT_two.diff === 0, 'the same plan done in two sessions: difference 0', [r.AMT_two, r.PCT_two]);
  ok(r.CASHAMT_same.cash && r.CASHAMT_same.diff === 0 && r.CASHPCT_same.cash && r.CASHPCT_same.diff === 0, 'general discount + 100% cash discount: difference 0', [r.CASHAMT_same, r.CASHPCT_same]);
  // ---- neighbours that must not change: no general discount
  ok(!r.NO_same.gd && r.NO_same.planned === 50 * M && r.NO_same.actual === 50 * M && r.NO_same.diff === 0, 'no general discount: planned 50m, real 50m', r.NO_same);
  ok(r.NO_two.actual === 50 * M && r.NO_two.diff === 0, 'no general discount, two sessions: 50m', r.NO_two);
  ok(r.NO_few.actual === 25 * M && r.NO_few.diff === -25 * M, 'no general discount, one implant less: real 25m, difference -25m', r.NO_few);
  ok(r.NO_br.actual === 60 * M && r.NO_br.diff === 10 * M, 'no general discount, the dearer brand: real 60m, difference +10m', r.NO_br);
  ok(r.NO_more.actual === 75 * M && r.NO_more.diff === 25 * M, 'no general discount, one implant more: real 75m, difference +25m', r.NO_more);
  ok(r.CASH_same.cash && r.CASH_same.diff === 0 && r.CASH_same.actual === r.CASH_same.planned && r.CASH_same.planned < 50 * M, '100% cash discount alone: difference 0', r.CASH_same);
  ok(r.NOPROS_NO.planned === 40 * M && r.NOPROS_NO.diff === 0, 'no prosthesis part, no discount: 40m, difference 0', r.NOPROS_NO);
  ok(r.NOPROS_AMT.gd.dP === 0 && r.NOPROS_AMT.planned === 37 * M && r.NOPROS_AMT.actual === 37 * M, 'no prosthesis part, discount 3,000,000: 37m both sides', r.NOPROS_AMT);
  ok(r.NOPROS_PCT.gd.dP === 0 && r.NOPROS_PCT.planned === 36 * M && r.NOPROS_PCT.actual === 36 * M, 'no prosthesis part, discount 10%: 36m both sides', r.NOPROS_PCT);
  // ---- a real difference stays a real difference: with a general discount it is the same amount as without one
  for (const n of ['AMT', 'PCT']) {
    ok(r[n + '_br'].diff === r.NO_br.diff, n + ': the dearer brand → the same difference as without a discount (+10m)', r[n + '_br']);
    ok(r[n + '_more'].diff === r.NO_more.diff, n + ': one implant more → the same difference as without a discount (+25m)', r[n + '_more']) }
  // ---- review: less prosthesis done than planned → only the discount share of the prosthesis really counted comes off (not the whole dP)
  ok(r.AMT_few.actual === 22.3 * M && r.AMT_few.diff === -24.7 * M, 'discount 3,000,000, one implant less: real 22.3m (half of the 600,000 prosthesis share), difference -24.7m', r.AMT_few);
  ok(r.PCT_few.actual === 20.5 * M && r.PCT_few.diff === -24.5 * M, 'discount 10%, one implant less: real 20.5m (the one crown carries 10%, not 20%), difference -24.5m', r.PCT_few);
  ok(r.G_all.gd.dS === 4.6 * M && r.G_all.gd.dP === 1 * M && r.G_all.planned === 50.4 * M && r.G_all.actual === 50.4 * M, 'implants + GBR + crowns, 10%: planned 50.4m, real 50.4m', r.G_all);
  ok(r.G_two.actual === 50.4 * M, 'the same in two sessions: real 50.4m', r.G_two);
  ok(r.G_one_no.actual === 31 * M && r.G_one.actual === 25.9 * M, 'only 1 implant + its crown + GBR done (tariff 31m), 10%: real 25.9m = 31m − 4.6m − 0.5m', [r.G_one_no, r.G_one]);
  ok(r.G_gbr.actual === 1.4 * M, 'only GBR done (no prosthesis counted), 10%: no prosthesis discount comes off (6m − 4.6m)', r.G_gbr);
  ok(r.G50_all.actual === r.G50_all.planned && r.G50_all.planned === 28 * M && r.G50_one.actual === 0, '50%: planned treatment 28m both sides; one implant + crown: 25m − 23m − 2.5m, never below 0', [r.G50_all, r.G50_one]);
  await c.close();
  // ---- server: it records what the page sends; 0 → no pending settlement, a real difference → pending as before
  const flow = async (name, extra) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book');
    await h.appt(id, name, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
    const tot = Number(h.sql(`select total from plans where id='${id}'`)[0].total);
    const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true; q.planned = tot; q.actual = tot + extra;
    const out = await h.call('surgery', 'surgSave', q), o = h.sql(`select settle, queue, surg from plans where id='${id}'`)[0], sg = JSON.parse(o.surg);
    return { out, settle: o.settle, queue: o.queue, planned: sg.planned, actual: sg.actual, diff: sg.diff, tot } };
  const s0 = await flow('بیمار تخفیف کلی', r.AMT_same.diff);
  ok(s0.out.ok && s0.diff === 0 && s0.actual === s0.tot && s0.settle !== 'pending', 'server: planned treatment with a general discount → difference 0, no pending settlement', s0);
  const s1 = await flow('بیمار برند دیگر', r.AMT_br.diff);
  ok(s1.out.ok && s1.diff === 10 * M && s1.settle === 'pending', 'server: a real difference (+10m) is still recorded and waits for settlement', s1);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
