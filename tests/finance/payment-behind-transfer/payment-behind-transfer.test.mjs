// payment-behind-transfer.test.mjs (server): a received payment whose money was moved to another file.
// 1 a payment behind a credit transfer is not voided before the transfer is undone; its correction is refused with the same reason (not a refund of 0 toman)
// 2 a cashed cheque behind a credit transfer that bounces is asked first; the file then owes the moved amount and is in the debtors list
// 3 a joint cash share that a re-split took money from: its void takes that part back from the other file; refused while the other file no longer holds it
// 4 a joint cheque: the other share whose money went on to a third file stops the change of both shares
// 5 a transfer whose receiver passed the money on is not undone before that second transfer
// 6 a paper file: its earlier payments are not removed or lowered below the credit it gave to another file (the form of today and the first form)
// 7 a file that is already below zero (an answered bounce, or a state left by an earlier version): a wrong entry on it is voided or corrected as any other, and the amount named is never more than the payment
// Run: WORKER=<bundle> node payment-behind-transfer.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const M = 1e6; let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const OLD = REC.surgSave[0].req.id;
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const pay = (id, amount, x = {}) => h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() });
const cheque = (id, amount) => pay(id, amount, { kind: 'chq', due: h.today(), no: String(1000000000000000 + Math.floor(Math.random() * 8e15)), bank: 'ملی', ctype: 'sayad', payee: 'نگارین' });
const bal = async id => (await h.must('consultant', 'get', { id })).bal;
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const move = (from, to, amount, mid) => h.must('staff', 'creditMove', { from, to, amount, mid, note: 'آزمون' });
const set = (pid, st, x = {}) => h.call('staff', 'paySet', { pid, st, note: st === 'del' ? 'باطل: اشتباه ثبت شد' : '', by: 'م', ...x });
const files = async (a, b) => (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [a, b] })).files;
const joint = (a, b, rows, jid) => h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows, by: 'م' });
const J = async (id, jid) => ((await h.must('staff', 'get', { id })).joint || []).find(x => x.jid === jid) || {};
const split = (jid, mv) => h.must('staff', 'rcmJoint', { op: 'resplit', jid, yes: 1, move: mv, by: 'م' });
/* the surgery day of a file, dearer by `more` */
const surg = async (id, more) => { await h.must('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'م' }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true;
  q.actual = total(id) + more; q.session.oth = [{ t: 'آزمون', amt: String(more) }]; return h.must('surgery', 'surgSave', q) };
const refund = async (id, amount) => { await h.must('consultant', 'fx4Refund', { id, amount, note: 'استرداد آزمون', by: 'م' }); const rid = h.sql(`select id from refunds where plan='${id}' and st='open'`)[0].id; return h.must('accountant', 'refundPay', { rid, method: 'cash', by: 'ح' }) };
const acc = async id => { await h.must('accountant', 'finSync', {}); return -Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) };
const debtors = async ids => (await h.must('accountant', 'accReport', {})).debt.filter(x => ids.includes(x.id));
const moved = /منتقل/, refunded = /استرداد/;
try {
  // ---- 1: cash behind a credit transfer
  { const a = await file('دهنده یک'), b = await file('گیرنده یک'), T = total(a), p = (await pay(a, T + 9 * M)).id; await move(a, b, 9 * M, 'behindmove01');
    let r = await set(p, 'del'), x = await bal(a), y = await bal(b);
    ok(r.ok === false && moved.test(r.error) && !refunded.test(r.error) && x.paid === T && y.paid === 9 * M, 'the void of a payment behind a credit transfer is refused, with the transfer as the reason; nothing changes', { r, x, y });
    r = await h.call('staff', 'payEdit', { pid: p, reason: 'مبلغ اشتباه', pay: { kind: 'cash', part: 's', amount: 5 * M } });
    ok(r.ok === false && moved.test(r.error) && !refunded.test(r.error), 'its correction below the moved amount is refused with the same reason', r);
    r = await h.call('staff', 'payEdit', { pid: p, reason: 'مبلغ اشتباه', pay: { kind: 'cash', part: 's', amount: T } }); ok(r.ok && (await bal(a)).paid === T - 9 * M, 'a correction that keeps the moved amount covered is accepted', r);
    await h.must('staff', 'creditMove', { op: 'undo', grp: 'cm-behindmove01', reason: 'برگشت آزمون', by: 'م' }); r = await set(p, 'del'); x = await bal(a); y = await bal(b);
    ok(r.ok && x.paid === 0 && y.paid === 0 && await acc(a) === 0 && await acc(b) === 0, 'after the transfer is undone the void is accepted; both files and the ledger are at zero', { r, x, y }); }
  // ---- 2: a cashed cheque behind a credit transfer bounces
  { const a = await file('دهنده دو'), b = await file('گیرنده دو'), T = total(a), q = (await cheque(a, T + 9 * M)).id; await h.must('staff', 'paySet', { pid: q, st: 'ok' }); await move(a, b, 9 * M, 'behindmove02');
    let r = await set(q, 'del'); ok(r.ok === false && moved.test(r.error) && (await bal(a)).paid === T, 'the void of the cashed cheque is refused too', r);
    r = await set(q, 'bounce'); const m = /^FX7RF\|(\d+)\|/.exec(r.error || '');
    ok(r.ok === false && r.rfAck === 1 && m && Number(m[1]) === 9 * M && moved.test(r.error) && !refunded.test(r.error) && (await bal(a)).paid === T, 'the bounce is asked first, with the moved amount; nothing changes yet', r);
    r = await set(q, 'bounce', { rfAck: 1 }); const x = await bal(a), y = await bal(b), D = await debtors([a, b]), da = D.find(d => d.id === a), db = D.find(d => d.id === b);
    ok(r.ok && x.paid === -9 * M && x.rest === T + 9 * M && y.paid === 9 * M, 'after the answer the bounce is recorded: the file owes its plan and the moved amount', { r, x, y });
    ok(da && da.rest === T + 9 * M && db && da.rest + db.rest === T + total(b), 'the debtors list has that file: the two files together owe their two plans', D); }
  // ---- 3a: a joint cash share after a re-split
  { const a = await file('اول سه'), b = await file('دوم سه'), jid = 'behindjoint3a', need = (await files(a, b))[0].sNeed; await pay(a, need - 20 * M); await joint(a, b, [{ kind: 'cash', amount: 40 * M }], jid);
    await surg(a, 6 * M); const led = await acc(a), mv = ((await J(a, jid)).ask || {}).move; await split(jid, mv); const a0 = await bal(a), b0 = await bal(b);
    ok(mv > 0 && a0.paid === need + mv && b0.paid === 20 * M - mv, 'the re-split moved money from the second file to the first', { mv, a0, b0 });
    const r = await set('jt-' + jid + '-1b', 'del'), a1 = await bal(a), b1 = await bal(b), T = h.sql(`select st from pays where kind='tr' and grp like 'js-${jid}-%'`), j = await J(a, jid);
    ok(r.ok && r.splitBack === mv && b1.paid === 0 && a1.paid === need && T.length === 2 && T.every(t => t.st === 'del') && j.sa === 20 * M, 'the void of the second file’s share takes the moved part back: no file is below zero, the first file holds its own share', { r, a1, b1, T, j });
    ok(await acc(a) === led && await acc(b) === 0, 'the ledger agrees: the first file as before the re-split, the second at zero', [led, await acc(a), await acc(b)]);
    const E = h.sql(`select plan from events where title like 'تقسیم دوباره‌ی پرداخت مشترک برگشت%'`).map(e => e.plan); ok(E.includes(a) && E.includes(b), 'the history of both files says that the part went back', E); }
  // ---- 3b: the first file no longer holds the moved part (it was paid back)
  { const a = await file('اول چهار'), b = await file('دوم چهار'), jid = 'behindjoint3b', need = (await files(a, b))[0].sNeed; await pay(a, need - 20 * M); await joint(a, b, [{ kind: 'cash', amount: 40 * M }], jid);
    await surg(a, 6 * M); const mv = ((await J(a, jid)).ask || {}).move; await split(jid, mv); const held = (await bal(a)).paid;
    { const { DatabaseSync } = await import('node:sqlite'), d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.exec('PRAGMA busy_timeout=5000'); const now = new Date().toISOString();
      d.prepare("insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values (?,?,?,?,?,?,?,?,?,?,?,?)").run('rf-test-3b', a, 'اول چهار', held, 'آزمون', 'paid', 'م', now, now, 'ح', 'cash', now); d.close(); }
    const r = await set('jt-' + jid + '-1b', 'del'), b1 = await bal(b), T = h.sql(`select st from pays where kind='tr' and grp like 'js-${jid}-%'`);
    ok(mv > 0 && r.ok === false && /اول چهار/.test(r.error) && b1.paid === 20 * M - mv && T.every(t => t.st === 'ok'), 'refused while the first file no longer holds the moved part; nothing changes', { mv, r, b1, T }); }
  // ---- 3c: only the share of the joint payment takes its re-split parts back; another payment of the file behind a credit transfer is refused
  { const a = await file('اول هشت'), b = await file('دوم هشت'), c = await file('سوم هشت'), jid = 'behindjoint3c', need = (await files(a, b))[0].sNeed; await pay(a, need - 20 * M); await joint(a, b, [{ kind: 'cash', amount: 40 * M }], jid);
    await surg(a, 6 * M); const mv = ((await J(a, jid)).ask || {}).move; await split(jid, mv); const own = (await pay(b, total(b) + mv - 4 * M)).id, cr = (await bal(b)).credit; await move(b, c, cr, 'behindmove3c'); const b0 = await bal(b);
    const r = await set(own, 'del'), b1 = await bal(b), T = h.sql(`select st from pays where kind='tr' and grp like 'js-${jid}-%'`);
    ok(mv > 4 * M && cr === 16 * M && r.ok === false && moved.test(r.error) && b1.paid === b0.paid && T.length === 2 && T.every(t => t.st === 'ok'), 'the void of the file’s own payment behind a credit transfer is refused; the re-split of the joint payment stays', { mv, cr, r, b0, b1, T }); }
  // ---- 4: a joint cheque, the second share's money went on to a third file
  { const a = await file('اول پنج'), b = await file('دوم پنج'), c = await file('سوم پنج'), jid = 'behindjoint04', need = (await files(a, b))[0].sNeed, Tb = total(b); await pay(a, need - 20 * M);
    await joint(a, b, [{ kind: 'chq', amount: 20 * M + Tb + 9 * M, due: h.today(), no: '1234567890123477', bank: 'ملی', ctype: 'sayad', payee: 'نگارین' }], jid);
    await h.must('staff', 'paySet', { pid: 'jt-' + jid + '-1a', st: 'ok' }); const b0 = await bal(b); await move(b, c, 9 * M, 'behindmove04');
    const r = await set('jt-' + jid + '-1a', 'bounce'), S = h.sql(`select st from pays where id like 'jt-${jid}-%'`), b1 = await bal(b);
    ok(b0.credit === 9 * M && r.ok === false && /دوم پنج/.test(r.error) && moved.test(r.error) && !refunded.test(r.error) && S.length === 2 && S.every(s => s.st === 'ok') && b1.paid === Tb, 'the bounce of a joint cheque is refused while the other share’s money is in a third file; both shares stay', { b0, r, S, b1 }); }
  // ---- 5: A → B → C: the first transfer is not undone before the second
  { const a = await file('دهنده شش'), b = await file('میانی شش'), c = await file('گیرنده شش'); await pay(a, total(a) + 9 * M); const pb = (await pay(b, total(b))).id; await move(a, b, 9 * M, 'behindmove5a'); await move(b, c, 9 * M, 'behindmove5b');
    let r = await set(pb, 'del'); ok(r.ok && (await bal(b)).paid === 0, 'the middle file’s own payment can go: what it passed on is what it was given', r);
    r = await h.call('staff', 'creditMove', { op: 'undo', grp: 'cm-behindmove5a', reason: 'برگشت آزمون', by: 'م' });
    ok(r.ok === false && /میانی شش/.test(r.error) && moved.test(r.error) && !refunded.test(r.error) && (await bal(b)).paid === 0, 'the undo is refused because the receiver passed the money on, not because of a refund', r);
    await h.must('staff', 'creditMove', { op: 'undo', grp: 'cm-behindmove5b', reason: 'برگشت آزمون', by: 'م' }); r = await h.call('staff', 'creditMove', { op: 'undo', grp: 'cm-behindmove5a', reason: 'برگشت آزمون', by: 'م' });
    ok(r.ok && (await bal(a)).paid === total(a) + 9 * M && (await bal(c)).paid === 0 && (await bal(b)).paid === 0, 'after the second transfer is undone the first one is', r); }
  // ---- 6: a paper file gave its credit to another file
  { const day = n => new Date(Date.now() + n * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10), DOC = 'دکتر نمونه', L = [{ id: 'l' + uuid().slice(0, 10), k: 'imp', day: day(-200), doc: DOC, teeth: ['LL6'], n: 1, price: 10 * M, imp: { LL6: { b: 'JD', d: '4.3', l: '10' } } }];
    const save = (id, arc) => h.call('staff', 'fxArc', { id, by: 'م', sendId: uuid(), ackDup: 1, ackFile: 1, arc: Object.assign({ v6: 1, name: 'کاغذی هفت', phone: '', nid: '', age: '40', city: 'یزد', doc: DOC, pfile: '', lines: L, disc: {}, settled: false, rem: '', open: false }, arc) });
    const p = { id: 'p' + uuid().slice(0, 12), amount: 13 * M, day: day(-100), meth: 'cash', note: '' }; let r = await save('', { pays: [p], pays0: [] }); const id = r.id, b = await file('گیرنده هفت');
    const row = () => h.sql(`select amount, st, upd from pays where id='${p.id}'`)[0], p0 = () => Object.assign({}, p, { upd: row().upd });
    await move(id, b, 3 * M, 'behindmove07');
    r = await save(id, { pays: [], pays0: [p0()] }); ok(r.ok === false && moved.test(r.error) && row().st === 'ok', 'removing the paper file’s payment is refused: its credit is in another file', r);
    r = await save(id, { pays: [Object.assign({}, p, { amount: 2 * M })], pays0: [p0()] }); ok(r.ok === false && moved.test(r.error) && row().amount === 13 * M, 'so is lowering it below the moved amount', r);
    r = await save(id, { pays: [Object.assign({}, p, { amount: 10 * M })], pays0: [p0()] }); ok(r.ok && row().amount === 10 * M, 'a change that keeps the moved amount covered is saved', r); }
  // ---- 6b: the same in the first form of a paper file (one course with its visits)
  { const day = h.today(), arc = paid => ({ name: 'کاغذی نه', phone: '', nid: '', age: '40', city: '', doc: '', file: '', imps: [], other: '', note: '', day, visits: [{ day, svc: 'آزمون', teeth: '', doc: '', cost: String(10 * M), paid: String(paid), method: 'cash', no: '', note: '' }] });
    let r = await h.must('staff', 'fxArc', { arc: arc(30 * M), by: 'م', sendId: uuid() }); const id = r.id, b = await file('گیرنده نه'); await move(id, b, 9 * M, 'behindmove09');
    r = await h.call('staff', 'fxArc', { id, arc: arc(0), by: 'م' }); let x = await bal(id);
    ok(r.ok === false && moved.test(r.error) && !refunded.test(r.error) && x.paid === 21 * M && (await bal(b)).paid === 9 * M, 'the first form does not remove the payment behind the transfer; nothing changes', { r, x });
    r = await h.call('staff', 'fxArc', { id, arc: arc(8 * M), by: 'م' }); ok(r.ok === false && moved.test(r.error) && (await bal(id)).paid === 21 * M, 'nor lower it below the moved amount', r);
    r = await h.call('staff', 'fxArc', { id, arc: arc(25 * M), by: 'م' }); x = await bal(id); ok(r.ok && x.paid === 16 * M, 'a change that keeps the moved amount covered is saved', { r, x }); }
  // ---- 7a: below zero after an answered bounce; wrong entries on that file
  { const a = await file('دهنده ده'), b = await file('گیرنده ده'), T = total(a), q = (await cheque(a, T + 9 * M)).id; await h.must('staff', 'paySet', { pid: q, st: 'ok' }); await move(a, b, 9 * M, 'behindmove10'); await h.must('staff', 'paySet', { pid: q, st: 'bounce', rfAck: 1 });
    const p = (await pay(a, 3 * M)).id; let r = await set(p, 'del'); ok(r.ok && (await bal(a)).paid === -9 * M, 'a wrong entry of 3,000,000 on a file that is 9,000,000 below zero is voided', r);
    const p1 = (await pay(a, 5 * M)).id; r = await h.call('staff', 'payEdit', { pid: p1, reason: 'مبلغ اشتباه', pay: { kind: 'cash', part: 's', amount: 1 * M } }); ok(r.ok && (await bal(a)).paid === -8 * M, 'while the file is below zero a wrong entry is corrected', r); await set(p1, 'del');
    const p2 = (await pay(a, 12 * M)).id; r = await h.call('staff', 'payEdit', { pid: p2, reason: 'مبلغ اشتباه', pay: { kind: 'cash', part: 's', amount: 1 * M } });
    ok(r.ok === false && moved.test(r.error) && (await bal(a)).paid === 3 * M, 'an entry that brought the file above zero is not lowered below the moved money', r);
    r = await set(p2, 'del'); ok(r.ok && (await bal(a)).paid === -9 * M, 'as a wrong entry it is voided', r);
    r = await h.call('staff', 'creditMove', { op: 'undo', grp: 'cm-behindmove10', reason: 'برگشت آزمون', by: 'م' }); ok(r.ok && (await bal(a)).paid === 0 && (await bal(b)).paid === 0, 'the transfer is undone afterwards: both files at zero', r); }
  // ---- 7b: a payment received before the transfer still backs it; the amount named is what the file would be short of, never more than the payment
  { const a = await file('دهنده یازده'), b = await file('گیرنده یازده'), T = total(a), p = (await pay(a, T + 9 * M)).id; await move(a, b, 9 * M, 'behindmove11'); const p2 = (await pay(a, 2 * M)).id;
    let r = await set(p, 'del'); ok(r.ok === false && moved.test(r.error) && r.error.includes('۷٬۰۰۰٬۰۰۰') && (await bal(a)).paid === T + 2 * M, 'the void of the payment behind the transfer names the 7,000,000 the file would be short of', r);
    r = await set(p2, 'del'); ok(r.ok && (await bal(a)).paid === T, 'the later payment, which no transfer relies on, is voided', r); }
  // ---- 7c: a file left below zero by a re-split whose share was voided (as an earlier version allowed): a wrong entry on it does not stay for good
  { const a = await file('اول دوازده'), b = await file('دوم دوازده'), jid = 'behindjoint12', need = (await files(a, b))[0].sNeed; await pay(a, need - 20 * M); await joint(a, b, [{ kind: 'cash', amount: 40 * M }], jid);
    await surg(a, 6 * M); const mv = ((await J(a, jid)).ask || {}).move; await split(jid, mv);
    { const { DatabaseSync } = await import('node:sqlite'), d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.exec('PRAGMA busy_timeout=5000'); d.prepare("update pays set st='del' where id=?").run('jt-' + jid + '-1b'); d.close(); }
    const p = (await pay(b, mv + 3 * M)).id, b0 = await bal(b);
    let r = await h.call('staff', 'payEdit', { pid: p, reason: 'مبلغ اشتباه', pay: { kind: 'cash', part: 's', amount: 1 * M } }); const b1 = await bal(b);
    r = Object.assign({ edit: r }, await set(p, 'del')); const b2 = await bal(b);
    ok(mv > 0 && b0.paid === 3 * M && r.edit.ok && b1.paid === 1 * M - mv && r.ok && b2.paid === -mv, 'the wrong entry is corrected and then voided; the file is where it was before the entry', { mv, r, b0, b1, b2 }); }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
