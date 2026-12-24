// draft-without-ucv.ui.test.mjs (UI): td4 #11 review — an edit draft written by an older page (no ucv) takes the edited session's own uncovery rule: the manager's
// correction (m43b) and the surgery login's same-day edit (m42d) of a session saved without ucv open with ucv 0, of a td4 session with ucv 1; a new session's draft takes 1.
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
const mk = async (nm, ucv) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.unc = UNC; d.s.imp = Object.assign({}, d.s.imp, { sel: TEETH.slice(), jc: {} }); d.s.ovd = Object.assign({}, d.s.ovd, { sel: [] }); });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id });
  const OLD = A.REC.queueAdd[0].req.id, q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = A.uuid(); q.finish = true; q.session.st = {}; q.session.s.ext.sel = []; q.session.fu = [];
  q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: TEETH.slice(), jc: {} }); q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: [] }); q.session.imp = {};
  TEETH.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' }; }); if (ucv) q.session.ucv = 1; else delete q.session.ucv; q.planned = T(id); q.actual = T(id);
  const r = await h.call('surgery', 'surgSave', q); ok(r.ok, nm + ': session saved', r); return id };
/* an older page: its edit draft has no ucv */
const oldPage = p => p.evaluate(() => { const s0 = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { try { if (k === getSurgeryDraftKey(surgeryDay && surgeryDay.id || '') || /surg|sg/i.test(k)) { const o = JSON.parse(v); if (o && typeof o === 'object' && 'ucv' in o) { delete o.ucv; v = JSON.stringify(o); } } } catch (e) { } return s0.call(this, k, v) }; });
try {
  const A0 = await mk('بیمار پیش‌نویس قدیمی', false), A1 = await mk('بیمار پیش‌نویس تازه', true), B0 = await mk('بیمار ویرایش قدیمی', false), B1 = await mk('بیمار ویرایش تازه', true);
  const pm = await login('manager'); await oldPage(pm);
  for (const [id, want] of [[A0, 0], [A1, 1]]) { await pm.evaluate(i => openFile(i, 'x'), id); await W(1800); await pm.click('#pfActs [data-m43bfix]'); await W(2800);
    const s = await pm.evaluate(() => ({ edit: !!surgerySessionCorrection.edit, ucv: surgeryDay.ucv })); ok(s.edit && s.ucv === want, 'manager correction, draft without ucv: the session\'s own rule (' + want + ')', s);
    await pm.evaluate(() => showView('queue')); await W(600); }
  await pm.context().close();
  const ps = await login('surgery'); await oldPage(ps);
  for (const [id, want] of [[B0, 0], [B1, 1]]) { await ps.evaluate(i => editSameDaySession(i, 1), id); await W(2800);
    const s = await ps.evaluate(() => ({ edit: !!sameDaySessions.edit, ucv: surgeryDay.ucv })); ok(s.edit && s.ucv === want, 'same-day edit, draft without ucv: the session\'s own rule (' + want + ')', s);
    await ps.evaluate(() => showView('queue')); await W(600); }
  /* a new session's draft without ucv takes 1 */
  const n2 = 'بیمار جلسه‌ی تازه‌ی پیش‌نویس', id2 = await h.add(n2); await h.plan(id2, n2); await h.confirm(id2, n2, 'book'); const tk2 = h.tasks(id2).find(t => t.kind === 'book'); await h.appt(id2, n2, 'surg', h.today(), tk2.id); await h.must('consultant', 'payAdd', { id: id2, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id2), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id: id2 });
  await ps.evaluate(id => { localStorage.setItem(getSurgeryDraftKey(id), JSON.stringify({ d: toJalaliDate(new Date()).slash, n: 0, s: {}, imp: {}, unc: 3 })); }, id2);
  await ps.evaluate(() => pollQueue(true)); await W(1500); await ps.evaluate(i => document.querySelector(`[data-qopen="${i}"]`).click(), id2); await W(2500);
  const s = await ps.evaluate(() => ({ ucv: surgeryDay.ucv, edit: !!sameDaySessions.edit })); ok(s.ucv === 1 && !s.edit, 'a new session\'s draft without ucv takes 1', s);
  await ps.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
