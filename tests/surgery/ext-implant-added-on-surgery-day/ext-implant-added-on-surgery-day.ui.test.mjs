// ext-implant-added-on-surgery-day.ui.test.mjs (UI + server): EXT IMPLANT teeth added on the surgery day to an agreed plan without its price (owner, 2026-12-27: 2,000,000 per tooth):
// the review amount, the recorded cost, the reception's difference, the manager's file and the invoice are the same; corrections, a later tariff and sessions recorded before keep their amount
import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const row = id => h.sql(`select * from plans where id='${id}'`)[0], T = id => Number(row(id).total), sg = id => JSON.parse(row(id).surg || '{}'), J = x => JSON.stringify(x), P = 2000000;
const put = (id, col, v) => h.sql(`update plans set ${col}='${J(v).replace(/'/g, "''")}' where id='${id}'`);
const inv = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]')).filter(l => /^EXT IMPLANT/.test(l.name)).reduce((a, l) => a + Number(l.amt), 0);
const mk = async (nm, exi) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const d = JSON.parse(row(id).data); d.s.exi = exi; put(id, 'data', d);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const openS = async (p, id) => { await p.evaluate(() => { showView('queue'); pollQueue(true) }); await W(1500); await p.evaluate(i => document.querySelector(`[data-qopen="${i}"]`).click(), id); await W(2300) };
/* only these EXT IMPLANT teeth; redo: an implant put again on this one */
const only = (p, K, redo) => p.evaluate(([K, redo]) => { PLAN_SECTIONS.forEach(x => { if (surgeryDay.s[x.id].sel) surgeryDay.s[x.id].sel = {}; if (surgeryDay.s[x.id].jc) surgeryDay.s[x.id].jc = {} }); surgeryDay.imp = {}; surgeryDay.need = {}; K.forEach(k => { surgeryDay.s.exi.sel[k] = true });
  if (redo) { surgeryDay.s.imp.sel[redo] = true; surgeryDay.imp[redo] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'cover', hs: '', rs: 'redo' } } $('sg_fin').checked = true; surgeryDay.dirty = true; renderSurg() }, [K, redo]);
const review = async p => { await p.click('#sgSave'); await W(700); return p.evaluate(() => { const R = pendingSessionReview, o = { rev: !$('sgRev').hidden, msg: $('sgMsg').textContent, exa: R && R.ses.exa }; if (R) { const c = L => surgActual(surgeryDay.rec, L), none = JSON.parse(JSON.stringify(R.ses)); none.s.exi.sel = []; delete none.exa; o.act = c(R.all); o.exi = o.act - c(surgeryDay.prev.concat([none])); o.diff = (calcSessionCostBySection(surgeryDay.rec, R.all).exi || {}).done } return o }) };
const commit = async p => { await p.click('#srOk'); await W(2500); const e = await p.evaluate(() => { const m = $('sgRev').hidden ? '' : $('srMsg').textContent; $('sgDone').hidden = true; return m }); if (e) ok(false, 'the session is recorded', e) };
const tariff = async v => { const st = JSON.parse((h.sql(`select v from kv where k='settings'`)[0] || {}).v || '{}'); st.prices = Object.assign({}, st.prices, { exi_start: { price: v } }); await h.must('manager', 'settings', { settings: st }); await h.call('manager', 'm14Cat', {}) };
try {
  let p = await login('surgery'), v, S; const NO = { sel: [], price: '' };
  const a = await mk('بیمار افزوده در جراحی', { sel: ['UL8'], price: '' }), t0 = T(a); await openS(p, a); await only(p, ['UL8', 'UR5', 'UR6']); v = await review(p);
  ok(v.rev && J(v.exa) === J({ p: P, k: ['UR5', 'UR6'] }) && v.exi === 2 * P && v.diff === 2 * P, 'two teeth added: 2 × 2,000,000; the tooth of the plan stays in the agreed amount', v);
  if (process.env.OUT) await p.screenshot({ path: path.join(process.env.OUT, 'exi-review.png') });
  await commit(p); S = sg(a); ok(S.actual === v.act && T(a) === t0 && J(S.sessions[0].exa) === J(v.exa), 'recorded: the amount on the page, the agreed total as it was', { a: S.actual, v, t: T(a), t0 });
  /* the tariff changes; the same-day edit with one more tooth keeps the recorded price */
  await tariff('3,000,000'); await p.context().close(); p = await login('surgery'); await p.evaluate(i => document.querySelector(`[data-m42de="${i}"]`).click(), a); await W(2500); await only(p, ['UR5', 'UR6', 'LL6']); v = await review(p);
  ok(v.rev && v.exa.p === P && v.exa.k.length === 3 && v.exi === 3 * P, 'edited the same day after a tariff change: the recorded price, three teeth', v); await commit(p); ok(sg(a).actual === v.act && inv(a) === 3 * P, 'the cost and the invoice are the same', { a: sg(a).actual, v, i: inv(a) });
  /* a new patient: the manager's tariff of now; a second session */
  const b = await mk('بیمار تعرفه‌ی تازه', NO); await openS(p, b); await only(p, ['UR5']); await p.evaluate(() => { $('sg_fin').checked = false }); v = await review(p); ok(v.exa && v.exa.p === 3000000 && v.exi === 3000000, 'the surgery login charges the manager\'s starting price', v); await commit(p);
  await h.must('staff', 'toSurgery', { id: b }); await openS(p, b); await only(p, ['UR6']); v = await review(p); const s2 = v.act; ok(v.exi === 3000000 && v.diff === 6000000, 'a second session adds its own tooth', v); await commit(p); ok(sg(b).sessions.length === 2 && sg(b).actual === s2 && inv(b) === 6000000, 'both sessions in the cost and the invoice', { a: sg(b).actual, s2, i: inv(b) });
  const c = await mk('بیمار قیمت طرح', { sel: ['UR5'], price: '6,000,000' }); await openS(p, c); await only(p, ['UR5', 'UR6']); v = await review(p); ok(v.rev && !v.exa && v.exi === 12000000, 'a plan with a price keeps its own', v); await commit(p); ok(inv(c) === 12000000, 'and its invoice', inv(c));
  const d = await mk('بیمار کاشت مجدد', NO); await openS(p, d); await only(p, ['UR5'], 'UR5'); v = await review(p); ok(v.exa && v.exi === 1500000, 'a re-implanted tooth: half of it', v); await commit(p); ok(inv(d) === 1500000 && sg(d).actual === v.act, 'half on the invoice too', { i: inv(d), a: sg(d).actual });
  /* a session kept on the device by the page from before this rule: counted again when it is sent */
  const e = await mk('بیمار نسخه‌ی قبلی', NO); await openS(p, e); await only(p, ['UR5']); v = await review(p);
  const r = await p.evaluate(async () => { const R = pendingSessionReview, ses = JSON.parse(JSON.stringify(R.ses)); delete ses.exa; const S = surgeryDay; await recordSurgerySession({ id: S.id, session: ses, finish: true, ...surgerySaveAmounts(S.rec, [ses]), pm: 1, cnt: 2, exact: countedExact(S.rec), brand: S.rec.brand, seen: { s: [] }, sendId: uuid() }, {}, api); surgeryDay.dirty = false; pendingSessionReview = null; $('sgRev').hidden = true; showView('queue'); return 1 });
  ok(r && sg(e).sessions[0].exa.p === 3000000 && sg(e).actual === v.act && inv(e) === 3000000, 'a session waiting from the older page gets the price when it is sent', { s: sg(e).sessions, a: sg(e).actual, v });
  /* recorded before this rule: nothing for the tooth, the list price on the invoice */
  const f = await mk('بیمار جلسه‌ی قدیمی', NO); await openS(p, f); await only(p, ['UR5']); v = await review(p); await commit(p); const was = v.act - 3000000; S = sg(f); delete S.sessions[0].exa; S.actual = was; S.diff = was - S.planned; put(f, 'surg', S);
  await p.context().close(); const m = await login('manager');
  const fix = async (id, K) => { await m.evaluate(i => openFile(i, 'x'), id); await W(1800); await m.click('#pfActs [data-m43bfix]'); await W(2600); await m.evaluate(K => { $('sg_by').value = 'دکتر اصلاح‌شده'; if (K) { K.forEach(k => { surgeryDay.s.exi.sel[k] = true }); surgeryDay.dirty = true; renderSurg() } }, K); const v = await review(m); await commit(m); return v };
  await tariff('2,000,000'); await m.reload(); await W(3000);
  const i0 = inv(f); v = await fix(f); S = sg(f); ok(!v.exa && !S.sessions[0].exa && S.actual === was && S.sessions[0].by === 'دکتر اصلاح‌شده', 'an older session corrected: its amount stays', { v, a: S.actual, was, i0, i: inv(f) });
  v = await fix(f, ['UR6']); S = sg(f); ok(v.exa && v.exa.k.join() === 'UR6' && S.actual === was + P, 'a tooth added by the correction: only that one, 2,000,000', { v, a: S.actual, was });
  const a1 = sg(a).actual; v = await fix(a); ok(v.exa.p === P && sg(a).actual === a1 && inv(a) === 3 * P, 'a new session corrected by the manager keeps its price, amount and invoice', { v, a: sg(a).actual, a1, i: inv(a) });
  /* the settlement sheet of the reception names it */
  const c0 = await m.evaluate(async id => { const j = await api('get', { id }), rec = fromDoc(id, j.data), ses = j.surg.sessions, C = calcSessionCostBySection(rec, ses).exi; return { C, net: Math.round(surgeryNetAfterCashDiscount(rec, surgActual(rec, ses))), a: j.surg.actual, cost: j.bal && j.bal.cost } }, b);
  ok(c0.C && c0.C.plan === 0 && c0.C.done === 6000000 && c0.net === c0.a, 'the settlement sheet: EXT IMPLANT 0 in the plan, 6,000,000 done; counted again the cost is the recorded one', c0);
  /* the settlement when the recount of the page differs from the recorded cost: the consultant, and the reception for a cost the server estimated (est) */
  await m.context().close();
  for (const [role, off, est] of [['consultant', 3000000, 0], ['staff', 500000, 1]]) { const q = await login('surgery'), g = await mk('بیمار تسویه ' + role, NO); await openS(q, g); await only(q, ['UR5']); v = await review(q); await commit(q); await q.context().close();
    const right = sg(g).actual; S = sg(g); S.actual = right + off; S.diff = S.actual - S.planned; if (est) S.est = 1; put(g, 'surg', S); h.sql(`update plans set settle='pending' where id='${g}'`);
    const w = await login(role), x = await w.evaluate(async id => { try { return await api('settleDone', { id, refund: null, note: '', pays: [], by: 'م' }) } catch (e) { return { err: e.message } } }, g); await w.context().close();
    ok(x.ok && row(g).settle === 'done' && sg(g).actual === right && right === v.act, role + ': a file with an added tooth is settled, its cost counted again', { x, s: row(g).settle, a: sg(g).actual, right }) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
