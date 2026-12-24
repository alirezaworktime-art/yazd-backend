// implants-only-prosthesis-lines.ui.test.mjs (browser + server): a plan of «فقط پایه ایمپلنت» has no prosthesis part. The form and the plan PDF still showed the
// prosthesis line of an overdenture («پروتز: ۱ فک × ۴۵٬۰۰۰٬۰۰۰ = ۴۵٬۰۰۰٬۰۰۰») and its price box, an amount that is in no total; an All on X showed «پروتز … = ۰».
// Now no prosthesis line and no prosthesis price box in such a plan; a complete plan shows them as before, and they follow the consultant's change of the type.
// The overdenture card of a complete plan also wrote its prosthesis a second time as «روکش روی پایه‌ها: ۴ × ۱۰٬۵۰۰٬۰۰۰ = ۴۵٬۰۰۰٬۰۰۰» (bases x crown price, a sum that
// does not add up): that line belongs to the implant card only.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٬/g, ',').replace(/\u200e/g, '');
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1366, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  /* every text drawn on a canvas (the PDF) is kept */
  await c.addInitScript(() => { window.__txt = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { window.__txt.push(String(t)); return f.apply(this, arguments) } });
  const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await p.waitForFunction(r => typeof currentRole !== 'undefined' && currentRole === r, role, { timeout: 30000 }); await W(1500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const row = id => { const x = h.sql(`select status, total, data from plans where id='${id}'`)[0]; return { status: x.status, total: Number(x.total), d: JSON.parse(x.data) } };
const until = async (f, what, ms = 20000) => { const t = Date.now(); for (;;) { let v; try { v = await f() } catch (e) { v = null } if (v) return v; if (Date.now() - t > ms) throw new Error('timeout: ' + what); await W(100) } };
/* a plan sent to the consultant by the doctor (the recorded request of the real page), no single implants or crowns */
const mk = async (nm, f) => { const id = await h.add(nm); const q = JSON.parse(JSON.stringify(A.REC.toConsult[0].req).split(A.REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.record.data.updatedAt = new Date().toISOString(); q.sendId = A.uuid();
  const d = q.record.data; d.s.ext.sel = []; d.s.imp.sel = []; d.s.crw.sel = []; f(d); await h.must('doctor', 'queueOpen', { id }); d._v = row(id).d.updatedAt; await h.must('doctor', 'toConsult', q); return id };
const OVD = 45000000;
try {
  const p = await login('consultant');
  const open = async (id, brand = 'ko') => { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(900); if (brand) { await p.click(`#brandTotals [data-brand="${brand}"]`); await W(400) } };
  const closeForm = async () => { await p.evaluate(() => { try { planChanged = false } catch (e) { } try { leaveForm('') } catch (e) { } document.querySelectorAll('.sheet').forEach(x => { x.hidden = true }) }); await W(500) };
  /* what the form shows for one section: its prosthesis line, its prosthesis price boxes in sight, the parts of the totals */
  const form = sec => p.evaluate(sec => { const vis = e => !!(e && e.offsetParent), pc = document.getElementById('pcalc_' + sec), box = document.getElementById('pr_' + sec), lq = document.querySelector('[data-ip="aox"][data-ik="lq"]'), T = calcPlanTotals(getPlanView(planForm, 1)), b = getEffectiveBrand(planForm);
    return { line: pc ? pc.innerText.trim() : null, box: vis(box), lq: vis(lq), surg: T.surg[b], pros: T.pros, t_pros: document.getElementById('t_pros').textContent, t_all: document.getElementById('t_all').textContent, total: planTotal(planForm), bases: document.getElementById('calc_' + sec).innerText.trim() } }, sec);
  const pdf = async () => (await p.evaluate(async () => { window.__txt = []; await buildPDF(planForm, {}); return window.__txt })).map(en);
  const prosLines = L => L.filter(t => /^پروتز: /.test(t));

  // ---- overdenture, lower jaw 4 bases, «فقط پایه ایمپلنت»
  const a = await mk('بیمار فقط پایه', d => { d.h.iOnly = 1; d.s.ovd.sel = ['1:4'] }); await open(a); let f = await form('ovd'), L = await pdf();
  ok(f.surg > 0 && f.pros === 0 && en(f.t_pros) === '0' && f.total === f.surg && f.bases !== '', 'implants only: the totals have the bases and no prosthesis part', f);
  ok(f.line === '' && !f.box, 'implants only: no prosthesis line and no prosthesis price box under the overdenture', f);
  ok(!prosLines(L).length && !L.some(t => t.includes('45,000,000')), 'implants only: the PDF prints no prosthesis line, 45,000,000 is nowhere on it', prosLines(L));
  ok(L.some(t => en(t).includes(f.surg.toLocaleString('en-US'))), 'the PDF has the surgery part', f.surg);
  await p.click('#confirmBtn'); await W(500); await p.click('#outSheet [data-out="book"]'); await W(600); try { await p.click('#sgnSkip', { timeout: 3000 }) } catch (e) { } await until(() => row(a).status === 'confirmed', 'confirm');
  let r = row(a); ok(r.total === f.surg && r.d.parts.S === f.surg && r.d.parts.P === 0, 'agreed plan: the surgery part only', { t: r.total, parts: r.d.parts });

  // ---- the same plan, complete: the line belongs there; it follows the consultant's change of the type
  const b = await mk('بیمار کامل', d => { d.s.ovd.sel = ['1:4'] }); await open(b); f = await form('ovd'); L = await pdf(); const S = f.surg;
  ok(f.pros === OVD && f.total === S + OVD && en(f.line) === 'پروتز: 1 × 45,000,000 = 45,000,000' && f.box, 'complete plan: the prosthesis line and its box, 45,000,000 in the prosthesis part', f);
  ok(prosLines(L).length === 1 && prosLines(L)[0] === 'پروتز: 1 × 45,000,000 = 45,000,000', 'complete plan: the PDF prints the prosthesis line', prosLines(L));
  ok(!/روکش روی پایه‌ها/.test(f.bases) && (en(f.bases).match(/45,000,000/g) || []).length === 0, 'complete plan: the overdenture card writes its prosthesis once, not again as crowns on the bases', f.bases);
  await p.click('[data-m11m="i"]'); await W(500); f = await form('ovd'); L = await pdf();
  ok(f.pros === 0 && f.total === S && f.line === '' && !f.box && !prosLines(L).length, 'type changed to implants only: line, box and PDF line go with the prosthesis part', { f, pl: prosLines(L) });
  await p.click('[data-m11m=""]'); await W(500); f = await form('ovd');
  ok(f.pros === OVD && f.total === S + OVD && en(f.line) === 'پروتز: 1 × 45,000,000 = 45,000,000' && f.box, 'type back to complete: they are back', f); await closeForm();
  /* the implant card keeps its line of the crowns on the implants */
  const g = await mk('بیمار روکش', d => { d.s.imp.sel = ['UR6', 'LR6'] }); await open(g); f = await form('imp');
  ok(f.pros === 21000000 && /روکش روی پایه‌ها \(پارت پروتز\): 2 × 10,500,000 = 21,000,000/.test(en(f.bases)), 'implant card: crowns on the implants 2 × 10,500,000 = 21,000,000, as before', f); await closeForm();

  // ---- All on X: classic (prosthesis per base) and long (prosthesis typed as one amount)
  const c = await mk('بیمار آل‌آن', d => { d.h.iOnly = 1; d.s.aox.sel = ['1:4'] }); await open(c, ''); f = await form('aox'); L = await pdf();
  ok(f.surg > 0 && f.pros === 0 && f.line === '' && !f.box && !prosLines(L).length, 'implants only, All on X: no prosthesis line (it read «= ۰»), no box, none in the PDF', { f, pl: prosLines(L) });
  await p.click('[data-m11m=""]'); await W(500); f = await form('aox'); L = await pdf();
  ok(f.pros === 76000000 && en(f.line) === 'پروتز: 4 × 19,000,000 = 76,000,000' && f.box && prosLines(L).length === 1, 'complete, All on X: the prosthesis line, the box and the PDF line', { f, pl: prosLines(L) }); await closeForm();
  const e = await mk('بیمار لانگ', d => { d.h.iOnly = 1; d.s.aox.sel = ['1:6']; d.s.aox.isel = ['t:long']; Object.assign(d.s.aox.ip, { lt: '150,000,000', lq: '100,000,000' }) }); await open(e, ''); f = await form('aox'); L = await pdf();
  ok(f.pros === 0 && f.surg === 153000000 && en(f.line) === 'پایه‌ها 153,000,000' && !f.lq && !prosLines(L).length, 'implants only, long All on X: the bases only (150,000,000 + uncovering), the prosthesis amount box out of sight', { f, pl: prosLines(L) });
  await p.click('[data-m11m=""]'); await W(500); f = await form('aox');
  ok(f.pros === 100000000 && /^پایه‌ها 153,000,000.{1,3}پروتز 100,000,000$/.test(en(f.line)) && f.lq, 'complete, long All on X: bases and prosthesis, the box in sight', f);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
