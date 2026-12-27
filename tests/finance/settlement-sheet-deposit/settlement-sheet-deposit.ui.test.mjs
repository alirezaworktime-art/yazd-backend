// settlement-sheet-deposit.ui.test.mjs (UI): owner test-day 2026-12-14 — reception «تعیین تکلیف مالی»: the deposit said plainly (amount + date), cash ↔ cheque moves with the same total are no «مغایرت», the sheet closes after «ثبت»; surgery day: GBR / GBR* totals count at once (td2). Run: WORKER=<bundle> node settlement-sheet-deposit.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const openPC = async (p, id) => { await p.evaluate(() => { const s = document.getElementById('pcSheet'); if (s) s.hidden = true; try { paymentSheet = null } catch (e) { } }); await p.evaluate(id => { const b = document.createElement('button'); b.dataset.p4rest = id; document.body.appendChild(b); b.click(); b.remove() }, id); await W(2200) };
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
  s = await p.evaluate(() => { const st = getChequeEditorState(); st.L = st.L || listSheetCheques(); const R = st.L; if (!R.length) return { none: 1 }; const a = Number(R[0].amount) || 0, c0 = Number(paymentSheet.rcash) || 0;
    R[0].amount = a - 1000000; paymentSheet.rcash = c0 + 1000000; renderChequeAmountsSum(); const t1 = ($('m12Sum') || {}).innerText || '', d1 = calcChequeEditorTotals().d;
    paymentSheet.rcash = c0; renderChequeAmountsSum(); const t2 = ($('m12Sum') || {}).innerText || '', d2 = calcChequeEditorTotals().d; R[0].amount = a; renderChequeAmountsSum(); return { d1, d2, t1, t2 } });
  if (s.none) console.log('skip (11): this plan has no cheques');
  else { ok(s.d1 === 0 && !/⚠/.test(s.t1) && /پارت جراحی\s*تسویه می‌شود/.test(s.t1), '(11) cash + cheques = what was left → no «مغایرت»', s); ok(s.d2 === -1000000 && /⚠/.test(s.t2), '(11) a real difference still warns', s) }
  await p.context().close();
  // ---- (12) the sheet closes after «ثبت» (with cheques too)
  const p2 = await login('staff'); await openPC(p2, n);
  const hasCq = await p2.evaluate(() => listSheetCheques().length);
  await p2.evaluate(() => { const b = document.querySelector('#pcPos [data-pcpos="cash"]'); if (b) b.click(); const c = document.querySelector('[data-pcct="sayad"]'); if (c) c.click() }); await W(300);
  await p2.evaluate(() => { const b = document.querySelector('[data-pcpe]:not([data-pcpe="*"])'); b && b.click(); document.querySelectorAll('#pcList [data-pcno]').forEach((x, i) => { x.value = String(5000000000000100 + i); x.dispatchEvent(new Event('input', { bubbles: true })) }) }); await W(300);
  await p2.evaluate(() => document.getElementById('pcSave').click()); await W(3500);
  s = await p2.evaluate(() => ({ hidden: document.getElementById('pcSheet').hidden, msg: (document.getElementById('pcMsg') || {}).textContent }));
  ok(s.hidden, '(12) the sheet closed after «ثبت»' + (hasCq ? ' (with ' + hasCq + ' cheques)' : ''), s);
  await p2.context().close();
  // ---- «فقط بیعانه»: the deposit somebody else recorded after the sheet was opened (more than a minute ago) is not recorded again; other money still is, once the sheet shows what is there
  const q = await pre('بیمار بیعانه‌ی تکراری'), p3 = await login('staff'); await openPC(p3, q);
  const deps = () => h.sql(`select id, amount from pays where plan='${q}' and st='ok'`), other = async no => { const id = 'x-' + A.uuid(); await h.must('consultant', 'payAdd', { id: q, pid: id, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 3000000, by: 'مشاور', note: 'بیعانه' }, sendId: A.uuid() }); return id }, age = () => { const cols = h.sql('pragma table_info(pays)').map(c => c.name).filter(c => ['at', 'upd', 'created'].includes(c)), t = new Date(Date.now() - 5 * 6e4).toISOString(); h.sql(`update pays set ${cols.map(c => c + "='" + t + "'").join(', ')} where plan='${q}'`) };
  const press = async () => { await p3.evaluate(() => { setDepositOnlyMode(true) /* the consultant's sheet */; const c = document.getElementById('pc_cash'); c.value = '3000000'; c.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#pcPos [data-pcpos="cash"]').click(); document.getElementById('pcSave').click() }); await W(2500); return p3.evaluate(() => ({ msg: document.getElementById('pcMsg').textContent, seen: paymentSheet && paymentSheet.depositSeen, off: document.getElementById('pcSave').disabled, hidden: document.getElementById('pcSheet').hidden, top: (document.querySelector('#rcmTop .rcmdep') || {}).textContent || '' })) };
  await other(); age(); s = await press(); ok(!s.hidden && !s.off && /دو بار شمرده نشود/.test(s.msg) && deps().length === 1, '«فقط بیعانه» of an older sheet: the same deposit is not recorded twice', { s, L: deps() }); ok(s.seen === 3000000 && /۳٬۰۰۰٬۰۰۰/.test(s.top), 'and the sheet now shows the recorded one', s);
  s = await press(); ok(s.hidden && deps().length === 2, 'pressed again after seeing it: other money, recorded', { s, L: deps() }); await p3.context().close();
  // ---- (9) surgery day: two GBR units on one tooth count at once (sum and «زده‌شده» check)
  const g = await pre('بیمار جی بی ار'); const tk = h.tasks(g).find(t => t.kind === 'book'); await h.appt(g, 'بیمار جی بی ار', 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id: g, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id: g });
  const ps = await login('surgery'); await ps.evaluate(() => pollQueue(true)); await W(2000); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), g); await W(3000);
  await ps.evaluate(() => { const c = document.querySelector('[data-sgsec="gbr"]'); if (c && c.getAttribute('aria-pressed') !== 'true') c.click() }); await W(800);
  /* td2 (owner, 2026-12-17): the surgery day GBR is the session's totals (no tooth chart) — the money follows at once; details in surgery/gbr-totals-per-doctor/gbr-totals-per-doctor.ui.test.mjs */
  s = await ps.evaluate(() => { let n = 0; const _r = recalcPlanForm; recalcPlanForm = function () { n++; return _r.apply(this, arguments) }; document.querySelector('[data-gbr-step="n|0|1"]').click(); document.querySelector('[data-gbr-step="n|0|1"]').click(); document.querySelector('[data-gbr-step="s|0|1"]').click(); recalcPlanForm = _r; return { n, q: getSectionQuantity(surgeryDay.s.gbr, PLAN_SECTION_BY_ID.gbr), chart: !!document.querySelector('[data-sec="gbr"] .chart') } });
  ok(s.n >= 1 && s.q === 3 && !s.chart, '(9)(14) GBR 2 + GBR* 1 on the surgery day: recalculated at once, 3 units, no tooth chart', s);
  s = await ps.evaluate(() => { const S = { gbr: { sel: ['UR6'], isel: [] } }, base = { by: 'دکتر علویکیا', sa: { gbr: 'دکتر صادقی' }, s: S };
    return { none: surgeryAssistantWarningHtml(Object.assign({}, base, { st: {} })), marked: surgeryAssistantWarningHtml(Object.assign({}, base, { st: { gbr: { UR6: 'دکتر صادقی' } } })), solo: surgeryAssistantWarningHtml({ by: 'دکتر علویکیا', sa: { imp: 'دکتر صادقی' }, s: { imp: { sel: ['UR6'] } }, st: {} }) } });
  ok(/دکتر صادقی/.test(s.none) && /پزشک انجام‌دهنده/.test(s.none) && !/قلم پزشک/.test(s.none) && !s.marked && !s.solo, '(8) review warns only when an assistant doctor of a split section has no tooth marked (td4: «پزشک انجام‌دهنده» of the card)', s);
  const el = await ps.$('[data-sec="gbr"] #gbrDoctors'); if (el && process.env.OUT) await el.screenshot({ path: process.env.OUT + '/td1-star.png' });
  await ps.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
