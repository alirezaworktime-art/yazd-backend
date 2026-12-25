// one-special-row-per-tooth.ui.test.mjs (browser + server): a tooth has one special price. Two «موارد خاص» rows on the same tooth were priced by two rules, each with
// its own list of teeth already counted, so the tooth cost Root + zygoma minus the brand tariff and the amount changed with the order of the rows and the brand column.
// Now the first row whose price is known counts, in every column, in the form's count line and in the PDF; the form refuses a second row for a tooth that has one.
// That is the rule of plans not finally approved yet (mark imp.ip.spone, put on like imp.ip.m43). A plan approved before it, stored without the mark, is counted
// as it was approved in every later step: its total, the proposed payments, the PDF, the consultant's form and reception's «نقدی کامل».
// A confirmation an older page left in this device's send queue (the two rows counted twice) is refused by the server; the page takes it out of the queue,
// keeps it aside and, put back on the file, counts it by the present rule.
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
  const calc = (sp, st) => p.evaluate(([sp, st]) => { const r = blankForm(), S = r.s; r.pay.unc = 500000; r.pay.exact = 1; Object.assign(S.imp.bp, { ir: '13,500,000', ko: '14,500,000', it: '21,000,000', sw: '22,500,000', rt: '21,000,000' }); S.crw.price = '10,500,000'; S.imp.ip.spz = '35,000,000';
    S.imp.sel.UR6 = true; S.imp.sel.UR5 = true; S.imp.sp = sp; r.brand = 'ko'; const d = JSON.parse(JSON.stringify(toDoc(r)));
    /* st: stored by the page of before the rule, without its mark, as a draft or as an approved plan */
    if (st) { delete d.s.imp.ip.spone; d.status = st } const r2 = fromDoc('x', d), T = calcPlanTotals(getPlanView(r2, 1)); return { surg: T.surg, pros: T.pros, mark: r2.s.imp.ip.spone || '' } }, [sp, st || '']);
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

  // ---- a plan approved before the rule keeps its count (each rule with its own teeth: zygoma first, both rows are priced); a draft of that time moves to the rule
  t = await calc([R('UR6', 'زایگوما'), R('UR6', 'روت')], 'confirmed'); ok(same(t, Z + RT + 2 * UNC) && t.pros === 2 * CRW && !t.mark, 'approved without the mark, zygoma then Root on one tooth: both rows priced, as it was approved', t);
  t = await calc([R('UR6', 'زایگوما'), R('UR6', 'روت')], 'modified'); ok(same(t, Z + RT + 2 * UNC) && !t.mark, 'the same for an approved plan changed later', t);
  t = await calc([R('UR6', 'روت'), R('UR6', 'زایگوما')], 'confirmed'); ok(want(RT)(t) && !t.mark, 'approved without the mark, Root then zygoma: the Root row, as it was approved', t);
  t = await calc([R('UR6', 'زایگوما')], 'confirmed'); ok(want(Z)(t), 'approved without the mark, one row: the same amount under both counts', t);
  t = await calc([R('UR6', 'زایگوما'), R('UR6', 'روت')], 'draft'); ok(want(Z)(t) && t.mark === '1', 'a draft stored without the mark gets it when opened: the first row, once', t);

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

  // ---- a plan agreed before the rule with two rows on one tooth: stored without the mark, with the amounts of that count. Every later step keeps them
  const c = await mk('بیمار توافق قبلی'); await p.evaluate(async id => { openForm(await fetchRecord(id)) }, c); await W(900); await p.click('#brandTotals [data-brand="ko"]'); await W(300);
  await p.click('[data-sec="imp"] [data-spadd]'); await W(300); await p.selectOption('select[data-sp="0"][data-spf="k"]', 'UR6'); await W(200); await p.selectOption('select[data-sp="0"][data-spf="b"]', 'زایگوما'); await W(600); await p.fill('[data-m55p="z"]', '35000000'); await W(400);
  await p.click('#confirmBtn'); await W(500); await p.click('#outSheet [data-out="book"]'); await W(600); try { await p.click('#sgnSkip', { timeout: 3000 }) } catch (e) { } await until(() => row(c).status === 'confirmed', 'confirm');
  const S0 = Z + RT + 2 * unc - t0.surg.ko /* zygoma + Root less the Korean tariff, uncovered once */, G0 = S0 + t0.pros;
  { const d = row(c).d; d.s.imp.sp = [{ k: 'UR6', b: 'زایگوما', d: '', l: '' }, { k: 'UR6', b: 'روت', d: '', l: '' }]; delete d.s.imp.ip.spone; d.parts = { S: S0, P: t0.pros }; d.ctot = G0;
    h.sql(`update plans set total=${G0}, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${c}'`) }
  r = row(c); ok(r.total === G0 && S0 > Z + unc && r.d.s.imp.sp.length === 2 && !r.d.s.imp.ip.spone, 'stored as the page of that time left it: two rows on the tooth, no mark, surgery part above the zygoma price', { t: r.total, parts: r.d.parts });
  const st = await login('staff');
  const read = () => st.evaluate(async id => { try { delete fetchedPlansById[id] } catch (e) { } const j = await api('get', { id }), q = fromDoc(id, j.data || {}), T = calcPlanTotals(getPlanView(q, 1)), b = getEffectiveBrand(q); window.__txt = []; await buildPDF(q, { jalali: q.jalali });
    return { total: planTotal(q), S: T.surg[b], P: T.pros, sug: listSuggestedPayments(q).filter(x => x[1] === 's').reduce((a, x) => a + x[2], 0), mark: q.s.imp.ip.spone || '', pdf: window.__txt } }, c);
  let v = await read(), sl = v.pdf.map(en).filter(x => x.includes('خاص: '));
  ok(v.total === G0 && v.S === S0 && v.P === t0.pros && !v.mark, 'the page counts the stored plan as it was agreed', { total: v.total, S: v.S, P: v.P, want: [G0, S0] });
  ok(v.sug === S0, 'the proposed payments of the surgery part add up to the agreed surgery part', { sug: v.sug, S0 });
  ok(sl.length === 2 && sl.some(x => /Root 1 × 21,000,000/.test(x)) && sl.some(x => /زایگوما 1 × 35,000,000/.test(x)), 'its PDF keeps both special lines', sl);
  await p.evaluate(async id => { openForm(await fetchRecord(id)) }, c); await W(900);
  const bar = await p.evaluate(() => ({ bar: document.getElementById('barTotal').textContent, st: planForm.status, mark: planForm.s.imp.ip.spone || '', ko: calcPlanTotals(getPlanView(planForm, 1)).surg.ko }));
  ok(en(bar.bar).includes(G0.toLocaleString('en-US')) && bar.st === 'confirmed' && !bar.mark && bar.ko === S0, 'the consultant\'s form of that plan shows the agreed total', bar);
  await p.evaluate(() => { try { planChanged = false } catch (e) { } try { leaveForm('') } catch (e) { } document.querySelectorAll('.sheet').forEach(x => { x.hidden = true }) }); await W(400);
  /* reception: «تعیین تکلیف مالی» → «نقدی کامل» with the page's own buttons; the server works from the stored amounts and refuses any other total */
  await st.evaluate(async id => { try { delete fetchedPlansById[id] } catch (e) { } const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, c); await W(1200);
  await st.click('#m50Pm [data-m50pm="cash"]'); await W(800); const ask = await st.evaluate(() => { const q = document.getElementById('uxAskSh'); return q && !q.hidden ? q.innerText.replace(/\s+/g, ' ') : '' }); if (ask) { await st.click('#uxAskOk'); await W(2500) }
  const cut = Math.round(S0 * 5 / 100), pm = await st.evaluate(() => (document.getElementById('pcMsg') || {}).textContent || ''); r = row(c);
  ok(en(ask).includes(G0.toLocaleString('en-US')) && en(ask).includes((G0 - cut).toLocaleString('en-US')), 'reception «نقدی کامل»: the question names the agreed total and 5% off its surgery part', en(ask).slice(0, 200));
  ok(r.total === G0 - cut && r.d.parts.S === S0 - cut && r.d.parts.P === t0.pros && !!r.d.pay.m50o && !/سرور/.test(pm), 'and the server accepts it: the total less 5% of the agreed surgery part', { t: r.total, parts: r.d.parts, pm });

  // ---- a confirmation left in the send queue by an older page: it priced both rows and does not say that it counts one price per tooth
  const kept = await mk('بیمار صف قدیمی');
  const OLD = await p.evaluate(async id => { const r = await fetchRecord(id); r.brand = 'ko'; r.s.imp.sp = [{ k: 'UR6', b: 'زایگوما', d: '', l: '' }, { k: 'UR6', b: 'روت', d: '', l: '' }]; r.s.imp.ip.spz = '35,000,000'; delete r.s.imp.ip.spone; r.status = 'confirmed';
    const total = planTotal(r), d = JSON.parse(JSON.stringify(toDoc(r))); d.updatedAt = new Date().toISOString();
    enqueueSendJob({ kind: 'confirm', id, name: r.h.name, payload: { record: { id, data: d, name: r.h.name, nid: r.h.nid || '', status: 'confirmed', total, healUnits: 1, exact: 1 } } }); return total }, kept);
  ok(OLD === G0, 'that page counted zygoma + Root for the one tooth', { OLD, G0 });
  const said = await until(() => p.evaluate(id => !pendingSendJobs.some(x => x.id === id) && getStashedPlanDraft(id) ? (document.getElementById('toast').textContent || ' ') : '', kept), 'kept aside');
  ok(row(kept).status !== 'confirmed' && /دو مورد خاص روی یک دندان دو بار حساب شده بود/.test(said), 'the server refuses it; the page takes it out of the queue, keeps it aside and says why', said);
  await p.evaluate(async id => { openForm(await fetchRecord(id)) }, kept); await W(900); await p.click('#fx6Stale [data-fx6st="use"]'); await W(700);
  const back = await p.evaluate(() => { const T = calcPlanTotals(getPlanView(planForm, 1)); return { mark: planForm.s.imp.ip.spone || '', st: planForm.status, rows: planForm.s.imp.sp.length, ko: T.surg.ko, total: planTotal(planForm) } });
  ok(back.mark === '1' && back.rows === 2 && back.st !== 'confirmed' && back.ko === Z + unc && back.total === Z + unc + t0.pros, 'put back on the file it is counted by the present rule: the first row of the tooth, once', { back, OLD });
  await p.click('#confirmBtn'); await W(500); await p.click('#outSheet [data-out="book"]'); await W(600); try { await p.click('#sgnSkip', { timeout: 3000 }) } catch (e) { } await until(() => row(kept).status === 'confirmed', 'confirm of the kept copy');
  r = row(kept); ok(r.total === Z + unc + t0.pros && r.d.parts.S === Z + unc && r.d.s.imp.ip.spone === '1', 'and confirmed from this page: surgery part 35,000,000 + uncovering, with the mark', { t: r.total, parts: r.d.parts, ip: r.d.s.imp.ip });
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
