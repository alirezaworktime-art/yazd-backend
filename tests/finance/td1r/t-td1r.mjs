// t-td1r (UI): owner test-day 2026-12-14 — reception «تعیین تکلیف مالی»: the deposit said plainly (amount + date), cash ↔ cheque moves with the same total are no «مغایرت», the sheet closes after «ثبت»; surgery day: GBR units per tooth count at once. Run: WORKER=<bundle> node t-td1r.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const openPC = async (p, id) => { await p.evaluate(() => { const s = document.getElementById('pcSheet'); if (s) s.hidden = true; try { PC = null } catch (e) { } }); await p.evaluate(id => { const b = document.createElement('button'); b.dataset.p4rest = id; document.body.appendChild(b); b.click(); b.remove() }, id); await W(2200) };
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
try {
  // ---- (10) the deposit paid at the consultation
  const d = await pre('بیمار بیعانه'); await h.must('consultant', 'payAdd', { id: d, pid: 'dep-' + d.slice(0, 36) + '-f', pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'مشاور', note: 'بیعانه' }, sendId: A.uuid() });
  const n = await pre('بیمار بدون بیعانه');
  const p = await login('staff'); await openPC(p, d);
  let s = await p.evaluate(() => { const e = document.querySelector('#rcmTop .rcmdep'); return e ? e.innerText : null });
  ok(s && /۵٬۰۰۰٬۰۰۰/.test(s) && /بیعانه/.test(s) && /تاریخ\s*\S*۱۴۰۵/.test(s), '(10) the deposit line: amount, date, «بیعانه»', s);
  await openPC(p, n); s = await p.evaluate(() => !!document.querySelector('#rcmTop .rcmdep')); ok(!s, '(10) no deposit line without a deposit');
  // ---- (11) cheques moved into cash (same total): no «مغایرت»; a real difference still warns
  await openPC(p, n);
  s = await p.evaluate(() => { const st = m12St(); st.L = st.L || pcRows(); const R = st.L; if (!R.length) return { none: 1 }; const a = Number(R[0].amount) || 0, c0 = Number(PC.rcash) || 0;
    R[0].amount = a - 1000000; PC.rcash = c0 + 1000000; m12SumUI(); const t1 = ($('m12Sum') || {}).innerText || '', d1 = m12Sum().d;
    PC.rcash = c0; m12SumUI(); const t2 = ($('m12Sum') || {}).innerText || '', d2 = m12Sum().d; R[0].amount = a; m12SumUI(); return { d1, d2, t1, t2 } });
  if (s.none) console.log('skip (11): this plan has no cheques');
  else { ok(s.d1 === 0 && !/⚠/.test(s.t1) && /با مانده یکی است/.test(s.t1), '(11) cash + cheques = what was left → no «مغایرت»', s); ok(s.d2 === -1000000 && /⚠/.test(s.t2), '(11) a real difference still warns', s) }
  await p.context().close();
  // ---- (12) the sheet closes after «ثبت» (with cheques too)
  const p2 = await login('staff'); await openPC(p2, n);
  const hasCq = await p2.evaluate(() => pcRows().length);
  await p2.evaluate(() => { const b = document.querySelector('#pcPos [data-pcpos="cash"]'); if (b) b.click(); const c = document.querySelector('[data-pcct="sayad"]'); if (c) c.click() }); await W(300);
  await p2.evaluate(() => { const b = document.querySelector('[data-pcpe]:not([data-pcpe="*"])'); b && b.click(); document.querySelectorAll('#pcList [data-pcno]').forEach((x, i) => { x.value = String(5000000000000100 + i); x.dispatchEvent(new Event('input', { bubbles: true })) }) }); await W(300);
  await p2.evaluate(() => document.getElementById('pcSave').click()); await W(3500);
  s = await p2.evaluate(() => ({ hidden: document.getElementById('pcSheet').hidden, msg: (document.getElementById('pcMsg') || {}).textContent }));
  ok(s.hidden, '(12) the sheet closed after «ثبت»' + (hasCq ? ' (with ' + hasCq + ' cheques)' : ''), s);
  await p2.context().close();
  // ---- (9) surgery day: two GBR units on one tooth count at once (sum and «زده‌شده» check)
  const g = await pre('بیمار جی بی ار'); const tk = h.tasks(g).find(t => t.kind === 'book'); await h.appt(g, 'بیمار جی بی ار', 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id: g, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id: g });
  const ps = await login('surgery'); await ps.evaluate(() => pollQ(true)); await W(2000); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), g); await W(3000);
  await ps.evaluate(() => { const c = document.querySelector('[data-sgsec="gbr"]'); if (c && c.getAttribute('aria-pressed') !== 'true') c.click() }); await W(800);
  await ps.evaluate(() => document.querySelector('[data-sec="gbr"] [data-k="UR6"]').click()); await W(600);
  s = await ps.evaluate(() => { let n = 0; const _r = recalc; recalc = function () { n++; return _r.apply(this, arguments) }; document.querySelector('[data-pl9g="UR6|1"]').click(); recalc = _r; SURG.need = SURG.need || {}; SURG.need.gbr = { B: 2 }; return { n, q: qty(SURG.s.gbr, SEC.gbr), got: td1Got('gbr', SURG.s.gbr), one: td1Got('gbr', SURG.s.gbr, 'L') } });
  ok(s.n >= 1 && s.q === 2 && s.got === 2 && s.one === 0, '(9) «+» on a tooth: the session total is recalculated at once and the tooth counts as 2 GBR', s);
  s = await ps.evaluate(() => { const c = () => num(SURG.s.gbr.icnt['gs:UR6'] || 0); const plus = () => document.querySelector('[data-td1gs="UR6|1"]'); const r = { has: !!plus() }; plus().click(); plus().click(); r.two = c(); r.dis = plus().disabled; plus().click(); r.cap = c();
    document.querySelector('[data-pl9g="UR6|-1"]').click(); r.after = c(); return r });
  ok(s.has && s.two === 2 && s.dis && s.cap === 2 && s.after === 1, '(14) the star counter: at most the tooth\'s GBR units, lowered with them', s);
  s = await ps.evaluate(() => { const S = { gbr: { sel: ['UR6'], isel: [] } }, base = { by: 'دکتر علویکیا', sa: { gbr: 'دکتر صادقی' }, s: S };
    return { none: td1AsstWarnHTML(Object.assign({}, base, { st: {} })), marked: td1AsstWarnHTML(Object.assign({}, base, { st: { gbr: { UR6: 'دکتر صادقی' } } })), solo: td1AsstWarnHTML({ by: 'دکتر علویکیا', sa: { imp: 'دکتر صادقی' }, s: { imp: { sel: ['UR6'] } }, st: {} }) } });
  ok(/دکتر صادقی/.test(s.none) && /قلم پزشک/.test(s.none) && !s.marked && !s.solo, '(8) review warns only when an assistant doctor of a split section has no pen mark', s);
  const el = await ps.$('[data-sec="gbr"] .pl9gn'); if (el && process.env.OUT) await el.screenshot({ path: process.env.OUT + '/td1-star.png' });
  await ps.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
