// healing-ticks.ui.test.mjs (UI): td3 #2/#5 — the surgery day shows one tick per base («✓ هیلینگ بسته شد» / «کاور (آنکاوری)»); a tick turns the base's cover
// into a healing and back; for an overdenture patient the «هیلینگ امانی» summary counts the ticked bases × the tariff and the surgery amount (surgActual) takes it;
// the session sends hl / hlk; the consultant's plan shows the overdenture healing estimate by its bases. Desktop 1280 and phone 390, with screenshots.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const BASES = ['UR3', 'UR1', 'UL1', 'UL3'];
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.unc = 500000; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 99000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
let s;
try {
  const g = await pre('بیمار اوردنچر');
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 800 }]]) {
    const ps = await login('surgery', vp); await ps.evaluate(() => pollQ(true)); await W(2000);
    await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), g); await W(3000);
    /* the four overdenture bases picked on the chart, each with a recorded fixture (cover by default) */
    s = await ps.evaluate(B => { const x = SURG.s.ovd; B.forEach(k => { x.sel[k] = true; SURG.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' } }); x.sel['U:4'] = true; renderImps();
      return { ticks: document.querySelectorAll('#sgImps [data-hltick]').length, pressed: document.querySelectorAll('#sgImps [data-hltick][aria-pressed="true"]').length, sum: !document.getElementById('sgHlW').hidden, unc: document.getElementById('sg_unc').checked } }, BASES);
    ok(s.ticks === 4 && s.pressed === 0 && s.sum && s.unc, tag + ': one tick per base, all cover (uncovery on), the healing summary shown', s);
    for (const k of ['UR3', 'UL1', 'UL3']) await ps.click(`#sgImps [data-hltick="${k}"]`);
    await ps.click('#sgImps [data-hltick="UL3"]'); await W(300); /* back to cover */
    s = await ps.evaluate(() => { const f = surgeryHealingSessionFields(); const amt = surgeryHealingDepositAmount(SURG.rec, [{ s: secDoc(SURG.s), hl: f.hl }]);
      return { f, amt, ht: Object.fromEntries(Object.entries(SURG.imp).map(([k, m]) => [k, m.ht])), txt: document.getElementById('sgHlW').textContent.replace(/\s+/g, ' '), unc: document.getElementById('sg_unc').checked } });
    ok(s.f.hl === 2 && JSON.stringify(s.f.hlk.slice().sort()) === JSON.stringify(['UL1', 'UR3']), tag + ': the session sends the 2 ticked bases (hl / hlk)', s);
    ok(s.ht.UR3 === 'heal' && s.ht.UL1 === 'heal' && s.ht.UL3 === 'cover' && s.ht.UR1 === 'cover', tag + ': ticks set the base\'s cover / healing', s.ht);
    ok(s.amt === 2000000 && /۲ از ۴ پایه/.test(s.txt) && /جمع ۲٬?۰۰۰٬?۰۰۰/.test(s.txt), tag + ': the summary and the surgery amount: 2 × 1,000,000', s);
    ok(s.unc, tag + ': cover bases left → the uncovery booking stays on', s);
    s = await ps.evaluate(() => { const L = [...document.querySelectorAll('#sgImps .sgimp')].map(r => { const a = r.getBoundingClientRect(), b = r.querySelector('[data-hltick]').getBoundingClientRect(), e = r.querySelector('[data-impedit]').getBoundingClientRect();
      return { over: b.right > a.right + 1 || b.left < a.left - 1 || e.left < a.left - 1, overlap: !(b.right <= e.left + 1 || b.left >= e.right - 1), h: b.height } }); const w = document.getElementById('sgImpW').getBoundingClientRect(); return { L, sw: document.documentElement.scrollWidth, vw: innerWidth, w: w.width } });
    ok(s.L.every(x => !x.over && !x.overlap && x.h >= 40) && s.sw <= s.vw + 1, tag + ': the ticks sit inside their rows, no overlap, no sideways scroll', s);
    const el = await ps.$('#sgImpW'); await ps.evaluate(() => { const r = document.getElementById('sgImpW').getBoundingClientRect(); scrollBy(0, r.top - 160) }); await W(200); if (process.env.OUT) await el.screenshot({ path: process.env.OUT + '/td3-hl-ticks-' + tag + '.png' });
    const sm = await ps.$('#sgHlW'); if (sm && process.env.OUT) { await ps.evaluate(() => { const r = document.getElementById('sgHlW').getBoundingClientRect(); scrollBy(0, r.top - 200) }); await W(200); await sm.screenshot({ path: process.env.OUT + '/td3-hl-sum-' + tag + '.png' }); }
    await ps.context().close();
  }
  /* a full-treatment patient without overdenture: ticks (for the uncovery) but no healing deposit */
  const f = await (async () => { const id = await h.add('بیمار کامل'); await h.plan(id, 'بیمار کامل'); await h.confirm(id, 'بیمار کامل', 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, 'بیمار کامل', 'surg', h.today(), tk.id);
    await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 99000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id })();
  const ps = await login('surgery'); await ps.evaluate(() => pollQ(true)); await W(2000); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), f); await W(3000);
  s = await ps.evaluate(() => { const K = impKeys().map(o => o.k); K.forEach(k => SURG.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'heal', hs: '', rs: 'new' }); renderImps(); return { K, ticks: document.querySelectorAll('#sgImps [data-hltick]').length, sum: !document.getElementById('sgHlW').hidden, f: surgeryHealingSessionFields() } });
  ok(s.ticks === s.K.length && !s.sum && s.f.hl === undefined, 'full treatment: ticks shown, no healing deposit, no hl in the session', s);
  await ps.context().close();
  /* the consultant's plan: overdenture healing estimate by its 4 bases */
  const pc = await login('consultant'); s = await pc.evaluate(async id => { const j = await api('get', { id }); const r = fromDoc(id, j.data); const hh = cl15Heal(r); return { hh, line: implantOnlyHealingLine(r) } }, g);
  ok(s.hh && s.hh.n === 4 && s.hh.amt === 4000000 && /امانت هیلینگ/.test(s.line), 'plan: overdenture healing estimate 4 × 1,000,000 (outside the treatment cost)', s);
  await pc.context().close();
  /* the consultant's form of an overdenture plan (not «فقط پایه»): the estimate line under the overdenture card, laid out cleanly */
  const fp = await h.add('بیمار اوردنچر طرح'); await h.plan(fp, 'بیمار اوردنچر طرح'); setData(fp, d => { d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); });
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 800 }]]) {
    const pf = await login('consultant', vp); await pf.evaluate(async id => { openForm(await fetchRecord(id)) }, fp); await W(1500);
    s = await pf.evaluate(() => { const e = document.getElementById('cl15Heal'), c = e && e.closest('[data-sec]'); if (!e) return { none: 1 }; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), q = c.getBoundingClientRect();
      return { sec: c.dataset.sec, txt: e.textContent.replace(/\s+/g, ' ').slice(0, 160), n: e.querySelector('[data-cl15h="n"]').placeholder, over: r.left < q.left - 1 || r.right > q.right + 1, sw: document.documentElement.scrollWidth, vw: innerWidth } });
    ok(s.sec === 'ovd' && s.n === '۴' && !s.over && s.sw <= s.vw + 1, tag + ': consultant form — overdenture healing estimate (4 bases) inside the overdenture card', s);
    await W(300); const e = await pf.$('#cl15Heal'); if (e && process.env.OUT) await e.screenshot({ path: process.env.OUT + '/td3-ovd-plan-' + tag + '.png' });
    await pf.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
