// joint-share-resplit-parts.test.mjs (server): a joint payment of two files that was split again, and a later change of one of its shares.
// A part of a re-split that was cut from the shares that are not cheques goes back only with those shares, never with a cheque of the same payment.
// 1 the cheque of the joint payment waits again and is cashed again, then bounces: asked first (the second file's money is in a third file); the first file
//   keeps the part it got from the cash share, which is still received; the two clicks «به انتظار» / «وصول» leave both files as they were
// 2 the cash share a part was cut from is voided: the part goes back; the joint cheque (two shares) then bounces for both files
// 3 two cash shares of one file: the part stays while the share that stays covers it, and goes back with the last one also when the file has other money
// Run: WORKER=<bundle> node joint-share-resplit-parts.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const M = 1e6; let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const OLD = REC.surgSave[0].req.id;
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const bal = async id => (await h.must('consultant', 'get', { id })).bal;
const paid = async id => (await bal(id)).paid;
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const move = (from, to, amount, mid) => h.must('staff', 'creditMove', { from, to, amount, mid, note: 'آزمون' });
const set = (role, pid, st, x = {}) => h.call(role, 'paySet', { pid, st, note: st === 'del' ? 'باطل: اشتباه ثبت شد' : '', by: 'م', ...x });
const need = async (a, b) => (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [a, b] })).files[0].sNeed;
const joint = (a, b, rows, jid) => h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows, by: 'م' });
const chq = (amount, no) => ({ kind: 'chq', amount, due: h.today(), no, bank: 'ملی', ctype: 'sayad', payee: 'نگارین' });
const J = async (id, jid) => ((await h.must('staff', 'get', { id })).joint || []).find(x => x.jid === jid) || {};
const split = (jid, mv) => h.must('staff', 'rcmJoint', { op: 'resplit', jid, yes: 1, move: mv, by: 'م' });
const parts = jid => h.sql(`select id, plan, amount, st, coalesce(fol,'') fol from pays where kind='tr' and grp like 'js-${jid}-%' order by id`);
const share = id => h.sql(`select amount, st from pays where id='${id}'`)[0];
const sa = jid => Number(h.sql(`select sa from joint_pay where jid='${jid}'`)[0].sa);
/* the surgery day of a file; its surgery part ends `more` toman above (or below) the plan */
const surg = async (id, more) => { await h.must('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'م' }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true;
  q.actual = total(id) + more; if (more > 0) q.session.oth = [{ t: 'آزمون', amt: String(more) }]; return h.must('surgery', 'surgSave', q) };
const acc = async id => { await h.must('accountant', 'finSync', {}); return -Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) };
const asked = r => /^FX7RF\|(\d+)\|/.exec((r && r.error) || '');
try {
  // ---- 1: the part was cut from the cash share; the cheque of the same joint payment changes
  { const a = await file('اول یک'), b = await file('دوم یک'), c = await file('سوم یک'), jid = 'partsjoint01', Tb = total(b), q = 'jt-' + jid + '-2b'; await pay(a, await need(a, b) - 20 * M);
    await joint(a, b, [{ kind: 'cash', amount: 30 * M }, chq(Tb + 20 * M, '1234567890123411')], jid); await h.must('accountant', 'paySet', { pid: q, st: 'ok' });
    await surg(a, 6 * M); const mv = ((await J(a, jid)).ask || {}).move; await split(jid, mv); const P0 = parts(jid);
    ok(mv > 0 && P0.length === 2 && P0.every(t => t.st === 'ok' && t.fol === ''), 'the re-split cut its part from the second file’s cash share', { mv, P0 });
    const cr = (await bal(b)).credit; await move(b, c, cr, 'partsmove01'); const a0 = await paid(a), b0 = await paid(b), s0 = sa(jid), la = await acc(a), lb = await acc(b);
    let r = await set('accountant', q, 'wait'), m = asked(r);
    ok(r.ok === false && r.rfAck === 1 && m && Number(m[1]) === 20 * M && await paid(a) === a0 && await paid(b) === b0 && share(q).st === 'ok', 'the cheque back to waiting is asked first with what the file will be short of (20,000,000); nothing changes yet', { r, cr });
    r = await set('accountant', q, 'wait', { rfAck: 1 });
    ok(r.ok && !r.splitBack && await paid(a) === a0 && await paid(b) === b0 - (Tb + 20 * M) && parts(jid).every(t => t.st === 'ok') && sa(jid) === s0, 'after the answer the cheque waits; the first file keeps the part of the cash share', { r, a: await paid(a), b: await paid(b) });
    r = await set('accountant', q, 'ok'); const j = await J(a, jid);
    ok(r.ok && await paid(a) === a0 && await paid(b) === b0 && sa(jid) === s0 && parts(jid).every(t => t.st === 'ok') && !j.ask && await acc(a) === la && await acc(b) === lb, 'cashed again: both files, the split and the ledger are as before the two clicks', { r, a: await paid(a), b: await paid(b), j });
    r = await set('accountant', q, 'bounce'); m = asked(r); ok(r.ok === false && m && Number(m[1]) === 20 * M, 'its bounce is asked first too', r);
    r = await set('accountant', q, 'bounce', { rfAck: 1 }); const cash = share('jt-' + jid + '-1b');
    ok(r.ok && !r.splitBack && await paid(a) === a0 && await paid(b) === b0 - (Tb + 20 * M) && cash.st === 'ok' && cash.amount === 10 * M && parts(jid).every(t => t.st === 'ok') && sa(jid) === s0, 'after the bounce the first file is as before; the second file is short by the cheque', { r, a: await paid(a), b: await paid(b), cash }); }
  // ---- 2: the cash share the part was cut from is voided; then the joint cheque bounces
  { const a = await file('اول دو'), b = await file('دوم دو'), c = await file('سوم دو'), jid = 'partsjoint02', n0 = await need(a, b), Tb = total(b);
    await joint(a, b, [{ kind: 'cash', amount: 10 * M }, chq(n0 - 10 * M + Tb - 1 * M, '1234567890123422')], jid); await h.must('accountant', 'paySet', { pid: 'jt-' + jid + '-2a', st: 'ok' });
    await surg(a, -6 * M); const mv = ((await J(a, jid)).ask || {}).move, q = -mv; await split(jid, mv); const P0 = parts(jid);
    ok(q > 0 && q <= 10 * M && P0.length === 2 && P0.every(t => t.st === 'ok' && t.fol === '') && await paid(a) === n0 - q && await paid(b) === Tb - 1 * M + q && sa(jid) === n0 - q, 'the first file’s surgery part fell: a part of its cash share went to the second file', { mv, P0 });
    let r = await set('staff', 'jt-' + jid + '-1a', 'del');
    ok(r.ok && r.splitBack === q && await paid(a) === n0 - 10 * M && await paid(b) === Tb - 1 * M && parts(jid).every(t => t.st === 'del') && sa(jid) === n0, 'the void of that cash share takes the part back: each file holds its share of the cheque', { r, a: await paid(a), b: await paid(b), P: parts(jid) });
    const E = h.sql(`select plan from events where title like 'تقسیم دوباره‌ی پرداخت مشترک برگشت%'`).map(e => e.plan); ok(E.includes(a) && E.includes(b), 'the history of both files says that the part went back', E);
    await pay(b, 5 * M); await move(b, c, (await bal(b)).credit, 'partsmove02'); const a0 = await paid(a), b0 = await paid(b);
    r = await set('accountant', 'jt-' + jid + '-2a', 'bounce'); const S = h.sql(`select st from pays where id like 'jt-${jid}-2%'`);
    ok(r.ok && S.length === 2 && S.every(s => s.st === 'bounce') && await paid(a) === 0 && await paid(b) === b0 - (Tb - 1 * M) && await paid(b) >= 0 && a0 === n0 - 10 * M, 'the bounce of the joint cheque changes both shares; no file is below zero', { r, S, a: await paid(a), b: await paid(b) });
    ok(!/FX7RF/.test(JSON.stringify(r)), 'the answer carries no inner code', r); }
  // ---- 3: two cash shares of the second file, which also has money of its own
  { const a = await file('اول سه'), b = await file('دوم سه'), jid = 'partsjoint03'; await pay(a, await need(a, b) - 20 * M); await pay(b, 10 * M);
    await joint(a, b, [{ kind: 'cash', amount: 30 * M }, { kind: 'cash', amount: 12 * M }], jid);
    await surg(a, 6 * M); const mv = ((await J(a, jid)).ask || {}).move; await split(jid, mv); const a0 = await paid(a), b0 = await paid(b);
    ok(mv > 0 && mv <= 10 * M && b0 === 32 * M - mv, 'the re-split moved money from the second file’s cash shares to the first', { mv, b0 });
    let r = await set('staff', 'jt-' + jid + '-2b', 'del');
    ok(r.ok && !r.splitBack && await paid(a) === a0 && await paid(b) === b0 - 12 * M && parts(jid).every(t => t.st === 'ok'), 'one cash share voided: the other still covers the part, which stays', { r, b: await paid(b) });
    r = await set('staff', 'jt-' + jid + '-1b', 'del');
    ok(r.ok && r.splitBack === mv && await paid(a) === a0 - mv && await paid(b) === 10 * M && parts(jid).every(t => t.st === 'del'), 'the last cash share voided: the part goes back; the second file keeps the money it paid on its own', { r, a: await paid(a), b: await paid(b) }); }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
