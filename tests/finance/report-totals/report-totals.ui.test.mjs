// report-totals.ui.test.mjs (server + page): the profit report nets implants given back to the store and healings returned by the patient; the ledger of a
// parent account holds its sub-accounts; a ledger / journal longer than one answer keeps the totals and the closing balance of the whole period (the older
// lines come as one summed row) or says that rows are left out. Run: node scripts/run-test.mjs tests/finance/report-totals/report-totals.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { REC, uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const OLD = REC.queueAdd[0].req.id, td = h.today(), P0 = { from: td, to: td }; let br = null;
const row = async id => ((await h.must('accountant', 'finProfit', P0)).rows || []).find(x => x.party === 'p:' + id) || {};
const clinic = async () => ((await h.must('accountant', 'finProfit', P0)).docs || []).find(x => x.name === 'کلینیک') || {};
const income = async () => { const r = (await h.must('accountant', 'finTrial', P0)).rows.find(x => x.acc === '4101') || {}; return (r.cr || 0) - (r.dr || 0) };
try {
  // ---- a surgery with 3 deposit healings, paid in full
  const name = 'بیمار گزارش سود', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', td, h.tasks(id).find(t => t.kind === 'book').id);
  { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.h = Object.assign({}, d.h, { iOnly: 1 }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); }
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T + 3000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true; q.session.hl = 3; q.planned = T; q.actual = T + 3000000; await h.must('surgery', 'surgSave', q);
  // ---- 9.8 the implants given back to the store
  h.sql(`insert or replace into fin_cost (k, cost) select distinct kind || ':' || coalesce(b,''), 9000000 from inv_items`);
  const used = -h.sql(`select sum(delta) s from inv_moves where type='use' and ref='${id}'`)[0].s, a0 = await row(id);
  ok(used > 0 && a0.imp === used * 9000000, 'material cost = the items taken from the store', { used, a0 });
  const one = h.sql(`select item from inv_moves where type='use' and ref='${id}' limit 1`)[0].item;
  h.sql(`insert into inv_moves (id,item,delta,type,at,by,note,ref,refName,day) values ('rt-1','${one}',1,'ret','${new Date().toISOString()}','','','${id}','','${td}')`);
  h.sql(`insert into inv_moves (id,item,delta,type,at,by,note,ref,refName,day) values ('rt-2','${one}',1,'ret','${new Date().toISOString()}','','supplier','','','${td}')`);
  const a1 = await row(id); ok(a1.imp === a0.imp - 9000000 && a1.profit === a0.profit + 9000000, 'one given back for the patient lowers his material cost once (a return without a patient does not)', { a0, a1 });
  // ---- 9.9 the healings returned
  const c0 = await clinic(), i0 = await income(); await h.must('staff', 'hlReturn', { id, n: 3, by: 'پذیرش', sendId: uuid() }); const a2 = await row(id), c1 = await clinic(), i1 = await income();
  ok(i1 === i0 - 3000000 && a2.rev === a1.rev - 3000000 && a2.profit === a1.profit - 3000000, 'returned healings lower the revenue and the profit, as the income account does', { a1, a2, i0, i1 });
  ok(c0.rev - c1.rev === 3000000 && c1.share === c0.share - 3000000 && a2.name === name, 'and the income of «کلینیک»', { c0, c1 });
  // ---- 9.13 a parent account
  h.sql(`insert or ignore into fin_acc (code,name,type,parent,sys,active) values ('110302','بانک دوم','A','1103',0,1)`);
  const doc = (k, day, acc, dr, n) => h.sql(`with recursive s(i) as (select 1 union all select i+1 from s where i<${n}) insert into fin_doc (id,no,day,desc,src,ref,sig,by,at,st) select '${k}'||i, ${Number(k.replace(/\D/g, ''))}*100000+i, '${day}', 'سند آزمون', 'man', '', '', '', '', 'ok' from s`)
    && h.sql(`with recursive s(i) as (select 1 union all select i+1 from s where i<${n}) insert into fin_line (id,doc,day,acc,party,pname,dr,cr,note,live,rec) select '${k}l'||i, '${k}'||i, '${day}', '${acc}', '', '', ${dr}, 0, '', 1, 0 from s`);
  doc('a1x', td, '110302', 5000000, 1); doc('a2x', td, '1103', 700000, 1);
  const L = async (acc, p = P0) => h.must('accountant', 'finLedger', Object.assign({ acc }, p)), sum = l => l.lines.reduce((a, x) => a + x.dr - x.cr, 0);
  const l3 = await L("1103", { ...P0, tree: 1 }), l2 = await L('11'), l302 = await L('110302'), tb = await h.must('accountant', 'finTrial', P0), tr = f => tb.rows.filter(r => f(r.acc)).reduce((a, r) => a + r.dr - r.cr, 0);
  ok(sum(l3) === 5700000 && sum(l3) === tr(a => a.startsWith('1103')), 'the ledger of 1103 holds its sub-accounts = its trial balance row', { s: sum(l3), t: tr(a => a.startsWith('1103')) });
  ok(l302.lines.length === 1 && sum(l2) === tr(a => a.startsWith('11')) && !l3.skip, 'a sub-account alone and a two-digit account as before', { n: l302.lines.length, s: sum(l2) });
  // ---- 9.12 more lines than one answer
  const d1 = h.sql(`select date('${td}','-5 day') d`)[0].d, d2 = h.sql(`select date('${td}','-4 day') d`)[0].d, PP = { from: d1, to: td };
  doc('b3x', d1, '6101', 20000, 300); doc('b4x', d2, '6101', 20000, 5000); h.sql(`update fin_line set rec=1 where id='b3xl1'`);
  const g = await L('6101', PP), all = 5300 * 20000;
  ok(g.lines.length === 5000 && g.lines[4999].day === d2 && g.lines[0].day === d2, 'the newest 5,000 lines are sent', { n: g.lines.length, a: g.lines[0].day, z: g.lines[g.lines.length - 1].day });
  ok(g.skip && g.skip.n === 300 && sum(g) + g.skip.dr - g.skip.cr === all && g.skip.rec === 20000, 'with the sums of the older 300', g.skip);
  ok((await L('6101', { from: td, to: td })).open === all, 'the opening balance of a later period is whole');
  const jr = await h.must('accountant', 'finJournal', { ...PP, src: 'man' }), jt = await h.must('accountant', 'finJournal', P0); ok(jr.docs.length === 3000 && jr.more === 2302 && jr.docs[2999].day === td && !jt.more, 'the journal sends the newest 3,000 vouchers and how many are left out', { n: jr.docs.length, more: jr.more });
  // ---- the page
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', A.PW.accountant); await p.click('#lgGo'); await W(3000);
  const sec = (s, k) => p.evaluate(async ([s, k, PP]) => { showView('fin'); await new Promise(r => setTimeout(r, 300)); financeState.per[k] = Object.assign({}, PP); financeState.sec = s; await renderFinancePanel() }, [s, k, PP]);
  await p.evaluate(() => { showView('fin') }); await W(1500); await p.evaluate(() => { financeState.led = { acc: '6101' }; financeState.jsrc = 'man' });
  await sec('led', 'led'); let v = await p.evaluate(() => { const t = financeTables.flL.rows; return { n: t.length, dr: t.reduce((a, r) => a + r.dr, 0), run: t[t.length - 1].run, first: t[0].desc } });
  ok(v.n === 5001 && v.dr === all && v.run === all && /۳۰۰ ردیف/.test(v.first), 'the ledger page: total and closing balance of the whole period, the older lines as one row', v);
  await sec('jrn', 'jrn'); v = await p.evaluate(() => document.body.innerText); ok(/۲٬۳۰۲ سند قدیمی‌تر/.test(v), 'the journal page says how many vouchers are left out');
  await p.evaluate(() => { financeState.rec.acc = '6101' }); await sec('bank', 'rec'); v = await p.evaluate(() => ({ run: financeTables.fbR.rows[financeTables.fbR.rows.length - 1].run, box: document.querySelector('.diffbox').innerText, chk: document.querySelectorAll('[data-ft="fbR"] tbody tr:first-child [data-frec]').length }));
  ok(v.run === all && v.box.includes((20000).toLocaleString('fa-IR')) && v.chk === 0, 'the bank reconciliation counts them too (the summed row cannot be ticked)', v);
  // the card readers' own account 1104 is a money account with others under it: its reconciliation is of its own lines, as in the balances table
  h.sql(`insert into fin_acc (code,name,type,parent,sys,active) values ('110499','کارتخوان آزمون','A','1104',0,1)`); doc('a3x', td, '1104', 300000, 1); doc('a4x', td, '110499', 900000, 1);
  await p.evaluate(() => { financeState.rec.acc = '1104' }); await sec('bank', 'rec'); v = await p.evaluate(() => ({ run: financeTables.fbR.rows[financeTables.fbR.rows.length - 1].run, b: (financeTables.fbB.rows.find(r => r.acc === '1104') || {}).b }));
  ok(v.run === 300000 && v.b === 300000 && sum(await L('1104')) === 300000 && sum(await L('1104', { ...P0, tree: 1 })) === 1200000, 'the bank reconciliation of 1104 leaves its sub-accounts out (also for a page opened before this version), the ledger holds them', v);
  await p.evaluate(() => { financeState.led = { acc: '1103' } }); await sec('led', 'led'); v = await p.evaluate(() => ({ run: (financeTables.flL.rows.slice(-1)[0] || {}).run, tb: (financeTables.flT.rows.find(r => r.code === '1103') || {}).cdr })); ok(v.run === v.tb && v.run >= 5700000, 'the ledger of 1103 closes at its trial balance row', v);
  // «دریافت‌ها» of a period longer than one answer: the older receipts as one row, the older invoices not taken off them
  const d0 = h.sql(`select date('${td}','-40 day') d`)[0].d, Q = { from: d0, to: d0 }; for (const [k, src, side, a] of [['c5x', 'inv', 'dr', 10000000], ['c6x', 'pay', 'cr', 9000000]])
    h.sql(`with recursive s(i) as (select 1 union all select i+1 from s where i<3000) insert into fin_doc (id,no,day,desc,src,ref,sig,by,at,st) select '${k}'||i, ${k[1]}000000+i, '${d0}', 'سند آزمون', '${src}', '', '', '', '', 'ok' from s`) && h.sql(`with recursive s(i) as (select 1 union all select i+1 from s where i<3000) insert into fin_line (id,doc,day,acc,party,pname,${side},${side === 'dr' ? 'cr' : 'dr'},note,live,rec) select '${k}l'||i, '${k}'||i, '${d0}', '1106', '', '', ${a}, 0, '', 1, 0 from s`);
  const w = await L('1106', { ...Q, tree: 1 }); ok(w.skip && w.skip.n === 1000, 'more receipts and invoices than one answer', w.skip);
  await p.evaluate(Q => { financeState.per.rcv = Object.assign({}, Q) }, Q); const R = await p.evaluate(async Q => { showView('fin'); financeState.per.rcv = Object.assign({}, Q); financeState.sec = 'rcv'; await renderFinancePanel(); const t = Object.values(financeTables).find(t => t && t.rows && t.rows.length && t.rows[0].amount !== undefined && t.rows[0].desc !== undefined); return t && { n: t.rows.length, s: t.rows.reduce((a, r) => a + r.amount, 0), min: Math.min(...t.rows.map(r => r.amount)) } }, Q);
  ok(R && R.s === 27000000000 && R.min >= 0, 'the receipts page: the total of all 3,000 receipts', R);
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
