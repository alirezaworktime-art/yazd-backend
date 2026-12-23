// closed-file-money-work.test.mjs: audit2 group M4 — report item #10 (raw 32). Fake patients only.
//  #10 closing a file (m54Close) never hides or stops money work:
//      - m54Close {op:'check'} (read only, not in the change log) tells the page what is still open: waiting / bounced cheques, open refund, debt
//      - closing leaves money tasks (collect, chqdue, payok, payokl, paylost) open; other tasks are closed as before
//      - buildCartableQueue keeps the money lists of a closed file (consultant chq / rfd, reception settle, money tasks), each row marked m54cl; the card and
//        non-money work stay out of the lists as before
//      - the tick still makes the overdue-cheque task (chqdue) and the «payok» reminder (payokl) for a closed file; neither reopens it
//      - money amounts never change
//      - page: the close sheet shows the warning first (no refusal) and the closed-file mark on a money task; 1400 / 375, light / dark
// Run: node scripts/run-test.mjs tests/plans/closed-file-money-work/closed-file-money-work.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 600)); } };
const day = n => new Date(Date.now() + (h.off() + n) * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const chq = (id, amount, due, no) => h.must('consultant', 'payAdd', { id, pid: 'm4-' + uuid(), pay: { kind: 'chq', amount, due, no, bank: 'ملی', part: 's', by: 'مشاور', note: 'قسط' }, sendId: uuid() });
const task = (id, kind, info = '', ago = 0, due = '') => h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('${uuid()}','${id}',(select name from plans where id='${id}'),'09130000000','${kind}','${due || h.today()}',0,'','','','${new Date(Date.now() + (h.off() - ago) * 864e5).toISOString()}','${info}')`);
const close = (id, reason = 'done') => h.must('staff', 'm54Close', { id, op: 'close', reason, note: '', by: 'منشی' });
const check = id => h.must('staff', 'm54Close', { id, op: 'check' });
const isClosed = id => h.sql(`select k from kv where k='m54c:${id}'`).length === 1;
const open = (id, kind) => h.tasks(id).filter(t => !Number(t.done) && (!kind || t.kind === kind));
const money = () => h.sql(`select (select count(*) from pays) n, (select coalesce(sum(amount),0) from pays) s, (select group_concat(st) from pays) g, (select coalesce(sum(amount),0) from refunds) r, (select group_concat(st) from refunds) rg`)[0];
const q = role => h.call(role, 'queue', { ver: '', qh: '' });
let xS = 0, xR = 0; /* R4: money rows the backfill cases add (fake) */
const N = ['آزمایشی مالی بسته الف', 'آزمایشی مالی بسته ب', 'آزمایشی مالی بسته ج', 'آزمایشی مالی بسته د', 'آزمایشی مالی بسته ه'];
try {
  const m0 = money();
  /* ================= the sheet's check, the close, the lists ================= */
  let idA = '', idC = '';
  await blk(async () => {
    const id = idA = await mk(N[0]), ctl = idC = await mk(N[1]);
    await chq(id, 15000000, day(3), '111222'); await chq(ctl, 15000000, day(3), '333444');
    task(id, 'collect', 'مانده'); task(id, 'payok', 'surg', 4);
    h.sql(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('${uuid()}','${id}','${N[0]}',2000000,'استرداد آزمایشی','open','مشاور','${new Date().toISOString()}','','','','')`);
    const mA = money(), au0 = h.sql(`select count(*) n from audit`)[0].n, ev0 = h.sql(`select count(*) n from events where plan='${id}'`)[0].n;
    const c = await check(id);
    ok(c.w && c.w.chq === 1 && c.w.chqS === 15000000 && c.w.bnc === 0 && c.w.rfd === 1 && c.w.rfdS === 2000000, '#10 check: 1 waiting cheque (15,000,000) and the open refund (2,000,000)', c);
    ok(c.w && c.w.debt > 0, '#10 check: the debt as the debtors list counts it (paid / cheque given, rest > 0)', c);
    ok(!isClosed(id) && h.sql(`select count(*) n from audit`)[0].n === au0 && h.sql(`select count(*) n from events where plan='${id}'`)[0].n === ev0, '#10 check: changes nothing, no change-log / history line');
    const cs = await h.call('surgery', 'm54Close', { id, op: 'check' }); ok(cs.ok === false && !cs.w, '#10 check: surgery role refused as before (no wider access)', cs);
    const cc = await h.call('consultant', 'm54Close', { id, op: 'check' }); ok(cc.ok && cc.w && cc.w.chq === 1, '#10 check: consultant may check (as he may close)', cc);
    const bk = open(id, 'book'); ok(bk.length === 1, 'setup: the patient has an open booking task', h.tasks(id));
    const r = await close(id); ok(r.c && isClosed(id), '#10 close is not refused with an open cheque / refund / debt', r);
    ok(open(id, 'collect').length === 1 && open(id, 'payok').length === 1, '#10 close: money tasks (collect, payok) stay open', h.tasks(id));
    ok(!open(id, 'book').length, 'close: the booking task is closed as before', h.tasks(id));
    const k = JSON.parse(h.sql(`select v from kv where k='m54c:${id}'`)[0].v); ok(!k.t.some(x => open(id).some(t => t.id === x[0])), 'close: the open money tasks are not in the close list', k.t);
    const qc = await q('consultant'), qs = await q('staff');
    const cr = (qc.chq || []).filter(x => x.plan === id), rr = (qc.rfd || []).filter(x => x.plan === id);
    ok(cr.length === 1 && cr[0].m54cl === 1 && Number(cr[0].amount) === 15000000, '#10 lists: the cheque stays in the consultant\'s cheques, marked closed', qc.chq);
    ok(rr.length === 1 && rr[0].m54cl === 1, '#10 lists: the open refund stays in the consultant\'s refunds, marked closed', qc.rfd);
    const tk = (qs.tasks || []).filter(x => x.plan === id);
    ok(tk.some(x => x.kind === 'collect' && x.m54cl === 1) && tk.some(x => x.kind === 'payok' && x.m54cl === 1), '#10 lists: reception sees the money tasks, marked closed', tk);
    ok(!tk.some(x => x.kind === 'book') && !(qs.items || []).some(x => x.id === id), 'lists: no card and no booking work for the closed file (as before)', tk);
    ok((qc.chq || []).some(x => x.plan === ctl && !x.m54cl) && !(qs.tasks || []).some(x => x.plan === ctl && x.m54cl), 'lists: an open file is not marked', qc.chq);
    const w = await h.where(id); ok(w.includes('consultant:chq') && w.includes('consultant:rfd') && w.includes('staff:tasks') && !w.includes('staff:card'), '#10 where: chq, rfd, money tasks; no card', w);
    const mB = money(); ok(mA.n === mB.n && mA.s === mB.s && mA.g === mB.g && mA.r === mB.r && mA.rg === mB.rg, '#10 money unchanged by check / close', [mA, mB]);
  });
  /* ================= the tick: chqdue / payokl for a closed file, no reopen ================= */
  await blk(async () => {
    const id = idA, ctl = idC; const mA = money();
    await h.travel(8); for (const r of ['staff', 'consultant', 'manager']) await q(r);
    ok(open(id, 'chqdue').length === 1, '#10 tick: the overdue-cheque task is made for the closed file', h.tasks(id));
    ok(open(ctl, 'chqdue').length === 1, 'tick: and for the open control file (as before)', h.tasks(ctl));
    ok(open(id, 'payokl').length === 1, '#10 tick: the «payok» reminder (payokl) is made for the closed file', h.tasks(id));
    ok(isClosed(id), '#10 tick: an automatic money reminder does not reopen the file', JSON.parse(h.sql(`select v from kv where k='m54closed'`)[0].v));
    const ev = h.sql(`select title from events where plan='${id}' and kind='m54Close'`); ok(!ev.some(e => /باز شد/.test(e.title)), 'tick: no reopen history line', ev);
    const qs = await q('staff'), tk = (qs.tasks || []).filter(x => x.plan === id);
    ok(tk.some(x => x.kind === 'chqdue' && x.m54cl === 1) && tk.some(x => x.kind === 'payokl' && x.m54cl === 1), '#10 lists: reception sees chqdue / payokl of the closed file', tk);
    await h.travel(8); await q('staff'); ok(open(id, 'chqdue').length === 1, 'tick: one chqdue, not one per week while it is open', h.tasks(id).filter(t => t.kind === 'chqdue'));
    const mB = money(); ok(mA.n === mB.n && mA.s === mB.s && mA.g === mB.g, '#10 money unchanged by the tick', [mA, mB]);
    const o = await h.must('staff', 'm54Close', { id, op: 'open', by: 'منشی' }); ok(o.back && !isClosed(id), 'open: the file opens', o);
    ok(open(id, 'chqdue').length === 1 && open(id, 'collect').length === 1 && open(id, 'payok').length === 1, 'open: money tasks not doubled', h.tasks(id));
    const qs2 = await q('staff'); ok(!(qs2.tasks || []).some(x => x.plan === id && x.m54cl), 'open: rows no longer marked closed', (qs2.tasks || []).filter(x => x.plan === id));
  });
  /* ================= bounced cheque, settlement list, a file without open money ================= */
  await blk(async () => {
    const id = await mk(N[2]); await chq(id, 9000000, day(1), '555666'); h.sql(`update pays set st='bounce' where plan='${id}' and kind='chq'`);
    const c = await check(id); ok(c.w.bnc === 1 && c.w.bncS === 9000000 && c.w.chq === 0, '#10 check: the bounced cheque', c);
    await close(id, 'moved'); const qc = await q('consultant'); ok((qc.chq || []).some(x => x.plan === id && x.st === 'bounce' && x.m54cl === 1), '#10 lists: the bounced cheque of a closed file stays', qc.chq);
    const id2 = await mk(N[3]); h.sql(`update plans set settle='pending', surg='{"diff":5000000,"finishedAt":"2026-01-01T08:00:00.000Z"}' where id='${id2}'`);
    await h.must('staff', 'm54Close', { id: id2, op: 'close', reason: 'else', note: '', by: 'منشی' });
    const qs = await q('staff'); const st = (qs.settle || []).filter(x => x.id === id2); ok(st.length === 1 && st[0].m54cl === 1 && st[0].diff === 5000000, '#10 lists: reception\'s surgery-cost settlement stays for a closed file', qs.settle);
    const id3 = await mk(N[4]); const c3 = await check(id3); ok(c3.w && !c3.w.chq && !c3.w.bnc && !c3.w.rfd && !c3.w.debt, 'check: a file with nothing open in money gives zeros (no warning)', c3);
  });
  /* ================= review: files closed before #10 get their money tasks back once (tick, kv m54mt10); nodis while the cost difference is open ================= */
  await blk(async () => {
    let mA = money(); const ev = id => h.sql(`select title, detail from events where plan='${id}' and kind='m54Close' order by at`), kv = id => JSON.parse(h.sql(`select v from kv where k='m54c:${id}'`)[0].v);
    const setKv = (id, k) => h.sql(`update kv set v='${JSON.stringify(k).replace(/'/g, "''")}' where k='m54c:${id}'`);
    const oldClose = (id, kinds, note = '') => { const k = kv(id); for (const t of open(id).filter(t => kinds.includes(t.kind))) { h.sql(`update tasks set done=1, doneAt='${k.at}', note='پرونده بسته شد: درمان تمام شد' where id='${t.id}'`); if (Array.isArray(k.t)) k.t.push([t.id, note, k.at]); } setKv(id, k); };
    const P = ['آزمایشی مالی قدیم الف', 'آزمایشی مالی قدیم ب', 'آزمایشی مالی قدیم ج', 'آزمایشی مالی قدیم د', 'آزمایشی مالی قدیم ه', 'آزمایشی مالی قدیم و'];
    /* P1: a close with the list (#27) from before #10: collect + payok closed and listed */
    const p1 = await mk(P[0]); task(p1, 'collect', 'مانده'); task(p1, 'payok', 'surg', 4); await close(p1); oldClose(p1, ['collect', 'payok'], 'یادداشت قبلی');
    /* P2: a close from before the list (legacy): collect closed, found by time and note */
    const p2 = await mk(P[1]); task(p2, 'collect', 'مانده'); await close(p2); oldClose(p2, ['collect']); { const k = kv(p2); delete k.t; delete k.a; setKv(p2, k); }
    /* P3: guards — payok already allowed, chqdue without an overdue cheque, collect beside an open one of the same info */
    const p3 = await mk(P[2]); task(p3, 'payok', 'surg'); task(p3, 'chqdue', '1 چک'); task(p3, 'collect', 'مانده'); await close(p3); oldClose(p3, ['payok', 'chqdue', 'collect']);
    h.sql(`insert into kv (k,v) values ('fx4ok:${p3}:surg','{"at":"x","why":"t"}')`); task(p3, 'collect', 'مانده');
    /* P4: nodis with the surgery-cost difference open; P5: nodis without it (discharge only) */
    const p4 = await mk(P[3]); h.sql(`update plans set settle='pending', surg='{"diff":4000000,"finishedAt":"2026-01-01T08:00:00.000Z"}' where id='${p4}'`); task(p4, 'nodis', 'اختلاف هزینه‌ی جراحی تسویه نشده'); await close(p4); oldClose(p4, ['nodis']);
    const p5 = await mk(P[4]); task(p5, 'nodis', 'ترخیص ثبت نشده'); await close(p5); oldClose(p5, ['nodis']);
    /* audit2-money R4 #5: P7 collect settled while closed (paid in full before the backfill) — stays done; P8 paylost whose refund was recorded while
       closed — stays done; P9 paylost with the money still held — back; #6: P10 an old collect beside a newer open one with other info — stays done */
    const pay = (id, amount) => { h.sql(`insert into pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos) values ('${uuid()}','${id}',(select name from plans where id='${id}'),'cash','s',${amount},'','','','ok','${new Date().toISOString()}','مشاور','آزمایشی','','')`); xS += amount; };
    const R4 = ['آزمایشی مالی قدیم ز', 'آزمایشی مالی قدیم ح', 'آزمایشی مالی قدیم ط', 'آزمایشی مالی قدیم ی'];
    const p7 = await mk(R4[0]); task(p7, 'collect', 'مانده'); await close(p7); oldClose(p7, ['collect'], 'یادداشت قبلی');
    const t7 = Number(h.sql(`select total from plans where id='${p7}'`)[0].total); pay(p7, t7);
    const p8 = await mk(R4[1]); h.sql(`update plans set queue='lost' where id='${p8}'`); pay(p8, 3000000); task(p8, 'paylost', 'دریافتی 3000000'); await close(p8); oldClose(p8, ['paylost']);
    h.sql(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('${uuid()}','${p8}','${R4[1]}',3000000,'استرداد آزمایشی','open','مشاور','${new Date().toISOString()}','','','','')`); xR += 3000000;
    const p9 = await mk(R4[2]); h.sql(`update plans set queue='lost' where id='${p9}'`); pay(p9, 2000000); task(p9, 'paylost', 'دریافتی 2000000'); await close(p9); oldClose(p9, ['paylost']);
    const p10 = await mk(R4[3]); task(p10, 'collect', 'جراحی با ۵٬۰۰۰٬۰۰۰ مانده — قدیم'); await close(p10); oldClose(p10, ['collect']); task(p10, 'collect', 'تحویل با ۷٬۰۰۰٬۰۰۰ مانده — تازه');
    /* round 2 (R4 review): paylost mirrors addLostPatientPaymentTask — P11 a lost patient holding only a waiting cheque: back; P12 lost, its money refunded and paid out:
       stays done; collect keeps the earliest follow-up — P13 an old collect due earlier than the open one: back (two open); P14 due later: stays done */
    const R5 = ['آزمایشی مالی قدیم ک', 'آزمایشی مالی قدیم ل', 'آزمایشی مالی قدیم م', 'آزمایشی مالی قدیم ن'];
    const p11 = await mk(R5[0]); h.sql(`update plans set queue='lost' where id='${p11}'`);
    h.sql(`insert into pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos) values ('${uuid()}','${p11}','${R5[0]}','chq','s',10000000,'${day(40)}','9911','ملی','wait','${new Date().toISOString()}','مشاور','آزمایشی','','')`); xS += 10000000;
    task(p11, 'paylost', 'دریافتی 0 · چک منتظر وصول 10000000'); await close(p11); oldClose(p11, ['paylost']);
    const p12 = await mk(R5[1]); h.sql(`update plans set queue='lost' where id='${p12}'`); pay(p12, 4000000); task(p12, 'paylost', 'دریافتی 4000000'); await close(p12); oldClose(p12, ['paylost']);
    h.sql(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('${uuid()}','${p12}','${R5[1]}',4000000,'استرداد آزمایشی','paid','مشاور','${new Date().toISOString()}','${new Date().toISOString()}','حسابدار','cash','')`); xR += 4000000;
    const p13 = await mk(R5[2]); task(p13, 'collect', 'قدیم زودتر', 0, day(0)); await close(p13); oldClose(p13, ['collect']); task(p13, 'collect', 'تازه دیرتر', 0, day(6));
    const p14 = await mk(R5[3]); task(p14, 'collect', 'قدیم دیرتر', 0, day(6)); await close(p14); oldClose(p14, ['collect']); task(p14, 'collect', 'تازه زودتر', 0, day(0));
    mA = money();
    const closedT = id => h.sql(`select id from tasks where plan='${id}' and done=1 and note like 'پرونده بسته شد:%'`);
    ok(closedT(p1).length >= 3 && !open(p1, 'collect').length && !open(p2, 'collect').length, 'setup: old-style closes shut the money tasks', [h.tasks(p1), h.tasks(p2)]);
    h.sql(`delete from kv where k='m54mt10'`);
    await h.travel(1); for (const r of ['staff', 'consultant', 'manager']) await q(r);
    ok(h.sql(`select count(*) n from kv where k='m54mt10'`)[0].n === 1, 'review backfill: runs once (flag set)');
    const c1 = open(p1, 'collect'), k1 = kv(p1);
    ok(c1.length === 1 && h.sql(`select note from tasks where id='${c1[0].id}'`)[0].note === 'یادداشت قبلی' && open(p1, 'payok').length === 1, 'review backfill: list close — collect (with its saved note) and payok open again', h.tasks(p1));
    ok(isClosed(p1) && !open(p1, 'book').length, 'review backfill: the file stays closed; non-money work stays closed', h.tasks(p1));
    ok(!k1.t.some(x => [c1[0].id, open(p1, 'payok')[0].id].includes(x[0])) && k1.t.some(x => h.tasks(p1).some(t => t.id === x[0] && t.kind === 'book')), 'review backfill: the list loses the tasks put back, keeps the book task', k1.t);
    ok(open(p1, 'payokl').length === 1, 'review backfill: W3 then makes payokl for the reopened payok', h.tasks(p1));
    ok(ev(p1).some(e => e.title === 'کارهای مالی پرونده‌ی بسته دوباره باز شد' && /^2 کار مالی/.test(e.detail)), 'review backfill: one history line', ev(p1));
    ok(open(p2, 'collect').length === 1 && isClosed(p2) && !Array.isArray(kv(p2).t), 'review backfill: legacy close — collect open again, close record untouched', [h.tasks(p2), kv(p2)]);
    ok(!open(p3, 'payok').length && !open(p3, 'chqdue').length && open(p3, 'collect').length === 1 && !ev(p3).some(e => /مالی/.test(e.title)), 'review backfill: guards — allowed payok, chqdue without overdue cheque, a second collect stay closed; no history line', h.tasks(p3));
    { const b7 = await check(p7); ok(t7 > 0 && !open(p7, 'collect').length && !(b7.w && b7.w.debt > 0) && !ev(p7).some(e => /مالی/.test(e.title)), 'R4 #5 backfill: collect settled while closed (owes 0) stays done; no history line', [t7, b7, h.tasks(p7)]); }
    ok(open(p8, 'paylost').length === 1 && open(p9, 'paylost').length === 1, 'R4 #5 backfill: paylost with its refund recorded but not paid out comes back; with money still held comes back', [h.tasks(p8), h.tasks(p9)]);
    ok(open(p11, 'paylost').length === 1 && !open(p12, 'paylost').length, 'R4 round 2 backfill: paylost of a lost patient holding only a waiting cheque comes back; one refunded and paid out stays done', [h.tasks(p11), h.tasks(p12)]);
    { const c13 = open(p13, 'collect'), c14 = open(p14, 'collect'); ok(c13.length === 2 && c13.some(t => /قدیم/.test(t.info)) && c14.length === 1 && /تازه/.test(c14[0].info), 'R4 round 2 backfill: an old collect due earlier than the open one comes back (earliest follow-up kept); one due later stays done', [h.tasks(p13), h.tasks(p14)]); }
    { const c10 = open(p10, 'collect'); ok(c10.length === 1 && /تازه/.test(c10[0].info), 'R4 #6 backfill: an old collect beside a newer open one (other info) stays done — one open collect', h.tasks(p10)); }
    ok(open(p4, 'nodis').length === 1 && !open(p5, 'nodis').length, 'review backfill: nodis back only while the cost difference is open', [h.tasks(p4), h.tasks(p5)]);
    const qs = await q('staff'), tk = (qs.tasks || []).filter(x => [p1, p2, p4].includes(x.plan));
    ok(tk.some(x => x.plan === p1 && x.kind === 'collect' && x.m54cl === 1) && tk.some(x => x.plan === p2 && x.kind === 'collect' && x.m54cl === 1) && tk.some(x => x.plan === p4 && x.kind === 'nodis' && x.m54cl === 1), 'review backfill: reception sees them, marked closed', tk);
    ok(!(qs.tasks || []).some(x => x.plan === p5), 'review: no nodis row of a closed file without an open cost difference', (qs.tasks || []).filter(x => x.plan === p5));
    /* once only: another old-style close after the flag is not touched */
    const p6 = await mk(P[5]); task(p6, 'collect', 'مانده'); await close(p6); oldClose(p6, ['collect']); await h.travel(1); await q('staff');
    ok(!open(p6, 'collect').length, 'review backfill: once only (flag) — later runs change nothing', h.tasks(p6));
    /* «باز کردن» afterwards: nothing doubled, the book work comes back */
    const o1 = await h.must('staff', 'm54Close', { id: p1, op: 'open', by: 'منشی' }); ok(!isClosed(p1) && open(p1, 'collect').length === 1 && open(p1, 'payok').length === 1 && open(p1, 'book').length === 1, 'review: open after the backfill — money not doubled, book back', [o1, h.tasks(p1)]);
    const o2 = await h.must('staff', 'm54Close', { id: p2, op: 'open', by: 'منشی' }); ok(!isClosed(p2) && open(p2, 'collect').length === 1 && open(p2, 'book').length === 1, 'review: legacy open after the backfill — collect single, book back', [o2, h.tasks(p2)]);
    /* R4: «باز کردن» of the files whose money tasks the backfill left done: none of them comes back (same rule), nothing doubled */
    for (const [pid, kd, n] of [[p7, 'collect', 0], [p8, 'paylost', 1], [p10, 'collect', 1], [p11, 'paylost', 1], [p12, 'paylost', 0], [p14, 'collect', 1]]) { await h.must('staff', 'm54Close', { id: pid, op: 'open', by: 'منشی' });
      ok(!isClosed(pid) && open(pid, kd).length === n, 'R4: open after the backfill — ' + kd + ' ' + (n ? 'single' : 'stays done'), h.tasks(pid)); }
    /* new closes: nodis stays open with the cost difference open, closes without it */
    const n4 = (await mk('آزمایشی مالی nodis الف')), n5 = (await mk('آزمایشی مالی nodis ب'));
    h.sql(`update plans set settle='pending', surg='{"diff":3000000,"finishedAt":"2026-01-01T08:00:00.000Z"}' where id='${n4}'`); task(n4, 'nodis', 'اختلاف هزینه‌ی جراحی تسویه نشده'); task(n5, 'nodis', 'ترخیص ثبت نشده');
    await close(n4); await close(n5);
    ok(open(n4, 'nodis').length === 1 && !kv(n4).t.some(x => h.tasks(n4).some(t => t.id === x[0] && t.kind === 'nodis')), 'review close: nodis with the cost difference open stays open, not in the list', [h.tasks(n4), kv(n4)]);
    ok(!open(n5, 'nodis').length && kv(n5).t.some(x => h.tasks(n5).some(t => t.id === x[0] && t.kind === 'nodis')), 'review close: discharge-only nodis closes as before (listed)', [h.tasks(n5), kv(n5)]);
    const qs2 = await q('staff'); ok((qs2.tasks || []).some(x => x.plan === n4 && x.kind === 'nodis' && x.m54cl === 1), 'review lists: nodis of a closed file with the cost difference open is shown, marked', (qs2.tasks || []).filter(x => x.plan === n4));
    const mB = money(); ok(mA.n === mB.n && mA.s === mB.s && mA.g === mB.g && mA.r === mB.r, 'review: money unchanged by the backfill', [mA, mB]);
  });
  { const m1 = money(); ok(Number(m1.s) === Number(m0.s) + 15000000 * 2 + 9000000 + xS && Number(m1.r) === Number(m0.r) + 2000000 + xR, 'money: only the test cheques / refund were added; no amount lost', [m0, m1]); }
  /* ================= page ================= */
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw = 1400, vh = 900, dark = false) => { const cx = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', x => PE.push(x.message.slice(0, 200))); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { cx, p } };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/m4-' + n + '.png' });
  const fits = p => p.evaluate(() => { const s = [...document.querySelectorAll('#m54ClSh .in, #m54ClW')].filter(x => x.offsetParent); return document.documentElement.scrollWidth <= innerWidth + 1 && s.every(i => i.scrollWidth <= i.clientWidth + 1) });
  try {
    for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) { await blk(async () => {
      const tag = vw + (dark ? '-dark' : '-light'), nm = 'آزمایشی صفحه مالی ' + tag, id = await mk(nm), nm0 = 'آزمایشی صفحه بی‌حساب ' + tag, id0 = await mk(nm0);
      await chq(id, 12000000, day(5), '7788' + vw); task(id, 'collect', 'مانده', 0, new Date(Date.now() - 864e5 + 3.5 * 36e5).toISOString().slice(0, 10)); /* due yesterday on the browser's own clock (the server's runs ahead) */
      const { cx, p } = await login('staff', vw, vh, dark);
      await p.evaluate(([i, n]) => openFile(i, n), [id, nm]); await W(2500);
      await p.click('#m54CloseB'); await W(1500);
      const v = await p.evaluate(() => { const w = document.getElementById('m54ClW'), g = document.getElementById('m54CloseGo'); return { t: w ? w.textContent : '', cls: w ? w.className : '', dis: g ? g.disabled : null } });
      ok(/حساب باز دارد/.test(v.t) && /چک در انتظار وصول/.test(v.t) && /۱۲٬۰۰۰٬۰۰۰ تومان/.test(v.t) && /بدهی بیمار/.test(v.t) && /m54w on/.test(v.cls), 'page ' + tag + ': close sheet warns first: waiting cheque with amount, debt', v);
      ok(v.dis === false, 'page ' + tag + ': warning only — «بستن پرونده» can be pressed', v);
      ok(await fits(p), 'page ' + tag + ': close sheet fits (no side scroll)'); await shot(p, 'warn-' + tag);
      await p.selectOption('#m54Why', 'done'); await p.click('#m54CloseGo'); await W(1500);
      ok(isClosed(id) && open(id, 'collect').length === 1, 'page ' + tag + ': closed from the page; collect stays open', h.tasks(id));
      await p.evaluate(() => { try { pollQueue(true) } catch (e) { } }); await W(2500);
      const mk4 = await p.evaluate(n => { const L = [...document.querySelectorAll('.item.task')].filter(x => x.textContent.includes(n)); return L.map(x => ({ t: x.textContent, vis: !!x.offsetParent })) }, nm);
      ok(mk4.length && mk4.every(x => /پرونده بسته است؛ این کار مالی باز می‌ماند/.test(x.t)), 'page ' + tag + ': reception task of the closed file shows the closed mark', mk4);
      await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => { x.hidden = true })); /* the patient file and the close sheet */
      await p.click('[data-tile="fol"]').catch(() => null); await W(800);
      const el = await p.$(`.item.task:has-text("${nm}")`); ok(el && await el.isVisible(), 'page ' + tag + ': the money task of the closed file is shown under «پیگیری‌ها»'); if (el && await el.isVisible()) { await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/m4-task-' + tag + '.png' }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'page ' + tag + ': task list fits'); }
      /* review: a money task of a closed file done today (buildCartableQueue still returns it) does not say it stays open */
      await h.must('staff', 'taskDone', { id: open(id, 'collect')[0].id, by: 'منشی' }); await p.evaluate(() => { try { pollQueue(true) } catch (e) { } }); await W(2500);
      await p.evaluate(() => { const b = document.querySelector('[data-tdall="fc"]'); if (b) b.click() }); await W(500);
      const dn4 = await p.evaluate(n => [...document.querySelectorAll('.item.task.done')].filter(x => x.textContent.includes(n)).map(x => x.textContent), nm);
      ok(dn4.length === 1 && /انجام شد/.test(dn4[0]) && !/باز می‌ماند/.test(dn4[0]), 'page ' + tag + ': a done money task of the closed file shows «انجام شد» without the stays-open line', dn4);
      await p.evaluate(([i, n]) => openFile(i, n), [id0, nm0]); await W(2500); await p.click('#m54CloseB'); await W(1500);
      const v0 = await p.evaluate(() => { const w = document.getElementById('m54ClW'); return { t: w ? w.textContent : '', cls: w ? w.className : '' } });
      ok(/ندارد/.test(v0.t) && /m54w ok/.test(v0.cls), 'page ' + tag + ': no open money → a quiet line, no warning', v0); await shot(p, 'nowarn-' + tag);
      await cx.close(); }); }
    ok(!PE.length, 'no page errors', PE);
  } finally { await br.close(); }
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
