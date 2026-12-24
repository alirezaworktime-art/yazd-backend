// brand-later-parts.ui.test.mjs (browser + server): the two parts of a plan (surgery, prosthesis) stored when the brand or the plan is chosen later at reception, or the
// payment terms change, are the ones a confirmation of the same plan stores: the cash discount only off the surgery part, the general discount split as the page does.
// The total does not change, and the payment asked before surgery follows the surgery part.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1366, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const row = id => { const x = h.sql(`select total, data, surg from plans where id='${id}'`)[0]; return { total: Number(x.total), d: JSON.parse(x.data), sg: JSON.parse(x.surg || '{}') } }, sg = id => row(id).sg, UP = 654321, KO = 12875000;
const setData = (id, f) => { const d = row(id).d; f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) };
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: A.uuid() });
/* an agreed plan: 4 implants of 12,875,000 = 51,500,000 and 4 crowns of 10,500,000; its stored total and parts are the page's */
const mk = async (nm, m, f, pc) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { Object.assign(d.pay, { unc: '0', cash: '', disc: '5', cs: '100' }); if (m) d.pay.exact = 1; else delete d.pay.exact; d.s.ext.sel = []; d.s.imp.sel = ['UR6', 'UR5', 'LR6', 'UL1']; d.s.imp.jc = {}; d.s.imp.bp.ko = String(KO); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { hlc: '0' }); f(d) });
  const t = await pc.evaluate(async id => { const j = await api('get', { id }), r = fromDoc(id, j.data), T = calcPlanTotals(r), k = getEffectiveBrand(r); return { t: planTotal(r), S: T.surg[k], P: T.pros, on: discOn(r) } }, id);
  setData(id, d => { d.parts = { S: t.t - t.P, P: t.P } }); h.sql(`update plans set total=${t.t} where id='${id}'`); return { id, ...t } };
const book = async (id, nm, amount) => { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); if (amount) await pay(id, amount); await h.must('staff', 'toSurgery', { id }) };
const V = [['', '', '40'], ['a', '3000000', '40'], ['a', '3000000', '100'], ['p', '7', '40'], ['a', '20000000', '0']], BP = { ir: '11000000', ko: '13000000', it: '21000000', rt: '21000000', sw: '22000000' };
const terms = (gdm, gdv, cp, cs) => d => { Object.assign(d.pay, { cs: cs || '100', cp, opt: '1' }, gdv ? { gdm, gdv, gdw: 'c', gdwhy: 'توافق' } : {}); Object.assign(d.s.imp.bp, BP) };
/* the page: total and the parts a confirmation of the stored plan stores (addPaidPartsToConfirm), with brand k; and what the sheets send */
const want = (p, id, k) => p.evaluate(async ([id, k]) => { const j = await api('get', { id }), r = fromDoc(id, j.data); if (k) r.brand = k; const t = planTotal(r), S = getSurgeryPartTotal(r), P = getProsthesisPartTotal(r); return { t, sent: { S, P }, parts: splitSurgeryProsthesisPaid(r, S, P, t) } }, [id, k]);
const has = (id, w) => { const r = row(id); return r.total === w.t && r.d.parts.S === w.parts.S && r.d.parts.P === w.parts.P && r.d.parts.S + r.d.parts.P === r.total };
let s, r, w;
try {
  const pc = await login('consultant'), pr = await login('staff');
  const brand = async (id, k) => { await pr.evaluate(async id => { const j = await api('get', { id }); openPatientBrandSheet(fromDoc(id, j.data)) }, id); await W(700); await pr.click(`#pl10BrSh [data-pl10br="${k}"]`); await W(2500); return pr.evaluate(() => { const o = document.getElementById('pl10BrMsg').textContent; document.querySelectorAll('#pl10BrSh,#pcSheet').forEach(x => { x.hidden = true }); return o }) };
  for (const m of [1, 0]) for (const [i, [gm, gd, cp]] of V.entries()) { const T = (m ? 'exact' : 'earlier') + ', discount ' + (gd || 'none') + (gm === 'p' ? '%' : '') + ', prosthesis cash ' + cp + '%: ', nm = 'بیمار برند ' + m + i;
    const x = await mk(nm, m, d => { terms(gm, gd, cp)(d); d.brand = 'ref'; d.pay.blater = 1 }, pc), id = x.id; w = await want(pr, id, 'ko'); s = await brand(id, 'ko'); r = row(id);
    ok(r.d.brand === 'ko' && has(id, w), T + 'brand chosen later: the parts of a confirmation', { s, t: r.total, parts: r.d.parts, w });
    if (i < 2) { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await pay(id, w.parts.S - 100000); s = await h.call('staff', 'toSurgery', { id }); ok(s.ok === false, T + 'part of the surgery part unpaid: asked before surgery', s); await pay(id, 100000); s = await h.call('staff', 'toSurgery', { id }); ok(s.ok === true, T + 'the surgery part paid: sent to surgery, nothing more asked', s) } }
  /* numbers by hand: 4 x 13,000,000 = 52,000,000 less 5% (2,600,000; earlier plans: 3,000,000) and 4 crowns of 10,500,000 */
  for (const [m, S] of [[1, 49400000], [0, 49000000]]) { const x = await mk('بیمار دستی ' + m, m, d => { terms('', '', '40')(d); d.brand = 'ref'; d.pay.blater = 1 }, pc); await h.call('staff', 'pl10Brand', { id: x.id, brand: 'ko', total: S + 42000000, parts: { S: 52000000, P: 42000000 } }); r = row(x.id); ok(r.total === S + 42000000 && r.d.parts.S === S && r.d.parts.P === 42000000, 'by hand: surgery ' + S + ', prosthesis 42,000,000', { t: r.total, p: r.d.parts }) }
  /* no cash discount: the parts as sent */
  { const x = await mk('بیمار بی‌تخفیف', 1, d => { terms('a', '3000000', '40', '50')(d); d.brand = 'ref'; d.pay.blater = 1 }, pc); w = await want(pr, x.id, 'it'); s = await brand(x.id, 'it'); ok(has(x.id, w), 'surgery part 50% cash: the parts of a confirmation', { s, p: row(x.id).d.parts, w }) }
  /* the plan chosen at reception */
  for (const m of [1, 0]) for (const [i, [gm, gd, cp]] of V.entries()) for (const n of [1, 2]) { const T = (m ? 'exact' : 'earlier') + ', discount ' + (gd || 'none') + (gm === 'p' ? '%' : '') + ', prosthesis cash ' + cp + '%: ';
    const x = await mk('بیمار طرح ' + m + i + n, m, d => { terms(gm, gd, cp)(d); d.brand = 'ko'; const s2 = JSON.parse(JSON.stringify(d.s)); s2.imp.sel = s2.imp.sel.concat(['UL6']); s2.crw.sel = s2.crw.sel.concat(['UL6']); d.alt = { mode: 'full', text: '' }; d.sx = [s2]; d.s2 = s2; d.pay.plater = 1; delete d.q7t }, pc), id = x.id;
    await pr.evaluate(async id => { const j = await api('get', { id }); alternativePlansPrintSheet(fromDoc(id, j.data)) }, id); await W(600); await pr.click(`#q7PlSh [data-q7pick="${n}"]`); await W(2500); s = await pr.evaluate(() => { const o = document.getElementById('q7PlMsg').textContent; document.querySelectorAll('#q7PlSh,#pl10BrSh,#pcSheet').forEach(x => { x.hidden = true }); return o });
    w = await want(pr, id); r = row(id); ok(!r.d.pay.plater && has(id, w) && (n === 1 ? r.total === x.t : r.total > x.t), T + 'plan ' + n + ' chosen at reception: the parts of a confirmation', { s, t: r.total, parts: r.d.parts, w }) }
  /* «نقدی کامل» and back to the consultant's terms */
  for (const m of [1, 0]) { const x = await mk('بیمار پرداخت ' + m, m, d => { terms('a', '3000000', '40', '50')(d); d.brand = 'ko' }, pc), id = x.id, w0 = await want(pr, id);
    for (const mode of ['cash', 'plan']) { const t = mode === 'plan' ? w0.t : w0.t - (m ? Math.round(w0.sent.S * .05) : Math.round(w0.sent.S * .05 / 1e6) * 1e6); s = await h.call('staff', 'm50PayMode', { id, mode, total: t, parts: w0.sent }); w = await want(pr, id); ok(s.ok && w.t === t && has(id, w), (m ? 'exact' : 'earlier') + ', payment terms «' + mode + '»: the parts of a confirmation', { s, p: row(id).d.parts, w }) } }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
