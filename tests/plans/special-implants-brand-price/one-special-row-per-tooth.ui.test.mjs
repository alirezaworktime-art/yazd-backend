// one-special-row-per-tooth.ui.test.mjs (browser + server): a tooth has one special price. Two «موارد خاص» rows on the same tooth were priced by two rules, each with
// its own list of teeth already counted, so the tooth cost Root + zygoma minus the brand tariff and the amount changed with the order of the rows and the brand column.
// Now the first row whose price is known counts, in every column, in the form's count line and in the PDF; the form refuses a second row for a tooth that has one.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٬/g, ',');
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1366, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  /* every text drawn on a canvas (the PDF) is kept */
  await c.addInitScript(() => { window.__txt = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { window.__txt.push(String(t)); return f.apply(this, arguments) } });
  const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await p.waitForFunction(r => typeof currentRole !== 'undefined' && currentRole === r, role, { timeout: 30000 }); await W(1500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const row = id => { const x = h.sql(`select status, total, data from plans where id='${id}'`)[0]; return { status: x.status, total: Number(x.total), d: JSON.parse(x.data) } };
const until = async (f, what, ms = 20000) => { const t = Date.now(); for (;;) { let v; try { v = await f() } catch (e) { v = null } if (v) return v; if (Date.now() - t > ms) throw new Error('timeout: ' + what); await W(100) } };
/* a plan sent to the consultant by the doctor (the recorded request of the real page): one implant on UR6, its crown on it */
const mk = async (nm, f) => { const id = await h.add(nm); const q = JSON.parse(JSON.stringify(A.REC.toConsult[0].req).split(A.REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.record.data.updatedAt = new Date().toISOString(); q.sendId = A.uuid();
  const d = q.record.data; d.s.ext.sel = []; d.s.imp.sel = ['UR6']; d.s.crw.sel = []; f && f(d); await h.must('doctor', 'queueOpen', { id }); d._v = row(id).d.updatedAt; await h.must('doctor', 'toConsult', q); return id };
const ALL = ['ir', 'ko', 'it', 'sw', 'rt'], Z = 35000000, RT = 21000000, UNC = 500000, CRW = 10500000;
try {
  const p = await login('consultant');
  // ---- the count of a plan: every brand column, the form's own formula
  const calc = sp => p.evaluate(sp => { const r = blankForm(), S = r.s; r.pay.unc = 500000; r.pay.exact = 1; Object.assign(S.imp.bp, { ir: '13,500,000', ko: '14,500,000', it: '21,000,000', sw: '22,500,000', rt: '21,000,000' }); S.crw.price = '10,500,000'; S.imp.ip.spz = '35,000,000';
    S.imp.sel.UR6 = true; S.imp.sel.UR5 = true; S.imp.sp = sp; r.brand = 'ko'; const r2 = fromDoc('x', JSON.parse(JSON.stringify(toDoc(r)))), T = calcPlanTotals(getPlanView(r2, 1)); return { surg: T.surg, pros: T.pros } }, sp);
  const same = (t, v) => ALL.every(b => t.surg[b] === v), R = (k, b) => ({ k, b, d: '', l: '' }), BP = { ir: 13500000, ko: 14500000, it: 21000000, sw: 22500000, rt: 21000000 };
  /* two implants: UR5 with the plan's brand, UR6 special; both uncovered */
  const want = sp6 => t => ALL.every(b => t.surg[b] === BP[b] + sp6 + 2 * UNC);
  let t = await calc([R('UR6', 'زایگوما')]); ok(want(Z)(t) && t.pros === 2 * CRW, 'one zygoma row: the tooth at the zygoma tariff, the other at the brand tariff', t);
  t = await calc([R('UR6', 'روت')]); ok(want(RT)(t), 'one Root row: the tooth at the Root tariff', t);
  t = await calc([R('UR6', 'زایگوما'), R('UR6', 'روت')]); ok(want(Z)(t) && t.pros === 2 * CRW, 'zygoma row, then a Root row on the same tooth: the first row counts, once, in every column', t);
  t = await calc([R('UR6', 'روت'), R('UR6', 'زایگوما')]); ok(want(RT)(t), 'Root row, then a zygoma row on the same tooth: the first row counts', t);
  t = await calc([R('UR6', ''), R('UR6', 'زایگوما'), R('UR6', 'روت')]); ok(want(Z)(t), 'a row without a kind is not known: the next row of the tooth counts', t);
  t = await calc([R('UR6', 'JD زایگوما')]); ok(want(Z)(t), 'one row known to both rules (a price group and a kind in its name) is priced once, by its kind', t);
  t = await calc([R('UR6', 'زایگوما'), R('UR5', 'روت')]); ok(same(t, Z + RT + 2 * UNC), 'two teeth, a row each: both special prices', t);
  t = await calc([R('UR6', 'زایگوما'), R('UR6', 'روت'), R('UR5', 'اشترومن'), R('UR5', 'نازال')]); ok(same(t, Z + BP.sw + 2 * UNC), 'two teeth with two rows each: the first row of each', t);

  // ---- the PDF and the form's count line count that tooth once
  const pdf = await p.evaluate(async () => { const r = blankForm(), S = r.s; r.h.name = 'ت'; r.pay.unc = 500000; r.pay.exact = 1; Object.assign(S.imp.bp, { ir: '13,500,000', ko: '14,500,000', it: '21,000,000', sw: '22,500,000', rt: '21,000,000' }); S.crw.price = '10,500,000'; S.imp.ip.spz = '35,000,000';
    S.imp.sel.UR6 = true; S.imp.sel.UR5 = true; S.imp.sp = [{ k: 'UR6', b: 'زایگوما', d: '', l: '' }, { k: 'UR6', b: 'روت', d: '', l: '' }]; const r2 = fromDoc('x', JSON.parse(JSON.stringify(toDoc(r)))); window.__txt = []; await buildPDF(r2, {}); return window.__txt }), lines = pdf.map(en);
  const sp = lines.filter(x => x.includes('خاص: ')), ko = lines.find(x => x.startsWith('کره‌ای: '));
  ok(sp.length === 1 && /زایگوما 1 × 35,000,000/.test(sp[0]), 'PDF: one special line, zygoma 1 × 35,000,000', sp);
  ok(!!ko && /1 × 14,500,000 \+ خاص/.test(ko) && lines.some(x => x.includes('50,500,000')) && !lines.some(x => x.includes('58,000,000')), 'PDF: Korean line 1 × 14,500,000 + special, 50,500,000 (not 58,000,000 with both rows)', [ko, lines.filter(x => /0,000,000|5,500,000/.test(x)).slice(0, 12)]);

  // ---- the real form: a second row for the tooth is refused
  const a = await mk('بیمار خاص'); await p.evaluate(async id => { openForm(await fetchRecord(id)) }, a); await W(900); await p.click('#brandTotals [data-brand="ko"]'); await W(300);
  const tiles = () => p.evaluate(() => { const T = calcPlanTotals(getPlanView(planForm, 1)), o = {}; BRANDS.forEach(b => { o[b.k] = T.surg[b.k] }); return { surg: o, pros: T.pros, sp: planForm.s.imp.sp.map(r => r.k + ':' + r.b), shown: [...document.querySelectorAll('#brandTotals .tot[data-brand]:not(.ref) b')].map(b => b.textContent) } });
  const t0 = await tiles(), unc = t0.surg.rt - RT; ok(unc >= 0 && t0.pros > 0, 'the form has the plan: one implant, its crown', t0);
  await p.click('[data-sec="imp"] [data-spadd]'); await W(300); await p.selectOption('select[data-sp="0"][data-spf="k"]', 'UR6'); await W(200); await p.selectOption('select[data-sp="0"][data-spf="b"]', 'زایگوما'); await W(600);
  await p.fill('[data-m55p="z"]', '35000000'); await W(400); let s = await tiles(); ok(same(s, Z + unc), 'zygoma row on the tooth: every column 35,000,000 + uncovering', s);
  await p.click('[data-sec="imp"] [data-spadd]'); await W(400);
  const o = await p.evaluate(() => { const q = document.querySelector('select[data-sp="1"][data-spf="k"] option[value="UR6"]'), own = document.querySelector('select[data-sp="0"][data-spf="k"] option[value="UR6"]'); return { disabled: q.disabled, text: q.textContent, own: own.disabled, ownSel: own.selected } });
  ok(o.disabled && /مورد خاص دارد/.test(o.text) && !o.own && o.ownSel, 'the new row does not offer the tooth that has a row; its own row keeps it', o);
  /* chosen all the same (a list drawn before the other row took the tooth) */
  await p.evaluate(() => { const q = document.querySelector('select[data-sp="1"][data-spf="k"]'); q.querySelector('option[value="UR6"]').disabled = false; q.value = 'UR6'; q.dispatchEvent(new Event('change', { bubbles: true })) }); await W(400);
  const sel = await p.evaluate(() => ({ v: document.querySelector('select[data-sp="1"][data-spf="k"]').value, toast: document.getElementById('toast').textContent }));
  await p.selectOption('select[data-sp="1"][data-spf="b"]', 'روت'); await W(600); s = await tiles();
  ok(sel.v === '' && /مورد خاص/.test(sel.toast) && s.sp.join() === 'UR6:زایگوما,:روت', 'choosing that tooth in a second row is refused with a message', { sel, sp: s.sp });
  ok(same(s, Z + unc), 'the amounts stay: 35,000,000 + uncovering in every column', s);
  await p.click('#confirmBtn'); await W(500); await p.click('#outSheet [data-out="book"]'); await W(600); try { await p.click('#sgnSkip', { timeout: 3000 }) } catch (e) { } await until(() => row(a).status === 'confirmed', 'confirm');
  let r = row(a); ok(r.total === Z + unc + t0.pros && r.d.parts.S === Z + unc && r.d.parts.P === t0.pros, 'agreed plan: surgery part 35,000,000 + uncovering', { t: r.total, parts: r.d.parts });

  // ---- a plan stored with two rows on one tooth (older page): the first row, the same in every column
  const b = await mk('بیمار دو ردیف', d => { d.s.imp.sp = [{ k: 'UR6', b: 'زایگوما', d: '', l: '' }, { k: 'UR6', b: 'روت', d: '', l: '' }]; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { m43: '1', spz: '35,000,000' }) });
  await p.evaluate(async id => { openForm(await fetchRecord(id)) }, b); await W(900); await p.click('#brandTotals [data-brand="ko"]'); await W(300); s = await tiles();
  ok(same(s, Z + unc) && s.sp.length === 2, 'stored with two rows on one tooth: the first row in every column', s);
  ok(new Set(s.shown).size === 1 && en(s.shown[0]) === (Z + unc + s.pros).toLocaleString('en-US'), 'the brand tiles show one amount', s.shown.map(en));
  const line = en(await p.evaluate(() => document.getElementById('calc_imp').innerText)); ok(/زایگوما 1 × 35,000,000/.test(line) && !/Root 1 ×/.test(line), 'the count line of the form names the zygoma row only', line.slice(0, 300));
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
