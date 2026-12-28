// gbr-totals-per-doctor.ui.test.mjs (UI): surgery day GBR without a tooth chart — a row per doctor (menu, GBR and GBR ستاره‌دار counters, remove, «+ پزشک دیگر»), the
// totals are the sum of the rows beside the plan's number, a difference is said; no count without a doctor; the surgeon's row follows the surgeon's name;
// the money is (n + s) × the GBR tariff; draft, review, stored session, patient balance, automatic invoice per doctor and the assistants' report follow;
// the plan's rest starts on the surgeon, also in a second session; an old-shape draft or recorded session opens as rows; a correction saved untouched keeps
// every number; a failure of the form shows an error line, never the tooth chart; layout at 1366 and 390, light and dark.
// Run: WORKER=<bundle> node gbr-totals-per-doctor.ui.test.mjs   (SHOT_DIR=<dir> keeps the screenshots)
import { h, A, W, chromium } from '../../harness/browser/page-probe.mjs'; import { uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const mkS = async (name, gbr) => { const a = REC.toConsult[0].req.record.data.s.gbr, c = REC.confirm[0].req.record.data.s.gbr, o = [a.sel, c.sel]; a.sel = gbr; c.sel = gbr;
  const id = await h.add(name); try { await h.plan(id, name); await h.confirm(id, name, 'book') } finally { a.sel = o[0]; c.sel = o[1] }
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const NO = 'بیمار جی بی ار بیرون طرح', IN = 'بیمار جی بی ار در طرح', OL = 'بیمار پیش‌نویس قدیمی', PH = 'بیمار گوشی جی بی ار', OR = 'بیمار جلسه‌ی قدیمی';
const idNo = await mkS(NO, []), idIn = await mkS(IN, ['UR6', 'UR5']), idOl = await mkS(OL, []), idOr = await mkS(OR, []); await mkS(PH, ['UR6', 'UR5', 'UR4', 'UR3', 'UR2']);
const SG = i => JSON.parse(h.sql(`select surg from plans where id='${i}'`)[0].surg || '{}');
const SHOT = process.env.SHOT_DIR || process.env.OUT || '.';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = async (vw = 1366, role = 'surgery') => { const c = await b.newContext({ viewport: { width: vw, height: vw < 600 ? 844 : 1000 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', hasTouch: vw < 600 }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const qopen = async (p, name) => { await p.evaluate(() => { const d = document.getElementById('sgDone'); if (d) d.hidden = true; openRoleTile('surg') }); await W(800); await p.evaluate(n => { const x = queueItems.find(q => q.name === n); return openQueuePatient({ disabled: false, dataset: { qopen: x.id }, classList: { add() { }, remove() { } } }) }, name); await W(1500) };
const gt = p => p.evaluate(() => JSON.stringify(surgeryDay.s.gbr.gt || null));
const blk = p => p.evaluate(() => { const w = document.querySelector('#surgSecs [data-sec="gbr"] #gbrDoctors'); if (!w) return null; const tx = s => (w.querySelector(s) || {}).textContent || '';
  return { rows: [...w.querySelectorAll('[data-gbr-row]')].map(r => [r.querySelector('select').value, ...[...r.querySelectorAll('.n')].map(x => x.textContent)].join('=')), sum: tx('[data-gbr-sum]'), plan: tx('[data-gbr-plan]'), note: tx('[data-gbr-note]'), ask: tx('.gbrask'), menus: [...w.querySelectorAll('select')].map(s => [...s.options].map(o => o.value).filter(Boolean)), chart: !!document.querySelector('#surgSecs [data-sec="gbr"] .chart') } });
const reopen = async (p, id) => { await p.click('[data-m57q]'); await W(900); await p.click('.m57t [data-m57o="' + id + '"]'); await W(1600) }; /* leaves the sheet (its draft is kept) and comes back */
const step = (p, k, i, d = 1, n = 1) => (async () => { for (let j = 0; j < n; j++) await click(p, `[data-gbr-step="${k}|${i}|${d}"]`) })();
const who = async (p, i, name) => { await p.selectOption(`[data-gbr-doctor="${i}"]`, name); await W(250) };
const shots = async (p, name) => { for (const th of ['light', 'dark']) { await p.evaluate(t => { document.documentElement.dataset.theme = t; const e = document.querySelector('#surgSecs [data-sec="gbr"]'); e.scrollIntoView({ block: 'start' }); scrollBy(0, -150) }, th); await W(400); await p.screenshot({ path: `${SHOT}/gbr-rows-${name}-${th}.png` }).catch(() => { }) } await p.evaluate(() => { delete document.documentElement.dataset.theme }) };
const layout = p => p.evaluate(() => { const w = document.querySelector('#gbrDoctors'), r = w.getBoundingClientRect(), hit = [], rows = [...w.querySelectorAll('[data-gbr-row]')];
  rows.forEach(x => { const c = [...x.children].map(e => e.getBoundingClientRect()); c.forEach((a, i) => c.slice(i + 1).forEach(q => { if (a.left < q.right - 1 && q.left < a.right - 1 && a.top < q.bottom - 1 && q.top < a.bottom - 1) hit.push(1) })) });
  return { fit: document.documentElement.scrollWidth <= innerWidth + 1 && r.right <= innerWidth + 1 && r.left >= -1, inside: rows.every(x => [...x.querySelectorAll('*')].every(e => { const a = e.getBoundingClientRect(), o = x.getBoundingClientRect(); return !a.width || (a.left >= o.left - 1 && a.right <= o.right + 1) })), hit: hit.length,
    small: [...w.querySelectorAll('button,select')].map(x => x.getBoundingClientRect()).filter(x => x.width < 40 || x.height < 40).length, clip: [...w.querySelectorAll('.gbrq small,.gbradd,.gbrsum *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').length } });
const okLay = l => l.fit && l.inside && !l.hit && !l.small && !l.clip;
const click = async (p, sel) => { await p.evaluate(s => document.querySelector(s).click(), sel); await W(250) }; /* a disabled button does nothing */
const ready = p => p.evaluate(() => { Object.keys(surgeryDay.s.imp.sel).forEach(k => { if (surgeryDay.s.imp.sel[k]) surgeryDay.imp[k] = { b: 'JD', sys: '', g: 'ko', d: '4.3', l: '10', ht: 'cover', hs: '', rs: 'new' } }); renderImps();
  PLAN_SECTIONS.forEach(x => { if (!SURGEON_ONLY_SECTIONS.includes(x.id) && isSectionUsed({ s: surgeryDay.s, brand: 'ko', pay: {} }, x)) surgeryDay.sa[x.id] = 'دکتر صادقی' }) });
const TAR = 2500000; // GBR tariff of the test settings
try {
  const p = await page(); const sur = await p.evaluate(() => getDefaultSurgeon());
  // ---- 1) outside the plan: the surgeon's row at zero, no chart
  await qopen(p, NO); await click(p, '[data-sgsec="gbr"]'); const SA = 'دکتر صادقی', AK = 'دکتر اکبرپور';
  let B = await blk(p); ok(B && !B.chart && B.rows.join() === sur + '=۰=۰' && B.menus[0].includes(SA) && /GBR ۰[ ،·]+ستاره‌دار ۰/.test(B.sum) && /طرح: ۰/.test(B.plan) && !B.note, 'GBR card: one row, the surgeon at zero, no tooth chart, nothing in the plan', B);
  await step(p, 'n', 0, 1, 2); B = await blk(p); ok(B.rows[0] === sur + '=۲=۰' && /GBR ۲[ ،·]+ستاره‌دار ۰/.test(B.sum) && /در طرح این بیمار نیست/.test(B.note), 'the surgeon counted twice: the sum follows; GBR outside the plan is said to cost the patient', B);
  await click(p, '[data-gbr-add]'); await step(p, 'n', 1); B = await blk(p);
  ok(B.rows.length === 2 && B.rows[1] === '=۰=۰' && /اول پزشک/.test(B.ask) && /GBR ۲[ ،·]/.test(B.sum) && !B.menus[1].includes(sur), 'a new row without a doctor takes no count and asks for the doctor; the surgeon is not offered twice', B);
  await click(p, '[data-gbr-add]'); B = await blk(p); ok(B.rows.length === 2 && /اول پزشک/.test(B.ask), 'no second empty row', B);
  await who(p, 1, SA); B = await blk(p); ok(!B.ask && !B.menus[0].includes(SA) && B.note.includes('برای ' + SA + ' تعدادی زده نشده'), 'the doctor is picked: no longer offered in the first row; his missing count is said', B);
  await step(p, 'n', 1); await step(p, 's', 0); await step(p, 's', 1);
  const G32 = JSON.stringify({ n: 3, s: 2, by: { [SA]: 1, [sur]: 2 }, sby: { [SA]: 1, [sur]: 1 } });
  B = await blk(p); ok(await gt(p) === G32 && /GBR ۳[ ،·]+ستاره‌دار ۲/.test(B.sum), 'the section keeps the totals and who did how many', [await gt(p), B]);
  await click(p, '[data-gbr-add]'); await who(p, 2, AK); await step(p, 'n', 2, 1, 2); ok(JSON.parse(await gt(p)).by[AK] === 2 && JSON.parse(await gt(p)).n === 5, 'a third doctor adds to the total', await gt(p));
  await click(p, '[data-gbr-remove="2"]'); ok(await gt(p) === G32, 'removing his row takes his count away', await gt(p));
  await step(p, 'n', 0, 1, 50); ok(JSON.parse(await gt(p)).n === 40 && await p.evaluate(() => document.querySelector('[data-gbr-step="n|1|1"]').disabled && !document.querySelector('[data-gbr-step="s|1|1"]').disabled), 'at most 40 of a kind in all rows together', await gt(p)); await step(p, 'n', 0, -1, 37); ok(await gt(p) === G32, 'and down again', await gt(p));
  const setSur = v => p.evaluate(v => { const e = document.getElementById('sg_by'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })) }, v);
  await setSur('دکتر نمونه'); await W(250); B = await blk(p); ok(B.rows[0] === 'دکتر نمونه=۲=۱' && B.rows[1] === SA + '=۱=۱', 'another surgeon: the surgeon\'s row takes the new name', B);
  await setSur(SA); await W(250); B = await blk(p); ok(B.rows.join() === 'دکتر نمونه=۲=۱,' + SA + '=۱=۱', 'a surgeon who already has a row: the rows stay as counted', B);
  await setSur('دکتر نمونه'); await W(250); await setSur(sur); await W(250); ok(await gt(p) === G32, 'back to the first surgeon', await gt(p));
  // a doctor out of the menu list (a guest surgeon) keeps his row and his name there when lowered to zero
  await setSur('دکتر مهمان'); await W(250); await setSur(SA); await W(250); await step(p, 'n', 0, -1, 2); await step(p, 's', 0, -1); B = await blk(p); ok(B.rows.join() === 'دکتر مهمان=۰=۰,' + SA + '=۱=۱', 'an unlisted doctor at zero stays shown in his own row', B);
  await step(p, 'n', 0, 1, 2); await step(p, 's', 0); await setSur('دکتر مهمان'); await W(250); await setSur(sur); await W(250); ok(await gt(p) === G32, 'counted again and back to the first surgeon', await gt(p));
  // the new surgeon already picked in a row without a count: that row goes, the surgeon's units follow
  await click(p, '[data-gbr-add]'); await who(p, 2, AK); await setSur(AK); await W(250); B = await blk(p); ok(B.rows.join() === AK + '=۲=۱,' + SA + '=۱=۱', 'the new surgeon had an empty row: the units follow him in one row', B);
  await setSur(sur); await W(250); ok(await gt(p) === G32, 'and back', await gt(p));
  // the surgeon changed twice, first to a doctor with his own count: the first surgeon's units go to the last one, the doctor keeps his
  await setSur(SA); await W(250); ok(await p.evaluate(() => document.querySelector('[data-gbr-doctor="1"]').selectedOptions[0].textContent.includes('(جراح)') && !document.querySelector('[data-gbr-doctor="0"]').selectedOptions[0].textContent.includes('(جراح)')), 'the menu marks the new surgeon, though no row moved');
  await setSur(AK); await W(250); B = await blk(p); ok(B.rows.join() === AK + '=۲=۱,' + SA + '=۱=۱', 'surgeon changed to a doctor with his own count and then to another: that doctor keeps his count', B);
  await setSur(SA); await W(250); await setSur(sur); await W(250); ok(await gt(p) === G32, 'and back over the same doctor', await gt(p));
  await setSur(SA); await W(250); await reopen(p, idNo); await setSur(AK); await W(250); let D2 = JSON.parse(await gt(p)); ok(D2.by[AK] === 2 && D2.sby[AK] === 1 && D2.by[SA] === 1 && D2.sby[SA] === 1, 'the same with the draft left and reopened between the two changes', D2);
  await setSur(sur); await W(250); ok(await gt(p) === G32, 'and back after the draft', await gt(p));
  await reopen(p, idNo); if (!(await blk(p))) await click(p, '[data-sgsec="gbr"]'); /* the surgeon's row first again */
  // the first row given to the real surgeon in the menu before «جراح» is changed to him: a former surgeon added later as a helper keeps his own count
  await click(p, '[data-gbr-remove="1"]'); await who(p, 0, AK); await setSur(AK); await W(250); await click(p, '[data-gbr-add]'); await who(p, 1, sur); await step(p, 'n', 1); await setSur(SA); await W(250); B = await blk(p);
  ok(B.rows.join() === SA + '=۲=۱,' + sur + '=۱=۰', 'the surgeon corrected again: his row follows, the helper (the default surgeon) keeps his count', B);
  await click(p, '[data-gbr-remove="1"]'); await setSur(sur); await W(250); await click(p, '[data-gbr-add]'); await who(p, 1, SA); await step(p, 'n', 1); await step(p, 's', 1); ok(await gt(p) === G32, 'and back to the first counts', await gt(p));
  await shots(p, '1366'); let L = await layout(p); ok(okLay(L), '1366: rows fit, nothing overlaps or is cut', L);
  for (const w of [1024, 768]) { await p.setViewportSize({ width: w, height: 1000 }); await W(300); L = await layout(p); const sel = await p.evaluate(() => document.querySelector('[data-gbr-doctor="0"]').getBoundingClientRect().width); ok(okLay(L) && sel > 150, w + ': the rows fit beside the side lists, the menu stays readable', [L, sel]) } await p.setViewportSize({ width: 1366, height: 1000 }); await W(300);
  ok(await p.evaluate(() => /✓/.test(document.querySelector('[data-sgsec="gbr"]').textContent)), 'the picker marks GBR as done');
  // ---- draft: leave and come back
  await reopen(p, idNo);
  ok(await gt(p) === G32, 'sgo1 draft: leaving and coming back keeps the totals and the split', await gt(p));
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
  ok(ss.ci === 1 && ss.cio === 1, 'the same new session carries the rule of the clinic\'s own income (uncovery, healing, pontic)', { ci: ss.ci, cio: ss.cio });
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
  // ---- 2) GBR in the plan: the card starts at zero with the plan's number written (owner, 2026-12-28); a second doctor's units add to the surgeon's and are said; the next session names the rest
  await qopen(p, IN); await click(p, '[data-sgsec="gbr"]'); B = await blk(p);
  ok(B.rows.join() === sur + '=۰=۰' && /طرح: ۲/.test(B.plan) && /۲ عدد کمتر از طرح/.test(B.note) && !B.chart, 'GBR in the plan: starts at zero, the plan\'s 2 written and said', B);
  await step(p, 'n', 0, 1, 2); B = await blk(p); ok(B.rows.join() === sur + '=۲=۰' && !B.note, 'the plan\'s 2 counted for the surgeon: no note', B); await p.evaluate(() => ['UR6', 'LR6'].forEach(k => { surgeryDay.s.imp.sel[k] = true }));
  await click(p, '[data-gbr-add]'); await who(p, 1, SA); await step(p, 's', 1); B = await blk(p);
  ok(/۱ عدد بیشتر از طرح/.test(B.note) && /از تعداد ردیف اول کم کنید/.test(B.note), 'the second doctor\'s unit makes it more than the plan: said, with the first row to lower', B.note);
  await ready(p); await p.evaluate(() => surgSave(document.createElement('button'))); await W(700);
  const ask = await p.evaluate(() => ({ q: document.body.innerText.includes('کار بیشتر از طرح'), rev: !document.getElementById('sgRev').hidden, msg: document.getElementById('sgMsg').textContent }));
  ok(!ask.q && ask.rev, 'more GBR than the plan: no question, straight to the review', ask);
  await p.evaluate(() => { const y = document.getElementById('srBack') || [...document.querySelectorAll('#sgRev button')].find(x => x.offsetParent && /برگشت|بازگشت/.test(x.textContent)); if (y) y.click(); else document.getElementById('sgRev').hidden = true }); await W(500);
  await step(p, 'n', 0, -1, 2); B = await blk(p); ok(B.rows.join() === sur + '=۰=۰,' + SA + '=۰=۱' && /۱ عدد کمتر از طرح/.test(B.note), 'fewer than the plan is said too', B);
  await click(p, '[data-gbr-remove="1"]'); await who(p, 0, SA); await step(p, 'n', 0); ok(await gt(p) === JSON.stringify({ n: 1, s: 0, by: { [SA]: 1 }, sby: {} }), 'the first row\'s doctor can be changed: all by the assistant', await gt(p));
  await p.evaluate(() => { document.getElementById('sg_fin').checked = false; surgSave(document.createElement('button')) }); await W(700); await p.click('#srOk'); await W(3500);
  const s1 = (SG(idIn).sessions || [])[0]; ok(s1 && JSON.stringify(s1.s.gbr.gt) === JSON.stringify({ n: 1, s: 0, by: { [SA]: 1 }, sby: {} }), 'saved: 1 GBR, the assistant\'s', s1 && s1.s.gbr);
  await p.evaluate(async id => { const j = await api('get', { id }); openSurg({ id, name: 'x', data: j.data, surg: j.surg }) }, idIn); await W(1500); if (!(await blk(p))) await click(p, '[data-sgsec="gbr"]'); B = await blk(p);
  ok(B.rows.join() === sur + '=۰=۰' && /مانده‌ی طرح: ۱ از ۲/.test(B.plan), 'second session: starts at zero, the 1 left of the plan\'s 2 is written', B);
  const two = SG(idIn), again = JSON.parse(JSON.stringify(s1)); again.s.gbr.gt = { n: 1, s: 0, by: { [sur]: 1 }, sby: {} }; again.n = 2; two.sessions.push(again); /* that second session, recorded */
  h.sql(`update plans set surg='${JSON.stringify(two).replace(/'/g, "''")}' where id='${idIn}'`);
  // ---- 3) an old-shape draft opens as totals (each tooth's doctor kept, its stars the surgeon's)
  await p.evaluate(([id, n]) => { localStorage.setItem(getSurgeryDraftKey(id), JSON.stringify({ d: toJalaliDate(new Date()).slash, n: 0, s: { gbr: { sel: ['UR6', 'UL6'], icnt: { 'gn:UR6': '3', 'gs:UR6': '1' }, isel: [], jc: {} } }, imp: {}, asst: '', sa: {}, sa2: {}, st: { gbr: { UL6: 'دکتر صادقی' } }, os: ['gbr'] })) }, [idOl]);
  await qopen(p, OL); const go = JSON.parse(await gt(p) || 'null');
  ok(!(await blk(p)).chart && (await blk(p)).rows.join() === sur + '=۲=۱,دکتر صادقی=۱=۰' && go && go.n === 3 && go.s === 1 && go.by['دکتر صادقی'] === 1 && go.by[sur] === 2 && go.sby[sur] === 1 && await p.evaluate(() => !Object.keys(surgeryDay.s.gbr.sel).some(k => surgeryDay.s.gbr.sel[k])), 'old draft (UR6: 3 units, 1 starred; UL6 by the assistant) → GBR 3 (surgeon 2, assistant 1), GBR* 1 (surgeon)', go);
  // ---- 4) the manager's correction: a session of the rows and an old-shape one open as rows; saved untouched, every number stays
  const old = JSON.parse(JSON.stringify(SG(idNo))), oses = old.sessions[0]; oses.s.gbr = Object.assign({}, oses.s.gbr, { sel: ['UR6', 'UL6'], cnt: '', icnt: { 'gn:UR6': '3', 'gs:UR6': '1' } }); delete oses.s.gbr.gt; oses.st = Object.assign({}, oses.st, { gbr: { UL6: SA } });
  h.sql(`update plans set surg='${JSON.stringify(old).replace(/'/g, "''")}' where id='${idOr}'`);
  const m = await page(1366, 'manager'), gbrOf = id => JSON.stringify(((SG(id).sessions || [])[0] || {}).s.gbr.gt || null), gl = id => JSON.stringify(h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).map(r => JSON.parse(r.lines || '[]')).flat().filter(l => /GBR/.test(l.name)).map(l => [l.name, l.payee, Number(l.qty), Number(l.amt), Number(l.fee)]).sort());
  for (const [id, rows, want, nm] of [[idNo, sur + '=۲=۱,' + SA + '=۱=۱', G32, 'recorded with rows'], [idOr, sur + '=۲=۱,' + SA + '=۱=۰', JSON.stringify({ n: 3, s: 1, by: { [SA]: 1, [sur]: 2 }, sby: { [sur]: 1 } }), 'recorded per tooth']]) {
    const a0 = SG(id).actual, l0 = gl(id); await m.evaluate(() => openHomePage()); await W(500); await m.evaluate(i => openSessionCorrection(i), id); await W(3000); if (!(await blk(m))) await click(m, '[data-sgsec="gbr"]');
    B = await blk(m); ok(B && !B.chart && B.rows.join() === rows, 'correction, ' + nm + ': opens as rows', B);
    await m.evaluate(() => surgSave(document.createElement('button'))); await W(900); await m.click('#srOk'); await W(4000);
    ok(gbrOf(id) === want && SG(id).actual === a0 && (id === idOr || gl(id) === l0), 'correction, ' + nm + ': saved untouched, the counts, the amount and the GBR invoice lines stay', [gbrOf(id), a0, SG(id).actual, l0, gl(id)]) }
  // the first of two sessions: the session after it counts too
  await m.evaluate(() => openHomePage()); await W(500); m.evaluate(i => openSessionCorrection(i), idIn).catch(() => { }); await m.waitForSelector('#uxAskSh select');
  await m.selectOption('#uxAskSh select', '1'); await m.click('#uxAskOk'); await W(3000); if (!(await blk(m))) await click(m, '[data-sgsec="gbr"]');
  B = await blk(m); ok(B.rows.join() === SA + '=۱=۰' && /مانده‌ی طرح: ۱ از ۲/.test(B.plan) && !B.note, 'correcting the first of two sessions: the later one is counted, no wrong «fewer than the plan»', B);
  await step(m, 'n', 0); B = await blk(m); ok(/۱ عدد بیشتر از مانده‌ی طرح/.test(B.note), 'one more there is over the plan and is said', B);
  ok(m.PE.length === 0, 'no page errors (manager)', m.PE); await m.context().close();
  // ---- 5) the form fails: an error line, never the tooth chart
  const er = await p.evaluate(() => { const f = surgeryGbrTotalsHtml; surgeryGbrTotalsHtml = () => { throw new Error('x') }; rerenderPlanSection('gbr'); const c = document.querySelector('#surgSecs [data-sec="gbr"]'), r = { t: c.innerText, chart: !!c.querySelector('.chart,.t[data-k]') }; surgeryGbrTotalsHtml = f; rerenderPlanSection('gbr'); return r });
  ok(!er.chart && /فرم GBR باز نشد/.test(er.t), 'a failure of the form: an error line, no tooth chart', er);
  ok(p.PE.length === 0, 'no page errors (desktop)', p.PE);
  // ---- 6) phone width
  const q = await page(390); await qopen(q, PH); await q.tap('[data-sgsec="gbr"]'); await W(400); await shots(q, '390-start'); L = await layout(q); ok(okLay(L), 'phone, one row: fits', L);
  await step(q, 'n', 0, 1, 5); await q.tap('[data-gbr-add]'); await W(300); await q.selectOption('[data-gbr-doctor="1"]', 'دکتر صادقی'); await W(300); await q.tap('[data-gbr-step="s|1|1"]'); await W(300); await q.tap('[data-gbr-step="s|1|1"]'); await W(300);
  ok(await gt(q) === JSON.stringify({ n: 5, s: 2, by: { [sur]: 5 }, sby: { 'دکتر صادقی': 2 } }), 'phone (touch): doctor picked, counts tapped', await gt(q));
  L = await layout(q); ok(okLay(L), 'phone, two rows: everything fits, buttons big enough to tap', L); await shots(q, '390');
  await q.tap('[data-gbr-add]'); await W(300); await q.tap('[data-gbr-step="n|2|1"]'); await W(300); L = await layout(q); ok(okLay(L), 'phone, a row waiting for its doctor: fits', L); await shots(q, '390-ask');
  ok(q.PE.length === 0, 'no page errors (phone)', q.PE);
} catch (e) { console.log('FAIL exception', e && e.stack); bad++ }
await b.close(); h.stop();
console.log(bad ? `gbr-totals-per-doctor.ui.test.mjs: ${bad} FAILED` : 'gbr-totals-per-doctor.ui.test.mjs: ALL OK'); process.exit(bad ? 1 : 0);
