// partial-share-and-cost-lists.ui.test.mjs (server + page): the other lists that are sent in part when very long — «مالی ← سهم پزشکان» (4,000 share rows),
// «ریز هزینه‌ها» and «ایمپلنت و مواد مصرف‌شده» (3,000 rows each), the accountant's creditors and walk-in debtors (300 each). Every «جمع» row stays the
// figure of the whole list, on the screen, in Excel and on paper, and the page says how many rows came.
//   doctor A: 2,051 forms of two services each (4,102 share rows), doctor B: two forms (one of a walk-in patient) → 4,104 share rows, 4,000 are sent
//     «ریز خدمات و سهم», A's «ریز سهم» and A's «به تفکیک خدمت» all end in A's whole share; so do both tables of A in «اکسل همه» and «چاپ همه»,
//     which also carry the line «N ردیف از M»; B, whose rows all came, is as before
//   3,101 expenses, 3,010 stock uses, 321 creditors, 310 walk-in debtors (rows cloned straight into the test database, invented)
// Run: node scripts/run-test.mjs tests/reports/partial-lists/partial-share-and-cost-lists.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms)), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(), td = h.today(); let br = null;
const file = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const form = x => h.must('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', sendId: uuid(), day: td, plan: '', lines: [], discC: 0, discD: 0, parts: 0, note: '', pays: [], ...x } });
const cash = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const cols = (t, not) => h.sql(`pragma table_info(${t})`).map(c => c.name).filter(c => !not.includes(c)).join(',');
const seq = n => `with recursive s(i) as (select 1 union all select i+1 from s where i<${n})`;
try {
  await h.must('accountant', 'finCatalog', {}); await h.must('manager', 'm1Rep', { from: td, to: td });
  // ---- doctors' shares: doctor A with two services, doctor B with one
  const FE = h.sql(`select f.svc, f.payee from fin_fee f join fin_payee p on p.id=f.payee join fin_svc s on s.id=f.svc where p.kind<>'clinic' and s.rule<>'clinic' and f.amount>0 order by f.payee, f.svc`);
  const pa = FE.map(f => f.payee).find(p => FE.filter(f => f.payee === p).length >= 2), SA = FE.filter(f => f.payee === pa).slice(0, 2), SB = FE.find(f => f.payee !== pa);
  const a = await file('بیمار سهم'); await cash(a, 1 * M);
  await form({ plan: a, lines: [{ svc: SB.svc, payee: SB.payee, qty: 1, price: 4 * M }] });
  await form({ plan: a, lines: [{ svc: SA[0].svc, payee: pa, qty: 1, price: 2 * M }, { svc: SA[1].svc, payee: pa, qty: 1, price: 1 * M }] });
  await form({ pname: 'مراجع بدون پرونده', phone: '09131234567', lines: [{ svc: SB.svc, payee: SB.payee, qty: 1, price: 700000 }] }); // a walk-in patient: no file, not paid
  const V = h.sql(`select id, lines from fin_inv where st='ok' order by no`), LB = JSON.parse(V[0].lines), LA = JSON.parse(V[1].lines), LW = JSON.parse(V[2].lines), fee = l => Number(l.feeNet) || 0, N = 2051;
  h.sql(`${seq(N - 1)} insert into fin_inv (id,no,${cols('fin_inv', ['id', 'no'])}) select 'cl-'||i,900000+i,${cols('fin_inv', ['id', 'no'])} from fin_inv, s where fin_inv.id='${V[1].id}'`);
  const wantA = N * (fee(LA[0]) + fee(LA[1])), amtA = N * 3 * M, wantB = fee(LB[0]) + fee(LW[0]), amtB = 4700000, nameA = LA[0].pname, nameB = LB[0].pname;
  ok(fee(LA[0]) > 0 && fee(LA[1]) > 0 && wantB > 0 && nameA !== nameB, 'the forms have shares for two doctors', [LA.map(fee), wantB, nameA, nameB]);
  // ---- expenses, stock uses, creditors, walk-in debtors
  await h.must('accountant', 'expAdd', { sendId: uuid(), e: { day: td, cat: 'supply', amount: 5000, pay: 'cash', note: 'آزمون' } });
  h.sql(`${seq(3100)} insert into exp (id,amount,${cols('exp', ['id', 'amount'])}) select 'ex-'||i,1000,${cols('exp', ['id', 'amount'])} from exp, s where exp.del=0 and exp.amount=5000`);
  h.sql(`insert into inv_items (id,k,kind,name,unit,min,qty,act) values ('it-test','other|test-item','other','قلم آزمون','عدد',0,100000,1)`);
  h.sql(`${seq(3010)} insert into inv_moves (id,item,delta,type,at,day,val,ref,refName) select 'mv-'||i,'it-test',-1,'use','${new Date().toISOString()}','${td}',-1000,'','' from s`);
  const b = await file('بیمار بستانکار'), T = Number(h.sql(`select total from plans where id='${b}'`)[0].total); await cash(b, T + 1 * M); const pid = h.sql(`select id from pays where plan='${b}'`)[0].id;
  h.sql(`${seq(320)} insert into plans (id,${cols('plans', ['id'])}) select 'cr-'||i,${cols('plans', ['id'])} from plans, s where plans.id='${b}'`);
  h.sql(`${seq(320)} insert into pays (id,plan,amount,${cols('pays', ['id', 'plan', 'amount'])}) select 'crp-'||i,'cr-'||i,${T + 1 * M}+i*1000,${cols('pays', ['id', 'plan', 'amount'])} from pays, s where pays.id='${pid}'`);
  const wantCred = 1 * M + [...Array(320).keys()].reduce((s, k) => s + 1 * M + (k + 1) * 1000, 0);
  await h.must('accountant', 'finSync', {});
  const wp = h.sql(`select party from fin_line where live=1 and acc='1106' and party like 'x:%' limit 1`)[0].party;
  h.sql(`${seq(309)} insert into fin_line (id,party,${cols('fin_line', ['id', 'party'])}) select fin_line.id||'-w'||i,'x:walk-'||i,${cols('fin_line', ['id', 'party'])} from fin_line, s where fin_line.party='${wp}'`);
  // ---- the server
  const m1 = await h.must('manager', 'm1Rep', { from: td, to: td }), ac = await h.must('accountant', 'accReport', { from: td, to: td }), D = m1.docs, bA = D.by.find(x => x.name === nameA) || {}, bB = D.by.find(x => x.name === nameB) || {};
  ok(D.n === 2 * N + 2 && D.rows.length === 4000 && D.total === wantA + wantB && D.amt === amtA + amtB, 'shares: 4,104 rows, 4,000 are sent with the count and the sums of all', [D.n, D.rows.length, D.total, wantA + wantB, D.amt]);
  ok(bA.n === 2 * N && bA.fee === wantA && bA.amt === amtA && bB.n === 2 && bB.fee === wantB && bB.amt === amtB, 'shares: each doctor has his whole count and sums', [bA.n, bA.fee, bA.amt, bB.n, bB.fee]);
  const sv = (bA.svc || []).map(x => [x.svc, x.qty, x.amt, x.fee]).sort((x, y) => y[2] - x[2]);
  ok(sv.length === 2 && sv[0][1] === N && sv[0][2] === N * 2 * M && sv[0][3] === N * fee(LA[0]) && sv[1][1] === N && sv[1][2] === N * M && sv[1][3] === N * fee(LA[1]), 'shares: doctor A by service, added over every row', sv);
  ok((bB.svc || []).length === 1 && bB.svc[0].fee === wantB && bB.svc[0].amt === amtB && bB.svc[0].qty === 2, 'shares: doctor B by service', bB.svc);
  ok(m1.exp.n === 3101 && m1.exp.total === 3105000 && m1.exp.rows.length === 3000, 'expenses: 3,101 rows, 3,000 are sent with the count of all', [m1.exp.n, m1.exp.total, m1.exp.rows.length]);
  ok(m1.mat.lines === 3010 && m1.mat.rows.length === 3000 && m1.mat.total === 3010000 && m1.mat.sum.cost === 3010000 && m1.mat.sum.n === 3010, 'stock uses: 3,010 lines, 3,000 are sent with the count and the sums of all', [m1.mat.lines, m1.mat.rows.length, m1.mat.total, m1.mat.sum]);
  ok(ac.credN === 321 && ac.cred.length === 300 && ac.credSum === wantCred, 'accountant: 300 of 321 creditors are sent with the count and the sum of all', [ac.credN, ac.cred.length, ac.credSum, wantCred]);
  ok(ac.walkN === 310 && ac.walk.length === 300 && ac.walkSum === 310 * 700000, 'accountant: 300 of 310 walk-in debtors are sent with the count and the sum of all', [ac.walkN, ac.walk.length, ac.walkSum]);
  // ---- the page: «مالی ← سهم پزشکان»
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const open = async role => { const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
    await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
  const num = t => { const s = String(t || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d]/g, ''); return s ? Number(s) : null };
  const read = (p, ft) => p.evaluate(ft => { const T = document.querySelector(`[data-ft="${ft}"]`), H = [...T.querySelectorAll('thead th')].map(x => x.innerText.trim()), F = [...T.querySelectorAll('tfoot td')].map(x => x.innerText.trim()), o = {}; H.forEach((k, i) => { o[k] = F[i] });
    const s = buildFinanceTableExcelSheet(ft), xf = {}; s.head.forEach((k, i) => { xf[k] = s.foot[i] }); const pr = new DOMParser().parseFromString(buildFinanceTablesPrintHtml([ft]), 'text/html');
    return { foot: o, count: T.querySelector('.ftn').innerText, text: T.innerText.slice(-400), xl: { rows: s.rows.length, foot: xf, sub: s.sub }, print: { h2: pr.querySelector('h2').textContent, foot: [...pr.querySelectorAll('tfoot td')].map(x => x.textContent.trim()) } } }, ft);
  const whole = (v, k, want) => num(v.foot[k]) === want && v.xl.foot[k] === want && v.print.foot.some(x => num(x) === want);
  const p = await open('manager'); await p.evaluate(() => openRoleTile('m1')); await W(2000);
  await p.evaluate(td => { financeOverview.pk = 'c'; financeOverview.per = { from: td, to: td }; financeOverview.sec = 'docs'; financeOverview.doc = ''; return loadFinanceOverview() }, td); await p.waitForSelector('[data-ft="m1docr"] tfoot', { timeout: 60000 }); await W(500);
  let v = await read(p, 'm1docr'); const warn = await p.evaluate(() => (document.querySelector('#m1Root .msg.err') || {}).innerText || '');
  ok(/۴٬۱۰۴ ردیف سهم/.test(warn) && /۴٬۰۰۰ ردیف/.test(warn), 'shares: a red line says that 4,000 of 4,104 rows came', warn.slice(0, 200));
  ok(/۴٬۰۰۰ ردیف از ۴٬۱۰۴/.test(v.count) && /۴٬۰۰۰ ردیف از ۴٬۱۰۴/.test(v.xl.sub) && /۴٬۰۰۰ ردیف از ۴٬۱۰۴/.test(v.print.h2) && v.xl.rows === 4000, '«ریز خدمات و سهم»: «۴٬۰۰۰ ردیف از ۴٬۱۰۴» in the heading, in Excel and on paper', [v.count, v.xl.sub, v.print.h2]);
  ok(whole(v, 'سهم', wantA + wantB) && whole(v, 'مبلغ خدمت', amtA + amtB), '«ریز خدمات و سهم»: «جمع» = the card, on the screen, in Excel and on paper', [v.foot, v.xl.foot]);
  ok(num(await p.evaluate(() => { const T = document.querySelector('[data-ft="m1docs"]'); return [...T.querySelectorAll('tfoot td')].pop().innerText })) === wantA + wantB, '«جمع سهم هر پزشک»: the same total');
  // one doctor: his statement of two tables
  await p.evaluate(n => { financeOverview.doc = n; renderFinanceOverview() }, nameA); await p.waitForSelector('[data-ft="m5det"] tfoot', { timeout: 30000 });
  const det = await read(p, 'm5det'), svc = await read(p, 'm5svc');
  ok(whole(det, 'سهم', wantA) && /۳٬۹۹۸ ردیف از ۴٬۱۰۲/.test(det.count) && /۳٬۹۹۸ ردیف از ۴٬۱۰۲/.test(det.xl.sub) && /۳٬۹۹۸ ردیف از ۴٬۱۰۲/.test(det.print.h2), 'doctor A «ریز سهم»: «جمع» = his whole share, «۳٬۹۹۸ ردیف از ۴٬۱۰۲»', [det.foot, det.count]);
  ok(whole(svc, 'سهم', wantA) && whole(svc, 'مبلغ خدمات', amtA) && whole(svc, 'تعداد', 2 * N), 'doctor A «به تفکیک خدمت»: «جمع» = his whole share, services and count, on the screen, in Excel and on paper', [svc.foot, svc.xl.foot]);
  ok(svc.xl.foot['سهم'] === det.xl.foot['سهم'], 'the two sheets of «اکسل این پزشک» give one total', [svc.xl.foot['سهم'], det.xl.foot['سهم']]);
  // all doctors: Excel (one sheet each) and print (one page each)
  const all = await p.evaluate(() => { const o = {}; downloadExcelFile = S => { o.x = S }; printHTML = html => { o.p = html }; document.querySelector('#m5AllX').click(); document.querySelector('#m5AllP').click();
    const d = new DOMParser().parseFromString(o.p || '', 'text/html'); return { x: (o.x || []).map(s => ({ name: s.name, title: s.title, foot: s.foot, rows: s.rows.length, sums: s.rows.filter(r => r && r[0] === 'جمع'), notes: s.rows.filter(r => r && r.length === 1 && /ردیف از/.test(String(r[0]))).map(r => r[0]) })),
      h2: [...d.querySelectorAll('h2')].map(x => x.textContent), foot: [...d.querySelectorAll('table')].map(t => [...t.querySelectorAll('tfoot td')].map(x => x.textContent.trim())) } });
  const xa = all.x.find(s => s.name === nameA.slice(0, 30)) || {}, xb = all.x.find(s => s.name === nameB.slice(0, 30)) || {}, last = r => (r || []).filter(x => typeof x === 'number').pop();
  ok(all.x.length === 2 && last(xa.foot) === wantA && xa.sums.length === 1 && xa.sums[0].includes(wantA), '«اکسل همه»: both «جمع» rows of doctor A are his whole share', [xa.foot, xa.sums]);
  ok(xa.notes.length === 1 && /۳٬۹۹۸ ردیف از ۴٬۱۰۲/.test(xa.notes[0]), '«اکسل همه»: the sheet of doctor A says «۳٬۹۹۸ ردیف از ۴٬۱۰۲»', xa.notes);
  ok(last(xb.foot) === wantB && xb.sums.length === 1 && xb.sums[0].includes(wantB) && xb.notes.length === 0 && xb.rows === 6, '«اکسل همه»: doctor B, whose rows all came, is as before (service, blank, heading, two rows, «جمع»)', [xb.foot, xb.sums, xb.notes, xb.rows]);
  const fa = all.foot.filter(F => F.some(x => num(x) === wantA)).length, fb = all.foot.filter(F => F.some(x => num(x) === wantB)).length, cameA = wantA - 52 * (fee(LA[0]) + fee(LA[1])); // the 3,998 rows of A that came
  ok(fa >= 2 && fb >= 2 && !all.foot.some(F => F.some(x => num(x) === cameA)), '«چاپ همه»: both tables of each doctor end in his whole share', all.foot);
  ok(all.h2.filter(t => /۳٬۹۹۸ ردیف از ۴٬۱۰۲/.test(t)).length === 1 && all.h2.filter(t => /ردیف از/.test(t)).length === 1, '«چاپ همه»: only the detail of doctor A says «۳٬۹۹۸ ردیف از ۴٬۱۰۲»', all.h2);
  // ---- the page: «مالی ← هزینه‌ها و سود»
  await p.evaluate(() => { financeOverview.sec = 'pl'; renderFinanceOverview() }); await p.waitForSelector('[data-ft="m1mat"] tfoot', { timeout: 30000 });
  v = await read(p, 'm1expr');
  ok(/۳٬۰۰۰ ردیف از ۳٬۱۰۱/.test(v.count) && /۳٬۰۰۰ ردیف از ۳٬۱۰۱/.test(v.xl.sub) && whole(v, 'مبلغ', 3105000), '«ریز هزینه‌ها»: «۳٬۰۰۰ ردیف از ۳٬۱۰۱», «جمع» 3,105,000 on the screen, in Excel and on paper', [v.count, v.foot, v.xl.foot]);
  v = await read(p, 'm1mat');
  ok(/۳٬۰۰۰ ردیف از ۳٬۰۱۰/.test(v.count) && /۳٬۰۰۰ ردیف از ۳٬۰۱۰/.test(v.xl.sub) && whole(v, 'بها', 3010000) && whole(v, 'تعداد', 3010), '«ایمپلنت و مواد مصرف‌شده»: «۳٬۰۰۰ ردیف از ۳٬۰۱۰», «جمع» 3,010 and 3,010,000', [v.count, v.foot, v.xl.foot]);
  // ---- the page: the accountant's creditors and walk-in debtors
  const q = await open('accountant'); await q.evaluate(() => loadAccRep()); await W(3000);
  const t = await q.evaluate(() => document.body.textContent);
  ok(/۳۰۰ نفر از ۳۲۱ نفرِ این فهرست آمده است/.test(t), 'accountant: a line under «بستانکاران» says that 300 of 321 are listed');
  ok(/۳۰۰ نفر از ۳۱۰ نفرِ این فهرست آمده است/.test(t), 'accountant: a line under «سرپایی» says that 300 of 310 are listed');
  const fa2 = n => n.toLocaleString('en-US').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]).replace(/,/g, '٬');
  ok(t.includes(fa2(wantCred)) && t.includes(fa2(310 * 700000)), 'accountant: the two headings carry the sum of all', [fa2(wantCred), fa2(310 * 700000)]);
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
