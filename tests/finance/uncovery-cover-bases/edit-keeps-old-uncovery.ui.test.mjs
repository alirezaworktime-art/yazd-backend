// edit-keeps-old-uncovery.ui.test.mjs (UI + server): td4 #11 — old data keeps billing as before: a session saved without ucv (td3: uncovery on every base; here 4 healing + 2 cover at
// 500,000) corrected by the manager («اصلاح جلسه‌ی جراحی», m43b) with only the surgeon's name changed keeps sg.actual, its uncovery rule (no ucv) and the invoice «آنکاوری» × 6;
// a brand-new session of another patient gets ucv: 1. The same-day edit (surgery login) writes the same draft, so it keeps the rule too.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const UNC = 500000, TEETH = ['UR6', 'UR5', 'UR4', 'UL4', 'UL5', 'UL6'], HT = { UR6: 'cover', UR5: 'cover', UR4: 'heal', UL4: 'heal', UL5: 'heal', UL6: 'heal' };
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const unc = id => { const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) if (l.name === 'آنکاوری') L.push({ q: Number(l.qty), amt: Number(l.amt) }); return L };
try {
  const nm = 'بیمار اصلاح جلسه‌ی قدیمی', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.unc = UNC; d.s.imp = Object.assign({}, d.s.imp, { sel: TEETH.slice(), jc: {} }); d.s.ovd = Object.assign({}, d.s.ovd, { sel: [] }); });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id });
  /* the td3-era session: no ucv, every base with uncovery; its recorded amount = the plan total */
  const OLD = A.REC.queueAdd[0].req.id, q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = A.uuid(); q.finish = true; q.session.st = {}; q.session.s.ext.sel = []; q.session.fu = [];
  q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: TEETH.slice(), jc: {} }); q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: [] }); q.session.imp = {};
  TEETH.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' }; }); delete q.session.ucv; q.planned = T(id); q.actual = T(id) - 21000000;
  let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'old-shape session saved', r); await h.must('accountant', 'finSync', {});
  const a0 = sg(id).actual, u0 = unc(id); ok(u0.length === 1 && u0[0].q === 6, 'before: «آنکاوری» × 6 (every base, no ucv)', u0);
  /* the manager corrects only the surgeon's name */
  const p = await login('manager'); await p.evaluate(i => openFile(i, 'x'), id); await W(1800); await p.click('#pfActs [data-m43bfix]'); await W(2800);
  let s = await p.evaluate(() => ({ edit: !!surgerySessionCorrection.edit, ucv: surgeryDay.ucv, by: $('sg_by').value }));
  ok(s.edit && s.ucv === 0, 'the correction sheet keeps the session\'s old uncovery rule (ucv 0)', s);
  await p.evaluate(() => { $('sg_by').value = 'دکتر اصلاح‌شده'; }); await p.click('#sgSave'); await W(800);
  s = await p.evaluate(() => ({ rev: !$('sgRev').hidden, msg: $('sgMsg').textContent, ses: pendingSessionReview && pendingSessionReview.ses ? { ucv: pendingSessionReview.ses.ucv, by: pendingSessionReview.ses.by } : null }));
  ok(s.rev && s.ses && s.ses.ucv === undefined && s.ses.by === 'دکتر اصلاح‌شده', 'the corrected session is sent without ucv', s);
  await p.click('#srOk'); await W(2500); await h.must('accountant', 'finSync', {});
  const S1 = sg(id).sessions[0]; ok(S1.by === 'دکتر اصلاح‌شده' && S1.ucv === undefined, 'the correction is recorded, still without ucv', { by: S1.by, ucv: S1.ucv });
  ok(sg(id).actual === a0, 'sg.actual unchanged by a name-only correction', { before: a0, after: sg(id).actual });
  const u1 = unc(id); ok(u1.length === 1 && u1[0].q === 6 && u1[0].amt === u0[0].amt, 'the invoice «آنکاوری» stays × 6', { u0, u1 });
  await p.context().close();
  /* a brand-new session (another patient) gets ucv: 1 */
  const n2 = 'بیمار جلسه‌ی تازه', id2 = await h.add(n2); await h.plan(id2, n2); await h.confirm(id2, n2, 'book'); const tk2 = h.tasks(id2).find(t => t.kind === 'book'); await h.appt(id2, n2, 'surg', h.today(), tk2.id); await h.must('consultant', 'payAdd', { id: id2, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id2), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id: id2 });
  const ps = await login('surgery'); await ps.evaluate(() => pollQueue(true)); await W(1500); await ps.evaluate(i => document.querySelector(`[data-qopen="${i}"]`).click(), id2); await W(2500);
  s = await ps.evaluate(() => ({ ucv: surgeryDay.ucv, f: (() => { const o = buildSurgeryDraft(); return o.ucv })() })); ok(s.f === 1, 'a new session\'s draft carries ucv 1', s);
  await ps.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
