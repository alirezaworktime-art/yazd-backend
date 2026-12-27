// money-between-files.test.mjs (server + page): money that ties two files together, and walk-in debtors.
// 1 the re-split question of a joint payment asks only for what the first file still owes of its surgery part, and moves at most what the giving file still holds
// 2 a file that received a credit transfer is not fully deleted before the transfer is undone (the giver would lose that money); a re-split is only a warning
// 3 the debtors of the accounting report have a separate read-only group for unpaid invoices without a file; the existing list and its sum stay
// Run: WORKER=<bundle> node money-between-files.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const M = 1e6, W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0, br = null;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const OLD = REC.surgSave[0].req.id;
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const pay = (id, amount, x = {}) => h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() });
const bal = async id => (await h.must('consultant', 'get', { id })).bal;
const files = async (a, b) => (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [a, b] })).files;
const joint = (a, b, rows, jid) => h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows, by: 'م' });
const J = async (id, jid) => ((await h.must('staff', 'get', { id })).joint || []).find(x => x.jid === jid) || {};
const split = (jid, move, yes = 1) => h.call('staff', 'rcmJoint', { op: 'resplit', jid, yes, move, by: 'م' });
/* the surgery day of a file, dearer by `more` */
const surg = async (id, more) => { await h.must('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'م' }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true;
  q.actual = Number(h.sql(`select total from plans where id='${id}'`)[0].total) + more; q.session.oth = [{ t: 'آزمون', amt: String(more) }]; return h.must('surgery', 'surgSave', q) };
const refund = async (id, amount) => { await h.must('consultant', 'fx4Refund', { id, amount, note: 'استرداد آزمون', by: 'م' }); const rid = h.sql(`select id from refunds where plan='${id}' and st='open'`)[0].id; return h.must('accountant', 'refundPay', { rid, method: 'cash', by: 'ح' }) };
const trs = (jid, plan) => h.sql(`select amount, st, fol from pays where kind='tr' and grp like 'js-${jid}-%' and plan='${plan}' order by at, id`);
const acc = async id => { await h.must('accountant', 'finSync', {}); return -Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) };
try {
  // ---- 1a: the first file had paid more than its surgery part
  { const a = await file('اول الف'), b = await file('دوم الف'), jid = 'jointjoint01'; const need = (await files(a, b))[0].sNeed; await pay(a, need + 15 * M); await joint(a, b, [{ kind: 'cash', amount: 24 * M }], jid);
    await surg(a, 6 * M); let f = (await files(a, b))[0], j = await J(a, jid); ok(f.sNeed > need && f.split.pGot === 15 * M && f.sOwe === f.sNeed - need && j.sa === 0 && j.ask && j.ask.move === f.sOwe, 'the 15M above its surgery part stand for the prosthesis part, which never pays the surgery (owner, 2026-12-27): the question is for what the surgery cost more', { f, j });
    await pay(a, f.sOwe); f = (await files(a, b))[0]; j = await J(a, jid); ok(f.sOwe === 0 && !j.ask && j.sa === 0, 'no question once the first file’s own money covers its surgery part', { f, j }); }
  // ---- 1b: partly covered: only the uncovered amount is asked and moved
  { const a = await file('اول ب'), b = await file('دوم ب'), jid = 'jointjoint02'; const need = (await files(a, b))[0].sNeed; await pay(a, need + 4 * M); await joint(a, b, [{ kind: 'cash', amount: 24 * M }], jid);
    await surg(a, 6 * M); const f = (await files(a, b))[0], j = await J(a, jid), q = j.ask || {}; ok(f.sOwe > 0 && q.move === f.sOwe && q.sa === q.move && q.sb === 24 * M - q.move, 'a part covered: the question is for the uncovered amount, with matching shares', { f, j });
    let r = await split(jid, 6 * M); ok(r.ok === false, 'an answer for the whole change is refused', r); r = await split(jid, f.sOwe); ok(r.ok && r.moved === f.sOwe && (await files(a, b))[0].sOwe === 0 && !(await J(a, jid)).ask, 'yes moves exactly that and the question is gone', r); }
  // ---- 1c: the second file’s money was given back meanwhile
  { const a = await file('اول ج'), b = await file('دوم ج'), jid = 'jointjoint03'; await joint(a, b, [{ kind: 'cash', amount: 90 * M }], jid); const cr = (await bal(b)).credit; ok(cr > 0, 'the second file has credit', cr);
    await refund(b, cr); const held = (await bal(b)).paid; await surg(a, 60 * M); const q = (await J(a, jid)).ask || {}; ok(q.move === held && q.sa + q.sb === 90 * M, 'the question is capped at what the second file still holds', { q, held });
    const r = await split(jid, q.move), bb = await bal(b); ok(r.ok && bb.paid === 0, 'yes leaves the second file with nothing, never below', { r, bb }); ok(!(await J(a, jid)).ask, 'it is not asked again for the rest'); ok(await acc(b) === 0, 'the ledger agrees', await acc(b)); }
  // ---- 1d: cash given back, a cheque in hand stays: the cash part is limited to the cash still held, the rest is a part of the cheque
  { const a = await file('اول د'), b = await file('دوم د'), jid = 'jointjoint04'; const need = (await files(a, b))[0].sNeed, tot = Number(h.sql(`select total from plans where id='${b}'`)[0].total);
    await joint(a, b, [{ kind: 'cash', amount: need + tot + 10 * M }, { kind: 'chq', amount: 30 * M, due: h.today(), no: '1234567890123499', bank: 'ملی', ctype: 'sayad', payee: 'نگارین' }], jid); await refund(b, 10 * M);
    const b0 = await bal(b); await surg(a, 60 * M); const q = (await J(a, jid)).ask || {}; const r = await split(jid, q.move), T = trs(jid, b), b1 = await bal(b), sum = st => T.filter(t => t.st === st).reduce((s, t) => s - t.amount, 0);
    ok(r.ok && q.move > 60 * M && b0.paid === tot && b1.paid === 0 && sum('ok') === tot && sum('wait') === q.move - tot && b1.wait === 30 * M - sum('wait') && T.filter(t => t.st === 'wait').every(t => t.fol), 'received money goes as far as it is still held, then the cheque', { q, r, T, b0, b1 }); }
  // ---- 1e: the money goes back when the cost drops again (the giving file holds it only through the re-split)
  { const a = await file('اول ه'), b = await file('دوم ه'), jid = 'jointjoint05'; const need = (await files(a, b))[0].sNeed; await pay(a, need); await joint(a, b, [{ kind: 'cash', amount: 20 * M }], jid); await surg(a, 6 * M); const q = (await J(a, jid)).ask || {}; await split(jid, q.move);
    const sg = JSON.parse(h.sql(`select surg from plans where id='${a}'`)[0].surg); { const { DatabaseSync } = await import('node:sqlite'); const d = new DatabaseSync(h.sql('pragma database_list')[0].file); sg.actual -= q.move; sg.diff -= q.move; d.prepare('update plans set surg=? where id=?').run(JSON.stringify(sg), a); d.close(); }
    const q2 = (await J(a, jid)).ask || {}, r = await split(jid, q2.move), j = await J(a, jid); ok(q.move > 0 && q2.move === -q.move && r.ok && j.sa === 0 && (await bal(b)).paid === 20 * M, 'the same money returns to the second file', { q, q2, r, j }); }
  // ---- 1f: the cost drops after the first file got its credit back: it gives only what it holds beyond its surgery part
  { const a = await file('اول و'), b = await file('دوم و'), jid = 'jointjoint06'; await joint(a, b, [{ kind: 'cash', amount: 90 * M }], jid); await surg(a, 0); const { DatabaseSync } = await import('node:sqlite'), d = new DatabaseSync(h.sql('pragma database_list')[0].file), sg = JSON.parse(h.sql(`select surg from plans where id='${a}'`)[0].surg);
    sg.actual -= 25 * M; sg.diff -= 25 * M; d.prepare('update plans set surg=? where id=?').run(JSON.stringify(sg), a); d.close(); const cr = (await bal(a)).credit; if (cr > 0) await refund(a, cr);
    const f = (await files(a, b))[0], held = (await bal(a)).paid, j = await J(a, jid), q = j.ask || {}; ok(cr > 0 && f.sNeed > 0 && q.move === f.sNeed - held && q.sa + q.sb === 90 * M, 'the first file is asked to give only what it holds beyond its surgery part', { cr, f, held, q });
    const r = await split(jid, q.move), g = (await files(a, b))[0]; ok(r.ok && g.sOwe === 0 && (await bal(a)).paid === g.sNeed, 'and its surgery part stays paid', { r, g }); ok(!(await J(a, jid)).ask, 'it is not asked again'); }
  // ---- 2: deleting a file that received a credit transfer
  const c = await file('دهنده'), d = await file('گیرنده'); await pay(c, 60 * M); await h.must('staff', 'fxFile', { op: 'set', id: c, file: '7321', by: 'م' }); await h.must('staff', 'creditMove', { from: c, to: d, amount: 9 * M, mid: 'movemovemove2', note: 'آزمون' });
  const op = (o, x) => h.call('manager', 'm1Rep', { op: o, by: 'مدیر', ...x });
  let r = await op('ptInfo', { id: d }); ok(r.ok && /دهنده/.test(r.stop || '') && /7321/.test(r.stop) && /9,000,000|۹٬۰۰۰٬۰۰۰|9٬000٬000/.test(r.stop), 'the delete question already knows the other file and the amount', r);
  r = await op('ptDel', { id: d }); ok(r.ok === false && /دهنده/.test(r.error) && h.sql(`select count(*) n from plans where id='${d}'`)[0].n === 1 && h.sql('select count(*) n from m33_trash')[0].n === 0, 'the full delete is refused and nothing is deleted', r);
  ok((await bal(c)).paid === 51 * M && await acc(c) === 51 * M, 'the giver’s file and the ledger agree', [await bal(c), await acc(c)]);
  // the page
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const PE = [];
  const login = async role => { const x = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await x.route(/googleapis|gstatic/, z => z.abort()); const p = await x.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
    await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(z => z.remove())); return p };
  { const p = await login('manager'); await p.evaluate(id => { deleteArchivePatient(id) }, d); await W(1200); const t = await p.evaluate(() => ({ t: document.getElementById('uxAskT')?.textContent, m: document.getElementById('uxAskSh')?.innerText }));
    ok(/دهنده/.test(t.m || '') && !/حذف کامل پرونده‌ی|برداشته می‌شود/.test(t.m), 'the page says why the file cannot be deleted instead of asking', t); await p.click('#uxAskOk'); await W(700); ok(h.sql(`select count(*) n from plans where id='${d}'`)[0].n === 1, 'and deletes nothing'); }
  await h.must('staff', 'creditMove', { op: 'undo', grp: 'cm-movemovemove2', reason: 'برگرداندن' }); r = await op('ptInfo', { id: d }); ok(r.ok && !r.stop && !r.warn, 'after the transfer is undone nothing stops the delete', r);
  r = await op('ptDel', { id: d }); ok(r.ok && (await bal(c)).paid === 60 * M && await acc(c) === 60 * M, 'the file is deleted and the giver keeps its 60M in the file and in the ledger', [r, await bal(c), await acc(c)]);
  { const e = await file('دهنده دو'), f = await file('گیرنده دو'); await pay(e, 60 * M); await h.must('staff', 'creditMove', { from: e, to: f, amount: 5 * M, mid: 'movemovemove3', note: 'آزمون' }); r = await op('ptInfo', { id: e }); const x = await op('ptDel', { id: e });
    ok(r.ok && !r.stop && x.ok && (await bal(f)).paid === 5 * M, 'the giving file can be deleted; the receiver keeps its money', [r, x]); r = await op('ptDel', { id: f }); ok(r.ok, 'and then the receiver too (the other file no longer exists)', r); }
  { const b = h.sql("select id from plans where name='اول ب'")[0].id; r = await op('ptInfo', { id: b }); ok(r.ok && !r.stop && /دوم ب/.test(r.warn || ''), 'a re-split joint payment is a warning', r); r = await op('ptDel', { id: b }); ok(r.ok, 'not a refusal', r); }
  // ---- 3: walk-in debtors
  const rep0 = await h.must('accountant', 'accReport', {}), svc = h.sql("select id from fin_svc where name='معاینه'")[0].id, doc = h.sql("select id from fin_payee where kind='doctor' limit 1")[0].id;
  const inv = (pname, phone, price, cash) => h.must('accountant', 'finInvSave', { inv: { id: '', sendId: uuid(), day: h.today(), pname, phone, lines: [{ svc, payee: doc, qty: 1, price }], discC: 0, discD: 0, parts: 0, note: '', pays: cash ? [{ kind: 'cash', amount: cash }] : [] } });
  await inv('مراجع بدهکار', '09130000001', 15 * M, 3 * M); await inv('مراجع تسویه', '09130000002', 2 * M, 2 * M); await inv('مراجع دوم', '09130000003', 1 * M, 0);
  const rep = await h.must('accountant', 'accReport', {}); ok(JSON.stringify([rep.debt, rep.debtSum, rep.cred]) === JSON.stringify([rep0.debt, rep0.debtSum, rep0.cred]), 'the debtors, their sum and the creditors are unchanged', [rep0.debtSum, rep.debtSum]);
  ok(Array.isArray(rep.walk) && rep.walk.length === 2 && rep.walk[0].name === 'مراجع بدهکار' && rep.walk[0].rest === 12 * M && rep.walk[1].rest === 1 * M && rep.walkSum === 13 * M, 'the people without a file who owe money, with their own sum', [rep.walk, rep.walkSum]);
  ok(!/0913/.test(JSON.stringify((await h.must('manager', 'accReport', {})).walk || '0913')), 'no phone number in it');
  { const p = await login('accountant'); await p.evaluate(() => showView('acc')); await W(800); await p.evaluate(() => loadAccRep()); await W(1500); const t = await p.evaluate(() => document.getElementById('arBox').innerText);
    ok(/سرپایی \(بدون پرونده\)/.test(t) && t.includes('۱۳٬۰۰۰٬۰۰۰') && t.includes('مراجع بدهکار') && !t.includes('مراجع تسویه'), 'the page shows the group «سرپایی (بدون پرونده)»', t.slice(-600)); if (process.env.SHOTS) await p.locator('#arBox').screenshot({ path: process.env.SHOTS + '/walk.png' }); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { ok(false, 'run', e.stack) }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
