// t-m2-deposit-retry: audit2 money group M2 — report items #5 (raw 9) and #6 (raw 24). Fake patients only.
//  #5 the consultation deposit (pl10Dep) is never lost: a closed cash day stops the first confirm with a clear message while the form is still open
//     (depDay; nothing confirmed, nothing recorded); a network failure keeps the deposit in the background send queue (behind its confirm) until the
//     server records it, once; a server refusal is a lasting red bar and a warning in the patient file; the same deposit typed again on the plan
//     records the missing deposit (depEdit fill: once, guarded like payAdd, never beside reception's own deposit)
//  #6 «ادامه درمان» (m61Save): the failure choice is checked before anything is recorded («پونتیک» / «بدون این دندان» are not offered when every
//     live implant failed; a failure without a choice); a save repeated after a later step failed (fail / ts / next / network) never records the
//     prosthesis session twice and never bills it twice (finSuggest)
// Run: node scripts/run-test.mjs tests/plans/audit2-M2-deposit-retry/t-m2-deposit-retry.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); } };
const pays = id => h.sql(`select id, amount, st, kind, note, at from pays where plan='${id}' order by at, id`);
const depRows = id => pays(id).filter(p => p.id.startsWith('dep-' + id.slice(0, 36) + '-') && p.st !== 'del');
const close = () => h.sql(`insert or ignore into cash (day) values ('${h.today()}')`), reopen = () => h.sql(`delete from cash where day='${h.today()}'`);
const st = id => (h.sql(`select status from plans where id='${id}'`)[0] || {}).status;
const rx0 = (await h.call('doctor', 'rxGet', {})).tpl;
const toDis = async (name) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  await h.must('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' }); await h.must('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی' }); return id };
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
    r = await h.call('consultant', 'depEdit', Object.assign({ sendId: uuid() }, body, { id: id2 })); ok(r.ok === false && pays(id2).length === 1, '#5 fill refused when reception already recorded the deposit (no double money)', r);
    const name3 = 'آزمایشی بیعانه بی‌پرچم', id3 = await h.add(name3); await h.plan(id3, name3); await h.confirm(id3, name3, 'book');
    r = await h.call('consultant', 'depEdit', { id: id3, amount: 5000000, prev: 5000000, pay: body.pay, sendId: uuid() }); ok(r.ok === false && pays(id3).length === 0, '#5 without fill the old refusal stays', r);
    r = await h.call('consultant', 'depEdit', Object.assign({ sendId: uuid() }, body, { id: id3, amount: 7000000, prev: 7000000 })); ok(r.ok === false && pays(id3).length === 0, '#5 fill only with the deposit stored in the plan', r);
  });

  /* ================= pages ================= */
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw = 1400, vh = 900, dark = false) => { const cx = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', x => PE.push(x.message.slice(0, 200))); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' }); return { cx, p } };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/m2-' + n + '.png' });
  const act = rq => { try { return JSON.parse(rq.postData() || '{}') } catch (e) { return {} } };
  /* the consultant's confirm (no signature sheet): the form with deposit 10,000,000 cash, outcome «نوبت بعد» */
  const confirmUI = async (p, id, amt = '10000000') => { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(1300);
    return p.evaluate(async amt => { F.pay.rcv = amt; F.pay.mt = 'cash'; F.pay.rk = 'dep'; F._next = 'book'; await finalize($('confirmBtn')); return { form: !$('viewForm').hidden && !!F.id, note: ($('editNote') || {}).hidden ? '' : ($('editNote') || {}).textContent || '' } }, amt) };
  const waitQ = async (p, f, n = 60) => { for (let i = 0; i < n; i++) { if (await f()) return true; await W(250); } return false };
  const qDep = p => p.evaluate(() => OUTBOX.filter(o => o.kind === 'dep').map(o => ({ id: o.id, err: o.err || '' })));
  const qConf = p => p.evaluate(() => OUTBOX.filter(o => o.kind === 'confirm').length);
  const cons = await login('consultant');
  /* #5 a closed cash day stops the first confirm before the form closes */
  await blk(async () => {
    const name = 'آزمایشی بیعانه صندوق بسته', id = await h.add(name); await h.plan(id, name); close();
    const s = await confirmUI(cons.p, id); await W(800);
    ok(s.form && /صندوق امروز بسته/.test(s.note) && /حسابدار/.test(s.note), '#5 page: closed cash day — the form stays open with a clear message', s);
    ok(st(id) !== 'confirmed' && pays(id).length === 0 && (await qConf(cons.p)) === 0 && (await qDep(cons.p)).length === 0, '#5 page: nothing confirmed, nothing queued, nothing recorded', { st: st(id), q: await qDep(cons.p) });
    reopen(); await cons.p.evaluate(() => { dirty = false; leaveForm('') });
  });
  /* #5 a network failure keeps the deposit in the send queue until it is recorded (once) */
  await blk(async () => {
    const name = 'آزمایشی بیعانه شبکه', id = await h.add(name); await h.plan(id, name);
    let n = 0; const rt = (r, rq) => { if (rq.method() === 'POST' && act(rq).action === 'payAdd') { n++; return r.abort() } return r.fallback() };
    await cons.p.route('**', rt);
    const s = await confirmUI(cons.p, id); ok(!s.form, '#5 page: open cash day — the form closes as before', s);
    const got = await waitQ(cons.p, async () => st(id) === 'confirmed' && n >= 2 && (await qDep(cons.p)).some(o => o.err));
    ok(got && pays(id).length === 0, '#5 page: deposit not sent (network) — kept in the queue with an error, after the confirm', { st: st(id), n, q: await qDep(cons.p) });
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
    const got = await waitQ(cons.p, async () => st(id) === 'confirmed' && (await qDep(cons.p)).length === 0 && await cons.p.evaluate(() => OB_DEPERR.length > 0));
    await cons.p.unroute('**', rt); reopen();
    const bar = await cons.p.evaluate(() => ({ t: $('obBar').textContent, v: !$('obBar').hidden, c: $('obBar').className, ls: localStorage.getItem('implantDepErr') || '' }));
    ok(got && pays(id).length === 0 && bar.v && /dep/.test(bar.c) && /ثبت نشد/.test(bar.t) && /صندوق/.test(bar.t) && bar.ls.includes(id), '#5 page: refused deposit — not retried, a lasting red bar (kept on the device)', { got, bar, p: pays(id) });
    await W(6500); ok(await cons.p.evaluate(() => !$('obBar').hidden && /ثبت نشد/.test($('obBar').textContent)), '#5 page: the bar is still there after the toast is gone');
    await cons.p.click('#obBar'); await W(1800);
    const f = await cons.p.evaluate(() => ({ open: !$('pfSheet').hidden, w: ($('pfDepW') || {}).textContent || '', bar: $('obBar').hidden || !/ثبت نشد/.test($('obBar').textContent) }));
    ok(f.open && /ثبت نشده است/.test(f.w) && /همان مبلغ/.test(f.w) && f.bar, '#5 page: the bar opens the patient file; the file warns how to record it; the bar is dismissed', f);
    await cons.p.evaluate(() => { $('pfSheet').hidden = true });
    // the same deposit typed again on the confirmed plan → recorded now (fill)
    const s2 = await confirmUI(cons.p, id); await waitQ(cons.p, async () => (await qConf(cons.p)) === 0);
    const d = depRows(id); ok(!s2.form && d.length === 1 && d[0].amount === 10000000 && d[0].id.endsWith('-f'), '#5 page: re-confirm with the same deposit records the missing deposit once', { s2, d });
    await cons.p.evaluate(async ([i, nm]) => openFile(i, nm), [id, nmRef]); await W(1500);
    ok(await cons.p.evaluate(() => !$('pfDepW')), '#5 page: the patient file warning is gone once recorded');
    await cons.p.evaluate(() => { $('pfSheet').hidden = true });
    const s3 = await confirmUI(cons.p, id); await waitQ(cons.p, async () => (await qConf(cons.p)) === 0); ok(!s3.form && depRows(id).length === 1, '#5 page: a further re-confirm adds nothing', depRows(id));
  });
  /* #5 the warning and the bar at 1400 / 375, light / dark */
  const nmW = 'آزمایشی بیعانه هشدار', idW = await h.add(nmW); await h.plan(idW, nmW); await h.confirm(idW, nmW, 'book'); /* deposit 5,000,000 in the plan, no row */
  for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) { await blk(async () => {
    const tag = vw + (dark ? '-dark' : '-light'), { cx, p } = await login('consultant', vw, vh, dark);
    await p.evaluate(([i, nm]) => { OB_DEPERR = [{ id: i, name: nm, amt: 5000000, err: 'صندوق امروز بسته شده است؛ ثبت دریافت یا استرداد برای این روز فقط با حسابدار ممکن است.', role: ROLE, at: Date.now() }]; obBar() }, [idW, nmW]); await W(300);
    const b = await p.evaluate(() => { const e = $('obBar'), r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { v: !e.hidden, l: r.left, r: r.right, h: r.height, iw: innerWidth, sw: document.documentElement.scrollWidth, fg: cs.color, bg: cs.backgroundColor } });
    ok(b.v && b.l >= 0 && b.r <= b.iw + 1 && b.sw <= b.iw + 1 && b.h < 200 && b.fg !== b.bg, '#5 page ' + tag + ': red deposit bar inside the screen, wraps, readable', b); await shot(p, 'bar-' + tag);
    await p.evaluate(() => { OB_DEPERR = []; obBar() });
    await p.evaluate(async ([i, nm]) => openFile(i, nm), [idW, nmW]); await W(1600);
    const w = await p.evaluate(() => { const e = $('pfDepW'); if (!e) return null; const r = e.getBoundingClientRect(), s = document.querySelector('#pfSheet .in') || $('pfSheet'), q = s.getBoundingClientRect(); return { t: e.textContent, l: r.left, r: r.right, sl: q.left, sr: q.right, sw: e.scrollWidth <= e.clientWidth + 1, dsw: document.documentElement.scrollWidth <= innerWidth + 1, fg: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor } });
    ok(w && /۵٬۰۰۰٬۰۰۰|5,000,000/.test(w.t) && /ثبت نشده است/.test(w.t) && w.l >= w.sl - 1 && w.r <= w.sr + 1 && w.sw && w.dsw && w.fg !== w.bg, '#5 page ' + tag + ': patient-file warning shown, inside the sheet, no side scroll', w);
    await p.evaluate(() => { const e = $('pfDepW'); if (e) e.scrollIntoView({ block: 'center' }) }); await shot(p, 'file-' + tag); await cx.close(); }); }
  await blk(async () => { const { cx, p } = await login('surgery'); await p.evaluate(async ([i, nm]) => openFile(i, nm), [idW, nmW]); await W(1500);
    ok(await p.evaluate(() => !$('pfDepW')), '#5 page: the surgery login sees no money warning'); await cx.close(); });
  await cons.cx.close();

  /* ================= #6 «ادامه درمان» retry ================= */
  const S = p => p.evaluate(() => { const s = document.querySelector('#m61Sheet'); return { open: !!s && !s.hidden, msg: (document.querySelector('#m61Msg') || {}).textContent || '', im: [...document.querySelectorAll('#m61Sheet .m61t.im')].map(x => x.dataset.m61t), fo: [...document.querySelectorAll('#m61Sheet [data-m61g="fo"]')].map(x => x.dataset.v) } });
  const save = async p => { await p.click('#m61Save'); for (let i = 0; i < 80; i++) { const s = await S(p); if (!s.open || (s.msg && s.msg !== 'در حال ثبت…')) break; await W(250); } return S(p) };
  const openM = async (p, id, n) => { await p.evaluate(([id, n]) => m61Open(id, n), [id, n]); await W(1500) };
  const tryin = async p => { await p.click('#m61Sheet [data-m61g="work"][data-v="tryin"]'); await W(150) };
  const ftAll = async p => { for (const k of (await S(p)).im) { await p.click(`#m61Sheet [data-m61t="${k}"]`); await W(120); await p.click(`#m61Sheet [data-m61g="ft"][data-v="${k}"]`); await W(120); } };
  const sg = await login('surgery'); const p = sg.p;
  const N6 = ['آزمایشی ادامه یک', 'آزمایشی ادامه دو', 'آزمایشی ادامه سه', 'آزمایشی ادامه چهار', 'آزمایشی ادامه پنج', 'آزمایشی ادامه شش'];
  reopen(); /* whatever happened above, the cash day is open here */
  const X = []; for (const n of N6) X.push(await toTryin(n));
  await blk(async () => { /* every implant failed: no «پونتیک» / «بدون این دندان»; an old choice of them is refused before the session */
    const id = X[0]; await openM(p, id, N6[0]); await tryin(p); await ftAll(p);
    let s = await S(p); ok(s.fo.join() === 'surg,stop', '#6 page: every implant failed — only «ارجاع به جراح» / «توقف» offered', s.fo);
    await p.evaluate(() => { M61.fo = 'wo' }); s = await save(p);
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
    else if (!(await p.evaluate(() => M61.nx === 'deliv'))) { await p.click('#m61Sheet [data-m61g="nx"][data-v="deliv"]'); await W(150); } /* the next step chip (preset or chosen) */
    const rt = once(pred, how); await p.route('**', rt); let s = await save(p); await p.unroute('**', rt);
    ok(s.open && s.msg && rscr(id) === 1, '#6 page: ' + nm + ' failed — sheet open with the error; session stored once', { msg: s.msg, n: rscr(id) });
    s = await save(p); const pr = P(id);
    ok(!s.open && rscr(id) === 1 && await bill(id) === 1, '#6 page: ' + nm + ' — the save again finishes without a second session or invoice line', { msg: s.msg, n: rscr(id), b: await bill(id) });
    if (nm === 'next') ok(pr.nxt && pr.nxt.st === 'deliv' && h.tasks(id).filter(t => !t.done && t.kind === 'reno').length === 1, '#6 page: next step recorded once', { nxt: pr.nxt });
    if (nm.startsWith('fail')) ok(pr.stage === 'fail' && pr.fail && (pr.log || []).filter(g => g.k === 'fail').length === 1, '#6 page: the failure recorded once', { st: pr.stage, fail: pr.fail, log: (pr.log || []).map(g => g.k) });
  }); }
  await sg.cx.close();
  ok(!PE.length, 'no page errors', PE);
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
try { if (br) await br.close(); } catch (e) { }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
