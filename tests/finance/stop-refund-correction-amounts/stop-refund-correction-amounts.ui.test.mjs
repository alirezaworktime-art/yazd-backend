// stop-refund-correction-amounts.ui.test.mjs (server, then the page): amounts that must stay right when something happened in between.
// 1 a stopped surgery with «سایر خدمات» asks and waives the work once; 2 an open refund is netted only against what the patient still owes;
// 3 the cheques of the plan deleted from the file can be registered again, once, and the page says what was really recorded;
// 4 a new surgery session saved from a sheet opened before a correction of an earlier session keeps the amount of that correction.
// Run: node scripts/run-test.mjs tests/finance/stop-refund-correction-amounts/stop-refund-correction-amounts.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const h = await A.start(), OLD = REC.surgSave[0].req.id, W = ms => new Promise(r => setTimeout(r, ms)), PE = [];
const row = id => h.sql(`select total, settle, queue, surg, data from plans where id='${id}'`)[0], sg = id => JSON.parse(row(id).surg), copy = x => JSON.parse(JSON.stringify(x));
const set = q => { try { h.sql(q) } catch (e) { if (!/no.*(row|result|column)|not return/i.test(String(e))) throw e } };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const refunds = id => h.sql(`select amount, st from refunds where plan='${id}' order by at`);
const pay = (id, amount, part = 's') => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const ready = async (name, paid) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  const T = Number(row(id).total); if (paid) await pay(id, paid(T)); await h.must('staff', 'q9Allow', { id, reason: 'تأیید مدیریت در آزمون' }); await h.must('staff', 'toSurgery', { id }); return { id, T, name } };
const body = (p, teeth, actual, x = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(p.id)); delete q.action; const im = Object.values(q.session.imp)[0]; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = !!x.finish; q.pm = 1; q.planned = p.T; q.actual = actual;
  if (teeth) { q.session.s.ext.sel = []; q.session.st = {}; q.session.s.imp.sel = teeth; q.session.imp = Object.fromEntries(teeth.map(t => [t, copy(im)])) } if (x.prs !== undefined) q.prs = x.prs; Object.assign(q.session, x.ses); if (x.seen) q.seen = x.seen; return q };
const marks = id => (sg(id).sessions || []).map(s => (s.savedAt || '') + '|' + ((s.edited || {}).at || ''));
const again = id => h.must('staff', 'toSurgery', { id, payAck: 'ادامه‌ی جراحی در آزمون' });
try {
  /* ---- 1 */
  for (const mode of ['waive', 'collect']) { const p = await ready('توقف ' + mode); await h.must('surgery', 'surgSave', body(p, null, 14500000, { prs: 0, ses: { oth: [{ t: 'خدمت دیگر', amt: 2000000 }] } }));
    const ask = await h.call('staff', 'surgStop', { id: p.id, by: 'منشی', note: 'ادامه نداد' }); ok(/^EX1\|14500000\|/.test(ask.error || ''), '1 the stop asks for the work once: 14,500,000 (' + mode + ')', ask);
    const r = await h.call('staff', 'surgStop', { id: p.id, by: 'منشی', note: 'ادامه نداد', ex1: { mode, due: h.today(), note: 'آزمون' } }), b = await bal(p.id);
    if (mode === 'waive') ok(r.ok && sg(p.id).waived === 14500000 && b.rest === 0 && !(b.credit > 0), '1 waived: balance 0, no credit', { r, w: sg(p.id).waived, b }); else ok(r.ok && b.rest === 14500000, '1 to collect: 14,500,000', { r, b }); }

  /* ---- 2: a difference of 5,000,000 (2 healings of 1,000,000 + other work) */
  const operated = async (name, paid) => { const p = await ready(name, paid); const d = JSON.parse(row(p.id).data); d.h.iOnly = 1; d.s.imp.ip = { ioh: '1,000,000' }; set(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${p.id}'`);
    await h.must('surgery', 'surgSave', body(p, null, p.T + 5000000, { finish: true, ses: { hl: 2 } })); return p };
  const settle = (id, x = {}) => h.call('staff', 'settleDone', { id, by: 'م', sendId: uuid(), ...x }), openC = id => h.tasks(id).filter(t => t.kind === 'collect' && !Number(t.done));
  const older = id => set(`update plans set settle='pending', surg=json_set(surg,'$.settledDiff',0) where id='${id}' and settle='done'`); /* a file of before the payment form settled a paid difference (nine1) */
  const back = id => h.must('staff', 'hlReturn', { id, n: 2, by: 'پذیرش', sendId: uuid() });
  { const p = await operated('استرداد یک', T => T); await pay(p.id, 5000000); older(p.id); ok(row(p.id).settle === 'pending' && (await bal(p.id)).rest === 0, '2 setup: all paid through the payments form, the settlement is still open', await bal(p.id));
    const r = await back(p.id); ok(r.refund === 2000000 && row(p.id).settle === 'pending', '2 setup: the two healings returned open a refund of 2,000,000', r);
    let s = await settle(p.id, { pays: [{ kind: 'cash', amount: 1000000 }] }); ok(!s.ok && /لازم نیست/.test(s.error || '') && row(p.id).settle === 'pending', '2 nothing is owed: money is not taken again', s);
    s = await settle(p.id); const b = await bal(p.id); ok(s.ok && row(p.id).settle === 'done' && !(s.fx7net > 0), '2 the settlement closes without money', s);
    ok(refunds(p.id).length === 1 && refunds(p.id)[0].st === 'open' && refunds(p.id)[0].amount === 2000000 && b.rfOpen === 2000000 && b.rest === -2000000, '2 the refund stays open', { f: refunds(p.id), b }); ok(!openC(p.id).length, '2 no task to collect money that is not owed', openC(p.id)); }
  /* the page of the consultant and reception also sends the cost it counted (actual) */
  { const p = await operated('استرداد صفحه', T => T + 4000000); await pay(p.id, 500000); older(p.id); await back(p.id); const act = sg(p.id).actual, m = amount => ({ actual: act, pays: [{ kind: 'cash', amount }] }), f0 = refunds(p.id)[0].amount; ok(f0 === 1500000, '2 setup: 1,500,000 comes back', f0);
    let s = await settle(p.id, m(3000000)); ok(!s.ok && /لازم نیست/.test(s.error || '') && row(p.id).settle === 'pending', '2 the page: money is not taken again', s);
    s = await settle(p.id, { actual: act, waive: { amount: 3000000, note: 'آزمون' } }); ok(!s.ok && !sg(p.id).waived, '2 the page: nor waived', s);
    set(`update pays set amount=amount-1000000 where plan='${p.id}' and amount>=4000000`); s = await settle(p.id, m(1500000)); ok(!s.ok && /فقط 1000000 /.test(s.error || ''), '2 the page: only the part not paid', s);
    s = await settle(p.id, m(1000000)); const b = await bal(p.id); ok(s.ok && row(p.id).settle === 'done' && b.rest === -1500000 && b.rfOpen === 1500000 && !(b.credit > 0) && !openC(p.id).length, '2 the page: that part is taken, the refund stays his', [s, b]); }
  { const p = await operated('استرداد دو', T => T + 4000000); await h.must('staff', 'hlReturn', { id: p.id, n: 2, by: 'پذیرش', sendId: uuid() }); ok(refunds(p.id)[0].amount === 1000000, '2 setup: 4,000,000 of 5,000,000 was paid, 1,000,000 comes back', refunds(p.id));
    const s = await settle(p.id); ok(s.ok && refunds(p.id)[0].st === 'open' && refunds(p.id)[0].amount === 1000000 && (await bal(p.id)).rest === -1000000, '2 partly paid: his own money is not taken for it either', [s, refunds(p.id)]); }
  { /* an open refund and new extra work not paid: netted as before */
    const p = await ready('استرداد سه', T => T + 2000000); set(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('rf-t3','${p.id}','x',2000000,'','open','م','${new Date().toISOString()}','','','','')`);
    const r = await h.must('surgery', 'surgSave', body(p, null, p.T + 5000000, { finish: true })); ok(r.fx7net === 2000000 && r.settle === 'pending' && refunds(p.id)[0].st === 'cancel' && (await bal(p.id)).rest === 3000000, '2 unchanged: extra work not paid takes the open refund, 3,000,000 is left', [r, refunds(p.id)]); }
  { /* the same, part of the extra work paid before the netting */
    const p = await ready('استرداد چهار', T => T + 6000000); set(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('rf-t4','${p.id}','x',2000000,'','open','م','${new Date().toISOString()}','','','','')`);
    const r = await h.must('surgery', 'surgSave', body(p, null, p.T + 5000000, { finish: true })); ok(r.fx7net === 1000000 && refunds(p.id)[0].st === 'open' && refunds(p.id)[0].amount === 1000000, '2 only the 1,000,000 not covered by his payments is netted', [r, refunds(p.id)]); }

  /* ---- 4 (server) */
  const fix = (id, actual, x = {}) => { const g = sg(id), s = copy(g.sessions[0]); s.note = 'اصلاح‌شده'; return h.must('manager', 'surgFix', { id, n: 1, session: s, actual, by: 'مدیر', sendId: uuid(), ...x }) };
  const two = async name => { const p = await ready(name, T => T); await h.must('surgery', 'surgSave', body(p, ['LR6', 'UR6'], 20000000, { prs: 1000000 })); await again(p.id); return p };
  { const p = await two('اصلاح یک'), seen = { s: marks(p.id) }; await fix(p.id, 22000000, { prs: 1500000 }); const q = body(p, ['UL6'], 36000000, { prs: 3000000, seen, finish: true }), r = await h.call('surgery', 'surgSave', q), g = sg(p.id);
    ok(r.ok && g.actual === 38000000 && g.sessions.length === 2 && g.sessions[0].note === 'اصلاح‌شده', '4 the session is recorded and the correction keeps its 2,000,000', [r, g.actual]); ok(g.prs === 3500000, '4 and its part of the prosthesis share', g.prs);
    ok(g.diff === 38000000 - p.T && r.settle === 'pending', '4 the difference and the settlement follow', [g.diff, r.settle]);
    const r2 = await h.call('surgery', 'surgSave', q); ok(r2.ok && sg(p.id).sessions.length === 2 && sg(p.id).actual === 38000000, '4 the same send again: one session, the same amount', [r2, sg(p.id).actual]);
    await h.must('surgery', 'surgEdit', Object.assign(body(p, ['UL6'], 38000000, { prs: 3500000, seen: { s: marks(p.id) }, finish: true }), { n: 2 })); ok(sg(p.id).actual === 38000000, '4 a later edit sheet knows the correction: not added twice', sg(p.id).actual);
    const f = await h.call('surgery', 'get', { id: p.id }); ok(!/fixd|fixl/.test(JSON.stringify(f)), '4 the surgery login is not shown the amounts moved', 0); }
  { const p = await two('اصلاح دو'), old = { s: marks(p.id) }; await fix(p.id, 23000000); const mid = { s: marks(p.id) }; await fix(p.id, 21000000); await h.must('surgery', 'surgSave', body(p, ['UL6'], 39000000, { prs: 0, seen: mid })); ok(sg(p.id).actual === 37000000, '4 opened between two corrections: only the later one is added (−2,000,000)', [old, sg(p.id).actual]); }
  { const p = await two('اصلاح سه'); await fix(p.id, 22000000); await h.must('surgery', 'surgSave', body(p, ['UL6'], 38000000, { prs: 0, seen: { s: marks(p.id) } })); ok(sg(p.id).actual === 38000000, '4 opened after the correction: nothing is added', sg(p.id).actual); }
  { const p = await two('اصلاح چهار'); await fix(p.id, 22000000); await h.must('surgery', 'surgSave', body(p, ['UL6'], 36000000, { prs: 0 })); ok(sg(p.id).actual === 36000000, '4 an older page that says nothing: as before', sg(p.id).actual); }

  { /* the visit was cancelled and session 1 edited twice the same day, before the sheet of the new session was sent */
    const p = await two('اصلاح پنج'), seen = { s: marks(p.id) }; await fix(p.id, 21000000); await h.must('staff', 'fx5SurgCancel', { id: p.id, reason: 'امروز انجام نشد', by: 'م', sendId: uuid() });
    for (const a of [23000000, 24000000]) await h.must('surgery', 'surgEdit', Object.assign(body(p, ['LR6', 'UR6'], a, { prs: 1000000, seen: { s: marks(p.id) } }), { n: 1 })); await again(p.id);
    await h.must('surgery', 'surgSave', body(p, ['UL6'], 36000000, { prs: 0, seen })); ok(sg(p.id).actual === 40000000, '4 same-day edits of the earlier session are kept like corrections (+4,000,000)', [sg(p.id).actual, sg(p.id).fixl]); await again(p.id);
    await h.must('surgery', 'surgSave', body(p, ['LL6'], 50000000, { prs: 0, seen: { s: marks(p.id) } })); ok(sg(p.id).actual === 50000000, '4 and not added to a sheet opened after them', sg(p.id).actual); }

  /* ---- the page */
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  try {
    const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
      await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { c, p } };
    /* 4: the new-session sheet says what it was opened from */
    { const x = await two('اصلاح برگه'), { c, p } = await login('surgery'); const imp = body(x, ['UL6'], 0).session;
      const open = await p.evaluate(name => { openRoleTile('surg'); const q = queueItems.find(q => q.name === name); if (q) openSurg(q); return !!q }, x.name); ok(open, 'setup: the sheet of the second session'); const a0 = sg(x.id).actual;
      /* a correction moves the recorded amount by exactly what it changes in the page's formula (surgery-session-edit.js), so it is one with real work: «سایر خدمات» 2,000,000 */
      await fix(x.id, a0 + 2000000, { session: Object.assign(copy(sg(x.id).sessions[0]), { note: 'اصلاح‌شده', oth: [{ t: 'خدمت دیگر', amt: 2000000 }] }) });
      let sent = null; p.on('request', r => { try { const j = JSON.parse(r.postData() || '{}'); if (j.action === 'surgSave') sent = sent || j } catch (e) { } });
      await p.evaluate(async s => { pendingSessionReview = { ses: s, fin: false, all: surgeryDay.prev.concat([s]) }; await surgCommit(document.createElement('button')) }, imp); await W(1500);
      ok(sent && sg(x.id).sessions.length === 2 && sg(x.id).actual === Number(sent.actual) + 2000000, '4 the page: saved, with the correction made while the sheet was open', [sent && sent.actual, sg(x.id).actual, sent && sent.seen]); await c.close(); }
    /* 3: the cheques of the plan */
    { const id = await h.add('چک طرح'); await h.plan(id, 'چک طرح'); await h.confirm(id, 'چک طرح', 'book'); const { c, p } = await login('consultant');
      const chq = () => h.sql(`select id, part, amount, due, no, bank from pays where plan='${id}' and kind='chq' and st<>'del' order by id`);
      const sheet = async () => { await p.evaluate(async id => { $('cqSheet') && ($('cqSheet').hidden = true); openFile(id, 'چک طرح', 'pay') }, id); await W(2000); await p.evaluate(() => openChqPlan()); await W(300);
        for (const pt of ['s', 'p']) if (await p.$(`#cqSheet [data-cqf="${pt}"]`)) await p.fill(`#cqSheet [data-cqf="${pt}"]`, await p.evaluate(() => formatJalaliDay(shiftJalaliMonths(getTehranDayIso(), 1))));
        return p.evaluate(() => listChequePlanRows().filter(x => !x.rec).length) };
      const fill = async no0 => { const L = await p.$$('#cqSheet [data-cqno]'); for (let i = 0; i < L.length; i++) await L[i].fill(String(no0 + i)); if (await p.$('#cqBank')) { await p.selectOption('#cqBank', { index: 1 }); await p.click('#cqSheet [data-cqct="sayad"]'); await p.locator('#cqSheet [data-cqpe]').first().click(); } return L.length };
      const press = async () => { await p.click('#cqReg'); await W(1300 + 400 * n); return p.evaluate(() => ({ cls: $('cqMsg').className, t: $('cqMsg').textContent, toast: $('toast').textContent })) };
      let n = await sheet(); ok(n > 1, '3 setup: the plan has cheques to register', n);
      await p.setViewportSize({ width: 390, height: 844 }); const vw = await p.evaluate(() => [$('cqBody').scrollWidth, $('cqBody').clientWidth, ...[...document.querySelectorAll('#cqBody [data-cqp]')].map(b => b.getBoundingClientRect().left)]); ok(vw[0] <= vw[1] && vw.slice(2).every(x => x >= 0), '3 on a phone the whole row is in view', vw); await p.setViewportSize({ width: 1280, height: 900 });
      let m = await press(); ok(!chq().length && /err/.test(m.cls) && /شماره/.test(m.t), '3 without the cheque numbers: a message, nothing recorded', m);
      ok(await fill(1000) === n, '3 a number for every new cheque'); m = await press(); const first = chq(); ok(first.length === n && first.every(r => r.no && r.bank), '3 all are recorded with number and bank', [m, first]);
      for (const r of first) await h.must('accountant', 'paySet', { pid: r.id, st: 'del', note: 'اشتباه', sendId: uuid() }); ok(!chq().length, 'setup: deleted');
      ok(await sheet() === n, '3 deleted cheques are offered again'); await fill(2000);
      /* the first answer is lost: the same press again */
      let cut = 1; await c.route('**/*', async r => { const d = r.request().postData() || ''; if (cut && /"action":"payAdd"/.test(d)) { cut = 0; await r.fetch(); return r.abort() } return r.continue() });
      m = await press(); if (chq().length < n) { await fill(2000); m = await press() } const L = chq(); ok(L.length === n && new Set(L.map(r => r.no)).size === n && L.every(r => /^2/.test(r.no)), '3 typed again: new rows, one for each cheque', [m, L]);
      const all = h.sql(`select count(*) n from pays where plan='${id}' and kind='chq'`)[0].n; ok(all === 2 * n, '3 the deleted rows stay as they were', all);
      /* another device has registered them meanwhile: the page does not claim them as new */
      for (const r of L) await h.must('accountant', 'paySet', { pid: r.id, st: 'del', note: 'اشتباه', sendId: uuid() }); await sheet(); await fill(3000); const R = await p.evaluate(() => listChequePlanRows().filter(x => !x.rec)); const bank = await p.evaluate(() => $('cqBank').value);
      for (const [i, x] of R.entries()) await h.must('consultant', 'payAdd', { id, pid: 'cq-' + id.slice(0, 36) + '-' + x.part + x.i, pay: { kind: 'chq', part: x.part, amount: x.amount, due: x.due, no: String(3000 + i), bank, note: '' }, sendId: uuid() });
      m = await press(); ok(chq().length === n && /تکرار نشد/.test(m.t + m.toast), '3 already recorded: not repeated, and the message says so', [m, chq().length]); await c.close(); }
  } finally { await br.close() }
} catch (e) { ok(false, 'exception ' + String(e && e.stack || e).slice(0, 900)) }
ok(!PE.length, 'no page errors', PE.slice(0, 3)); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
