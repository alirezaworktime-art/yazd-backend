// paper-files-in-reports.test.mjs (server + page; audit reports/2, reports/1, balance/3, page/1): a paper file (id arc-…) counts in every report like a normal file, on the real
// day of the treatment / payment, never on the day it was typed in; receipts and «طلب از بیماران» have one definition each, so the dashboard, the
// management reports, «مالی» (m1Rep) and the accountant's report (accReport) give the same number for the same period.
// Run: node scripts/run-test.mjs tests/reports/paper-files-in-reports/paper-files-in-reports.test.mjs
import { createRequire } from 'node:module';
import { start, uuid } from '../../harness/audit/A.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const W = ms => new Promise(r => setTimeout(r, ms));
/* in the full regression four streams start servers at once: a server that is not up in time (or a taken port) gets one more try */
const h = await start().catch(async () => { await W(3000); return start() });
const td = h.today(), dd = n => new Date(Date.parse(td) + n * 864e5).toISOString().slice(0, 10);
const OLD = dd(-400), OLD2 = dd(-398), PAYD = dd(-395), RCV = dd(-3);
const PA = { from: dd(-420), to: dd(-380) }, PB = { from: dd(-10), to: td }, PALL = { from: dd(-420), to: td };
const sum = (rows, k) => (rows || []).reduce((a, x) => a + (Number(x[k]) || 0), 0);

/* ---- normal files: A confirmed, pays 10M cash (debtor); C has a plan that is not confirmed ---- */
const A = await h.add('بیمار الف'); await h.plan(A, 'بیمار الف'); await h.confirm(A, 'بیمار الف');
const C = await h.add('بیمار ج'); await h.plan(C, 'بیمار ج');
const TA = Number(h.sql(`select total from plans where id='${A}'`)[0].total);
await h.must('consultant', 'payAdd', { id: A, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 10000000, by: 'م', note: '' }, sendId: uuid() });
/* ---- paper files, typed in today: P1 finished (10M; 4M cash on PAYD; a 2M cheque received 3 days ago, due today, cashed) · P2 finished (20M; 5M cash
        on PAYD) · P3 still in treatment (8M, nothing paid, a second session two days after the first) ---- */
const arc = (name, lines, pays, extra) => h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: Object.assign({ v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc: 'دکتر نمونه', pfile: '', lines, pays, disc: {}, settled: false, rem: '', open: false }, extra || {}) });
const imp = (day, tooth, price) => ({ id: 'l' + uuid().slice(0, 10), k: 'imp', day, doc: 'دکتر نمونه', teeth: [tooth], n: 1, price, imp: { [tooth]: { b: 'Root', d: '4', l: '10' } } });
const cash = (day, amount) => ({ id: 'p' + uuid().slice(0, 12), amount, day, meth: 'cash', note: '' });
const P1 = (await arc('کاغذی یک', [imp(OLD, 'UR6', 10000000)], [cash(PAYD, 4000000)])).id;
const P2 = (await arc('کاغذی دو', [imp(OLD, 'UL6', 20000000)], [cash(PAYD, 5000000)])).id;
const P3 = (await arc('کاغذی سه', [imp(OLD, 'LR6', 4000000), imp(OLD2, 'LL6', 4000000)], [], { open: true, type: 'fix', stage: 'impr' })).id;
ok(P1.startsWith('arc-') && P2.startsWith('arc-') && P3.startsWith('arc-'), 'three paper files saved', [P1, P2, P3]);
const cq = 'cq' + uuid().slice(0, 10);
await h.must('staff', 'payAdd', { id: P1, pid: cq, pay: { kind: 'chq', part: 's', amount: 2000000, day: RCV, due: td, no: '123456', bank: 'ملی', by: 'منشی' }, sendId: uuid() });
{ let r = await h.call('accountant', 'paySet', { pid: cq, st: 'ok' }); if (!r || r.ok === false) r = await h.call('manager', 'paySet', { pid: cq, st: 'ok' }); ok(r && r.ok !== false, 'the cheque of the paper file is cashed', r); }
{ const r = h.sql(`select substr(p.createdAt,1,10) c, y.kind kind, substr(y.at,1,10) at from plans p left join pays y on y.plan=p.id and y.kind='arc' where p.id='${P1}'`)[0];
  ok(r.kind === 'arc' && r.at === PAYD && r.c >= dd(-1), 'the stored rows are as before (typed in today, payment kind arc on its day): the reports read them, nothing is rewritten', r); }

const mr = (kind, per, extra) => h.must('manager', 'mgrReport', Object.assign({ kind, from: per.from, to: per.to }, extra || {}));
const st = await h.must('manager', 'stats', {}); /* cached for a minute on the server: asked once, after everything is entered */
/* a stored time (UTC ISO) is on its Tehran day, as the server's reports and the dashboard page (toLocalDay) read it: between 00:00 and 03:30 Tehran the UTC date is the day before */
const TEH = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }), tday = v => { const s = String(v || ''); return s.length <= 10 ? s : TEH.format(new Date(s)) };
const S = st.S, sp = st.plans.map(r => ({ st: S[r[0]], c: tday(S[r[1]]), d: tday(S[r[2]]), t: r[3], s1: tday(S[r[10]]) }));
const inP = (d, per) => !!d && d >= per.from && d <= per.to;
const dConf = per => sp.filter(p => (p.st === 'confirmed' || p.st === 'modified') && inP(p.d || p.c, per));
const dRecv = per => st.okd.filter(r => inP(String(r[1]).slice(0, 10), per)).reduce((a, r) => a + Number(r[2]), 0);

/* ---- 1) receipts: one number for one period, everywhere ---- */
const EXP = { PA: 9000000, PB: 12000000, PALL: 21000000 };
for (const [nm, per] of [['PA', PA], ['PB', PB], ['PALL', PALL]]) {
  const rv = await mr('rev', per), pl = await mr('pl', per), mo = await mr('monthly', per), pm = await mr('paym', per);
  const m1 = await h.must('manager', 'm1Rep', per), ac = await h.must('accountant', 'accReport', per);
  const got = { dash: dRecv(per), rev: sum(rv.rows, 'cash') + sum(rv.rows, 'card') + sum(rv.rows, 'chq') + sum(rv.rows, 'arc'), pl: sum(pl.rows, 'got'), monthly: sum(mo.rows, 'got'), paym: sum(pm.kinds, 'sum'),
    m1: m1.rcv.total, acc: ac.inc.cash + ac.inc.card + ac.inc.chq + (ac.inc.arc || 0) };
  ok(Object.values(got).every(v => v === EXP[nm]), nm + ': receipts are ' + EXP[nm] + ' in the dashboard, rev, pl, monthly, paym, «مالی» and the accountant report', got);
  ok(sum(rv.rows, 'arc') === m1.rcv.by.arc && m1.rcv.by.arc === (ac.inc.arc || 0) && sum(rv.rows, 'chq') === m1.rcv.by.chq && sum(rv.rows, 'cash') === m1.rcv.by.cash, nm + ': the columns (cash, cheque, paper file) agree too', { rev: [sum(rv.rows, 'cash'), sum(rv.rows, 'chq'), sum(rv.rows, 'arc')], m1: m1.rcv.by, acc: ac.inc });
}
{ const rv = await mr('rev', PALL);
  ok(rv.rows.some(x => x.day === PAYD && x.arc === 9000000), 'the paper cash payments are on the day they were paid', rv.rows);
  ok(rv.rows.some(x => x.day === td && x.chq === 2000000), 'the cheque of a paper file counts on its due day when cashed (the cheque rule of normal files)', rv.rows);
  ok(sum(rv.rows, 'cash') === 10000000 && sum(rv.rows, 'card') === 0, 'the normal cash payment stays in the cash column', rv.rows); }

/* ---- 2) a paper file is a confirmed plan / sale on its real day, never on the day it was typed in ---- */
{ const fa = await mr('funnel', PA), fb = await mr('funnel', PB), n = (f, k) => (f.rows.find(x => x.k === k) || {}).n;
  ok(n(fa, 'recv') === 3 && n(fa, 'plan') === 3 && n(fa, 'conf') === 3 && n(fa, 'surg') === 3 && n(fa, 'pdone') === 2, 'funnel of the old period: 3 paper files received, confirmed and operated, 2 delivered', fa.rows.map(x => [x.k, x.n]));
  ok(n(fb, 'recv') === 2 && n(fb, 'plan') === 2 && n(fb, 'conf') === 1 && n(fb, 'surg') === 0 && n(fb, 'pdone') === 0, 'funnel of this period: only the two normal patients (1 confirmed); no paper file', fb.rows.map(x => [x.k, x.n]));
  const ma = await mr('monthly', PA), mb = await mr('monthly', PB), at = (m, d) => m.rows.find(x => x.day === d) || {};
  ok(at(ma, OLD).recv === 3 && at(ma, OLD).conf === 3 && at(ma, OLD).val === 38000000 && at(ma, OLD).ses === 3 && at(ma, OLD2).ses === 1 && sum(ma.rows, 'pdone') === 2, 'monthly: the paper files, their value, sessions and deliveries are on the treatment days', ma.rows);
  ok(sum(mb.rows, 'recv') === 2 && sum(mb.rows, 'conf') === 1 && sum(mb.rows, 'val') === TA && sum(mb.rows, 'ses') === 0 && sum(mb.rows, 'pdone') === 0, 'monthly of this period: the normal confirmed plan only', mb.rows);
  const ra = await mr('rev', PA), rb = await mr('rev', PB);
  ok(sum(ra.rows, 'conf') === 3 && sum(ra.rows, 'val') === 38000000 && sum(rb.rows, 'conf') === 1 && sum(rb.rows, 'val') === TA, 'rev: confirmed plans and their value by the real day', [ra.rows, rb.rows]);
  const cv = await mr('conv', PA, { p: { g: 'doc' } }); ok(sum(cv.rows, 'conf') === 3 && sum(cv.rows, 'val') === 38000000, 'conv: the paper files are confirmed plans of the old period', cv.rows);
  ok(dConf(PA).length === 3 && dConf(PA).reduce((a, p) => a + p.t, 0) === 38000000 && dConf(PB).length === 1 && dConf(PB)[0].t === TA, 'dashboard: the same confirmed plans and value in each period', [dConf(PA), dConf(PB)]);
  ok(sp.filter(p => inP(p.c, PB)).length === 2 && sp.filter(p => inP(p.c, PA)).length === 3 && sp.filter(p => inP(p.s1, PA)).length === 3, 'dashboard: received / first surgery of the paper files on the real day', sp);
  const im = await mr('imp', PA); ok(im.rows.length === 4 && im.rows.every(x => x.day === OLD || x.day === OLD2), 'implants of the paper sessions by the session day', im.rows);
  const tm = await mr('times', PALL), row = k => tm.rows.find(x => x.k === k) || {};
  ok(row('c_ca').n === 1 && row('ca_s1').n === 0, 'times: a paper file adds no made-up «پذیرش تا تأیید» / «تأیید تا جراحی» of zero days', tm.rows.map(x => [x.k, x.n, x.avg])); }

/* ---- 3) «طلب از بیماران»: the debtors list everywhere ---- */
const ac = await h.must('accountant', 'accReport', PB), m1 = await h.must('manager', 'm1Rep', PB), ar = await mr('ar', PB);
{ const PT = JSON.parse(h.sql(`select data from plans where id='${A}'`)[0].data).parts.P, want = (TA - PT - 10000000) + 4000000 + 15000000 + 8000000; /* owner, 2026-12-27: the prosthesis part of the normal file is no debt before the impression: its own figure (next line) */
  const got = { acc: ac.debtSum, m1: m1.debt.total, ar: sum(ar.rows, 'owe'), dash: st.debt };
  ok(Object.values(got).every(v => v === want), '«طلب از بیماران» = ' + want + ' in the accountant report, «مالی», «طلب کل» and the dashboard', got);
  const pr = { acc: ac.prosSum, m1: m1.debt.pros.total, ar: ar.pros, dash: st.pros }; ok(PT > 0 && Object.values(pr).every(v => v === PT) && st.prosN === 1 && want + PT === (TA - 10000000) + 27000000, 'the prosthesis part before the impression = ' + PT + ' is its own figure in the same four places; both together are the whole rest', pr);
  ok(sum(ar.rows, 'n') === 4 && st.debtN === 4 && ac.debt.length === 4, 'four debtors everywhere (one normal, three paper files)', [sum(ar.rows, 'n'), st.debtN, ac.debt.length]);
  ok((ar.rows.find(x => x.k === '4') || {}).n === 3 && (ar.rows.find(x => x.k === '0') || {}).n === 1, 'the debt of a paper file is aged from its real day, the normal one from its confirm day', ar.rows); }

/* ---- 4) the page ---- */
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const cx = await br.newContext(); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); const PE = []; p.on('pageerror', e => PE.push(String(e)));
await p.goto(h.url); await W(1500);
const en = s => String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٬,]/g, '');
{ const k = await p.evaluate(j => { dashboardState.per = 'm1'; dashboardState.data = unpackDashboardStats(j); renderDash(); return [...document.querySelectorAll('#dBody .kpi')].map(x => [x.querySelector('span').textContent, x.querySelector('b').textContent, (x.querySelector('.sub') || {}).textContent || '']) }, st);
  const K = l => k.find(x => x[0].startsWith(l)) || [];
  ok(en(K('طلب از بیماران')[1]) === String(st.debt) && /^۴ بیمار بدهکار/.test(K('طلب از بیماران')[2]) && en(K('طلب از بیماران')[2]).includes('پارت پروتز تا قالب‌گیری، جدا: ' + st.pros), 'dashboard tile «طلب از بیماران» shows the debtors list, and the prosthesis part apart', K('طلب از بیماران'));
  ok(en(K('بیمار پذیرش‌شده')[1]) === '2' && en(K('طرح تأییدشده')[1]) === '1' && en(K('ارزش طرح‌های تأییدشده')[1]) === String(TA), 'dashboard of this month: the paper files typed in today are not patients / sales of this month', k);
  ok(en(K('دریافتی')[1]) === '12000000', 'dashboard receipts of this month: the normal cash + the paper cheque due today', K('دریافتی')); }
{ const rv = await mr('rev', PALL);
  const t = await p.evaluate(j => { let o = null; REPORT_RENDERERS.rev(j, (id, title, cols, rows, opt) => { o = { cols: cols.map(c => c.l), got: rows.reduce((a, r) => a + r.got, 0), arc: rows.reduce((a, r) => a + r.arc, 0), sum: opt.sum }; return '' }); return o }, rv);
  ok(t.cols.includes('پرونده‌ی کاغذی') && t.arc === 9000000 && t.got === 21000000 && t.sum.includes('arc'), '«درآمد و دریافتی ماهانه»: a «پرونده‌ی کاغذی» column, inside «جمع دریافتی»', t); }
{ const acA = await h.must('accountant', 'accReport', PA);
  const t = await p.evaluate(async j => { api = async () => j; ensurePos = async () => { }; await loadAccRep(); const B = document.getElementById('arBox'); return { kpi: B.querySelector('.kpi b').textContent, rows: [...B.querySelectorAll('table.tbl tr')].map(r => [...r.children].map(c => c.textContent.trim())) } }, acA);
  const r = t.rows.find(x => x[0] === 'پرداخت‌های پرونده‌ی کاغذی');
  ok(en(t.kpi) === '9000000' && r && en(r[1]).startsWith('9000000'), 'accountant report: a «پرداخت‌های پرونده‌ی کاغذی» row, inside «درآمد وصول‌شده»', t);
  const t2 = await p.evaluate(async j => { api = async () => j; await loadAccRep(); return [...document.getElementById('arBox').querySelectorAll('table.tbl tr')].map(r => r.children[0].textContent.trim()) }, Object.assign({}, acA, { inc: Object.assign({}, acA.inc, { arc: 0 }) }));
  ok(!t2.includes('پرداخت‌های پرونده‌ی کاغذی'), 'no paper row when there is no paper payment in the period', t2); }
ok(PE.length === 0, 'no page error', PE);
await br.close(); h.stop();

/* ---- 5) review cases, on a fresh server: (a) an old-format paper file with only dated visits (no file day, no implant session) counts on the day
        of its first visit; (b) a paper file that later gets a new confirmed plan (data.fx4c, the real confirm flow): the paper treatment stays a
        sale of its old month, the new plan is a sale on its own confirm day, and sales + receipts still explain the debtors list ---- */
{ const g = await start().catch(async () => { await W(3000); return start() });
  const t0 = g.today(), d0 = n => new Date(Date.parse(t0) + n * 864e5).toISOString().slice(0, 10), OLDg = d0(-400), QA = { from: d0(-420), to: d0(-380) }, Q0 = { from: d0(-10), to: t0 };
  const gr = (kind, per, extra) => g.must('manager', 'mgrReport', Object.assign({ kind, from: per.from, to: per.to }, extra || {}));
  const O = await g.must('staff', 'fxArc', { id: '', by: 'منشی', arc: { name: 'کاغذی قدیمی', phone: '09139990001', nid: '', age: '50', city: 'یزد', doc: 'دکتر نمونه', file: '', imps: [], other: '', note: '', day: '', visits: [{ day: d0(-399), svc: 'روکش', cost: 2000000, paid: 0, method: 'cash' }, { day: OLDg, svc: 'ایمپلنت', cost: 5000000, paid: 3000000, method: 'cash' }], open: false } });
  { const r = g.sql(`select substr(createdAt,1,10) c, total, surgN, json_extract(data,'$.arc.day') day, json_extract(data,'$.arc.v6') v6 from plans where id='${O.id}'`)[0];
    ok(r.day === '' && !r.v6 && Number(r.surgN) === 0 && Number(r.total) === 7000000 && r.c >= d0(-1), 'old-format paper file stored as before: typed in today, no file day, no session, dated visits', r); }
  const F = (await g.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name: 'کاغذی طرح تازه', phone: '09131112233', nid: '', age: '40', city: 'یزد', doc: 'دکتر نمونه', pfile: '', lines: [imp(OLDg, 'UR5', 10000000)], pays: [cash(d0(-394), 4000000)], disc: {}, settled: false, rem: '', open: false } })).id;
  const view = async () => { const st = await g.must('manager', 'stats', {}), S = st.S; return { st, sp: st.plans.map(r => ({ st: S[r[0]], c: tday(S[r[1]]), d: tday(S[r[2]]), t: r[3] })) } };
  const conf = (sp, per) => sp.filter(p => (p.st === 'confirmed' || p.st === 'modified') && inP(p.d || p.c, per));
  const sales = async (sp, per) => { const rv = await gr('rev', per), mo = await gr('monthly', per), sv = await gr('svc', per), c = conf(sp, per);
    return { dashN: c.length, dashV: c.reduce((a, p) => a + p.t, 0), revN: sum(rv.rows, 'conf'), revV: sum(rv.rows, 'val'), monN: sum(mo.rows, 'conf'), monV: sum(mo.rows, 'val'), svcN: sv.plans } };
  const same = (x, n, v) => x.dashN === n && x.revN === n && x.monN === n && x.svcN === n && x.dashV === v && x.revV === v && x.monV === v;
  const v0 = await view(), a0 = await sales(v0.sp, QA), b0 = await sales(v0.sp, Q0);
  ok(same(a0, 2, 17000000), 'old period: the old-format file (7M) and the paper file (10M) are confirmed plans there, in the dashboard, rev, monthly and svc', a0);
  ok(same(b0, 0, 0), 'the period they were typed in: no confirmed plan, no value', b0);
  { const fa = await gr('funnel', QA), fb = await gr('funnel', Q0), mo = await gr('monthly', QA), n = (x, k) => (x.rows.find(y => y.k === k) || {}).n;
    ok(n(fa, 'recv') === 2 && n(fa, 'conf') === 2 && !n(fb, 'recv') && !n(fb, 'conf'), 'funnel: both files are received and confirmed in the old period, none in the period they were typed in', [fa.rows.map(x => [x.k, x.n]), fb.rows.map(x => [x.k, x.n])]);
    const m = mo.rows.find(x => x.day === OLDg) || {}; ok(m.recv === 2 && m.conf === 2 && m.val === 17000000 && m.got === 3000000, 'monthly: the old-format file is on the day of its first visit, with its payment', mo.rows);
    ok(v0.sp.filter(p => inP(p.c, QA)).length === 2 && v0.sp.filter(p => inP(p.c, Q0)).length === 0, 'dashboard: both files are received in the old period', v0.sp);
    const ar = await gr('ar', Q0); ok((ar.rows.find(x => x.k === '4') || {}).n === 2 && sum(ar.rows, 'owe') === 4000000 + 6000000 && v0.st.debt === 10000000, 'the debt of the old-format file is aged from its visit day (not «تا ۳۰ روز»)', ar.rows); }
  /* forty days later a new plan is confirmed on the paper file (the confirm of the consultant on the stored file) */
  await g.travel(40); const t1 = g.today(), Q1 = { from: t1, to: t1 }, QALL = { from: d0(-420), to: t1 };
  await g.confirm(F, 'کاغذی طرح تازه');
  const rF = g.sql(`select total, substr(doneAt,1,10) dn, json_extract(data,'$.fx4c') c4, json_extract(data,'$.arc.vt') vt from plans where id='${F}'`)[0], TN = Number(rF.total);
  ok(Number(rF.c4) === 1 && Number(rF.vt) === 10000000 && TN > 0 && TN !== 10000000 && rF.dn < t1, 'a new plan is confirmed on the paper file: the row keeps the paper value apart (arc.vt), its total is the new plan, doneAt is still the day it was typed in', rF);
  const v1 = await view(), a1 = await sales(v1.sp, QA), b1 = await sales(v1.sp, Q0), c1 = await sales(v1.sp, Q1), all = await sales(v1.sp, QALL);
  ok(JSON.stringify(a1) === JSON.stringify(a0), 'the old period reports the same confirmed plans and value as before the new plan (no past total changes)', [a0, a1]);
  ok(same(c1, 1, TN), 'the new plan is one confirmed plan with its own value on the day it was confirmed, in the dashboard, rev, monthly and svc', c1);
  ok(same(b1, 0, 0), 'still nothing in the period the file was typed in', b1);
  ok(v1.sp.filter(p => p.c).length === 2 && v1.sp.length === 3, 'dashboard: the paper sale is a row without a reception day, so the patient is counted once', v1.sp);
  { const fa = await gr('funnel', QALL), cv = await gr('conv', QALL, { p: { g: 'doc' } }), n = k => (fa.rows.find(y => y.k === k) || {}).n;
    ok(n('recv') === 2 && n('conf') === 2 && sum(cv.rows, 'recv') === 2 && sum(cv.rows, 'conf') === 2 && sum(cv.rows, 'val') === all.revV, 'funnel / conv: two patients, and conv carries the same total value as rev', [fa.rows.map(x => [x.k, x.n]), cv.rows]);
    const tm = await gr('times', QALL), row = k => tm.rows.find(x => x.k === k) || {};
    ok(row('c_ca').n === 0 && row('c_cons').n === 0, 'times: the old paper day is not a reception day for the wait until the new plan', tm.rows.map(x => [x.k, x.n, x.avg])); }
  { const ac = await g.must('accountant', 'accReport', QALL), m1 = await g.must('manager', 'm1Rep', QALL), ar = await gr('ar', QALL), rv = await gr('rev', QALL);
    const got = sum(rv.rows, 'cash') + sum(rv.rows, 'card') + sum(rv.rows, 'chq') + sum(rv.rows, 'arc'), debt = { acc: ac.debtSum, m1: m1.debt.total, ar: sum(ar.rows, 'owe'), dash: v1.st.debt };
    ok(all.revV === 7000000 + 10000000 + TN && got === 7000000, 'whole period: sales = both paper treatments + the new plan; receipts = the paper payments', [all, got]);
    ok(Object.values(debt).every(x => x === all.revV - got), '«طلب از بیماران» = sales − receipts, the same in the accountant report, «مالی», «طلب کل» and the dashboard', [debt, all.revV - got]); }
  g.stop(); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
