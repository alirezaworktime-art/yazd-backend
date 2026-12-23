// gbr-totals-per-doctor.ui.test.mjs (UI): td2 #1/#12 — surgery day GBR without a tooth chart: the GBR table shows «GBR» and «GBR ستاره‌دار» totals with «چند تا با کدام پزشک»
// (the surgeon keeps what no other doctor was given, the sum line always adds up); the money is (n + s) × the GBR tariff; the count survives the draft;
// the review, the stored session, the recorded amount, the patient balance, the automatic invoice per doctor and the assistants' report follow; a plan GBR
// starts as the total and more than the plan asks once; an old-shape draft (teeth + gn / gs + per-tooth doctor) opens as totals; desktop + phone layout.
// Run: WORKER=<bundle> node gbr-totals-per-doctor.ui.test.mjs   (SHOT_DIR=<dir> keeps the screenshots)
import { h, A, W, chromium } from '../../harness/browser/page-probe.mjs'; import { uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const mkS = async (name, gbr) => { const a = REC.toConsult[0].req.record.data.s.gbr, c = REC.confirm[0].req.record.data.s.gbr, o = [a.sel, c.sel]; a.sel = gbr; c.sel = gbr;
  const id = await h.add(name); try { await h.plan(id, name); await h.confirm(id, name, 'book') } finally { a.sel = o[0]; c.sel = o[1] }
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const NO = 'بیمار جی بی ار بیرون طرح', IN = 'بیمار جی بی ار در طرح', OL = 'بیمار پیش‌نویس قدیمی', PH = 'بیمار گوشی جی بی ار';
const idNo = await mkS(NO, []), idIn = await mkS(IN, ['UR6']), idOl = await mkS(OL, []); await mkS(PH, []);
const SG = i => JSON.parse(h.sql(`select surg from plans where id='${i}'`)[0].surg || '{}');
const SHOT = process.env.SHOT_DIR || process.env.OUT || '.';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = async (vw = 1300) => { const c = await b.newContext({ viewport: { width: vw, height: vw < 600 ? 800 : 1000 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', hasTouch: vw < 600 }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="surgery"]'); await p.fill('#lg_pw', A.PW.surgery); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const qopen = async (p, name) => { await p.evaluate(() => { const d = document.getElementById('sgDone'); if (d) d.hidden = true; openRoleTile('surg') }); await W(800); await p.evaluate(n => { const x = queueItems.find(q => q.name === n); return openQueuePatient({ disabled: false, dataset: { qopen: x.id }, classList: { add() { }, remove() { } } }) }, name); await W(1500) };
const gt = p => p.evaluate(() => JSON.stringify(surgeryDay.s.gbr.gt || null));
const blk = p => p.evaluate(() => { const w = document.querySelector('#surgSecs [data-sec="gbr"] .td2g'); if (!w) return null; const k = s => { const e = w.querySelector(`[data-td2k="${s}"]`); return e ? { tot: e.querySelector('.td2kh .n').textContent, rows: [...e.querySelectorAll('.td2d')].map(r => r.querySelector('span').textContent + '=' + r.querySelector('.n').textContent), sum: (e.querySelector('.td2sum') || {}).textContent || '' } : null };
  return { n: k('n'), s: k('s'), chart: !!document.querySelector('#surgSecs [data-sec="gbr"] .chart'), teeth: document.querySelectorAll('#surgSecs [data-sec="gbr"] .t[data-k]').length } });
const docI = (p, name) => p.evaluate(n => listGbrDoctors(normalizeGbrTotals(getGbrTotalsOrEmpty(surgeryDay.s.gbr), getGbrSurgeon()), getGbrSurgeon()).indexOf(n), name);
const click = async (p, sel) => { await p.evaluate(s => document.querySelector(s).click(), sel); await W(250) }; /* a disabled button does nothing */
const ready = p => p.evaluate(() => { Object.keys(surgeryDay.s.imp.sel).forEach(k => { if (surgeryDay.s.imp.sel[k]) surgeryDay.imp[k] = { b: 'JD', sys: '', g: 'ko', d: '4.3', l: '10', ht: 'cover', hs: '', rs: 'new' } }); renderImps();
  PLAN_SECTIONS.forEach(x => { if (!SURGEON_ONLY_SECTIONS.includes(x.id) && isSectionUsed({ s: surgeryDay.s, brand: 'ko', pay: {} }, x)) surgeryDay.sa[x.id] = 'دکتر صادقی' }) });
const TAR = 2500000; // GBR tariff of the test settings
try {
  const p = await page(); const sur = await p.evaluate(() => getDefaultSurgeon());
  // ---- 1) outside the plan: two totals, no chart
  await qopen(p, NO); await click(p, '[data-sgsec="gbr"]');
  let B = await blk(p); ok(B && !B.chart && !B.teeth && B.n && B.s && B.n.tot === '۰' && B.s.tot === '۰' && !B.n.rows.length, 'GBR table: no tooth chart, «GBR» and «GBR ستاره‌دار» totals at zero', B);
  for (let i = 0; i < 3; i++) await click(p, '[data-td2="n||1"]');
  B = await blk(p); ok(B.n.tot === '۳' && B.n.rows.length >= 2 && B.n.rows[0] === sur + '=۳' && /هر ۳ عدد با/.test(B.n.sum), 'GBR + three times: total 3, all the surgeon\'s until split', B.n);
  const iA = await docI(p, 'دکتر صادقی'); ok(iA > 0, 'the assistant doctors are offered', iA);
  await click(p, `[data-td2="n|${iA}|1"]`); B = await blk(p);
  ok(B.n.rows.includes(sur + '=۲') && B.n.rows.includes('دکتر صادقی=۱') && /۲ \+ ۱ = ۳ ✓/.test(B.n.sum), 'one to the assistant: surgeon 2 + assistant 1 = 3 (shown)', B.n);
  for (let i = 0; i < 4; i++) await click(p, `[data-td2="n|${iA}|1"]`);
  B = await blk(p); ok(B.n.rows.includes('دکتر صادقی=۳') && B.n.rows.includes(sur + '=۰') && /هر ۳ عدد با دکتر صادقی/.test(B.n.sum) && await p.evaluate(i => document.querySelector(`[data-td2="n|${i}|1"]`).disabled, iA), 'a doctor can never get more than the total («+» off at the total)', B.n);
  for (let i = 0; i < 2; i++) await click(p, `[data-td2="n|${iA}|-1"]`);
  await click(p, '[data-td2="s||1"]'); await click(p, '[data-td2="s||1"]'); await click(p, `[data-td2="s|${iA}|1"]`);
  B = await blk(p); ok(B.s.tot === '۲' && B.s.rows.includes('دکتر صادقی=۱') && B.s.rows.includes(sur + '=۱'), 'GBR ستاره‌دار 2: assistant 1, surgeon 1', B.s);
  ok(await gt(p) === JSON.stringify({ n: 3, s: 2, by: { 'دکتر صادقی': 1, [sur]: 2 }, sby: { 'دکتر صادقی': 1, [sur]: 1 } }), 'the section keeps the totals and the split', await gt(p));
  await click(p, '[data-td2="n||-1"]'); await click(p, '[data-td2="n||1"]');
  ok(await gt(p) === JSON.stringify({ n: 3, s: 2, by: { 'دکتر صادقی': 1, [sur]: 2 }, sby: { 'دکتر صادقی': 1, [sur]: 1 } }), 'total down and up: the split stays valid', await gt(p));
  ok(await p.evaluate(() => /✓/.test(document.querySelector('[data-sgsec="gbr"]').textContent)), 'the picker marks GBR as done');
  await p.locator('#surgSecs [data-sec="gbr"]').screenshot({ path: SHOT + '/td2a-gbr-desktop.png' }).catch(() => { });
  // ---- draft: leave and come back
  await p.click('[data-m57q]'); await W(900); await p.click('.m57t [data-m57o="' + idNo + '"]'); await W(1600);
  ok(JSON.parse(await gt(p) || 'null')?.n === 3 && JSON.parse(await gt(p)).s === 2, 'sgo1 draft: leaving and coming back keeps the totals and the split', await gt(p));
  if (!(await p.evaluate(() => !!document.querySelector('#surgSecs [data-sec="gbr"]')))) await click(p, '[data-sgsec="gbr"]');
  // ---- money and review
  await ready(p);
  const mon = await p.evaluate(() => { const ses = s => [{ s: serializePlanSections(s), imp: surgeryDay.imp }], S0 = JSON.parse(JSON.stringify(surgeryDay.s)); delete S0.gbr.gt; S0.gbr.cnt = '';
    return { line: describePlanSection(surgeryDay.s, PLAN_SECTION_BY_ID.gbr), q: getSectionQuantity(surgeryDay.s.gbr, PLAN_SECTION_BY_ID.gbr), with: surgActual(surgeryDay.rec, ses(surgeryDay.s)), without: surgActual(surgeryDay.rec, ses(S0)) } });
  ok(mon.q === 5 && mon.with - mon.without === 5 * TAR, 'money: (3 + 2) × the GBR tariff (' + TAR + ')', mon);
  ok(/GBR: ۳ عدد/.test(mon.line) && /GBR ستاره‌دار: ۲ عدد/.test(mon.line), 'the GBR line (file / PDF / report text) says 3 and 2', mon.line);
  await p.evaluate(() => surgSave(document.createElement('button'))); await W(700);
  const rv = await p.evaluate(() => document.getElementById('sgRev').hidden ? 'hidden ' + document.getElementById('sgMsg').textContent : document.getElementById('sgRev').innerText);
  ok(/جراحی GBR/.test(rv) && /GBR: ۳ عدد/.test(rv) && /دکتر صادقی: ۱ GBR، ۱ GBR ستاره‌دار/.test(rv), 'the review shows the totals and who did how many', rv.slice(0, 600));
  const exp = await p.evaluate(() => surgeryNetAfterCashDiscount(surgeryDay.rec, surgActual(surgeryDay.rec, pendingSessionReview.all)));
  const bal0 = (await h.must('consultant', 'get', { id: idNo })).bal || {};
  await p.click('#srOk'); await W(3500);
  const G = SG(idNo), ss = (G.sessions || [])[0] || {};
  ok(ss.s && ss.s.gbr && ss.s.gbr.cnt === '5' && JSON.stringify(ss.s.gbr.sel) === '[]' && ss.s.gbr.gt && ss.s.gbr.gt.n === 3 && ss.s.gbr.gt.by['دکتر صادقی'] === 1 && ss.s.gbr.gt.by[sur] === 2, 'stored session: GBR 3 / GBR* 2 with the split, cnt 5', ss.s && ss.s.gbr);
  ok(G.actual === exp, 'recorded surgery amount = the page amount', [G.actual, exp]);
  const bal1 = (await h.must('consultant', 'get', { id: idNo })).bal || {};
  ok(bal1.total - bal0.total === G.actual - G.planned, 'patient file: the cost moves by the surgery difference (GBR included)', { bal0, bal1, actual: G.actual, planned: G.planned });
  const day = h.today(), pn = Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
  const inv = h.sql(`select lines from fin_inv where plan='${idNo}' and st='ok' and by='خودکار'`).map(r => JSON.parse(r.lines || '[]')).flat(), svn = Object.fromEntries(h.sql('select id, name from fin_svc').map(r => [r.id, r.name]));
  const iq = (n, who) => inv.filter(l => svn[l.svc] === n && String(pn[l.payee] || '').includes(who)).reduce((a, l) => a + Number(l.qty), 0);
  ok(iq('GBR 1', 'صادقی') === 1 && iq('GBR 1', 'علوی') === 2 && iq('GBR ستاره‌دار', 'صادقی') === 1 && iq('GBR ستاره‌دار', 'علوی') === 1, 'automatic invoice of the day: GBR 1 (2 surgeon, 1 assistant), GBR ستاره‌دار (1 + 1)', inv.map(l => [svn[l.svc], pn[l.payee], l.qty, l.fee]));
  ok(inv.filter(l => /GBR/.test(svn[l.svc])).every(l => Number(l.fee) > 0), 'every GBR line has its doctor share', inv.filter(l => /GBR/.test(svn[l.svc])));
  const mr = await h.must('manager', 'mgrReport', { kind: 'asst', from: day, to: day }), ar = (mr.rows || []).filter(r => r.sec === 'gbr');
  ok(ar.reduce((a, r) => a + r.n, 0) === 5 && ar.some(r => /صادقی/.test(r.by) && r.n === 2), 'assistants report: 5 GBR units, 2 of them the assistant\'s', ar);
  // ---- 2) GBR in the plan: the total starts at the plan's; more asks once
  await qopen(p, IN); await click(p, '[data-sgsec="gbr"]'); B = await blk(p);
  ok(B.n.tot === '۱' && !B.chart, 'GBR in the plan: the total starts at the plan\'s 1', B);
  await click(p, '[data-td2="n||1"]'); await ready(p);
  await p.evaluate(() => surgSave(document.createElement('button'))); await W(700);
  const ask = await p.evaluate(() => ({ q: document.body.innerText.includes('کار بیشتر از طرح'), rev: !document.getElementById('sgRev').hidden, msg: document.getElementById('sgMsg').textContent }));
  ok(!ask.q && ask.rev, 'more GBR than the plan: no question (td4 #7), straight to the review', ask);
  await p.evaluate(() => { const y = document.getElementById('srBack') || [...document.querySelectorAll('#sgRev button')].find(x => x.offsetParent && /برگشت|بازگشت/.test(x.textContent)); if (y) y.click(); else document.getElementById('sgRev').hidden = true }); await W(500);
  // ---- 3) an old-shape draft opens as totals (each tooth's doctor kept, its stars the surgeon's)
  await p.evaluate(([id, n]) => { localStorage.setItem(getSurgeryDraftKey(id), JSON.stringify({ d: toJalaliDate(new Date()).slash, n: 0, s: { gbr: { sel: ['UR6', 'UL6'], icnt: { 'gn:UR6': '3', 'gs:UR6': '1' }, isel: [], jc: {} } }, imp: {}, asst: '', sa: {}, sa2: {}, st: { gbr: { UL6: 'دکتر صادقی' } }, os: ['gbr'] })) }, [idOl]);
  await qopen(p, OL); const go = JSON.parse(await gt(p) || 'null');
  ok(go && go.n === 3 && go.s === 1 && go.by['دکتر صادقی'] === 1 && go.by[sur] === 2 && go.sby[sur] === 1 && await p.evaluate(() => !Object.keys(surgeryDay.s.gbr.sel).some(k => surgeryDay.s.gbr.sel[k])), 'old draft (UR6: 3 units, 1 starred; UL6 by the assistant) → GBR 3 (surgeon 2, assistant 1), GBR* 1 (surgeon)', go);
  ok(p.PE.length === 0, 'no page errors (desktop)', p.PE);
  // ---- 4) phone width
  const q = await page(390); await qopen(q, PH); await q.tap('[data-sgsec="gbr"]'); await W(400); await q.tap('[data-td2="n||1"]'); await W(300); await q.tap('[data-td2="n||1"]'); await W(300);
  const iq2 = await docI(q, 'دکتر صادقی'); await q.tap(`[data-td2="n|${iq2}|1"]`); await W(300); await q.tap('[data-td2="s||1"]'); await W(300);
  const lay = await q.evaluate(() => { const w = document.querySelector('#surgSecs [data-sec="gbr"] .td2g'), r = w.getBoundingClientRect(), ks = [...w.querySelectorAll('.td2k')].map(k => k.getBoundingClientRect());
    const btn = [...w.querySelectorAll('button')].map(x => x.getBoundingClientRect()).filter(x => x.width && (x.width < 36 || x.height < 36)).length;
    const clip = [...w.querySelectorAll('.td2d span, .td2kh b')].filter(e => e.scrollWidth > e.clientWidth + 1 && !e.closest('.td2d>span')).length;
    return { fit: document.documentElement.scrollWidth <= innerWidth + 1 && r.right <= innerWidth + 1 && r.left >= -1, stacked: ks.length === 2 && ks[1].top >= ks[0].bottom - 1, small: btn, clip, gt: JSON.stringify(surgeryDay.s.gbr.gt) } });
  ok(lay.fit && lay.stacked && !lay.small && !lay.clip, 'phone: the two totals stack, everything fits, buttons stay big enough to tap', lay);
  ok(/"n":2/.test(lay.gt) && /"s":1/.test(lay.gt), 'phone (touch): totals and split by tapping', lay.gt);
  await q.evaluate(() => document.querySelector('#surgSecs [data-sec="gbr"] .td2g').scrollIntoView({ block: 'start' })); await q.evaluate(() => scrollBy(0, -150)); await W(400); await q.screenshot({ path: SHOT + '/td2a-gbr-phone.png' }).catch(() => { });
  await q.evaluate(() => document.querySelector('#surgSecs [data-td2k="s"]').scrollIntoView({ block: 'center' })); await W(400); await q.screenshot({ path: SHOT + '/td2a-gbr-phone2.png' }).catch(() => { });
  ok(q.PE.length === 0, 'no page errors (phone)', q.PE);
} catch (e) { console.log('FAIL exception', e && e.stack); bad++ }
await b.close(); h.stop();
console.log(bad ? `gbr-totals-per-doctor.ui.test.mjs: ${bad} FAILED` : 'gbr-totals-per-doctor.ui.test.mjs: ALL OK'); process.exit(bad ? 1 : 0);
