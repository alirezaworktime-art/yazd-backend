// reimplant-half-tariff.ui.test.mjs (UI): surgery day with a re-implant — the GBR totals ask «کاشت مجدد» for GBR and GBR* (default all when every implant is a re-implant), and the patient cost takes half the tariff of those units and of the tooth's extraction / alveoloplasty / sinus / healing, and all of its uncovery; saved, the invoice's half lines and the free uncovery equal what the patient was spared; screenshots desktop + phone.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const OUT = process.env.OUT || ''; let s;
try {
  const nidOf = x => { const t9 = String(x).padStart(9, '0').slice(-9); let t = 0; for (let i = 0; i < 9; i++) t += Number(t9[i]) * (10 - i); const r = t % 11; return t9 + (r < 2 ? r : 11 - r); };
  const mkP = async (nm, nid) => { const id = await h.add(nm); if (nid) h.sql(`update plans set nid='${nid}' where id='${id}'`); await h.plan(id, nm); if (nid) { const d0 = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d0.h.nid = nid; h.sql(`update plans set data='${JSON.stringify(d0).replace(/'/g, "''")}' where id='${id}'`); } await h.confirm(id, nm, 'book'); { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { unc: '1000000' }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '600000' }); d.s.ext.price = d.s.ext.price || '1000000'; d.s.alv.price = d.s.alv.price || '3000000'; d.s.sin.ip = Object.assign({}, d.s.sin.ip, { o: (d.s.sin.ip || {}).o || '8000000' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); }
  { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
    await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); } return id };
  const nm = 'بیمار کاشت مجدد صفحه', id = await mkP(nm), id2 = await mkP('بیمار کاشت مجدد مقایسه', nidOf(Date.now() % 1e9));
  for (const [tag, vp] of [['phone', { width: 390, height: 844 }], ['desk', null]]) {
    const p = await login('surgery', vp); await p.evaluate(() => pollQueue(true)); await W(2000); await p.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(3000);
    /* UR6 a re-implant, LR6 new: the question shows, nothing typed = 0 */
    s = await p.evaluate(() => { const S = surgeryDay.s; S.imp.sel = { UR6: true, LR6: true }; const m = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'heal', hs: '' }; surgeryDay.imp.UR6 = Object.assign({}, m, { rs: 'redo', ri: 1, rp: 0 }); surgeryDay.imp.LR6 = Object.assign({}, m, { rs: 'new' });
      surgeryDay.openSecs = new Set(['gbr']); applyGbrTotals(S.gbr, normalizeGbrTotals({ n: 3, s: 1, by: {}, sby: {} }, getGbrSurgeon())); renderSurg(); const row = document.querySelector('[data-sec="gbr"] [data-gbr-reimplant]');
      return { row: !!row, v: row ? row.querySelector('b.n').textContent : '' } });
    ok(s.row && s.v === '۰', tag + ': GBR totals ask «کاشت مجدد», 0 when another implant is new', s);
    await p.evaluate(() => { const b = document.querySelector('[data-gbr-step="r||1"]'); b.click(); document.querySelector('[data-gbr-step="r||1"]').click() }); await W(300);
    s = await p.evaluate(() => { const row = document.querySelector('[data-sec="gbr"] [data-gbr-reimplant]'); row.scrollIntoView({ block: 'center' }); const r = row.getBoundingClientRect(); return { v: row.querySelector('b.n').textContent, r: getGbrTotals(surgeryDay.s.gbr).r, fit: r.right <= innerWidth + 1 && r.left >= -1 && document.documentElement.scrollWidth <= innerWidth + 2 } });
    ok(s.v === '۲' && s.r === 2 && s.fit, tag + ': + twice → 2 units for the re-implant, inside the screen', s);
    if (OUT) { await W(300); await p.screenshot({ path: OUT + `/reimplant-gbr-${tag}.png` }); }
    if (tag === 'desk') {
      /* the patient's cost: rh session vs the same without rh (the old rule) — GBR 2 of 3 and GBR* 1 of 2 as re-implant, its extraction, alveoloplasty,
         sinus and ticked healing at half, its uncovery free */
      s = await p.evaluate(() => { const S = surgeryDay.s, P = surgeryDay.rec.s; S.ext.sel = { UR6: true }; S.alv.sel = { q1: true }; S.sin.isel = { 'o:راست': true }; applyGbrTotals(S.gbr, normalizeGbrTotals({ n: 3, s: 2, r: 2, rs: 1, by: {}, sby: {} }, getGbrSurgeon()));
        surgeryDay.imp.UR6.ht = 'heal'; surgeryDay.imp.LR6.ht = 'heal'; const ss = { s: serializePlanSections(S), imp: { UR6: surgeryDay.imp.UR6, LR6: surgeryDay.imp.LR6 }, hlk: ['UR6', 'LR6'], hl: 2 }, a = surgActual(surgeryDay.rec, [Object.assign({ rh: 3 }, ss)]), b = surgActual(surgeryDay.rec, [ss]);
        const n = v => parseNumber(v), exp = 0.5 * (3 * n(P.gbr.price) + n(P.ext.price) + n(P.alv.price) + n((P.sin.ip || {}).o) + 2 * n(surgeryDay.rec.pay.unc) + n(P.imp.ip.ioh)); return { d: b - a, exp: Math.round(exp), unc: n(surgeryDay.rec.pay.unc), hp: n(P.imp.ip.ioh) } });
      ok(s.d === s.exp && s.unc > 0 && s.hp > 0, 'desk: patient cost: half of 2 GBR + 1 GBR* + the tooth\'s extraction, alveoloplasty, sinus and healing, all of its uncovery', s); const D = s.d, UNC = s.unc;
      /* the same session saved: the invoice's half lines and the uncovery not billed are exactly what the patient was spared, the balance follows the patient cost */
      s = await p.evaluate(async id2 => { const ses = { n: 1, at: new Date().toISOString(), jalali: toJalaliDate(new Date()).slash, by: getGbrSurgeon(), asst: '', sa: {}, sa2: {}, st: {}, unc: 0, fu: [], note: '', s: serializePlanSections(surgeryDay.s), imp: { UR6: surgeryDay.imp.UR6, LR6: surgeryDay.imp.LR6 }, hlk: ['UR6', 'LR6'], hl: 2, rh: 3 };
        const actual = surgActual(surgeryDay.rec, [ses]), planned = planTotal(surgeryDay.rec); await api('surgSave', { id: surgeryDay.id, session: ses, finish: true, actual, planned, pm: 1, cq: 0, brand: surgeryDay.rec.brand, sendId: 'rh' + Date.now() });
        const ses2 = Object.assign({}, ses); delete ses2.rh; const actual2 = surgActual(surgeryDay.rec, [ses2]); return { actual, actual2, planned, old: { id: id2, session: ses2, finish: true, actual: actual2, planned, pm: 1, cq: 0, brand: surgeryDay.rec.brand, sendId: 'nr' + Date.now() } } }, id2);
      { const r = await h.surgEarlier(s.old) /* the page itself would count such a session again by the rule of now */; ok(r.ok, 'chain: the same session without the rule recorded', r); delete s.old }
      const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push([l.name, Number(l.qty), Number(l.amt)]);
      const half = L.filter(l => /· کاشت مجدد/.test(l[0])).reduce((a, l) => a + l[2], 0); ok(half + UNC === D && L.filter(l => l[0] === 'آنکاوری').reduce((a, l) => a + l[2], 0) === UNC, 'chain: the invoice\'s half lines and the free uncovery = what the patient cost was spared', { half, D, L });
      const sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), sg2 = JSON.parse(h.sql(`select surg from plans where id='${id2}'`)[0].surg);
      ok(Number(sg2.diff) - Number(sg.diff) === D && s.actual2 - s.actual === D, 'chain: the balance (surgery difference) is lower by exactly that amount than the same session without the rule', { d: [sg.diff, sg2.diff], D, s });
      /* every implant a re-implant: all GBR and GBR* units by default; the saved session carries both */
      s = await p.evaluate(() => { surgeryDay.imp.LR6.rs = 'redo'; const S = surgeryDay.s; S.gbr.gt = { n: 3, s: 1, by: S.gbr.gt.by, sby: {} }; rerenderPlanSection('gbr'); const v = [...document.querySelectorAll('[data-sec="gbr"] [data-gbr-reimplant] b.n')].map(b => b.textContent).join();
        const g = normalizeGbrTotals(S.gbr.gt, getGbrSurgeon(), true); return { v, r: g.r, rs: g.rs } });
      ok(s.v === '۳,۱' && s.r === 3 && s.rs === 1, 'desk: every implant a re-implant → all 3 GBR and the 1 GBR* by default', s);
    }
    await p.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
