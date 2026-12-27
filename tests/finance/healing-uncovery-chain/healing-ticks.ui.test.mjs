// healing-ticks.ui.test.mjs (UI): td4 #6/#9/#11 (replaces td3's per-base tick) — the base sheet offers one choice «کاور» / «هیلینگ» / «کاستومایز هیلینگ» / «بدون کاور و بدون هیلینگ»
// (no «اباتمنت»; default کاور); the session list, the review, the implant card / report PDF rows and the file timeline show exactly that choice; the healing of the session
// counts every fixture (the surgery day's own box), whatever closes the base; the surgery amount (surgActual) takes uncovery only for cover bases of a session with ucv (an older session: every base);
// the session sends ucv / hl / hlk. Desktop 1280 and phone 390, with screenshots of the sheet and the list.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const BASES = ['UR3', 'UR1', 'UL1', 'UL3'], PICK = { UR3: 'heal', UR1: 'chl', UL1: 'none', UL3: 'cover' }, LBL = { cover: 'کاور', heal: 'هیلینگ', chl: 'کاستومایز هیلینگ', none: 'بدون کاور و هیلینگ' };
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.unc = 500000; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 99000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
let s;
try {
  const g = await pre('بیمار اوردنچر');
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 800 }]]) {
    const ps = await login('surgery', vp); await ps.evaluate(() => pollQueue(true)); await W(2000);
    await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), g); await W(3000);
    /* the four overdenture bases picked on the chart, each with a recorded fixture (no cover choice yet) */
    s = await ps.evaluate(B => { const x = surgeryDay.s.ovd; B.forEach(k => { x.sel[k] = true; surgeryDay.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', hs: '', rs: 'new' } }); x.sel['U:4'] = true; renderImps();
      return { ticks: document.querySelectorAll('#sgImps [data-hltick], #sgImps .hltick').length, rows: document.querySelectorAll('#sgImps [data-impedit]').length } }, BASES);
    ok(s.ticks === 0 && s.rows === 4, tag + ': one row per base, no separate healing tick', s);
    for (const k of BASES) {
      await ps.click(`#sgImps [data-impedit="${k}"]`); await W(300);
      s = await ps.evaluate(() => ({ chips: [...document.querySelectorAll('#impSheet [data-ht]')].map(b => [b.dataset.ht, b.textContent.trim(), b.getAttribute('aria-pressed')]), txt: document.getElementById('impSheet').textContent }));
      if (k === 'UR3') { ok(JSON.stringify(s.chips.map(c => c.slice(0, 2))) === JSON.stringify([['cover', 'کاور'], ['heal', 'هیلینگ'], ['chl', 'کاستومایز هیلینگ'], ['none', 'بدون کاور و بدون هیلینگ']]) && !/اباتمنت/.test(s.txt), tag + ': #6 the sheet offers the four choices, no «اباتمنت»', s.chips);
        ok(s.chips[0][2] === 'true' && s.chips.filter(c => c[2] === 'true').length === 1, tag + ': #6 default «کاور»', s.chips);
        if (process.env.OUT) { const sh = await ps.$('#impSheet .sheet') || await ps.$('#impSheet'); await sh.screenshot({ path: process.env.OUT + '/td4-base-sheet-' + tag + '.png' }); }
        s = await ps.evaluate(() => { const L = [...document.querySelectorAll('#impSheet [data-ht]')].map(b => b.getBoundingClientRect()), P = document.querySelector('#impSheet [data-ht]').closest('.chips').getBoundingClientRect();
          return { out: L.some(r => r.left < P.left - 1 || r.right > P.right + 1), small: L.some(r => r.height < 30), sw: document.documentElement.scrollWidth, vw: innerWidth } });
        ok(!s.out && !s.small && s.sw <= s.vw + 1, tag + ': the four chips sit inside the sheet, no sideways scroll', s);
        s = await ps.evaluate(() => { const w = document.getElementById('ex1LoanW'), sh = document.querySelector('#impSheet .sheet') || document.getElementById('impSheet'); if (!w || w.hidden) return { none: 1 }; w.scrollIntoView({ block: 'center' }); const r = w.getBoundingClientRect(), q = sh.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(w); const x = t.getBoundingClientRect();
          return { inR: r.left >= q.left - 1 && r.right <= q.right + 1, textIn: x.left >= q.left - 1 && x.right <= q.right + 1, sw: w.scrollWidth, cw: w.clientWidth } });
        ok(!s.none && s.inR && s.textIn && s.sw <= s.cw + 1, tag + ': «از انبار کلینیک نیست» row wraps inside the sheet, nothing cut off', s);
        if (process.env.OUT) { const sh = await ps.$('#impSheet .sheet') || await ps.$('#impSheet'); await sh.screenshot({ path: process.env.OUT + '/td4-loan-row-' + tag + '.png' }); } }
      await ps.click(`#impSheet [data-ht="${PICK[k]}"]`); await ps.click(`#impSheet [data-ht="${PICK[k]}"]`); /* a second tap keeps the choice (one is always chosen) */
      await ps.click('#impOk'); await W(300);
    }
    ok(await ps.evaluate(() => surgeryHealingSessionFields().hl === 0), tag + ': no healing charged until the tick is put on'); await ps.click('[data-sghl="on"]'); /* owner, 2026-12-27 */
    s = await ps.evaluate(() => ({ ht: Object.fromEntries(Object.entries(surgeryDay.imp).map(([k, m]) => [k, m.ht])), rows: Object.fromEntries([...document.querySelectorAll('#sgImps [data-impedit]')].map(b => [b.dataset.impedit, b.textContent])),
      f: surgeryHealingSessionFields(), sum: document.getElementById('sgHlW').textContent.replace(/\s+/g, ' '), unc: document.getElementById('sg_unc').checked }));
    ok(JSON.stringify(s.ht) === JSON.stringify(Object.fromEntries(BASES.map(k => [k, PICK[k]]))), tag + ': each base keeps its choice', s.ht);
    ok(BASES.every(k => s.rows[k].includes(LBL[PICK[k]])) && !Object.values(s.rows).some(t => /اباتمنت/.test(t)), tag + ': #9 the session list shows exactly the choice', s.rows);
    ok(s.f.hl === 4 && s.f.hlr === 1 && s.f.hlm === 'd', tag + ': healing deposit = the 4 fixtures', s);
    ok(s.unc, tag + ': one cover base → the uncovery booking is on', s);
    if (process.env.OUT) { await ps.evaluate(() => { const r = document.getElementById('sgImpW').getBoundingClientRect(); scrollBy(0, r.top - 160) }); await W(200); await (await ps.$('#sgImpW')).screenshot({ path: process.env.OUT + '/td4-base-list-' + tag + '.png' }); }
    s = await ps.evaluate(() => { const r = document.getElementById('sgImpW').getBoundingClientRect(); const L = [...document.querySelectorAll('#sgImps [data-impedit]')].map(b => { const q = b.getBoundingClientRect(); return q.right > r.right + 1 || q.left < r.left - 1 }); return { L, sw: document.documentElement.scrollWidth, vw: innerWidth } });
    ok(!s.L.some(Boolean) && s.sw <= s.vw + 1, tag + ': rows inside the card, no sideways scroll', s);
    /* the review before saving (#9) and the implant card / report rows */
    s = await ps.evaluate(() => { const w0 = getRequiredToothCount; getRequiredToothCount = (id, j) => countPickedUnits(id, surgeryDay.s[id], j); /* the count check is not under test here */ surgeryDay.asst = surgeryDay.asst || (SURG_ASSTS()[0] || ''); if (!$('sg_by').value) $('sg_by').value = 'دکتر'; surgSave(); const rv = document.getElementById('srBody') ? document.getElementById('srBody').textContent : ''; const bases = (document.getElementById('srBases') || {}).innerText || ''; $('sgRev').hidden = true;
      return { rv, bases, ses: pendingSessionReview && pendingSessionReview.ses ? { ucv: pendingSessionReview.ses.ucv, hl: pendingSessionReview.ses.hl } : null, msg: $('sgMsg').textContent, rows: buildImplantRows(surgeryDay.imp).map(r => r[3]), w: (getRequiredToothCount = w0, 1) } });
    ok(s.ses && s.ses.ucv === 1 && s.ses.hl === 4, tag + ': the session sends ucv: 1 and hl 4', s);
    ok(['کاستومایز هیلینگ', 'بدون کاور و هیلینگ', 'هیلینگ', 'کاور'].every(t => s.rv.includes(t)) && !/اباتمنت/.test(s.rv), tag + ': #9 the review shows the four choices', s.rv.slice(0, 600));
    ok(/کاور: /.test(s.bases) && /هیلینگ: /.test(s.bases) && /بدون کاور و هیلینگ: /.test(s.bases) && !/همه‌ی پایه‌ها/.test(s.bases), tag + ': the review names the teeth on cover and on healing', s.bases);
    ok(JSON.stringify(s.rows) === JSON.stringify(['بدون کاور و هیلینگ', 'کاور', 'کاستومایز هیلینگ', 'هیلینگ']), tag + ': #9 implant card / report PDF rows (UL1, UL3, UR1, UR3)', s.rows);
    /* #11 the surgery amount: uncovery 500,000 only for the 1 cover base of a ucv session; an older session (no ucv): every base */
    s = await ps.evaluate(() => { const ses = { s: serializePlanSections(surgeryDay.s), imp: JSON.parse(JSON.stringify(surgeryDay.imp)) }; const a = surgActual(surgeryDay.rec, [Object.assign({}, ses, { ucv: 1 })]), b = surgActual(surgeryDay.rec, [ses]); return { a, b, d: b - a } });
    ok(s.d === 3 * 500000, tag + ': #11 surgActual: a ucv session is 3 uncoveries (1,500,000) less than the same session saved before td4', s);
    s = await ps.evaluate(() => { const ses = { s: serializePlanSections(surgeryDay.s), imp: JSON.parse(JSON.stringify(surgeryDay.imp)) }; const a = calcSessionCostBySection(surgeryDay.rec, [Object.assign({}, ses, { ucv: 1 })]).ovd, b = calcSessionCostBySection(surgeryDay.rec, [ses]).ovd; return { a, b } });
    ok(s.a && s.a.plan - s.a.done === 3 * 500000 && !s.b, tag + ': #11 reception «بابت» breakdown (calcSessionCostBySection): the overdenture row is 1,500,000 under the plan for the ucv session (3 bases without a cover); the old-shape session matches the plan', s);
    await ps.context().close();
  }
  /* the patient file timeline names the choice too */
  { const pc = await login('consultant'); s = await pc.evaluate(() => { const m = (k, ht) => ({ b: 'IZEN', d: '4', l: '10', ht, hs: '' }); return typeof baseCoverLabel === 'function' ? ['cover', 'heal', 'chl', 'none'].map(baseCoverLabel) : null });
    ok(JSON.stringify(s) === JSON.stringify(['کاور', 'هیلینگ', 'کاستومایز هیلینگ', 'بدون کاور و هیلینگ']), 'labels for every view (timeline, PDF, list) come from one place', s); await pc.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
