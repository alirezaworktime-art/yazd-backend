// percent-with-decimal-part.ui.test.mjs (browser + server): the two percents of the consultant's payment terms that may have a decimal part, «تخفیف کلی» in percent
// and the cash percent of option 3. Typed the usual ways («۲/۵», «۲٫۵», «2,5») they are 2.5, not 25, and the agreed plan stores the plain «2.5».
// A text kept from an older page is counted as it was (no recount of a stored plan) and is refused at the final confirmation until it is typed again.
// Option 3 is followed to the end: the box shows the percent as it is read, the plan is confirmed with the cursor still in the box, the cash before surgery
// is that percent of the surgery part to the toman, and the form, the PDF and reception's list write the percent with its decimal part beside that amount.
// A confirmation an older page left in this device's send queue with «۲/۵» read as 25 is refused by the server; the page takes it out of the queue and keeps it aside.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1366, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await p.waitForFunction(r => typeof currentRole !== 'undefined' && currentRole === r, role, { timeout: 30000 }); await W(1500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٬/g, ',');
const row = id => { const x = h.sql(`select status, total, data from plans where id='${id}'`)[0]; return { status: x.status, total: Number(x.total), d: JSON.parse(x.data) } };
const until = async (f, what, ms = 20000) => { const t = Date.now(); for (;;) { let v; try { v = await f() } catch (e) { v = null } if (v) return v; if (Date.now() - t > ms) throw new Error('timeout: ' + what); await W(100) } };
/* a plan sent to the consultant by the doctor (the recorded request of the real page) */
const mk = async nm => { const id = await h.add(nm); const q = JSON.parse(JSON.stringify(A.REC.toConsult[0].req).split(A.REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.record.data.updatedAt = new Date().toISOString(); q.sendId = A.uuid(); q.record.data.s.ext.sel = [];
  await h.must('doctor', 'queueOpen', { id }); q.record.data._v = row(id).d.updatedAt; await h.must('doctor', 'toConsult', q); return id };
try {
  const p = await login('consultant');
  const open = async id => { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(900) };
  const closeForm = async () => { await p.evaluate(() => { try { planChanged = false } catch (e) { } try { leaveForm('') } catch (e) { } document.querySelectorAll('.sheet').forEach(x => { x.hidden = true }) }); await W(500) };
  const type = async (q, v) => { await p.fill(q, ''); await p.type(q, v); await W(350) };
  const seen = () => p.evaluate(() => { const T = calcPlanTotals(getPlanView(planForm, 1)), b = getEffectiveBrand(planForm); return { box: document.getElementById('p_gdv').value, gdv: planForm.pay.gdv, d: T.gd ? T.gd.d : 0, total: planTotal(planForm), gross: T.surg[b] + T.pros + (T.gd ? T.gd.d : 0) } });
  const confirm = async id => { await p.click('#confirmBtn'); await W(500); const asked = await p.evaluate(() => { const s = document.getElementById('outSheet'); return !!s && !s.hidden }); if (!asked) return false;
    await p.click('#outSheet [data-out="book"]'); await W(600); try { await p.click('#sgnSkip', { timeout: 3000 }) } catch (e) { } await until(() => row(id).status === 'confirmed', 'confirm'); return true };

  // ---- «تخفیف کلی» in percent
  const a = await mk('بیمار درصد'); await open(a); await p.click('#brandTotals [data-brand="ko"]'); await W(300);
  const G = (await seen()).total; ok(G > 0 && G % 1000 === 0, 'the plan has a total before any discount', G);
  await p.click('[data-pk1m="p"]'); await p.fill('#p_gdwhy', 'آزمایش'); await W(300);
  const want = Math.round(G * 2.5 / 100);
  for (const v of ['2.5', '۲/۵', '۲٫۵', '2,5', '۲.۵']) { await type('#p_gdv', v); const s = await seen(); ok(s.d === want && s.total === G - want && s.gdv === '2.5' && s.box === '2.5', `«${v}» typed as percent is 2.5%: discount ${want}`, s) }
  await type('#p_gdv', '10'); let s = await seen(); ok(s.d === G / 10 && s.gdv === '10', 'a whole percent is read as before', s);
  await type('#p_gdv', '۲/۵'); ok(await confirm(a), 'the plan with «۲/۵» is confirmed');
  let r = row(a); ok(r.total === G - want && r.d.pay.gdv === '2.5' && r.d.pay.gdm === 'p' && Number(r.d.pay.gdAmt) === want, 'agreed plan: total with 2.5% off, the percent stored as «2.5»', { t: r.total, gdv: r.d.pay.gdv, gdAmt: r.d.pay.gdAmt });

  // ---- in toman the box is an amount as before
  const b = await mk('بیمار تومان'); await open(b); await p.click('#brandTotals [data-brand="ko"]'); await W(300); await p.fill('#p_gdwhy', 'آزمایش'); await type('#p_gdv', '1500000'); s = await seen();
  ok(s.d === 1500000 && s.box === '1,500,000' && s.total === G - 1500000, 'toman discount: the amount with thousands separators, as before', s); await closeForm();

  // ---- a text kept from an older page: counted as it was stored, refused at the final confirmation until typed again
  const c = await mk('بیمار متن قدیمی'); { const d = row(c).d; Object.assign(d.pay, { gdm: 'p', gdv: '۲/۵', gdw: 'c', gdwhy: 'آزمایش' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${c}'`) }
  await open(c); await p.click('#brandTotals [data-brand="ko"]'); await W(300); s = await seen();
  ok(s.d === G / 4 && s.gdv === '۲/۵', 'a stored «۲/۵» is counted as it was (25%): no recount of a stored plan', s);
  ok(!(await confirm(c)) && row(c).status !== 'confirmed', 'the final confirmation is refused while the box holds that text');
  ok(await p.evaluate(() => { const i = document.getElementById('p_gdv'), m = i.parentNode.querySelector('.fx7am'); return i.getAttribute('aria-invalid') === 'true' && !!m && /نقطه/.test(m.textContent) }), 'the box is marked and says how to write the percent');
  await type('#p_gdv', '۲/۵'); s = await seen(); ok(s.d === want && s.gdv === '2.5' && await p.evaluate(() => !document.getElementById('p_gdv').getAttribute('aria-invalid')), 'typed again it is 2.5% and the mark is gone', s);
  ok(await confirm(c) && row(c).total === G - want, 'and the plan is confirmed with 2.5% off', row(c).total);

  // ---- the cash percent of option 3
  const e = await mk('بیمار گزینه سه'); await open(e); await p.click('#brandTotals [data-brand="ko"]'); await W(300); await p.click('#payOpt [data-opt="3"]'); await W(400);
  const c3 = () => p.evaluate(() => ({ c3: planForm.pay.c3, pct: getPartialCashPercent(planForm), cash: calcAgreedSurgeryCash(planForm, calcPlanTotals(getPlanView(planForm, 1)).surg[getEffectiveBrand(planForm)]) }));
  const S = await p.evaluate(() => calcPlanTotals(getPlanView(planForm, 1)).surg[getEffectiveBrand(planForm)]);
  const box = () => p.evaluate(() => { const i = document.getElementById('p_c3'); return { v: i.value, here: document.activeElement === i, bad: i.getAttribute('aria-invalid') === 'true' } }), money = n => n.toLocaleString('en-US');
  const C625 = S * 62.5 / 100, C75 = S * 7.5 / 100; ok(S > 0 && Number.isInteger(C625) && Number.isInteger(C75) && C625 % 100000 !== 0, 'the surgery part gives whole toman amounts for 62.5% and 7.5% (not a round hundred thousand)', { S, C625, C75 });
  for (const v of ['۶۲/۵', '62.5', '۶۲٫۵', '62,5']) { await type('#p_c3', v); const x = await c3(), bx = await box(); ok(x.c3 === '62.5' && x.pct === 62.5 && x.cash === C625 && bx.v === '62.5' && bx.here, `option 3: «${v}» is 62.5%, the box shows «62.5» while the cursor is in it, cash ${C625}`, { x, bx }) }
  await type('#p_c3', '7/5'); let x = await c3(); ok(x.pct === 7.5 && x.c3 === '7.5' && x.cash === C75 && (await box()).v === '7.5', 'option 3: «7/5» is 7.5%, not 75%', x);
  await type('#p_c3', '80'); x = await c3(); ok(x.pct === 80 && x.cash === S * 0.8, 'option 3: a whole percent is read as before', { x, S });
  /* a separator typed in the middle: the text is rewritten and the cursor stays after it */
  await p.fill('#p_c3', '625'); await p.evaluate(() => { const i = document.getElementById('p_c3'); i.focus(); i.setSelectionRange(2, 2) }); await p.keyboard.type('/'); await W(350);
  const mid = await p.evaluate(() => { const i = document.getElementById('p_c3'); return { v: i.value, at: i.selectionStart, c3: planForm.pay.c3 } }); ok(mid.v === '62.5' && mid.at === 3 && mid.c3 === '62.5', '«/» typed between the digits of «625»: «62.5», the cursor after the dot', mid);
  /* the percent is written with its decimal part beside the amount counted with it */
  await type('#p_c3', '۶۲/۵'); let note = en(await p.evaluate(() => document.getElementById('pl10C3N').textContent));
  ok(note.includes('62.5٪ پارت جراحی') && note.includes(money(C625)) && !note.includes('63٪'), 'the note of option 3 says 62.5% beside the cash amount, not 63%', note);
  await type('#p_c3', '80'); note = en(await p.evaluate(() => document.getElementById('pl10C3N').textContent)); ok(note.includes('80٪ پارت جراحی') && !note.includes('80.'), 'a whole percent is written as before', note);
  /* confirmed with the cursor still in the box, in the ways the percent is typed */
  await type('#p_c3', '۶۲/۵'); ok((await box()).here && await confirm(e), 'option 3 with «۶۲/۵», the cursor still in the box: the plan is confirmed');
  r = row(e); ok(r.status === 'confirmed' && r.d.pay.c3 === '62.5' && String(r.d.pay.opt) === '3' && r.total === G, 'agreed plan: option 3, the percent stored as «62.5», the total unchanged', { t: r.total, pay: r.d.pay });
  const after = id => p.evaluate(async id => { try { delete fetchedPlansById[id] } catch (e) { } const j = await api('get', { id }), q = fromDoc(id, j.data || {}), S = calcPlanTotals(getPlanView(q, 1)).surg[getEffectiveBrand(q)];
    const T = [], F = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { T.push(String(t)); return F.apply(this, arguments) }; try { await buildPDF(q, { jalali: q.jalali }) } finally { CanvasRenderingContext2D.prototype.fillText = F }
    return { cash: calcAgreedSurgeryCash(q, S), sug: listSuggestedPayments(q).map(x => [x[2], x[3]]), lines: Object.values(buildPaymentTermsText(q)), pdf: T } }, id);
  let v = await after(e), pdf = v.pdf.map(en).filter(t => t.includes('٪ پارت جراحی'));
  ok(v.cash === C625 && v.sug[0][0] === C625 && v.sug[1][0] === S - C625, 'the agreed plan: cash before surgery is 62.5% of the surgery part to the toman, the rest of that part after it', { cash: v.cash, sug: v.sug, C625 });
  ok(en(v.sug[0][1]).includes('62.5٪ پارت جراحی'), 'reception\'s proposed payment names 62.5%', v.sug[0]);
  ok(v.lines.some(t => en(t).includes('62.5٪ پارت جراحی') && en(t).includes(money(C625))), 'the payment line of the plan names 62.5% with that amount', v.lines);
  ok(pdf.length > 0 && pdf.every(t => t.includes('62.5٪ پارت جراحی')) && !v.pdf.map(en).some(t => t.includes('63٪')), 'the PDF writes 62.5%, nowhere 63%', pdf);
  for (const [t, nm] of [['۶۲٫۵', 'بیمار گزینه سه ب'], ['62,5', 'بیمار گزینه سه ج']]) { const id = await mk(nm); await open(id); await p.click('#brandTotals [data-brand="ko"]'); await W(300); await p.click('#payOpt [data-opt="3"]'); await W(400); await type('#p_c3', t);
    ok(await confirm(id) && row(id).d.pay.c3 === '62.5', `option 3 with «${t}»: confirmed, stored as «62.5»`, row(id).d.pay) }
  const f = await mk('بیمار هفت و نیم'); await open(f); await p.click('#brandTotals [data-brand="ko"]'); await W(300); await p.click('#payOpt [data-opt="3"]'); await W(400); await type('#p_c3', '7/5');
  ok(await confirm(f) && row(f).d.pay.c3 === '7.5', 'option 3 with «7/5»: confirmed, stored as «7.5»', row(f).d.pay); v = await after(f);
  ok(v.cash === C75 && v.sug[0][0] === C75 && en(v.sug[0][1]).includes('7.5٪ پارت جراحی'), 'its cash before surgery is 7.5% of the surgery part to the toman', { cash: v.cash, sug: v.sug, C75 });
  /* a text kept from an older page in the option 3 box: counted as it was stored, refused at the final confirmation until typed again */
  const g = await mk('بیمار متن قدیمی سه'); { const d = row(g).d; Object.assign(d.pay, { opt: '3', c3: '۶۲/۵' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${g}'`) }
  await open(g); await p.click('#brandTotals [data-brand="ko"]'); await W(300); x = await c3(); ok(x.c3 === '۶۲/۵' && x.pct === 70, 'a stored «۶۲/۵» in option 3 is counted as it was (625 is no percent: 70%)', x);
  ok(!(await confirm(g)) && row(g).status !== 'confirmed' && (await box()).bad, 'its final confirmation is refused and the box is marked');
  await type('#p_c3', '۶۲/۵'); x = await c3(); ok(x.pct === 62.5 && !(await box()).bad && await confirm(g) && row(g).d.pay.c3 === '62.5', 'typed again it is 62.5% and the plan is confirmed', x);
  /* in «نقد کامل» the box of option 3 is not in use: a text left in it does not stop the confirmation */
  const k = await mk('بیمار نقد کامل'); { const d = row(k).d; Object.assign(d.pay, { opt: '3', c3: '۶۲/۵', mode: 'cash', cs: '100', cp: '100' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${k}'`) }
  await open(k); await p.click('#brandTotals [data-brand="ko"]'); await W(300); ok(await p.evaluate(() => getPaymentMode() === 'cash' && document.getElementById('pl10C3').hidden) && await confirm(k), '«نقد کامل» with a text left in the hidden option 3 box: confirmed');

  // ---- a confirmation left in the send queue by an older page: «۲/۵» kept as typed and counted as 25%
  const kept = await mk('بیمار صف قدیمی');
  const OLD = await p.evaluate(async id => { const r = await fetchRecord(id); r.brand = 'ko'; Object.assign(r.pay, { gdm: 'p', gdv: '۲/۵', gdw: 'c', gdwhy: 'آزمایش' }); r.status = 'confirmed';
    const total = planTotal(r), d = JSON.parse(JSON.stringify(toDoc(r))); d.updatedAt = new Date().toISOString();
    enqueueSendJob({ kind: 'confirm', id, name: r.h.name, payload: { record: { id, data: d, name: r.h.name, nid: r.h.nid || '', status: 'confirmed', total, ...PLAN_TOTAL_MARK } } }); return total }, kept);
  ok(OLD === G - G / 4, 'that page counted 25% off', { OLD, G });
  const said = await until(() => p.evaluate(id => !pendingSendJobs.some(x => x.id === id) && getStashedPlanDraft(id) ? (document.getElementById('toast').textContent || ' ') : '', kept), 'kept aside');
  ok(row(kept).status !== 'confirmed' && /درصد اعشاری آن اشتباه خوانده شده بود/.test(said), 'the server refuses it; the page takes it out of the queue, keeps it aside and says why', said);
  await open(kept); await p.click('#fx6Stale [data-fx6st="use"]'); await W(700); s = await seen(); ok(s.gdv === '۲/۵' && !(await confirm(kept)) && row(kept).status !== 'confirmed', 'put back on the file, the percent has to be typed again before the confirmation', s);
  await type('#p_gdv', '۲/۵'); ok(await confirm(kept) && row(kept).total === G - want && row(kept).d.pay.gdv === '2.5', 'typed again: confirmed with 2.5% off', row(kept).total);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
