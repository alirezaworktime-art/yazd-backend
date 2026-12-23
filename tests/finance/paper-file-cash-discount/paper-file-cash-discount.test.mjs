// paper-file-cash-discount.test.mjs (server + page), work item fa1 M-paper-cash — cross-review: m50PayMode («نقدی کامل با ۵٪ تخفیف») is refused after the surgery day (fa1 J);
// a paper file (fa1 G) with a new confirmed plan (data.fx4c) has the paper course's sessions (s.arc) in its surgery record, but its new plan had no
// surgery: the whole-plan cash discount must stay possible there (as on origin/main). Only sessions done on the site count for such a file; a file
// without fx4c keeps every session. The page (mountPaymentModeChips, openSurgeryPartSettlementSheet) uses the same rule: after the surgery day the cash chip is not offered.
// Run: WORKER=<bundle> node paper-file-cash-discount.test.mjs   (node scripts/run-test.mjs tests/finance/paper-file-cash-discount/paper-file-cash-discount.test.mjs)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const M = 1e6;
const D0 = h.today(), dd = n => new Date(Date.parse(D0) + n * 864e5).toISOString().slice(0, 10), AK = 'د. اکبر پور';
const row = id => { const x = h.sql(`select total, surg, data from plans where id='${id}'`)[0]; return { total: Number(x.total), surg: x.surg ? JSON.parse(x.surg) : null, d: JSON.parse(x.data) } };
const ev = (id, kind) => h.sql(`select title, detail from events where plan='${id}' and kind='${kind}' order by at`);
/* cl15 #9: 5% of the surgery part s only */ const cashOf = (v, s) => v - (s * 0.05 >= 1e6 ? Math.round(s * 0.05 / 1e6) * 1e6 : Math.round(s * 0.05));
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'مشاور', note: '' }, sendId: uuid() });
const paper = async (name, open) => (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc: AK, pfile: '', disc: {}, settled: false, rem: '', open: !!open,
  lines: [{ id: 'l' + uuid().slice(0, 10), k: 'imp', day: dd(-200), doc: AK, teeth: ['UR5'], n: 1, price: 10 * M, imp: { UR5: { b: 'Root', d: '4', l: '10' } } }], pays: [{ id: 'p' + uuid().slice(0, 12), amount: 4 * M, day: dd(-195), meth: 'cash', note: '' }] } })).id;
const SHOT = process.env.SHOTS || join(tmpdir(), 'fa1m-shots'); try { mkdirSync(SHOT, { recursive: true }) } catch (e) {}
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
try {
  // =========================================================== 1) server
  // a) paper file + new confirmed plan: the paper course's session does not block «نقدی کامل»
  const nA = 'کاغذی طرح تازه', A1 = await paper(nA); await h.travel(1); await h.confirm(A1, nA, 'book'); await pay(A1, 5 * M);
  { const r0 = row(A1); ok(r0.d.fx4c && r0.surg && r0.surg.sessions.length === 1 && r0.surg.sessions.every(s => s.arc), 'paper file with a new plan: fx4c, one paper session (arc)', { fx4c: r0.d.fx4c, n: r0.surg && r0.surg.sessions.length });
    const t0 = r0.total, want = cashOf(t0, 30 * M);
    let r = await h.call('staff', 'm50PayMode', { id: A1, mode: 'cash', total: want + M, parts: { S: 30 * M, P: 21 * M } }); ok(r.ok === false && row(A1).total === t0, 'a wrong cash amount is still refused, nothing stored', r);
    r = await h.call('staff', 'm50PayMode', { id: A1, mode: 'cash', total: want, parts: { S: 30 * M, P: 21 * M } }); const r1 = row(A1);
    ok(r.ok === true && r1.total === want && r1.d.pay.m50o && r1.d.pay.m50o.t === t0, 'cash on the new plan of a paper file is accepted: total less the discount, the consultant\'s amount kept', { r, total: r1.total, want });
    ok(JSON.stringify(r1.surg) === JSON.stringify(r0.surg), 'the surgery record is not touched');
    r = await h.call('staff', 'm50PayMode', { id: A1, mode: 'plan', total: t0, parts: { S: 30 * M, P: 21 * M } }); const r2 = row(A1);
    ok(r.ok === true && r2.total === t0 && !r2.d.pay.m50o, 'back to the consultant\'s terms gives back exactly the amount', { r, total: r2.total, t0 });
    const e = ev(A1, 'm50PayMode'); ok(e.length === 2 && e[0].detail === 'جمع طرح از ' + t0 + ' به ' + want && e[1].detail === 'جمع طرح از ' + want + ' به ' + t0, 'history: both changes with before and after', e); }
  // b) same file with a session done on the site after the new plan: refused (the new plan had its surgery)
  const nB = 'کاغذی با جراحی سایت', B1 = await paper(nB); await h.travel(1); await h.confirm(B1, nB, 'book');
  { const r0 = row(B1), sg = JSON.parse(JSON.stringify(r0.surg)); sg.sessions.push(Object.assign({}, sg.sessions[0], { arc: undefined, n: 2, at: new Date().toISOString(), note: '' })); delete sg.sessions[1].arc;
    try { h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}', surgN=2 where id='${B1}'`) } catch (e) { if (!/no.*(row|result|column)|not return/i.test(String(e))) throw e }
    const r = await h.call('staff', 'm50PayMode', { id: B1, mode: 'cash', total: cashOf(r0.total, 30 * M), parts: { S: 30 * M, P: 21 * M } });
    ok(r.ok === false && /بعد از روز جراحی/.test(r.error || '') && row(B1).total === r0.total && !row(B1).d.pay.m50o, 'a site session after the new plan: whole-plan cash refused', r); }
  // c) paper file without a new plan (no fx4c): its sessions still count
  const nC = 'کاغذی بدون طرح', C1 = await paper(nC);
  { const r0 = row(C1); const r = await h.call('staff', 'm50PayMode', { id: C1, mode: 'cash', total: cashOf(r0.total, r0.total), parts: { S: r0.total, P: 0 } });
    ok(!r0.d.fx4c && r.ok === false && row(C1).total === r0.total && !(row(C1).d.pay || {}).m50o, 'paper file without a new plan: refused, nothing stored', { r, fx4c: r0.d.fx4c }); }
  // d) a normal file after its surgery day: refused (fa1 J unchanged)
  const nD = 'جراحی عادی', D1 = await h.add(nD); await h.plan(D1, nD); await h.confirm(D1, nD, 'book');
  { const tk = h.tasks(D1).find(t => t.kind === 'book'); await h.appt(D1, nD, 'surg', h.today(), tk.id); await pay(D1, 30 * M); await h.must('staff', 'toSurgery', { id: D1 }); await h.surg(D1, nD);
    const t0 = row(D1).total, r = await h.call('staff', 'm50PayMode', { id: D1, mode: 'cash', total: cashOf(t0, 30 * M), parts: { S: 30 * M, P: 21 * M } });
    ok(r.ok === false && /بعد از روز جراحی/.test(r.error || '') && row(D1).total === t0, 'normal file after the surgery day: refused', r); }

  // =========================================================== 2) page (reception)
  const sPage = await login('staff');
  const open = async (id, failM52) => { await sPage.evaluate(async ({ id, failM52 }) => { if (!window.__fa1mApi) { window.__fa1mApi = api; } api = failM52 ? function (a) { if (a === 'm52SurgDisc') return Promise.reject(new Error('x')); return window.__fa1mApi.apply(this, arguments) } : window.__fa1mApi;
    try { delete fetchedPlansById[id] } catch (e) { } const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, { id, failM52 }); await W(2500);
    return sPage.evaluate(() => { const c = document.querySelector('#m50Pm [data-m50pm="cash"]'), m52 = document.querySelector('#m50Pm [data-m52pm="on"]'), n = document.getElementById('m50PmN'), s = document.getElementById('pcSheet');
      return { vis: !!(s && !s.hidden), cash: c ? (c.disabled ? 'off' : 'on') : 'none', m52: m52 ? (m52.disabled ? 'off' : 'on') : 'none', note: n ? n.textContent : '' } }) };
  const close = () => sPage.evaluate(() => { const s = document.getElementById('pcSheet'); if (s) s.hidden = true; api = window.__fa1mApi || api });
  { const o = await open(A1); ok(o.vis && o.cash === 'on' && o.m52 === 'none' && /اگر بیمار همه را نقد بدهد/.test(o.note), 'paper file with a new plan: the cash chip is offered (not the after-surgery sheet)', o); await close(); }
  { const o = await open(D1); ok(o.vis && o.cash === 'none' && o.m52 !== 'none', 'after the surgery day: the surgery-part chips, no whole-plan cash chip', o); await close(); }
  { const o = await open(D1, true); ok(o.vis && o.cash === 'off' && /بعد از روز جراحی/.test(o.note), 'after the surgery day, m52 info not loaded: the cash chip is disabled with the reason', o); await close(); }
  { const o = await open(B1, true); ok(o.vis && o.cash === 'off', 'paper file with a site session after the new plan: cash chip disabled', o); await close(); }
  // the sheet on desktop / phone, light / dark: no overflow
  for (const id of [A1, D1]) for (const [w, ht] of [[1400, 900], [375, 812]]) for (const th of ['light', 'dark']) {
    await sPage.setViewportSize({ width: w, height: ht }); await sPage.evaluate(t => { document.documentElement.dataset.theme = t }, th); await open(id, id === D1);
    const o = await sPage.evaluate(() => { const s = document.getElementById('pcSheet'), b = document.getElementById('m50Pm'); if (b) b.scrollIntoView({ block: 'center' }); const R = b ? b.getBoundingClientRect() : null;
      return { vis: !!(s && !s.hidden && b), ov: document.documentElement.scrollWidth - window.innerWidth, box: R ? [Math.round(R.left), Math.round(R.right)] : null, inner: b ? [...b.querySelectorAll('*')].filter(e => e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0).length : -1 } });
    await sPage.screenshot({ path: join(SHOT, `pm-${id === A1 ? 'paper' : 'surg'}-${w}-${th}.png`) }); await close();
    ok(o.vis && o.ov <= 0 && o.inner === 0 && o.box[0] >= 0 && o.box[1] <= w, `payment chips ${id === A1 ? 'paper' : 'after surgery'} ${w}px ${th}: no overflow`, o); }
  await sPage.setViewportSize({ width: 1400, height: 900 }); await sPage.evaluate(() => { delete document.documentElement.dataset.theme });
  ok(!PE.length, 'no page errors', PE);
  console.log('screenshots: ' + SHOT);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
