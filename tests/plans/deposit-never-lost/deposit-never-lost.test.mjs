// deposit-never-lost.test.mjs: audit2 money group M2 — report items #5 (raw 9) and #6 (raw 24). Fake patients only.
//  #5 the consultation deposit (enqueueConsultationDeposit) is never lost: a closed cash day stops the first confirm with a clear message while the form is still open
//     (depDay; nothing confirmed, nothing recorded); a network failure keeps the deposit in the background send queue (behind its confirm) until the
//     server records it, once; a server refusal is a lasting red bar and a warning in the patient file; the same deposit typed again on the plan
//     records the missing deposit (depEdit fill: once, guarded like payAdd, never beside reception's own deposit)
//  #6 «ادامه درمان» (m61Save): the failure choice is checked before anything is recorded («پونتیک» / «بدون این دندان» are not offered when every
//     live implant failed; a failure without a choice); a save repeated after a later step failed (fail / ts / next / network) never records the
//     prosthesis session twice and never bills it twice (finSuggest)
//  review: fill only for the consultant, only while the live payments are less than the deposit and only after a yes; payAdd of the queued
//     'dep-<id36>-f' never doubles a deposit depEdit already handled (raise / lower) and refuses beside reception's «بیعانه» (history: depmiss);
//     a reopened collection sheet never queues the deposit again; a temporary server error is retried; a stale confirm leaves a red bar;
//     no correction while the plan waits in the queue; «ادامه درمان» closed and reopened after a partial save records nothing twice
// Run: node scripts/run-test.mjs tests/plans/deposit-never-lost/deposit-never-lost.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
A.typeDeposit(); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); } };
const pays = id => h.sql(`select id, amount, st, kind, note, at from pays where plan='${id}' order by at, id`);
const depRows = id => pays(id).filter(p => p.id.startsWith('dep-' + id.slice(0, 36) + '-') && p.st !== 'del');
const close = () => h.sql(`insert or ignore into cash (day) values ('${h.today()}')`), reopen = () => h.sql(`delete from cash where day='${h.today()}'`);
const st = id => (h.sql(`select status from plans where id='${id}'`)[0] || {}).status;
const rx0 = (await h.call('doctor', 'rxGet', {})).tpl;
const toDis = async (name) => { A.typeDeposit(''); const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); A.typeDeposit(); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  await h.must('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' }); await h.must('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی' }); return id };
const BD = (id, days = 2) => h.sql(`update plans set createdAt='${new Date(Date.now() + h.off() * 864e5 - days * 864e5).toISOString()}' where id='${id}'`); /* the plan first saved days ago */
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const IMPS = id => Object.keys(JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions.reduce((m, x) => Object.assign(m, x.imp || {}), {}));
const PT = id => { const o = {}; IMPS(id).forEach(k => o[k] = 'a'); return o };
const toTryin = async name => { const id = await toDis(name); await h.must('surgery', 'prosSess', { id, work: 'impr', pt: PT(id), note: 'قالب', by: 'دکتر', sendId: uuid() }); await h.must('staff', 'prosSet', { id, stage: 'tryin', by: 'منشی', note: 'کار آمد' }); return id };
const rscr = id => (P(id).sess || []).filter(s => s.work === 'rscr').length;
const bill = async id => { const f = await h.call('accountant', 'finSuggest', { id, day: h.today() }); return (f.lines || []).filter(l => /امتحان رزین/.test(l.name)).reduce((s, l) => s + (Number(l.qty) || 1), 0) };
let br;
try {
  /* ================= #5 server: depDay and depEdit fill ================= */
  await blk(async () => {
    const name = 'آزمایشی بیعانه سرور', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
    ok(st(id) === 'confirmed' && depRows(id).length === 0, '#5 setup: a confirmed plan with a deposit of 5,000,000 in the plan and no deposit row (the lost deposit)', pays(id));
    let r = await h.call('consultant', 'depDay', {}); ok(r.ok && r.closed === 0, '#5 depDay: open cash day', r);
    close(); r = await h.call('consultant', 'depDay', {}); ok(r.ok && r.closed === 1 && /صندوق امروز بسته/.test(r.msg), '#5 depDay: closed cash day, with the message', r);
    r = await h.call('staff', 'depDay', {}); ok(r.ok === false, '#5 depDay is only for the consultant (no role gets more)', r);
    const body = { id, amount: 5000000, prev: 5000000, fill: 1, pay: { kind: 'card', pos: '', acct: '', by: 'مشاور' } };
    r = await h.call('consultant', 'depEdit', Object.assign({ sendId: uuid() }, body)); ok(r.ok === false && /صندوق امروز بسته/.test(r.error) && pays(id).length === 0, '#5 fill on a closed cash day: refused, nothing written', r);
    reopen(); body.pay.kind = 'cash'; const sid = uuid();
    r = await h.call('consultant', 'depEdit', Object.assign({ sendId: sid }, body)); const d = depRows(id);
    ok(r.ok && r.fill === 1 && d.length === 1 && d[0].id === 'dep-' + id.slice(0, 36) + '-f' && d[0].amount === 5000000 && d[0].note === 'بیعانه', '#5 fill: the missing consultation deposit recorded once as the chain row -f', { r, d });
    r = await h.call('consultant', 'depEdit', Object.assign({ sendId: sid }, body)); ok(r.ok && depRows(id).length === 1, '#5 fill resent (same sendId): no second row', r);
    r = await h.call('consultant', 'depEdit', Object.assign({ sendId: uuid() }, body)); ok(r.ok && r.same && depRows(id).length === 1, '#5 fill again (new sendId): same amount, nothing added', r);
    const g = await h.call('consultant', 'get', { id }); ok(g.bal && g.bal.paid === 5000000 && g.bal.rest === g.bal.total - 5000000, '#5 the debt counts the deposit', g.bal);
    ok(h.sql(`select count(*) n from events where plan='${id}' and kind='dep1' and detail like '%ثبت‌نشده%'`)[0].n === 1, '#5 fill is in the patient history');
    // never beside reception's own deposit, never without the flag, never with another amount than the plan
    const name2 = 'آزمایشی بیعانه پذیرش', id2 = await h.add(name2); await h.plan(id2, name2); await h.confirm(id2, name2, 'book');
    await h.must('staff', 'payAdd', { id: id2, pid: 'dep-' + id2.slice(0, 36) + '-ab12cd34', pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'منشی', note: 'بیعانه' }, sendId: uuid() });
    r = await h.call('consultant', 'depEdit', Object.assign({ sendId: uuid() }, body, { id: id2 })); ok(r.ok && r.same === 1 && pays(id2).length === 1, '#5 fill when reception already recorded the deposit: nothing to record (no double money)', r);
    const name3 = 'آزمایشی بیعانه بی‌پرچم', id3 = await h.add(name3); await h.plan(id3, name3); await h.confirm(id3, name3, 'book');
    r = await h.call('consultant', 'depEdit', { id: id3, amount: 5000000, prev: 5000000, pay: body.pay, sendId: uuid() }); ok(r.ok === false && pays(id3).length === 0, '#5 without fill the old refusal stays', r);
    r = await h.call('consultant', 'depEdit', Object.assign({ sendId: uuid() }, body, { id: id3, amount: 7000000, prev: 7000000 })); ok(r.ok === false && pays(id3).length === 0, '#5 fill only with the deposit stored in the plan', r);
  });

  /* ================= R2-B (b): depEdit fill on the day the money was received ================= */
  await blk(async () => {
    const td0 = h.today(), dd = n => new Date(Date.parse(td0 + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10), yd = dd(-1), tday = d => new Date(Date.parse(d) + 3.5 * 36e5).toISOString().slice(0, 10);
    const fb = (id, rcvDay) => h.call('consultant', 'depEdit', { id, amount: 5000000, prev: 5000000, fill: 1, rcvDay, pay: { kind: 'cash', pos: '', acct: '', by: 'مشاور' }, sendId: uuid() });
    const n1 = 'آزمایشی پرکردن روز دریافت', i1 = await h.add(n1); await h.plan(i1, n1); await h.confirm(i1, n1, 'book'); BD(i1, 3);
    let r = await fb(i1, dd(-10)); ok(r.ok === false && /پیش از ثبت این طرح/.test(r.error) && pays(i1).length === 0, 'R2-B fill: a receipt day before the plan was saved is refused', r);
    r = await fb(i1, dd(1)); ok(r.ok === false && /جلوتر/.test(r.error) && pays(i1).length === 0, 'R2-B fill: a receipt day after today is refused', r);
    r = await fb(i1, '1404-01-01x'); ok(r.ok === false && /درست نیست/.test(r.error) && pays(i1).length === 0, 'R2-B fill: an unreadable day is refused', r);
    h.sql(`insert or ignore into cash (day) values ('${yd}')`); r = await fb(i1, yd); h.sql(`delete from cash where day='${yd}'`);
    ok(r.ok === false && /صندوق روز/.test(r.error) && pays(i1).length === 0, 'R2-B fill: the receipt day closed: refused (that day named), nothing on today', r);
    await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: yd } }); r = await fb(i1, yd); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } });
    ok(r.ok === false && /دوره‌ی بسته/.test(r.error) && pays(i1).length === 0, 'R2-B fill: the receipt day in the locked period: refused', r);
    r = await fb(i1, yd); let d = depRows(i1);
    ok(r.ok && r.fill === 1 && d.length === 1 && d[0].amount === 5000000 && tday(d[0].at) === yd && d[0].id.endsWith('-f'), 'R2-B fill: recorded once on the receipt day (yesterday)', { r, d });
    const n2 = 'آزمایشی پرکردن امروز', i2 = await h.add(n2); await h.plan(i2, n2); await h.confirm(i2, n2, 'book');
    r = await fb(i2, yd); ok(r.ok === false && /پیش از ثبت/.test(r.error) && pays(i2).length === 0, 'R2-B fill: a plan first saved today cannot take yesterday', r);
    r = await fb(i2, td0); d = depRows(i2); ok(r.ok && d.length === 1 && tday(d[0].at) === td0, 'R2-B fill: today recorded today', { r, d });
  });

  /* ================= review: server guards ================= */
  await blk(async () => {
    const dep = (role, id, amount, prev, extra = {}) => h.call(role, 'depEdit', Object.assign({ id, amount, prev, pay: { kind: 'cash', pos: '', acct: '', by: 'م' }, sendId: uuid() }, extra));
    const qf = (id, amount = 5000000) => h.call('consultant', 'payAdd', { id, pid: 'dep-' + id.slice(0, 36) + '-f', pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'مشاور', note: 'بیعانه' }, sendId: uuid() });
    const ev = id => h.sql(`select count(*) n from events where plan='${id}' and kind='depmiss'`)[0].n;
    // fill never beside money already in the file under another note
    const n1 = 'آزمایشی بیعانه حسابدار', a1 = await h.add(n1); await h.plan(a1, n1); await h.confirm(a1, n1, 'book');
    await h.must('accountant', 'payAdd', { id: a1, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'حسابدار', note: 'دریافت نقد' }, sendId: uuid() });
    let r = await dep('consultant', a1, 5000000, 5000000, { fill: 1 }); ok(r.ok === false && pays(a1).length === 1, 'review: fill refused when the live payments already reach the deposit (accountant row «دریافت نقد»)', [r, pays(a1)]);
    const n2 = 'آزمایشی بیعانه نقش', a2 = await h.add(n2); await h.plan(a2, n2); await h.confirm(a2, n2, 'book');
    for (const role of ['staff', 'manager']) { r = await dep(role, a2, 5000000, 5000000, { fill: 1 }); ok(r.ok === false && pays(a2).length === 0, 'review: fill only for the consultant (' + role + ' refused)', r); }
    // queued -f after depEdit raised the deposit (chain -x): dup, nothing written
    const n3 = 'آزمایشی بیعانه افزایش', a3 = await h.add(n3); await h.plan(a3, n3); await h.confirm(a3, n3, 'book');
    await h.sql(`update plans set data=json_set(data,'$.pay.rcv','0') where id='${a3}'`);
    r = await dep('consultant', a3, 2000000, 0); ok(r.ok && depRows(a3).length === 1 && /-x/.test(depRows(a3)[0].id), 'review setup: depEdit from 0 adds the chain row -x', [r, depRows(a3)]);
    r = await qf(a3); ok(r.ok && r.dup && depRows(a3).length === 1, 'review: the queued -f after a depEdit chain row answers dup, no second deposit', [r, depRows(a3)]);
    // queued -f after depEdit lowered it (-f voided by depEdit): dup, never re-entered as -f-r1
    const n4 = 'آزمایشی بیعانه کاهش', a4 = await h.add(n4); await h.plan(a4, n4); await h.confirm(a4, n4, 'book'); await qf(a4);
    r = await dep('consultant', a4, 2000000, 5000000); const live4 = () => pays(a4).filter(x => x.st !== 'del').reduce((t, x) => t + x.amount, 0);
    ok(r.ok && live4() === 2000000, 'review setup: depEdit 5M → 2M', [r, pays(a4)]);
    r = await qf(a4); ok(r.ok && r.dup && live4() === 2000000 && !pays(a4).some(x => /-f-r1$/.test(x.id)), 'review: the queued -f after depEdit lowered it answers dup (no -f-r1, still 2M)', [r, pays(a4)]);
    r = await qf(a4, 7000000); ok(r.ok && r.dup && live4() === 2000000, 'review: -f with another amount on a handled chain: dup, nothing written', r);
    // queued -f beside reception's own «بیعانه»: refused (the same money twice), kept in the history
    const n5 = 'آزمایشی بیعانه پذیرش دو', a5 = await h.add(n5); await h.plan(a5, n5); await h.confirm(a5, n5, 'book');
    await h.must('staff', 'payAdd', { id: a5, pid: 'dep-' + a5.slice(0, 36) + '-ab12cd34', pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'منشی', note: 'بیعانه' }, sendId: uuid() });
    r = await qf(a5); ok(r.ok === false && /جدا از مشاوره/.test(r.error) && pays(a5).length === 1 && ev(a5) === 1, 'review: -f beside reception\'s «بیعانه» refused and kept in the history (depmiss)', [r, ev(a5)]);
    // a closed-day refusal of -f is in the history; an accountant-deleted -f (no depEdit) keeps the old re-entry
    const n6 = 'آزمایشی بیعانه تاریخچه', a6 = await h.add(n6); await h.plan(a6, n6); await h.confirm(a6, n6, 'book');
    close(); r = await qf(a6); reopen(); ok(r.ok === false && ev(a6) === 1 && pays(a6).length === 0, 'review: closed-day refusal of the deposit kept in the history', [r, ev(a6)]);
    r = await qf(a6); await h.must('accountant', 'paySet', { pid: 'dep-' + a6.slice(0, 36) + '-f', st: 'del', note: 'اشتباه', sendId: uuid() }); r = await qf(a6);
    ok(r.ok && /-f-r1$/.test(r.id), 'review: an accountant-deleted -f with no other «بیعانه» row is re-entered as before (-f-r1)', r);
    // R3 #3: the -f deleted and the money entered again by hand as «بیعانه»: the late queued -f is refused (depmiss), never -f-r1
    const n7 = 'آزمایشی بیعانه حذف و دستی', a7 = await h.add(n7); await h.plan(a7, n7); await h.confirm(a7, n7, 'book'); await qf(a7);
    await h.must('accountant', 'paySet', { pid: 'dep-' + a7.slice(0, 36) + '-f', st: 'del', note: 'اشتباه', sendId: uuid() });
    await h.must('accountant', 'payAdd', { id: a7, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'حسابدار', note: 'بیعانه' }, sendId: uuid() });
    r = await qf(a7); const live7 = pays(a7).filter(x => x.st !== 'del');
    ok(r.ok === false && /جدا از مشاوره/.test(r.error) && !pays(a7).some(x => /-f-r1$/.test(x.id)) && live7.length === 1 && live7[0].amount === 5000000 && ev(a7) === 1, 'R3 #3: deleted -f + a live manual «بیعانه»: the late -f refused, kept in the history, no -f-r1 (5M once)', [r, pays(a7), ev(a7)]);
    // R3 #9: the queued deposit is recorded on the day the money was received; that day's closed cash day refuses it
    const tday = d => new Date(Date.parse(d) + 3.5 * 36e5).toISOString().slice(0, 10);
    const yd = new Date(Date.now() + h.off() * 864e5 + 3.5 * 36e5 - 864e5).toISOString().slice(0, 10), td0 = h.today();
    const qa = (id, rcvAt) => h.call('consultant', 'payAdd', { id, pid: 'dep-' + id.slice(0, 36) + '-f', rcvAt, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'مشاور', note: 'بیعانه' }, sendId: uuid() });
    const at19 = new Date(Date.parse(yd + 'T19:30:00+03:30')).toISOString();
    const n8 = 'آزمایشی بیعانه روز دریافت', a8 = await h.add(n8); await h.plan(a8, n8); await h.confirm(a8, n8, 'book'); BD(a8);
    r = await qa(a8, at19); let d8 = depRows(a8);
    ok(r.ok && d8.length === 1 && tday(d8[0].at) === yd && d8[0].at === at19, 'R3 #9: deposit received yesterday 19:30, sent today: recorded on yesterday (the receipt time)', [r, d8, yd]);
    const n9 = 'آزمایشی بیعانه روز بسته', a9 = await h.add(n9); await h.plan(a9, n9); await h.confirm(a9, n9, 'book'); BD(a9);
    h.sql(`insert or ignore into cash (day) values ('${yd}')`); r = await qa(a9, at19); h.sql(`delete from cash where day='${yd}'`);
    ok(r.ok === false && /صندوق روز/.test(r.error) && !/امروز/.test(r.error) && pays(a9).length === 0 && ev(a9) === 1, 'R3 #9: the receipt day closed (today open): refused with that day in the message, nothing on today, kept in the history', [r, pays(a9)]);
    close(); r = await qa(a9, at19); reopen(); d8 = depRows(a9);
    ok(r.ok && d8.length === 1 && tday(d8[0].at) === yd, 'R3 #9: today closed but the receipt day open: recorded on the receipt day', [r, d8]);
    const n10 = 'آزمایشی بیعانه ساعت جلو', a10 = await h.add(n10); await h.plan(a10, n10); await h.confirm(a10, n10, 'book');
    r = await qa(a10, new Date(Date.now() + h.off() * 864e5 + 2 * 864e5).toISOString()); ok(r.ok === false && /جلوتر/.test(r.error) && pays(a10).length === 0, 'R3 #9: a receipt day in the future (wrong clock): refused, never moved to today', r);
    r = await qa(a10, 'x'); ok(r.ok === false && pays(a10).length === 0, 'R3 #9: an unreadable receipt time is refused', r);
    r = await qa(a10, ''); d8 = depRows(a10); ok(r.ok && d8.length === 1 && tday(d8[0].at) === td0, 'R3 #9: no receipt time (older page): today, as before', [r, d8]);
    // R2-B (a): rcvAt only from the plan's first save on the server (minus 30 minutes) to now (plus 5 minutes); else refused (depmiss), never a guessed day
    const N = () => Date.now() + h.off() * 864e5;
    const n11 = 'آزمایشی بیعانه پیش از طرح', a11 = await h.add(n11); await h.plan(a11, n11); await h.confirm(a11, n11, 'book');
    r = await qa(a11, at19); ok(r.ok === false && /پیش از ثبت این طرح/.test(r.error) && /درست نیست/.test(r.error) && pays(a11).length === 0 && ev(a11) === 1, 'R2-B: a receipt time before the plan was first saved (device clock behind): refused, kept in the history, nothing recorded', [r, pays(a11)]);
    const c11 = Date.parse(h.sql(`select createdAt c from plans where id='${a11}'`)[0].c);
    r = await qa(a11, new Date(c11 - 20 * 60e3).toISOString()); d8 = depRows(a11); ok(r.ok && d8.length === 1 && Date.parse(d8[0].at) === c11 - 20 * 60e3, 'R2-B: 20 minutes before the plan was saved (inside the margin): recorded at that time', [r, d8]);
    r = await qa(a11, new Date(c11 - 10 * 864e5).toISOString()); ok(r.ok && r.dup && depRows(a11).length === 1, 'R2-B: a resend of the recorded deposit with another time: dup, no second row', [r, depRows(a11)]);
    const n12 = 'آزمایشی بیعانه ساعت کمی جلو', a12 = await h.add(n12); await h.plan(a12, n12); await h.confirm(a12, n12, 'book');
    r = await qa(a12, new Date(N() + 2 * 60e3).toISOString()); d8 = depRows(a12); ok(r.ok && d8.length === 1 && Date.parse(d8[0].at) <= N(), 'R2-B: 2 minutes ahead (clock margin): recorded, never at a future time', [r, d8]);
    const n13 = 'آزمایشی بیعانه یک ساعت جلو', a13 = await h.add(n13); await h.plan(a13, n13); await h.confirm(a13, n13, 'book');
    r = await qa(a13, new Date(N() + 3600e3).toISOString()); ok(r.ok === false && /جلوتر/.test(r.error) && pays(a13).length === 0 && ev(a13) === 1, 'R2-B: an hour ahead (same day): refused, kept in the history, not recorded at now', [r, pays(a13)]);
    const n14 = 'آزمایشی بیعانه بی‌زمان طرح', a14 = await h.add(n14); await h.plan(a14, n14); await h.confirm(a14, n14, 'book'); h.sql(`update plans set createdAt='' where id='${a14}'`);
    r = await qa(a14, at19); ok(r.ok === false && /پیش از ثبت/.test(r.error) && pays(a14).length === 0, 'R2-B: a plan with no first-save time: a past receipt day is refused', [r, pays(a14)]);
    r = await qa(a14, new Date(N() - 60e3).toISOString()); ok(r.ok && depRows(a14).length === 1, 'R2-B: a plan with no first-save time: a receipt time today is recorded', [r, depRows(a14)]);
    // R3-B (round 3): the page sends its own clock at send time (sentAt); the server corrects rcvAt by the device clock's difference before the window
    const qs = (id, rcvAt, sentAt) => h.call('consultant', 'payAdd', { id, pid: 'dep-' + id.slice(0, 36) + '-f', rcvAt, sentAt, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'مشاور', note: 'بیعانه' }, sendId: uuid() });
    const n15 = 'آزمایشی بیعانه ساعت ۷ دقیقه جلو', a15 = await h.add(n15); await h.plan(a15, n15); await h.confirm(a15, n15, 'book');
    r = await qs(a15, new Date(N() + 7 * 60e3).toISOString(), new Date(N() + 7 * 60e3 + 500).toISOString()); d8 = depRows(a15);
    ok(r.ok && d8.length === 1 && Date.parse(d8[0].at) <= N() && N() - Date.parse(d8[0].at) < 60e3 && ev(a15) === 0, 'R3-B: device clock 7 minutes fast, deposit taken now and sent at once (sentAt): recorded now, no red bar', [r, d8]);
    const n16 = 'آزمایشی بیعانه ساعت ۴۰ دقیقه عقب', a16 = await h.add(n16); await h.plan(a16, n16); await h.confirm(a16, n16, 'book');
    r = await qs(a16, new Date(N() - 40 * 60e3).toISOString(), new Date(N() - 40 * 60e3 + 500).toISOString()); d8 = depRows(a16);
    ok(r.ok && d8.length === 1 && N() - Date.parse(d8[0].at) < 60e3 && ev(a16) === 0, 'R3-B: device clock 40 minutes slow, plan first saved just now: recorded now', [r, d8]);
    const n17 = 'آزمایشی بیعانه ساعت جلو صف', a17 = await h.add(n17); await h.plan(a17, n17); await h.confirm(a17, n17, 'book'); BD(a17);
    r = await qs(a17, new Date(N() + 7 * 60e3 - 3 * 3600e3).toISOString(), new Date(N() + 7 * 60e3).toISOString()); d8 = depRows(a17);
    ok(r.ok && d8.length === 1 && Math.abs(Date.parse(d8[0].at) - (N() - 3 * 3600e3)) < 60e3, 'R3-B: device 7 minutes fast, deposit queued 3 hours ago: recorded at its true time (3 hours ago)', [r, d8]);
    const n18 = 'آزمایشی بیعانه پیش از طرح با ساعت', a18 = await h.add(n18); await h.plan(a18, n18); await h.confirm(a18, n18, 'book');
    r = await qs(a18, new Date(N() - 864e5).toISOString(), new Date(N()).toISOString()); ok(r.ok === false && /پیش از ثبت این طرح/.test(r.error) && pays(a18).length === 0 && ev(a18) === 1, 'R3-B: with sentAt, a receipt a day before the plan was saved is still refused (red bar)', [r, pays(a18)]);
    r = await qs(a18, new Date(N() + 3600e3).toISOString(), 'x'); ok(r.ok === false && /جلوتر/.test(r.error) && pays(a18).length === 0, 'R3-B: an unreadable sentAt: rcvAt as it came (an hour ahead refused)', [r, pays(a18)]);
  });
  /* ================= R3 #4: server — the same «ادامه درمان» session (same key) twice the same day: one session, one invoice line ================= */
  await blk(async () => {
    const id = await toTryin('آزمایشی ادامه کلید'), pt = PT(id), dk = 'm61|' + h.today() + '|abc123def';
    const b = { id, work: 'rscr', result: 'redo', pt, note: 'اصلاح رنگ', by: 'دکتر الف' };
    const hl = () => h.sql(`select count(*) n from events where plan='${id}' and kind='prosSess'`)[0].n, h0 = hl(); /* the history lines before this block's sessions */
    let r = await h.call('surgery', 'prosSess', Object.assign({ dk, sendId: uuid() }, b)); ok(r.ok && !r.dup && rscr(id) === 1, 'R3 #4 setup: first session recorded', r);
    r = await h.call('doctor', 'prosSess', Object.assign({ dk, sendId: uuid() }, b, { by: 'مدیر' })); ok(r.ok && r.dup1 && rscr(id) === 1 && await bill(id) === 1, 'R3 #4: the same key from another login (new sendId): not recorded again, one invoice line', [r, rscr(id), await bill(id)]);
    r = await h.call('surgery', 'prosSess', Object.assign({ dk: 'm61|' + h.today() + '|zzz999', sendId: uuid() }, b, { note: 'اصلاح دوم · دستیار: صادقی', by: 'دکتر ب' })); ok(r.ok && r.dup1 && rscr(id) === 1 && await bill(id) === 1, 'R2-B: the same work, teeth and result with another note / assistant / page key: still the same session (dup1)', [r, rscr(id)]);
    ok(hl() === h0 + 1, 'R2-B: a dup1 answer writes no second «جلسه‌ی پروتز» history line', hl());
    r = await h.call('surgery', 'prosSess', Object.assign({ dk, sendId: uuid(), force: true }, b, { note: 'جلسه‌ی دوم' })); ok(r.ok && !r.dup1 && rscr(id) === 2 && hl() === h0 + 2, 'R2-B: force:true (the doctor said yes) records a second session', [r, rscr(id), hl()]);
    r = await h.call('surgery', 'prosSess', Object.assign({ dk, sendId: uuid() }, b, { result: 'ok' })); ok(r.ok && !r.dup1 && rscr(id) === 3, 'R2-B: another result is another session', [r, rscr(id)]);
    const pt2 = Object.assign({}, pt); delete pt2[Object.keys(pt2)[0]];
    if (Object.keys(pt2).length) { r = await h.call('surgery', 'prosSess', Object.assign({ dk, sendId: uuid() }, b, { pt: pt2 })); ok(r.ok && !r.dup1 && rscr(id) === 4, 'R2-B: other teeth are another session', [r, rscr(id)]); }
    const n0 = rscr(id); r = await h.call('surgery', 'prosSess', Object.assign({ sendId: uuid() }, b, { note: 'بدون کلید' })); ok(r.ok === false && /صفحه را تازه کنید/.test(r.error || '') && rscr(id) === n0, 'R3 #4: the same session without a key (a page that cannot ask) is not recorded again; the page is asked to be refreshed', [r, rscr(id)]);
    r = await h.call('surgery', 'prosSess', Object.assign({ sendId: uuid() }, b, { result: 'ok', pt: pt2, note: 'بدون کلید' })); ok(r.ok && rscr(id) === n0 + 1, 'R3 #4: a request without a key for other work is recorded as before', [r, rscr(id)]);
  });
  /* ================= R3-B (round 3): the key holds only the picked worked teeth, not the plan's pontics nor the live-teeth fallback ================= */
  await blk(async () => {
    const id = await toTryin('آزمایشی ادامه کلید پونتیک'), all = IMPS(id).sort(); ok(all.length >= 2, 'R3-B setup: at least 2 implant teeth', all);
    const w1 = all[0], f = all[all.length - 1], dk = 'm61|' + h.today() + '|pon123abc';
    const ptOf = (teeth, live) => { const pr = P(id), pt = {}; Object.keys(pr.map || {}).forEach(k => { if (pr.map[k] === 'p') pt[k] = 'p' }); (teeth.length ? teeth : live).forEach(k => pt[k] = 'a'); return pt };
    const b = { id, work: 'rscr', result: 'redo', note: 'اصلاح', by: 'دکتر الف' };
    let r = await h.call('surgery', 'prosSess', Object.assign({ dk, sendId: uuid(), pt: ptOf([w1], all), dkt: [w1] }, b)); ok(r.ok && !r.dup1 && rscr(id) === 1, 'R3-B setup: device A records the session on one tooth', r);
    r = await h.call('surgery', 'prosSess', Object.assign({ dk, sendId: uuid(), pt: ptOf([], all), dkt: [] }, b, { result: 'ok' })); ok(r.ok && !r.dup1 && rscr(id) === 2, 'R3-B setup: a session with no teeth picked (live-teeth fallback)', r);
    let x = await h.call('surgery', 'prosAct', { op: 'fail', cont: 1, id, teeth: [f], note: '', by: 'دکتر الف', sendId: uuid() }); ok(x.ok, 'R3-B setup: failure on another tooth', x);
    x = await h.call('surgery', 'm61', { op: 'pon', id, teeth: [f], by: 'دکتر الف', sendId: uuid() }); ok(x.ok && (P(id).map || {})[f] === 'p', 'R3-B setup: that tooth becomes a pontic the same visit', [x, P(id).map]);
    const ptB = ptOf([w1], all); ok(ptB[f] === 'p', 'R3-B setup: the pt of device B now holds the pontic', ptB);
    const bl = await bill(id);
    r = await h.call('doctor', 'prosSess', Object.assign({ dk, sendId: uuid(), pt: ptB, dkt: [w1] }, b, { by: 'مدیر' })); ok(r.ok && r.dup1 && rscr(id) === 2 && await bill(id) === bl, 'R3-B: the same session from device B after a same-day pontic: dup1 (asked), no second session or invoice line', [r, rscr(id)]);
    r = await h.call('doctor', 'prosSess', Object.assign({ dk, sendId: uuid(), pt: ptB }, b)); ok(r.ok && r.dup1 && rscr(id) === 2, 'R3-B: an older page (no dkt): keyed on the worked (a) teeth only — still dup1', [r, rscr(id)]);
    r = await h.call('doctor', 'prosSess', Object.assign({ dk, sendId: uuid(), pt: ptOf([], all.filter(k => k !== f)), dkt: [] }, b, { result: 'ok' })); ok(r.ok && r.dup1 && rscr(id) === 2, 'R3-B: the same no-teeth session after the live set shrank (failure that day): dup1', [r, rscr(id)]);
    r = await h.call('doctor', 'prosSess', Object.assign({ dk, sendId: uuid(), pt: ptOf(all.filter(k => k !== f), all), dkt: all.filter(k => k !== f) }, b, { result: 'ok' })); ok(r.ok && !r.dup1 && rscr(id) === 3, 'R3-B: picked teeth differ from none picked: another session', [r, rscr(id)]);
  });

  /* ================= pages ================= */
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw = 1400, vh = 900, dark = false) => { const cx = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', x => PE.push(x.message.slice(0, 200))); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' }); return { cx, p } };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/m2-' + n + '.png' });
  const act = rq => { try { return JSON.parse(rq.postData() || '{}') } catch (e) { return {} } };
  /* the consultant's confirm (no signature sheet): the form with deposit 10,000,000 cash, outcome «نوبت بعد» */
  const confirmUI = async (p, id, amt = '10000000', ans = 'ok') => { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(1300);
    await p.evaluate(amt => { planForm.pay.rcv = amt; planForm.pay.mt = 'cash'; planForm.pay.rk = 'dep'; planForm._next = 'book'; window.__ask = ''; window.__done = 0; finalizePlan($('confirmBtn')).finally(() => { window.__done = 1 }) }, amt);
    for (let i = 0; i < 80; i++) { const a = await p.evaluate(() => { const s = $('uxAskSh'); return s && !s.hidden ? ($('uxAskT') || {}).textContent + ' | ' + (s.querySelector('.uxmsg') || {}).textContent : '' }); if (a) { await p.evaluate(([a, ans]) => { window.__ask = a; $(ans === 'ok' ? 'uxAskOk' : 'uxAskNo').click() }, [a, ans]); }
      if (await p.evaluate(() => window.__done)) break; await W(150); }
    return p.evaluate(() => ({ form: !$('viewForm').hidden && !!planForm.id, ask: window.__ask, note: ($('editNote') || {}).hidden ? '' : ($('editNote') || {}).textContent || '' })) };
  const waitQ = async (p, f, n = 60) => { for (let i = 0; i < n; i++) { if (await f()) return true; await W(250); } return false };
  const qDep = p => p.evaluate(() => pendingSendJobs.filter(o => o.kind === 'dep').map(o => ({ id: o.id, err: o.err || '' })));
  const qConf = p => p.evaluate(() => pendingSendJobs.filter(o => o.kind === 'confirm').length);
  const cons = await login('consultant');
  /* #5 a closed cash day stops the first confirm before the form closes */
  await blk(async () => {
    const name = 'آزمایشی بیعانه صندوق بسته', id = await h.add(name); await h.plan(id, name); close();
    const s = await confirmUI(cons.p, id); await W(800);
    ok(s.form && /صندوق امروز بسته/.test(s.note) && /حسابدار/.test(s.note), '#5 page: closed cash day — the form stays open with a clear message', s);
    ok(st(id) !== 'confirmed' && pays(id).length === 0 && (await qConf(cons.p)) === 0 && (await qDep(cons.p)).length === 0, '#5 page: nothing confirmed, nothing queued, nothing recorded', { st: st(id), q: await qDep(cons.p) });
    reopen(); await cons.p.evaluate(() => { planFormDirty = false; leaveForm('') });
  });
  /* #5 a network failure keeps the deposit in the send queue until it is recorded (once) */
  await blk(async () => {
    const name = 'آزمایشی بیعانه شبکه', id = await h.add(name); await h.plan(id, name);
    let n = 0; const rt = (r, rq) => { if (rq.method() === 'POST' && act(rq).action === 'payAdd') { n++; return r.abort() } return r.fallback() };
    await cons.p.route('**', rt);
    const s = await confirmUI(cons.p, id); ok(!s.form, '#5 page: open cash day — the form closes as before', s);
    const got = await waitQ(cons.p, async () => st(id) === 'confirmed' && n >= 2 && (await qDep(cons.p)).some(o => o.err));
    ok(got && pays(id).length === 0, '#5 page: deposit not sent (network) — kept in the queue with an error, after the confirm', { st: st(id), n, q: await qDep(cons.p) });
    const ra = await cons.p.evaluate(() => pendingSendJobs.filter(o => o.kind === 'dep').map(o => o.payload.rcvAt)); ok(ra.length === 1 && Date.parse(ra[0]) <= Date.now() && Date.now() - Date.parse(ra[0]) < 300000, 'R3 #9 page: the queued deposit carries the time the money was received', ra);
    const sa = await cons.p.evaluate(() => pendingSendJobs.filter(o => o.kind === 'dep').map(o => o.payload.sentAt)); ok(sa.length === 1 && Math.abs(Date.now() - Date.parse(sa[0])) < 300000 && Date.parse(sa[0]) >= Date.parse(ra[0]), 'R3-B page: each send carries the device clock at send time (sentAt)', sa);
    const bar = await cons.p.evaluate(() => ({ t: $('obBar').textContent, v: !$('obBar').hidden }));
    ok(bar.v && /بیعانه/.test(bar.t), '#5 page: the send bar says a deposit is waiting', bar);
    await cons.p.evaluate(async ([i, nm]) => openFile(i, nm), [id, name]); await W(1500);
    const w = await cons.p.evaluate(() => ($('pfDepW') || {}).textContent || ''); ok(/بیعانه/.test(w) && /ثبت نشده است/.test(w) && /صف ارسال/.test(w), '#5 page: patient file — warning, deposit on this device\'s queue', w);
    await cons.p.evaluate(() => { $('pfSheet').hidden = true });
    await cons.p.unroute('**', rt); await cons.p.evaluate(() => processOutbox());
    await waitQ(cons.p, async () => depRows(id).length > 0 && (await qDep(cons.p)).length === 0);
    const d = depRows(id); ok(d.length === 1 && d[0].amount === 10000000 && d[0].id === 'dep-' + id.slice(0, 36) + '-f' && (await qDep(cons.p)).length === 0, '#5 page: once the network is back the deposit is recorded once and leaves the queue', { d, q: await qDep(cons.p) });
    await cons.p.evaluate(() => processOutbox()); await W(800); ok(depRows(id).length === 1, '#5 page: no second row');
  });
  /* #5 a refusal: lasting red bar + patient-file warning; the same deposit typed again records it */
  let idRef = '', nmRef = 'آزمایشی بیعانه ردشده';
  await blk(async () => {
    const id = idRef = await h.add(nmRef); await h.plan(id, nmRef);
    const rt = (r, rq) => { if (rq.method() === 'POST' && act(rq).action === 'payAdd') close(); return r.fallback() }; /* the accountant closes the day just before the deposit arrives */
    await cons.p.route('**', rt);
    const s = await confirmUI(cons.p, id); ok(!s.form, '#5 page: confirm sent (cash day still open at the check)', s);
    const got = await waitQ(cons.p, async () => st(id) === 'confirmed' && (await qDep(cons.p)).length === 0 && await cons.p.evaluate(() => failedDeposits.length > 0));
    await cons.p.unroute('**', rt); reopen();
    const bar = await cons.p.evaluate(() => ({ t: $('obBar').textContent, v: !$('obBar').hidden, c: $('obBar').className, ls: localStorage.getItem('implantDepErr') || '' }));
    ok(got && pays(id).length === 0 && bar.v && /dep/.test(bar.c) && /ثبت نشد/.test(bar.t) && /صندوق/.test(bar.t) && bar.ls.includes(id), '#5 page: refused deposit — not retried, a lasting red bar (kept on the device)', { got, bar, p: pays(id) });
    await W(6500); ok(await cons.p.evaluate(() => !$('obBar').hidden && /ثبت نشد/.test($('obBar').textContent)), '#5 page: the bar is still there after the toast is gone');
    await cons.p.click('#obBar'); await W(1800);
    const f = await cons.p.evaluate(() => ({ open: !$('pfSheet').hidden, w: ($('pfDepW') || {}).textContent || '', bar: $('obBar').hidden || !/ثبت نشد/.test($('obBar').textContent) }));
    ok(f.open && /ثبت نشده است/.test(f.w) && /همان مبلغ/.test(f.w) && f.bar, '#5 page: the bar opens the patient file; the file warns how to record it; the bar is dismissed', f);
    await cons.p.evaluate(() => { $('pfSheet').hidden = true });
    // the same deposit typed again on the confirmed plan: the consultant is asked; «نه» records nothing, «بله» records it (fill)
    const s1 = await confirmUI(cons.p, id, '10000000', 'no'); await waitQ(cons.p, async () => (await qConf(cons.p)) === 0);
    ok(!s1.form && /بیعانه/.test(s1.ask) && /۱۰٬۰۰۰٬۰۰۰|10,000,000/.test(s1.ask) && /اسکناس/.test(s1.ask) && depRows(id).length === 0, 'review: re-confirm asks first (amount, method); «نه» records nothing', { s1, d: depRows(id) });
    const s2 = await confirmUI(cons.p, id); await waitQ(cons.p, async () => (await qConf(cons.p)) === 0);
    const d = depRows(id); ok(!s2.form && d.length === 1 && d[0].amount === 10000000 && d[0].id.endsWith('-f'), '#5 page: re-confirm with the same deposit records the missing deposit once', { s2, d });
    await cons.p.evaluate(async ([i, nm]) => openFile(i, nm), [id, nmRef]); await W(1500);
    ok(await cons.p.evaluate(() => !$('pfDepW')), '#5 page: the patient file warning is gone once recorded');
    await cons.p.evaluate(() => { $('pfSheet').hidden = true });
    const s3 = await confirmUI(cons.p, id); await waitQ(cons.p, async () => (await qConf(cons.p)) === 0); ok(!s3.form && depRows(id).length === 1, '#5 page: a further re-confirm adds nothing', depRows(id));
  });
  /* R3 #9 page: a deposit job of an older page (no rcvAt) queued yesterday: recorded on yesterday; yesterday closed: the lasting red bar names that day */
  await blk(async () => {
    const yd = new Date(Date.now() + 3.5 * 36e5 - 864e5).toISOString().slice(0, 10), tday = d => new Date(Date.parse(d) + 3.5 * 36e5).toISOString().slice(0, 10);
    const job = (id, nm, amt) => cons.p.evaluate(([id, nm, amt]) => { failedDeposits = []; pendingSendJobs.push({ kind: 'dep', id, role: currentRole, name: nm, at: Date.now() - 864e5, payload: { id, pid: 'dep-' + id.slice(0, 36) + '-f', _ux8: 1, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: amt, by: 'مشاور', note: 'بیعانه' } } }); saveOutbox(); processOutbox() }, [id, nm, amt]);
    const n1 = 'آزمایشی بیعانه صف دیروز بسته', i1 = await h.add(n1); await h.plan(i1, n1); await h.confirm(i1, n1, 'book'); BD(i1); /* R2-B: the plan first saved before the receipt day */
    h.sql(`insert or ignore into cash (day) values ('${yd}')`); await job(i1, n1, 4000000);
    const got = await waitQ(cons.p, async () => (await qDep(cons.p)).length === 0 && await cons.p.evaluate(() => failedDeposits.length > 0)); h.sql(`delete from cash where day='${yd}'`);
    const bar = await cons.p.evaluate(() => ({ t: $('obBar').textContent, v: !$('obBar').hidden }));
    ok(got && pays(i1).length === 0 && bar.v && /ثبت نشد/.test(bar.t) && /صندوق روز/.test(bar.t), 'R3 #9 page: the receipt day closed — not recorded on another day, lasting red bar names the day', { got, bar, p: pays(i1) });
    await cons.p.evaluate(() => { failedDeposits = []; localStorage.setItem('implantDepErr', '[]'); renderSendQueueBar() });
    const n2 = 'آزمایشی بیعانه صف دیروز', i2 = await h.add(n2); await h.plan(i2, n2); await h.confirm(i2, n2, 'book'); BD(i2); await job(i2, n2, 4000000);
    await waitQ(cons.p, async () => depRows(i2).length > 0 && (await qDep(cons.p)).length === 0); const d = depRows(i2);
    ok(d.length === 1 && d[0].amount === 4000000 && tday(d[0].at) === yd, 'R3 #9 page: an older queued job without rcvAt is recorded on the day it was queued', { d, yd });
    const n3 = 'آزمایشی بیعانه صف پیش از طرح', i3 = await h.add(n3); await h.plan(i3, n3); await h.confirm(i3, n3, 'book'); await job(i3, n3, 4000000); /* R2-B: the plan first saved today, the job says yesterday (device clock behind) */
    const g3 = await waitQ(cons.p, async () => (await qDep(cons.p)).length === 0 && await cons.p.evaluate(() => failedDeposits.length > 0)); const b3 = await cons.p.evaluate(() => ({ t: $('obBar').textContent, v: !$('obBar').hidden }));
    ok(g3 && pays(i3).length === 0 && b3.v && /پیش از ثبت این طرح/.test(b3.t) && h.sql(`select count(*) n from events where plan='${i3}' and kind='depmiss'`)[0].n === 1, 'R2-B page: a queued deposit dated before the plan was saved — refused, never on a guessed day, lasting red bar', { g3, b3, p: pays(i3) });
    await cons.p.evaluate(() => { failedDeposits = []; localStorage.setItem('implantDepErr', '[]'); renderSendQueueBar() });
  });
  /* review: pages */
  await blk(async () => { /* other money is in the file: a re-confirm asks with its sum in view; left for later, nothing is recorded and it stays open */
    const name = 'آزمایشی بیعانه یادداشت دیگر', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
    await h.must('accountant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'حسابدار', note: 'نقد' }, sendId: uuid() });
    const s = await confirmUI(cons.p, id, '5000000', 'no'); await waitQ(cons.p, async () => (await qConf(cons.p)) === 0);
    const g = await h.call('consultant', 'get', { id }); ok(!s.form && /بیعانه‌ی ثبت‌نشده/.test(s.ask) && /سایر دریافتی‌های پرونده: ۵٬۰۰۰٬۰۰۰/.test(s.ask) && pays(id).length === 1 && g.deposit.open === 1, 'review page: a payment under another note ≥ deposit — the re-confirm asks beside it; not answered, no row and still open', { s, p: pays(id), d: g.deposit });
  });
  await blk(async () => { /* a temporary server error is retried; a reopened collection sheet queues nothing */
    const name = 'آزمایشی بیعانه خطای موقت', id = await h.add(name); await h.plan(id, name);
    let n = 0; const rt = (r, rq) => { if (rq.method() === 'POST' && act(rq).action === 'payAdd' && n < 1) { n++; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'خطای سرور؛ چند لحظه بعد دوباره امتحان کنید. (کد آزمون)' }) }) } return r.fallback() };
    await cons.p.route('**', rt); const s = await confirmUI(cons.p, id); ok(!s.form, 'review page: confirm sent', s);
    await waitQ(cons.p, async () => st(id) === 'confirmed' && n >= 1 && (await qDep(cons.p)).some(o => o.err));
    ok(pays(id).length === 0 && (await qDep(cons.p)).length === 1 && await cons.p.evaluate(() => !failedDeposits.length), 'review page: a temporary server error keeps the deposit in the queue (no red bar)', { q: await qDep(cons.p), n });
    await cons.p.unroute('**', rt); await cons.p.evaluate(() => processOutbox()); await waitQ(cons.p, async () => depRows(id).length > 0 && (await qDep(cons.p)).length === 0);
    ok(depRows(id).length === 1 && depRows(id)[0].amount === 10000000, 'review page: retried and recorded once', depRows(id));
    await cons.p.evaluate(async id => { const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, id); await W(600);
    ok((await qDep(cons.p)).length === 0 && depRows(id).length === 1, 'review page: a reopened collection sheet (m50b / m52a / q7) queues no deposit', await qDep(cons.p));
    // no correction while the plan or its deposit waits in the queue
    await cons.p.evaluate(id => { pendingSendJobs.push({ kind: 'dep', id, role: 'آزمون', name: 'x', payload: { pay: { amount: 1 } }, at: Date.now() }) }, id);
    const s2 = await confirmUI(cons.p, id, '12000000'); await cons.p.evaluate(id => { pendingSendJobs = pendingSendJobs.filter(o => o.role !== 'آزمون'); saveOutbox() }, id);
    ok(s2.form && /صف ارسال/.test(s2.note) && depRows(id).length === 1 && depRows(id)[0].amount === 10000000, 'review page: a correction waits while this plan is still in the send queue (form open, nothing written)', { s2, d: depRows(id) });
    await cons.p.evaluate(() => { planFormDirty = false; leaveForm('') });
    // a stale confirm that drops the deposit job leaves the lasting red bar
    const bar = await cons.p.evaluate(id => { failedDeposits = []; pendingSendJobs.push({ kind: 'dep', id, role: 'آزمون', name: 'بیمار آزمون', payload: { pay: { amount: 3000000 } }, at: Date.now() }); stashPlanDraftLocally({ id, data: {} }, true); const r = failedDeposits.slice(); failedDeposits = []; localStorage.setItem('implantDepErr', '[]'); try { localStorage.removeItem(STALE_DRAFT_KEY_PREFIX + id) } catch (e) { } renderSendQueueBar(); return { r, q: pendingSendJobs.filter(o => o.role === 'آزمون').length } }, id);
    ok(bar.r.length === 1 && bar.r[0].amt === 3000000 && /نسخه‌ی قدیمی/.test(bar.r[0].err) && bar.q === 0, 'review page: a stale confirm drops the deposit job with a lasting red-bar entry', bar);
  });
  await blk(async () => { /* the accountant's warning: check with the consultant first; a server refusal (depmiss) keeps the warning even when other payments reached the amount */
    const name = 'آزمایشی بیعانه هشدار حسابدار', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
    close(); await h.call('consultant', 'payAdd', { id, pid: 'dep-' + id.slice(0, 36) + '-f', pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'مشاور', note: 'بیعانه' }, sendId: uuid() }); reopen();
    await h.must('accountant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 'p', amount: 6000000, by: 'حسابدار', note: 'پروتز' }, sendId: uuid() });
    const { cx, p } = await login('accountant'); await p.evaluate(async ([i, nm]) => openFile(i, nm), [id, name]); await W(2200);
    const w = await p.evaluate(() => ($('pfDepW') || {}).textContent || ''); ok(/ثبت نشده است/.test(w) && /هماهنگ/.test(w) && /صندوق/.test(w), 'review page: accountant — warning kept by the history refusal, says check with the consultant first', w);
    await cx.close();
  });
  /* #5 the warning and the bar at 1400 / 375, light / dark */
  const nmW = 'آزمایشی بیعانه هشدار', idW = await h.add(nmW); await h.plan(idW, nmW); await h.confirm(idW, nmW, 'book'); /* deposit 5,000,000 in the plan, no row */
  for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) { await blk(async () => {
    const tag = vw + (dark ? '-dark' : '-light'), { cx, p } = await login('consultant', vw, vh, dark);
    await p.evaluate(([i, nm]) => { failedDeposits = [{ id: i, name: nm, amt: 5000000, err: 'صندوق امروز بسته شده است؛ ثبت دریافت یا استرداد برای این روز فقط با حسابدار ممکن است.', role: currentRole, at: Date.now() }]; renderSendQueueBar() }, [idW, nmW]); await W(300);
    const b = await p.evaluate(() => { const e = $('obBar'), r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { v: !e.hidden, l: r.left, r: r.right, h: r.height, iw: innerWidth, sw: document.documentElement.scrollWidth, fg: cs.color, bg: cs.backgroundColor } });
    ok(b.v && b.l >= 0 && b.r <= b.iw + 1 && b.sw <= b.iw + 1 && b.h < 200 && b.fg !== b.bg, '#5 page ' + tag + ': red deposit bar inside the screen, wraps, readable', b); await shot(p, 'bar-' + tag);
    await p.evaluate(() => { failedDeposits = []; renderSendQueueBar() });
    await p.evaluate(async ([i, nm]) => openFile(i, nm), [idW, nmW]); await W(1600);
    const w = await p.evaluate(() => { const e = $('pfDepW'); if (!e) return null; const r = e.getBoundingClientRect(), s = document.querySelector('#pfSheet .in') || $('pfSheet'), q = s.getBoundingClientRect(); return { t: e.textContent, l: r.left, r: r.right, sl: q.left, sr: q.right, sw: e.scrollWidth <= e.clientWidth + 1, dsw: document.documentElement.scrollWidth <= innerWidth + 1, fg: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor } });
    ok(w && /۵٬۰۰۰٬۰۰۰|5,000,000/.test(w.t) && /ثبت نشده است/.test(w.t) && w.l >= w.sl - 1 && w.r <= w.sr + 1 && w.sw && w.dsw && w.fg !== w.bg, '#5 page ' + tag + ': patient-file warning shown, inside the sheet, no side scroll', w);
    await p.evaluate(() => { const e = $('pfDepW'); if (e) e.scrollIntoView({ block: 'center' }) }); await shot(p, 'file-' + tag); await cx.close(); }); }
  await blk(async () => { const { cx, p } = await login('surgery'); await p.evaluate(async ([i, nm]) => openFile(i, nm), [idW, nmW]); await W(1500);
    ok(await p.evaluate(() => !$('pfDepW')), '#5 page: the surgery login sees no money warning'); await cx.close(); });
  await cons.cx.close();

  /* ================= #6 «ادامه درمان» retry ================= */
  const S = p => p.evaluate(() => { const s = document.querySelector('#m61Sheet'); return { open: !!s && !s.hidden, msg: (document.querySelector('#m61Msg') || {}).textContent || '', im: [...document.querySelectorAll('#m61Sheet .m61t.im')].map(x => x.dataset.m61t), fo: [...document.querySelectorAll('#m61Sheet [data-m61g="fo"]')].map(x => x.dataset.v) } });
  const ans = async (p, a) => { for (let i = 0; i < 60; i++) { const q = await p.evaluate(() => { const s = $('uxAskSh'); return s && !s.hidden ? ($('uxAskT') || {}).textContent + ' | ' + (s.querySelector('.uxmsg') || {}).textContent : '' }); if (q) { await p.click(a === 'ok' ? '#uxAskOk' : '#uxAskNo'); return q } await W(200); } return '' };
  const save = async p => { await p.click('#m61Save'); for (let i = 0; i < 80; i++) { const s = await S(p); if (!s.open || (s.msg && s.msg !== 'در حال ثبت…')) break; await W(250); } return S(p) };
  const openM = async (p, id, n) => { await p.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [id, n]); await W(1500) };
  const tryin = async p => { await p.click('#m61Sheet [data-m61g="work"][data-v="tryin"]'); await W(150) };
  const ftAll = async p => { for (const k of (await S(p)).im) { await p.click(`#m61Sheet [data-m61t="${k}"]`); await W(120); await p.click(`#m61Sheet [data-m61g="ft"][data-v="${k}"]`); await W(120); } };
  const sg = await login('surgery'); const p = sg.p;
  const N6 = ['آزمایشی ادامه یک', 'آزمایشی ادامه دو', 'آزمایشی ادامه سه', 'آزمایشی ادامه چهار', 'آزمایشی ادامه پنج', 'آزمایشی ادامه شش', 'آزمایشی ادامه هفت'];
  reopen(); /* whatever happened above, the cash day is open here */
  const X = []; for (const n of N6) X.push(await toTryin(n));
  await blk(async () => { /* every implant failed: no «پونتیک» / «بدون این دندان»; an old choice of them is refused before the session */
    const id = X[0]; await openM(p, id, N6[0]); await tryin(p); await ftAll(p);
    let s = await S(p); ok(s.fo.join() === 'surg,stop', '#6 page: every implant failed — only «ارجاع به جراح» / «توقف» offered', s.fo);
    await p.evaluate(() => { continueTreatmentState.fo = 'wo' }); s = await save(p);
    ok(s.open && /همه‌ی ایمپلنت‌ها فیل/.test(s.msg) && rscr(id) === 0, '#6 page: «بدون این دندان» on every implant refused before anything is recorded', { msg: s.msg, n: rscr(id) });
    await p.click('#m61Sheet [data-m61g="fo"][data-v="stop"]'); await W(150); s = await save(p);
    ok(!s.open && rscr(id) === 1 && P(id).stage === 'fail' && await bill(id) === 1, '#6 page: «توقف» saves — one session, one «امتحان رزین» line', { msg: s.msg, n: rscr(id), st: P(id).stage, b: await bill(id) });
  });
  await blk(async () => { /* a failure without a choice: nothing recorded */
    const id = X[1]; await openM(p, id, N6[1]); await tryin(p); const k = (await S(p)).im[0];
    await p.click(`#m61Sheet [data-m61t="${k}"]`); await W(120); await p.click(`#m61Sheet [data-m61g="ft"][data-v="${k}"]`); await W(120);
    let s = await save(p); ok(s.open && /چهار راه/.test(s.msg) && rscr(id) === 0, '#6 page: a failure without a choice is refused before the session', { msg: s.msg, n: rscr(id) });
    await p.click('#m61Sheet [data-m61g="fo"][data-v="surg"]'); await W(150); s = await save(p);
    ok(!s.open && rscr(id) === 1 && P(id).hold && await bill(id) === 1, '#6 page: with «ارجاع به جراح» — one session, one line, referral stored', { msg: s.msg, n: rscr(id), hold: P(id).hold, b: await bill(id) });
  });
  /* a later step refused once (ts / next / fail) or the network lost after the server recorded it (prosSess, fail): the next save repeats nothing */
  const once = (pred, how) => { let n = 0; const f = async (r, rq) => { const b = act(rq); if (rq.method() === 'POST' && pred(b) && n < (how === 'net' ? 9 : 1)) { n++; if (how === 'net') { try { await r.fetch() } catch (e) { } return r.abort() } return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'خطای آزمون' }) }) } return r.fallback() }; return f };
  const cases = [['ts', b => b.action === 'm61' && b.op === 'ts', 'err', 2], ['next', b => b.action === 'm61' && b.op === 'next', 'err', 3], ['fail (network)', b => b.action === 'prosAct' && b.op === 'fail', 'net', 4], ['prosSess (network)', b => b.action === 'prosSess', 'net', 5]];
  for (const [nm, pred, how, i] of cases) { await blk(async () => {
    const id = X[i]; await openM(p, id, N6[i]); await tryin(p);
    if (nm.startsWith('fail')) { const k = (await S(p)).im[0]; await p.click(`#m61Sheet [data-m61t="${k}"]`); await W(120); await p.click(`#m61Sheet [data-m61g="ft"][data-v="${k}"]`); await W(120); await p.click('#m61Sheet [data-m61g="fo"][data-v="stop"]'); await W(120); }
    else if (!(await p.evaluate(() => continueTreatmentState.nx === 'deliv'))) { await p.click('#m61Sheet [data-m61g="nx"][data-v="deliv"]'); await W(150); } /* the next step chip (preset or chosen) */
    const rt = once(pred, how); await p.route('**', rt); let s = await save(p); await p.unroute('**', rt);
    ok(s.open && s.msg && rscr(id) === 1, '#6 page: ' + nm + ' failed — sheet open with the error; session stored once', { msg: s.msg, n: rscr(id) });
    s = await save(p); const pr = P(id);
    ok(!s.open && rscr(id) === 1 && await bill(id) === 1, '#6 page: ' + nm + ' — the save again finishes without a second session or invoice line', { msg: s.msg, n: rscr(id), b: await bill(id) });
    if (nm === 'next') ok(pr.nxt && pr.nxt.st === 'deliv' && h.tasks(id).filter(t => !t.done && t.kind === 'reno').length === 1, '#6 page: next step recorded once', { nxt: pr.nxt });
    if (nm.startsWith('fail')) ok(pr.stage === 'fail' && pr.fail && (pr.log || []).filter(g => g.k === 'fail').length === 1, '#6 page: the failure recorded once', { st: pr.stage, fail: pr.fail, log: (pr.log || []).map(g => g.k) });
  }); }
  await blk(async () => { /* review: the session saved, the next step refused, the sheet closed and opened again : one session, one line */
    const id = X[6]; await openM(p, id, N6[6]); await tryin(p); if (!(await p.evaluate(() => continueTreatmentState.nx === 'deliv'))) { await p.click('#m61Sheet [data-m61g="nx"][data-v="deliv"]'); await W(150); }
    const rt = once(b => b.action === 'm61' && b.op === 'next', 'err'); await p.route('**', rt); let s = await save(p); await p.unroute('**', rt);
    ok(s.open && rscr(id) === 1, 'review page: next refused — session stored once', { msg: s.msg, n: rscr(id) });
    await p.click('#m61Sheet [data-m61x]'); await W(300);
    await openM(p, id, N6[6]); s = await S(p); ok(/ثبت قبلی امروز/.test(s.msg) && /جلسه/.test(s.msg), 'review page: the reopened sheet says what is already recorded today', s.msg);
    await tryin(p); if (!(await p.evaluate(() => continueTreatmentState.nx === 'deliv'))) { await p.click('#m61Sheet [data-m61g="nx"][data-v="deliv"]'); await W(150); }
    s = await save(p); const pr = P(id);
    ok(!s.open && rscr(id) === 1 && await bill(id) === 1 && pr.nxt && pr.nxt.st === 'deliv', 'review page: closed + opened + saved again — one session, one invoice line, next step recorded', { msg: s.msg, n: rscr(id), b: await bill(id), nxt: pr.nxt });
    ok(await p.evaluate(id => !localStorage.getItem('m61Did:' + id), id), 'review page: the kept steps are cleared after the full save');
    const w = await p.evaluate(() => { const m = $('m61Msg'); return m ? m.scrollWidth <= m.clientWidth + 1 : true }); ok(w, 'review page: message fits');
  });
  await blk(async () => { /* R3 #4 page: the session saved, next refused; the kept steps lost (another login / another device); saved again: one session, one line */
    const nm = 'آزمایشی ادامه هشت', id = await toTryin(nm); await openM(p, id, nm); await tryin(p); if (!(await p.evaluate(() => continueTreatmentState.nx === 'deliv'))) { await p.click('#m61Sheet [data-m61g="nx"][data-v="deliv"]'); await W(150); }
    let sent = null; const spy = rq => { const b = act(rq); if (rq.method() === 'POST' && b.action === 'prosSess') sent = b.dk || '' }; p.on('request', spy);
    const rt = once(b => b.action === 'm61' && b.op === 'next', 'err'); await p.route('**', rt); let s = await save(p); await p.unroute('**', rt);
    ok(s.open && rscr(id) === 1 && /^m61\|/.test(sent || ''), 'R3 #4 page: next refused — session stored once, sent with its key', { msg: s.msg, n: rscr(id), sent });
    await p.click('#m61Sheet [data-m61x]'); await W(300); await p.evaluate(id => localStorage.removeItem('m61Did:' + id), id);
    await openM(p, id, nm); await tryin(p); if (!(await p.evaluate(() => continueTreatmentState.nx === 'deliv'))) { await p.click('#m61Sheet [data-m61g="nx"][data-v="deliv"]'); await W(150); }
    const sv = p.click('#m61Save'); await sv; const q1 = await ans(p, 'no'); s = await S(p); for (let i = 0; i < 40 && s.open; i++) { await W(250); s = await S(p); }
    const t = await p.evaluate(() => $('toast').textContent); p.off('request', spy); const pr = P(id);
    ok(/قبلاً ثبت شده/.test(q1) && /جلسه‌ی دوم/.test(q1 + (await p.evaluate(() => ($('uxAskOk') || {}).textContent))) && !s.open && rscr(id) === 1 && await bill(id) === 1 && pr.nxt && pr.nxt.st === 'deliv' && /قبلاً ثبت شده/.test(t), 'R3 #4 / R2-B page: saved again without the device memory — the doctor is asked; «نه»: no second session or invoice line, says it was recorded already', { q1, msg: s.msg, n: rscr(id), b: await bill(id), t });
  });
  await blk(async () => { /* R2-B page: the same as above, but the doctor says «بله، جلسه‌ی دوم»: force:true once, a second session recorded */
    const nm = 'آزمایشی ادامه نه', id = await toTryin(nm); await openM(p, id, nm); await tryin(p); if (!(await p.evaluate(() => continueTreatmentState.nx === 'deliv'))) { await p.click('#m61Sheet [data-m61g="nx"][data-v="deliv"]'); await W(150); }
    const rt = once(b => b.action === 'm61' && b.op === 'next', 'err'); await p.route('**', rt); let s = await save(p); await p.unroute('**', rt);
    await p.click('#m61Sheet [data-m61x]'); await W(300); await p.evaluate(id => localStorage.removeItem('m61Did:' + id), id);
    await openM(p, id, nm); await tryin(p); if (!(await p.evaluate(() => continueTreatmentState.nx === 'deliv'))) { await p.click('#m61Sheet [data-m61g="nx"][data-v="deliv"]'); await W(150); }
    let forced = 0; const spy = rq => { const b = act(rq); if (rq.method() === 'POST' && b.action === 'prosSess' && b.force === true) forced++ }; p.on('request', spy);
    await p.click('#m61Save'); const q = await ans(p, 'ok'); s = await S(p); for (let i = 0; i < 40 && s.open; i++) { await W(250); s = await S(p); } p.off('request', spy);
    ok(/قبلاً ثبت شده/.test(q) && !s.open && rscr(id) === 2 && forced === 1 && P(id).nxt && P(id).nxt.st === 'deliv', 'R2-B page: «بله، جلسه‌ی دوم ثبت شود» sends force once — a second session recorded, the rest saved', { q, msg: s.msg, n: rscr(id), forced });
  });
  await sg.cx.close();
  ok(!PE.length, 'no page errors', PE);
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
try { if (br) await br.close(); } catch (e) { }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
