// percent-with-decimal-part.ui.test.mjs (browser + server): the two percents of the consultant's payment terms that may have a decimal part, «تخفیف کلی» in percent
// and the cash percent of option 3. Typed the usual ways («۲/۵», «۲٫۵», «2,5») they are 2.5, not 25, and the agreed plan stores the plain «2.5».
// A text kept from an older page is counted as it was (no recount of a stored plan) and is refused at the final confirmation until it is typed again.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1366, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await p.waitForFunction(r => typeof currentRole !== 'undefined' && currentRole === r, role, { timeout: 30000 }); await W(1500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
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
  for (const v of ['۶۲/۵', '62.5', '۶۲٫۵']) { await type('#p_c3', v); const x = await c3(); ok(x.c3 === '62.5' && x.pct === 62.5, `option 3: «${v}» is 62.5%`, x) }
  await type('#p_c3', '7/5'); let x = await c3(); ok(x.pct === 7.5 && x.c3 === '7.5', 'option 3: «7/5» is 7.5%, not 75%', x);
  await type('#p_c3', '80'); x = await c3(); ok(x.pct === 80 && x.cash === S * 0.8, 'option 3: a whole percent is read as before', { x, S });
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
