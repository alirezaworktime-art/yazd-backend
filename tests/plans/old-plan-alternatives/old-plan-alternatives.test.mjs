// old-plan-alternatives.test.mjs (server + page), work item fa1 L-old-plan-choice — owner decision 2026-12-01: plans confirmed before fa1 J that wait at reception with full
// alternative plans (no data.q7t) must work: «the amount must follow the final treatment plan». Reception's page computes the amounts of every plan
// from the stored plans with calcProposedPlanTotals (the consultant's calculation, under the consultant's terms) and sends them with the choice; the server takes them
// only for a row without data.q7t, only when plan 1 gives back the stored total, and then follows the data.q7t path (exact amount, cash rule getPlanTotalAfterCashDiscount,
// accepted amount, version, history and change log with before / after). Rows with data.q7t keep the strict check; plan 1 is unchanged.
// Run: WORKER=<bundle> node old-plan-alternatives.test.mjs   (node scripts/run-test.mjs tests/plans/old-plan-alternatives/old-plan-alternatives.test.mjs)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
const row = id => { const x = h.sql(`select status, total, data from plans where id='${id}'`)[0], d = JSON.parse(x.data); return { total: Number(x.total), ctot: d.ctot, v: d.updatedAt, pay: d.pay || {}, q7t: d.q7t, brand: d.brand, alts: d.alts, d } };
const putRow = (id, d, total) => { try { h.sql(`update plans set total=${total}, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) } catch (e) { if (!/no.*(row|result|column)|not return/i.test(String(e))) throw e } };
const ev = (id, kind) => h.sql(`select title, detail from events where plan='${id}' and kind='${kind}' order by at`);
const aud = (id, action) => h.sql(`select info from audit where target='${id}' and action='${action}' order by rowid`).map(x => x.info);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); return id };
const cash = v => v - (v * 0.05 >= 1e6 ? Math.round(v * 0.05 / 1e6) * 1e6 : Math.round(v * 0.05));
/* a confirmation as the page made it before fa1 J: no amounts of the plans (q7t), no time of the accepted amount */
const oldStyle = id => { const r = row(id), d = r.d; delete d.q7t; delete d.ctotAt; putRow(id, d, r.total); };
const SHOT = process.env.SHOTS || join(tmpdir(), 'fa1l-shots'); try { mkdirSync(SHOT, { recursive: true }) } catch (e) {}
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
try {
  const cPage = await login('consultant'), sPage = await login('staff');
  // the consultant's page confirms two full plans («ارجاع به پذیرش»); plan 2 = plan 1 + one implant and crown
  const pageConfirm = async (id, opt) => { await h.must('consultant', 'queueOpen', { id }); return cPage.evaluate(async ({ id, opt }) => { const j = await api('get', { id }); const r = fromDoc(id, j.data || {});
    if (opt.ref) { r.brand = 'ref'; r.pay.blater = 1 } else { r.brand = 'ko'; r.pay.blater = 0 } Object.assign(r.pay, opt.pay || {});
    const d2 = JSON.parse(JSON.stringify(toDoc(r).s)); d2.imp.sel = d2.imp.sel.concat(['UL6']); d2.crw.sel = d2.crw.sel.concat(['UL6']); r.alt = { mode: 'full', text: '' }; r.sx = [restorePlanSections(d2)]; r.s2 = r.sx[0]; r.pay.plater = 1;
    const d = toDoc(r); d.updatedAt = new Date().toISOString(); const tot = k => planTotal(Object.assign({}, r, { brand: k })), alt = k => planTotal(Object.assign({}, r, { s: r.sx[0], sx: [], s2: null, alt: { mode: 'none', text: '' }, brand: k }));
    const out = { total: planTotal(r), by: Object.fromEntries(BRANDS.map(b => [b.k, tot(b.k)])), alt: Object.fromEntries(BRANDS.map(b => [b.k, alt(b.k)])) };
    /* cl15 #9: the cash amount = the plan less 5% of its surgery part only */ const cz = x => planTotal(Object.assign({}, x, { pay: Object.assign({}, x.pay, { cs: '100', cp: '100' }) }));
    out.cash = { total: cz(r), alt: cz(Object.assign({}, r, { s: r.sx[0], sx: [], s2: null, alt: { mode: 'none', text: '' }, brand: 'ko' })) };
    out.res = await api('confirm', { record: { id, data: d, name: (r.h.name || '').trim(), nid: r.h.nid || '', status: d.status, total: out.total, jalali: d.jalali || '' }, next: 'book', sendId: uuid() }); return out }, { id, opt }) };
  // what reception's page sends for the stored plan (previousPlanPayment = calcProposedPlanTotals under the consultant's terms)
  const pageQ = id => sPage.evaluate(async id => { const j = await api('get', { id }); return previousPlanPayment(fromDoc(id, j.data || {})) }, id);
  const openSheet = async id => { await sPage.evaluate(async id => { const j = await api('get', { id }); alternativePlansPrintSheet(fromDoc(id, j.data || {})) }, id); await W(600) };
  const closeAll = () => sPage.evaluate(() => { const m = document.getElementById('q7PlMsg'), s = document.getElementById('q7PlSh'); const o = { hidden: !!(s && s.hidden), msg: m ? m.textContent : '' }; if (s) s.hidden = true; ['pl10BrSh', 'pcSheet'].forEach(i => { const x = document.getElementById(i); if (x) x.hidden = true }); return o });
  const planSheet = async (id, n) => { await openSheet(id); await sPage.click(`#q7PlSh [data-q7pick="${n}"]`); await W(2500); return closeAll() };
  const brandSheet = async (id, k) => { await sPage.evaluate(async id => { const j = await api('get', { id }); openPatientBrandSheet(fromDoc(id, j.data || {})) }, id); await W(600); await sPage.click(`#pl10BrSh [data-pl10br="${k}"]`); await W(2500); return sPage.evaluate(() => { const m = document.getElementById('pl10BrMsg'), s = document.getElementById('pl10BrSh'); const o = { hidden: !!(s && s.hidden), msg: m ? m.textContent : '' }; if (s) s.hidden = true; document.querySelectorAll('#pcSheet').forEach(x => x.hidden = true); return o }) };

  { // 1) brand known, old-style confirmation: plan 2 takes exactly calcProposedPlanTotals's amount of the stored plan 2
    const name = 'قدیم طرح الف', id = await mk(name); const c = await pageConfirm(id, {}); ok(c.res && c.res.ok !== false && Array.isArray(row(id).q7t), 'two full plans confirmed', { total: c.total, alt: c.alt.ko });
    oldStyle(id); const r0 = row(id); ok(r0.q7t === undefined && r0.pay.plater === 1 && r0.total === c.total, 'made old-style: no stored amounts', { q7t: r0.q7t });
    const q = await pageQ(id); ok(Array.isArray(q) && q.length === 2 && q[0].t.ko === c.total && q[1].t.ko === c.alt.ko && c.alt.ko > c.total, 'reception page computes the amounts from the stored plans (calcProposedPlanTotals)', q);
    let r = await h.call('staff', 'q7Plan', { id, pick: 2, total: c.alt.ko, parts: { S: 1, P: 0 } }); ok(r.ok === false && row(id).pay.plater === 1 && row(id).q7t === undefined, 'a page without the amounts: still refused (consultant)', r);
    r = await h.call('staff', 'q7Plan', { id, pick: 2, total: c.alt.ko + 1000000, parts: { S: 1, P: 0 }, q7t: q }); ok(r.ok === false && /حساب سرور/.test(r.error || '') && row(id).pay.plater === 1 && row(id).total === c.total && row(id).q7t === undefined, 'a different amount is refused, nothing stored', r);
    const qf = JSON.parse(JSON.stringify(q)); qf[0].t.ko = c.total - 1000000; qf[1].t.ko = c.alt.ko - 1000000;
    r = await h.call('staff', 'q7Plan', { id, pick: 2, total: c.alt.ko - 1000000, parts: { S: 1, P: 0 }, q7t: qf }); ok(r.ok === false && row(id).pay.plater === 1 && row(id).q7t === undefined, 'amounts whose plan 1 is not the stored total are refused', r);
    r = await h.call('staff', 'q7Plan', { id, pick: 2, total: c.alt.ko, parts: { S: 1, P: 0 }, q7t: [q[1]] }); ok(r.ok === false && row(id).pay.plater === 1, 'amounts not one per plan are refused', r);
    // the sheet on desktop / phone, light / dark: no overflow
    for (const [w, ht] of [[1400, 900], [375, 812]]) for (const th of ['light', 'dark']) {
      await sPage.setViewportSize({ width: w, height: ht }); await sPage.evaluate(t => { document.documentElement.dataset.theme = t }, th); await openSheet(id);
      const o = await sPage.evaluate(() => { const s = document.getElementById('q7PlSh'); return { vis: !!(s && !s.hidden), ov: document.documentElement.scrollWidth - window.innerWidth, inner: s ? [...s.querySelectorAll('*')].filter(e => e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0 && !['PRE', 'CODE'].includes(e.tagName)).length : -1 } });
      await sPage.screenshot({ path: join(SHOT, `q7-${w}-${th}.png`) }); await closeAll();
      ok(o.vis && o.ov <= 0, `plan sheet ${w}px ${th}: shown, no page overflow`, o); }
    await sPage.setViewportSize({ width: 1400, height: 900 }); await sPage.evaluate(() => { delete document.documentElement.dataset.theme });
    const s = await planSheet(id, 2); const r1 = row(id);
    ok(s.hidden && r1.pay.plater === 0 && r1.total === c.alt.ko && r1.ctot === c.alt.ko && r1.v > r0.v && r1.alts && r1.alts.pick === 2, 'reception picks plan 2 in the page: exactly the amount of plan 2; accepted amount and version follow', { s, total: r1.total, want: c.alt.ko, ctot: r1.ctot });
    ok(Array.isArray(r1.q7t) && r1.q7t.length === 1 && r1.q7t[0].t.ko === c.alt.ko, 'the amount of the chosen plan is kept like the q7t path', r1.q7t);
    const e = ev(id, 'q7Plan'); ok(e.length === 1 && e[0].detail.includes('طرح 2 از 2') && e[0].detail.includes('از ' + c.total + ' به ' + c.alt.ko) && e[0].detail.includes('پیش از fa1'), 'history: plan, total before and after, amounts from reception page', e);
    const a = aud(id, 'q7Plan'); ok(a.length === 1 && a[0].includes('"from":' + c.total) && a[0].includes('"to":' + c.alt.ko) && a[0].includes('"q7old":1'), 'the change log carries the two amounts and the mark', a); }

  { // 2) plan 1 on an old-style row: unchanged (total stays, nothing taken from the page)
    const name = 'قدیم طرح ب', id = await mk(name); const c = await pageConfirm(id, {}); oldStyle(id); const r0 = row(id);
    const s = await planSheet(id, 1); const r1 = row(id); ok(s.hidden && r1.pay.plater === 0 && r1.total === c.total && r1.total === r0.total && r1.q7t === undefined, 'plan 1: total unchanged, no amounts stored', { s, total: r1.total, q7t: r1.q7t });
    const e = ev(id, 'q7Plan'); ok(e.length === 1 && e[0].detail.includes('جمع طرح ' + c.total + ' (بدون تغییر)') && !e[0].detail.includes('پیش از fa1'), 'history as before', e);
    const name2 = 'قدیم طرح ب۲', id2 = await mk(name2); const c2 = await pageConfirm(id2, {}); oldStyle(id2); const q = await pageQ(id2); q[1].t.ko = 1;
    const r = await h.call('staff', 'q7Plan', { id: id2, pick: 1, total: c2.total, parts: { S: 1, P: 0 }, q7t: q }); ok(r.ok === true && row(id2).total === c2.total && row(id2).q7t === undefined, 'plan 1 with amounts sent: they are ignored, total unchanged', r); }

  { // 3) cash mode («نقدی کامل» before the plan is chosen) on an old-style row: plan 2 = its amount under the consultant's terms less the cash discount
    const name = 'قدیم طرح ج', id = await mk(name); const c = await pageConfirm(id, {}); oldStyle(id);
    const m = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: c.cash.total, parts: { S: 1, P: 1 } }); ok(m.ok === true && row(id).total === c.cash.total, 'cash first', { m, want: c.cash.total });
    const q = await pageQ(id); ok(q && q[1].t.ko === c.alt.ko, 'the page computes plan 2 under the consultant terms (not the cash terms)', q);
    let r = await h.call('staff', 'q7Plan', { id, pick: 2, total: c.alt.ko, parts: { S: 1, P: 1 }, q7t: q }); ok(r.ok === false && row(id).pay.plater === 1 && row(id).q7t === undefined, 'plan 2 without the cash discount is refused in cash mode', r);
    const s = await planSheet(id, 2); const r1 = row(id); ok(s.hidden && r1.pay.plater === 0 && r1.total === c.cash.alt && r1.ctot === c.cash.alt && r1.pay.m50o && r1.pay.m50o.t === c.alt.ko, 'plan 2 in the page in cash mode: plan 2 less the cash discount; the consultant amount kept for «طبق طرح مشاور»', { s, total: r1.total, want: c.cash.alt, t: r1.pay.m50o && r1.pay.m50o.t });
    const e = ev(id, 'q7Plan'); ok(e.length === 1 && e[0].detail.includes('از ' + c.cash.total + ' به ' + c.cash.alt), 'history: before and after', e);
    const b = await h.call('staff', 'm50PayMode', { id, mode: 'plan', total: c.alt.ko, parts: { S: 1, P: 1 } }); ok(b.ok === true && row(id).total === c.alt.ko, 'back to the consultant amount of plan 2', { b, total: row(id).total }); }

  { // 4) plan and brand both later on an old-style row: plan 2 waits for the brand, then the brand amount of plan 2
    const name = 'قدیم طرح د', id = await mk(name); const c = await pageConfirm(id, { ref: 1 }); oldStyle(id); const r0 = row(id); ok(r0.brand === 'ref' && r0.q7t === undefined, 'old-style, brand later', { brand: r0.brand });
    const s = await planSheet(id, 2); const r1 = row(id); ok(s.hidden && r1.pay.plater === 0 && r1.total === c.total && r1.q7t && r1.q7t.length === 1 && r1.q7t[0].t.it === c.alt.it, 'plan 2 picked: the total waits for the brand, amounts of plan 2 kept', { s, q7t: r1.q7t });
    const r = await h.call('staff', 'pl10Brand', { id, brand: 'it', total: c.by.it, parts: { S: 1, P: 0 } }); ok(r.ok === false && row(id).brand === 'ref', 'the Italian amount of plan 1 is refused for plan 2', r);
    const s2 = await brandSheet(id, 'it'); ok(s2.hidden && row(id).brand === 'it' && row(id).total === c.alt.it, 'the brand in the page: plan 2 with that brand', { s2, total: row(id).total, want: c.alt.it }); }

  { // 5) a row with q7t keeps the strict check: amounts sent by the page are not taken
    const name = 'تازه طرح', id = await mk(name); const c = await pageConfirm(id, {}); const q = await pageQ(id); q[1].t.ko = c.alt.ko + 2000000;
    const r = await h.call('staff', 'q7Plan', { id, pick: 2, total: c.alt.ko + 2000000, parts: { S: 1, P: 0 }, q7t: q }); ok(r.ok === false && row(id).pay.plater === 1 && row(id).q7t[1].t.ko === c.alt.ko, 'other amounts are refused; the stored ones stay', r);
    const s = await planSheet(id, 2); ok(s.hidden && row(id).total === c.alt.ko && !ev(id, 'q7Plan')[0].detail.includes('پیش از fa1'), 'the page pick takes the stored amount', { s, total: row(id).total }); }
  ok(!PE.length, 'no page errors', PE);
  console.log('screenshots: ' + SHOT);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
