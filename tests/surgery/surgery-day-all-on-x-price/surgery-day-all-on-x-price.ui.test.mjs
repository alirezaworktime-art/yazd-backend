// surgery-day-all-on-x-price.ui.test.mjs (UI + server): All on X done on the surgery day while the plan has none: its prosthesis = the plan's crown price × 1.7 per base (owner, 2026-12-22),
// not the unused All on X price in the plan. Sessions recorded earlier, and plans that have All on X themselves, keep their price; a correction keeps the recorded one.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total), sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) };
const OLDP = 19000000, CROWN = 11500000, NEW = 19550000;
const mk = async (nm, planAox, crown = CROWN) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.s.aox = Object.assign({}, d.s.aox, { price: String(OLDP), sel: planAox ? ['0:4'] : [] }); d.s.crw = Object.assign({}, d.s.crw, { price: crown ? String(crown) : '' }) });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
/* the surgery sheet: only All on X (upper, n bases) */
const only = (p, k) => p.evaluate(k => { PLAN_SECTIONS.forEach(x => { if (surgeryDay.s[x.id].sel) surgeryDay.s[x.id].sel = {}; if (surgeryDay.s[x.id].jc) surgeryDay.s[x.id].jc = {} }); surgeryDay.imp = {}; surgeryDay.need = {}; if (k) { const T = ['UR2', 'UR4', 'UR6', 'UL2', 'UL4', 'UL6'].slice(0, Number(k.split(':')[1])); surgeryDay.s.aox.sel = { [k]: true }; T.forEach(z => { surgeryDay.s.aox.sel[z] = true; surgeryDay.imp[z] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'heal', hs: '', rs: 'new' } }) } surgeryDay.dirty = true; renderSurg() }, k);
const openS = async (p, id) => { await p.evaluate(() => { showView('queue'); pollQueue(true) }); await W(1500); await p.evaluate(i => document.querySelector(`[data-qopen="${i}"]`).click(), id); await W(2300) };
const commit = async p => { await p.click('#srOk'); await W(2500); await p.evaluate(() => { $('sgDone').hidden = true }) };
const review = async p => { await p.click('#sgSave'); await W(700); return p.evaluate(() => { const o = { rev: !$('sgRev').hidden, msg: $('sgMsg').textContent, axp: pendingSessionReview && pendingSessionReview.ses.axp }; if (pendingSessionReview) { o.act = surgActual(surgeryDay.rec, pendingSessionReview.all); o.pr = surgActual.pr; o.diff = (calcSessionCostBySection(surgeryDay.rec, pendingSessionReview.all).aox || {}).done } return o }) };
try {
  const p = await login('surgery');
  const a = await mk('بیمار آل آن ایکس روز جراحی', false); await openS(p, a); await only(p, '0:4'); let v = await review(p);
  ok(v.rev && v.axp === NEW && v.pr === 4 * NEW, 'added on the surgery day: 4 × 11,500,000 × 1.7 = 78,200,000', v); ok(v.diff === v.act, 'the reception\'s cost difference uses the same price', v);
  const act = v.act; await commit(p); let S = sg(a); ok(S.sessions && S.sessions[0].axp === NEW && S.sessions[0].aox === undefined && S.actual === act, 'recorded with its price; the amount is the shown one', { axp: S.sessions && S.sessions[0].axp, a: S.actual, act });
  /* same-day edit: six bases, same price; the plan's crown price changed meanwhile does not move it */
  setData(a, d => { d.s.crw.price = '20000000' }); await p.evaluate(() => showView('queue')); await W(1500); await p.evaluate(i => document.querySelector(`[data-m42de="${i}"]`).click(), a); await W(2500); await only(p, '0:6'); v = await review(p);
  ok(v.rev && v.axp === NEW && v.pr === 6 * NEW, 'edited the same day: the recorded price stays, six bases', v); await commit(p); S = sg(a); ok(S.sessions.length === 1 && S.sessions[0].axp === NEW && S.actual === v.act, 'the edit is recorded', { n: S.sessions.length, a: S.actual, v });
  /* the plan has All on X: its own price; no crown price: the plan's price */
  const b = await mk('بیمار آل آن ایکس در طرح', true); await openS(p, b); await only(p, '0:4'); v = await review(p); ok(v.rev && v.axp === undefined && v.pr === 4 * OLDP, 'the plan has All on X: its price', v); await commit(p);
  const c = await mk('بیمار بدون قیمت روکش', false, 0); await openS(p, c); await only(p, '0:4'); v = await review(p); ok(v.rev && v.axp === undefined && v.pr === 4 * OLDP, 'no crown price in the plan: the plan\'s All on X price, never zero', v); await commit(p);
  const d = await mk('بیمار بدون آل آن ایکس', false); await openS(p, d); await p.evaluate(() => { ['UR6', 'LR6'].forEach(z => { surgeryDay.s.imp.sel[z] = true; surgeryDay.imp[z] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'heal', hs: '', rs: 'new' } }) }); v = await review(p); ok(v.rev && v.axp === undefined, 'a session without All on X carries no price', v); await p.evaluate(() => { pendingSessionReview = null; $('sgRev').hidden = true });
  /* a session recorded before this version (no axp) */
  const e = await mk('بیمار جلسه‌ی قدیمی آل آن ایکس', false); await openS(p, e); await only(p, '0:4'); v = await review(p); await commit(p); const old = v.act - 4 * (NEW - OLDP);
  { const s = sg(e); delete s.sessions[0].axp; s.actual = old; h.sql(`update plans set surg='${JSON.stringify(s).replace(/'/g, "''")}' where id='${e}'`) }
  await p.context().close(); const m = await login('manager');
  const fix = async (id, f) => { await m.evaluate(i => openFile(i, 'x'), id); await W(1800); await m.click('#pfActs [data-m43bfix]'); await W(2600); if (f) await m.evaluate(f); const v = await review(m); await commit(m); return v };
  v = await fix(e, () => { $('sg_by').value = 'دکتر اصلاح‌شده' }); S = sg(e); ok(v.axp === undefined && S.sessions[0].by === 'دکتر اصلاح‌شده' && S.sessions[0].axp === undefined && S.actual === old, 'an older session: a correction keeps its price and amount', { v, a: S.actual, old });
  const a1 = sg(a).actual; v = await fix(a, () => { $('sg_by').value = 'دکتر اصلاح‌شده' }); S = sg(a); ok(v.axp === NEW && S.sessions[0].axp === NEW && S.actual === a1, 'a new session corrected by the manager keeps its price and amount', { v, a: S.actual, a1 });
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
