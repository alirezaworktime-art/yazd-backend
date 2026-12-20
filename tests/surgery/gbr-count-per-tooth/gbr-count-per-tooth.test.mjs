// gbr-count-per-tooth.test.mjs: surgery day — GBR can be added: a tapped GBR tooth shows «تعداد GBR استفاده‌شده روی هر دندان» (+/−), with GBR outside the plan, in the plan, and
// beyond the plan; the count survives the sgo1 draft (leave / come back from the bar); the session, the money, the review, the PDF line, the automatic
// day invoice (finSuggest → xlAuto) and the assistants' report all carry every GBR unit at the tariff.
// Run: WORKER=<bundle> node gbr-count-per-tooth.test.mjs
import { h, A, W, chromium } from '../../harness/browser/page-probe.mjs'; import { uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
/* a patient sent to surgery today; gbr = the GBR teeth of the plan (both the doctor's plan and the consultant's confirmed one) */
const mkS = async (name, gbr) => { const a = REC.toConsult[0].req.record.data.s.gbr, c = REC.confirm[0].req.record.data.s.gbr, o = [a.sel, c.sel]; a.sel = gbr; c.sel = gbr;
  const id = await h.add(name); try { await h.plan(id, name); await h.confirm(id, name, 'book') } finally { a.sel = o[0]; c.sel = o[1] }
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const NO = 'بیمار بدون GBR در طرح', IN = 'بیمار با GBR در طرح', PH = 'بیمار گوشی';
const idNo = await mkS(NO, []), idIn = await mkS(IN, ['UR6']); await mkS(PH, []);
const SG = i => JSON.parse(h.sql(`select surg from plans where id='${i}'`)[0].surg || '{}');
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = async (vw = 1300) => { const c = await b.newContext({ viewport: { width: vw, height: vw < 600 ? 800 : 1000 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', hasTouch: vw < 600 }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="surgery"]'); await p.fill('#lg_pw', A.PW.surgery); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const qopen = async (p, name) => { await p.evaluate(() => { const d = document.getElementById('sgDone'); if (d) d.hidden = true; goTile('surg') }); await W(800); await p.evaluate(n => { const x = QITEMS.find(q => q.name === n); return qOpen({ disabled: false, dataset: { qopen: x.id }, classList: { add() { }, remove() { } } }) }, name); await W(1500) };
const tap = async (p, k) => { await p.click(`#surgSecs .t[data-sid="gbr"][data-k="${k}"]`); await W(350) };
/* what the nurse sees in the GBR table: the counter per tooth */
const gn = p => p.evaluate(() => { const w = document.querySelector('#surgSecs [data-sec="gbr"] .pl9gn'); return w ? [...w.querySelectorAll('.pl9g')].map(g => g.querySelector('b').textContent + '=' + g.querySelector('.n').textContent).join(' ') : '' });
const st = p => p.evaluate(() => ({ sel: Object.keys(SURG.s.gbr.sel).filter(k => SURG.s.gbr.sel[k]).sort().join(','), icnt: JSON.stringify(SURG.s.gbr.icnt || {}) }));
const ready = async p => { await p.evaluate(() => { Object.keys(SURG.s.imp.sel).forEach(k => { if (SURG.s.imp.sel[k]) SURG.imp[k] = { b: 'JD', sys: '', g: 'ko', d: '4.3', l: '10', ht: 'cover', hs: '', rs: 'new' } }); renderImps() });
  await p.fill('#sg_by', 'دکتر نمونه'); await p.evaluate(() => { const a = document.querySelector('#sgAsst [data-sgas]'); if (a && a.getAttribute('aria-pressed') !== 'true') a.click() }); await W(200) };
const TAR = 2500000; // GBR tariff of the test settings (header.js: prices.gbr)
try {
  const p = await page();
  // ---- 1) GBR outside the plan: from «خارج از طرح»
  await qopen(p, NO);
  ok(await p.evaluate(() => { const c = document.querySelector('#sgPick2 [data-sgsec="gbr"]'); return !!c }), 'GBR is offered under «خارج از طرح»');
  await p.click('[data-sgsec="gbr"]'); await W(400);
  await tap(p, 'UR6'); let g = await gn(p);
  ok(/بالا راست: ۶=۱/.test(g), 'a tapped GBR tooth shows its counter at once (was missing: nothing to add a second GBR with)', g);
  await p.click('[data-pl9g="UR6|1"]'); await W(300); await p.click('[data-pl9g="UR6|1"]'); await W(300);
  ok((await gn(p)).includes('بالا راست: ۶=۳') && (await st(p)).icnt === '{"gn:UR6":"3"}', '+ twice: three GBR on that tooth', [await gn(p), await st(p)]);
  await p.click('[data-pl9g="UR6|-1"]'); await W(300); ok((await st(p)).icnt === '{"gn:UR6":"2"}', '− once: two', await st(p));
  await tap(p, 'LL6'); g = await gn(p); ok(/بالا راست: ۶=۲/.test(g) && /پایین چپ: ۶=۱/.test(g), 'a second tooth joins the counter row; the first keeps its count', g);
  await tap(p, 'LL6'); g = await gn(p); ok(!/پایین چپ/.test(g) && (await st(p)).sel === 'UR6', 'a tooth taken off leaves the counter row', [g, await st(p)]);
  await p.click('[data-pl9g="UR6|1"]'); await W(200); await tap(p, 'UR6'); await tap(p, 'UR6');
  ok((await st(p)).icnt === '{}' && /بالا راست: ۶=۱/.test(await gn(p)), 'off and on again: the old count is not carried back silently (starts at one)', [await st(p), await gn(p)]);
  await p.click('[data-pl9g="UR6|1"]'); await W(200);
  // ---- sgo1: leave to the cartable, come back from the bar — the count is still there
  await p.click('[data-m57q]'); await W(900); await p.click('.m57t [data-m57o="' + idNo + '"]'); await W(1600);
  ok((await st(p)).icnt === '{"gn:UR6":"2"}' && /بالا راست: ۶=۲/.test(await gn(p)), 'sgo1 draft: leaving and coming back keeps the GBR count and its counter', [await st(p), await gn(p)]);
  // ---- money and review
  await ready(p);
  const mon = await p.evaluate(() => { const ses = s => [{ s: secDoc(s), imp: SURG.imp }], S0 = JSON.parse(JSON.stringify(SURG.s)); S0.gbr.sel = {}; S0.gbr.icnt = {};
    return { line: secDesc(SURG.s, SEC.gbr), q: qty(SURG.s.gbr, SEC.gbr), with: surgActual(SURG.rec, ses(SURG.s)), without: surgActual(SURG.rec, ses(S0)) } });
  ok(mon.q === 2 && mon.with - mon.without === 2 * TAR, 'money: two GBR units × the tariff (' + TAR + ')', mon);
  ok(/۲ عدد/.test(mon.line), 'the GBR line (file / PDF / report text) says two units', mon.line);
  await p.evaluate(() => surgSave(document.createElement('button'))); await W(700);
  const rv = await p.evaluate(() => document.getElementById('sgRev').hidden ? 'hidden ' + document.getElementById('sgMsg').textContent : document.getElementById('sgRev').innerText);
  ok(/جراحی GBR/.test(rv) && /۲ عدد/.test(rv), 'the review before saving shows GBR and its count', rv.slice(0, 400));
  const exp = await p.evaluate(() => { const a0 = surgActual(SURG.rec, SGP.all); return (typeof discOn === 'function' && discOn(SURG.rec)) ? a0 - discAmt(SURG.rec, a0) : a0 });
  await p.click('#srOk'); await W(3500);
  let G = SG(idNo), ss = (G.sessions || [])[0] || {};
  ok(JSON.stringify(ss.s && ss.s.gbr && ss.s.gbr.sel) === '["UR6"]' && ss.s.gbr.icnt['gn:UR6'] === '2', 'stored session: GBR on UR6 with count 2', ss.s && ss.s.gbr);
  ok(G.actual === exp, 'stored amount = the page amount', [G.actual, exp]);
  ok(await p.evaluate(i => !localStorage.getItem(SGDK(i)), idNo), 'saving clears the draft');
  // ---- day invoice + doctor share line + assistants report
  const day = h.today(); let fs = await h.must('accountant', 'finSuggest', { id: idNo, day }), gl = (fs.lines || []).filter(l => l.name === 'GBR 1');
  ok(gl.length === 1 && gl[0].qty === 2, 'automatic day invoice suggestion: «GBR 1» × 2 (was × 1: the extra unit was lost)', fs.lines);
  const inv = h.sql(`select lines from fin_inv where plan='${idNo}' and st='ok' and by='خودکار'`).map(r => JSON.parse(r.lines || '[]')).flat(), gsv = (h.sql(`select id from fin_svc where name='GBR 1'`)[0] || {}).id;
  const il = inv.filter(l => l.svc === gsv);
  ok(il.length === 1 && Number(il[0].qty) === 2 && Number(il[0].price) * Number(il[0].qty) > 0, 'the automatic invoice of the day has the GBR line × 2 with an amount', il);
  const mr = await h.must('manager', 'mgrReport', { kind: 'asst', from: day, to: day }), ar = (mr.rows || []).filter(r => r.sec === 'gbr');
  ok(ar.reduce((s, r) => s + r.n, 0) === 2, 'assistants report: two GBR units', mr.rows);
  // ---- 2) GBR in the plan (UR6) + beyond the plan (LL6, ×2)
  await qopen(p, IN);
  ok(await p.evaluate(() => !!document.querySelector('#sgPick [data-sgsec="gbr"]')), 'GBR in the plan: under «درمان‌های طرح»');
  await p.click('[data-sgsec="gbr"]'); await W(400); g = await gn(p);
  ok(/بالا راست: ۶=۱/.test(g) && (await st(p)).sel === 'UR6', 'the plan tooth is ticked and has its counter', [g, await st(p)]);
  await tap(p, 'LL6'); g = await gn(p); ok(/پایین چپ: ۶=۱/.test(g), 'a tooth beyond the plan gets its counter at once', g);
  await p.click('[data-pl9g="LL6|1"]'); await W(300);
  await ready(p);
  const m2 = await p.evaluate(() => { const S0 = JSON.parse(JSON.stringify(SURG.s)); S0.gbr.sel = {}; S0.gbr.icnt = {}; const ses = s => [{ s: secDoc(s), imp: SURG.imp }]; return { q: qty(SURG.s.gbr, SEC.gbr), d: surgActual(SURG.rec, ses(SURG.s)) - surgActual(SURG.rec, ses(S0)) } });
  ok(m2.q === 3 && m2.d === 3 * TAR, 'in the plan + beyond: three GBR units × the tariff', m2);
  await p.evaluate(() => surgSave(document.createElement('button'))); await W(700);
  const ex2 = await p.evaluate(() => { const a0 = surgActual(SURG.rec, SGP.all); return (typeof discOn === 'function' && discOn(SURG.rec)) ? a0 - discAmt(SURG.rec, a0) : a0 });
  await p.click('#srOk'); await W(3500);
  G = SG(idIn); ss = (G.sessions || [])[0] || {};
  ok(JSON.stringify((ss.s.gbr.sel || []).slice().sort()) === '["LL6","UR6"]' && ss.s.gbr.icnt['gn:LL6'] === '2' && G.actual === ex2, 'stored: UR6 + LL6 ×2; amount = the page amount', [ss.s.gbr, G.actual, ex2]);
  fs = await h.must('accountant', 'finSuggest', { id: idIn, day }); gl = (fs.lines || []).filter(l => l.name === 'GBR 1');
  ok(gl.length === 1 && gl[0].qty === 3, 'day invoice: «GBR 1» × 3', fs.lines);
  // ---- phone width: the counter fits and works by touch
  const q = await page(390); await qopen(q, PH); await q.tap('[data-sgsec="gbr"]'); await W(400); await q.tap('#surgSecs .t[data-sid="gbr"][data-k="LR5"]'); await W(400);
  await q.tap('[data-pl9g="LR5|1"]'); await W(300); g = await gn(q);
  ok(/پایین راست: ۵=۲/.test(g) && (await st(q)).icnt === '{"gn:LR5":"2"}', 'phone (touch): tap a tooth, then + : two GBR', [g, await st(q)]);
  ok(await q.evaluate(() => { const w = document.querySelector('#surgSecs [data-sec="gbr"] .pl9gn'), r = w && w.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth + 1 && r && r.width > 0 && r.right <= innerWidth + 1 && r.left >= -1 }), 'phone: the counter fits the screen; nothing sticks out sideways');
  await q.locator('#surgSecs [data-sec="gbr"]').screenshot({ path: (process.env.SHOT_DIR || '.') + '/gbr1-phone.png' }).catch(() => { });
  ok(p.PE.length === 0 && q.PE.length === 0, 'no page errors', [p.PE, q.PE]);
  await p.screenshot({ path: (process.env.SHOT_DIR || '.') + '/gbr1-desktop.png' }).catch(() => { });
} catch (e) { console.log('FAIL exception', e && e.stack); bad++ }
await b.close(); h.stop();
console.log(bad ? `gbr-count-per-tooth.test.mjs: ${bad} FAILED` : 'gbr-count-per-tooth.test.mjs: ALL OK'); process.exit(bad ? 1 : 0);
