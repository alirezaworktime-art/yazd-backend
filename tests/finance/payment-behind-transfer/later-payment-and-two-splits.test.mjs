// later-payment-and-two-splits.test.mjs (server): which payment carries money that went to another file, when payments follow each other.
// 1 a payment entered again and the first entry voided: the second one now carries the credit transfer (void, correction of the amount, correction of the day)
// 2 cash replaced by a cheque that is cashed and bounces: asked first. What is entered after that is voided down to the shortage that was asked about, not further
// 3 a joint payment split again twice, in opposite directions: after both shares are voided each file has only its own money, in either order
// 4 a cash share whose part the other file no longer holds is not voided, also when its own file stays above zero
// 5 a lowered consultation deposit: only the difference is cut
// 6 a paper file that is below zero: a wrong payment added in its form can be taken out again
// Run: WORKER=<bundle> node later-payment-and-two-splits.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const { DatabaseSync } = await import('node:sqlite');
const h = await A.start(); const M = 1e6; let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const exec = (q, ...a) => { const d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.exec('PRAGMA busy_timeout=5000'); d.prepare(q).run(...a); d.close() };
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const pay = async (id, amount, x = {}) => (await h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() })).id;
const cashed = async (id, amount) => { const q = await pay(id, amount, { kind: 'chq', due: h.today(), no: String(1000000000000000 + Math.floor(Math.random() * 8e15)), bank: 'ملی', ctype: 'sayad', payee: 'نگارین' }); await h.must('accountant', 'paySet', { pid: q, st: 'ok' }); return q };
const paid = async id => (await h.must('consultant', 'get', { id })).bal.paid;
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const move = (from, to, amount, mid) => h.must('staff', 'creditMove', { from, to, amount, mid, note: 'آزمون' });
const set = (pid, st, x = {}) => h.call('staff', 'paySet', { pid, st, note: st === 'del' ? 'باطل: اشتباه ثبت شد' : '', by: 'م', ...x });
const edit = (pid, amount, x = {}) => h.call('staff', 'payEdit', { pid, reason: 'اصلاح آزمون', pay: { kind: 'cash', part: 's', amount }, ...x });
const day = n => new Date(Date.now() + n * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10);
const refused = r => r.ok === false && !r.rfAck && /انتقال بستانکاری/.test(r.error), giver = async (nm, mid) => { const a = await file('دهنده ' + nm), b = await file('گیرنده ' + nm), T = total(a), p = await pay(a, T + 9 * M); await move(a, b, 9 * M, mid); return { a, b, T, p } };
try {
  // ---- 1: the money is entered again, the first entry is voided
  { const { a, b, T, p } = await giver('یک', 'latermove01'), p2 = await pay(a, T + 9 * M); let r = await set(p, 'del'); ok(r.ok && await paid(a) === T, 'the first entry is voided while the second covers the transfer', r);
    r = await set(p2, 'del'); ok(refused(r) && r.error.includes('۹٬۰۰۰٬۰۰۰') && await paid(a) === T && await paid(b) === 9 * M, 'the second entry carries the transfer now: its void is refused, naming the moved 9,000,000', r);
    r = await edit(p2, 5 * M); ok(refused(r) && r.error.includes('۴٬۰۰۰٬۰۰۰') && await paid(a) === T, 'its correction to 5,000,000 is refused, naming the 4,000,000 the file would be short of', r); }
  { const { a, T, p } = await giver('دو', 'latermove02'); let r = await edit(p, T + 9 * M, { day: day(-1) }); ok(r.ok, 'the day of the payment is corrected', r);
    r = await set(p, 'del'); ok(refused(r) && await paid(a) === T, 'its void is still refused', r); }
  { const { a, T, p } = await giver('سه', 'latermove03'), p2 = await pay(a, 20 * M); let r = await edit(p, 5 * M); ok(r.ok && await paid(a) === 16 * M, 'the first payment is lowered while the later one covers the transfer', r);
    r = await set(p2, 'del'); ok(refused(r) && r.error.includes('۴٬۰۰۰٬۰۰۰') && await paid(a) === 16 * M, 'then the later one is not voided', r); }
  // ---- 2: a cheque instead of the cash
  { const { a, b, T, p } = await giver('چهار', 'latermove04'), q = await cashed(a, T + 9 * M), p1 = await pay(a, 2 * M); let r = await set(p, 'del'); ok(r.ok, 'the cash is voided: the cheque covers the transfer', r);
    r = await set(q, 'bounce'); ok(r.ok === false && r.rfAck === 1 && /^FX7RF\|7000000\|/.test(r.error) && await paid(a) === T + 2 * M, 'the bounce of the cheque is asked first (7,000,000 short); nothing changes yet', r);
    r = await set(q, 'bounce', { rfAck: 1 }); ok(r.ok && await paid(a) === -7 * M, 'after the answer it is recorded', r);
    const w = await pay(a, 60 * M); r = await set(w, 'del'); ok(r.ok && await paid(a) === -7 * M && await paid(b) === 9 * M, 'the wrong entry from after the bounce is voided: the user knew the file was 7,000,000 short', r);
    const p2 = await pay(a, 60 * M), at = await paid(a); r = await set(p1, 'del'); ok(r.ok && at === 53 * M && await paid(a) === 51 * M, 'the entry from before the bounce is voided while the file stays above zero', { r, at });
    r = await set(p2, 'del'); ok(refused(r) && r.error.includes('۲٬۰۰۰٬۰۰۰') && await paid(a) === 51 * M, 'now the later one carries the 2,000,000 the user was not told of', r);
    r = await h.call('staff', 'creditMove', { op: 'undo', grp: 'cm-latermove04', reason: 'برگشت آزمون', by: 'م' }); const r2 = await set(p2, 'del'); ok(r.ok && r2.ok && await paid(a) === 0 && await paid(b) === 0, 'the transfer is undone, then the payment is voided: both files at zero', { r, r2 });
    const p3 = await pay(a, T + 9 * M); await move(a, b, 9 * M, 'latermove05'); r = await set(p3, 'del'); ok(refused(r) && await paid(a) === T, 'a new transfer relies on the payments again', r); }
  // ---- 3: split again twice, up and then down
  const diff = (id, d) => { const sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}'); sg.diff = d; exec('update plans set surg=? where id=?', JSON.stringify(sg), id) };
  const J = async (id, jid) => ((await h.must('staff', 'get', { id })).joint || []).find(x => x.jid === jid) || {};
  const surg = async id => { await h.must('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id);
    await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'م' }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.surgSave[0].req.id).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true; q.actual = total(id); return h.must('surgery', 'surgSave', q) };
  const twice = async (nm, jid, own) => { const a = await file('اول ' + nm), b = await file('دوم ' + nm); await surg(a); const s = (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [a, b] })).files[0], mine = own ? s.sOwe - 20 * M : 0; if (own) await pay(a, mine);
    await h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows: [{ kind: 'cash', amount: own ? 40 * M : s.sOwe + 20 * M }], by: 'م' }); const d0 = Number(JSON.parse(h.sql(`select surg from plans where id='${a}'`)[0].surg).diff) || 0, mv = [];
    for (const d of [6, 4]) { diff(a, d0 + d * M); const q = (await J(a, jid)).ask; mv.push(q && q.move); if (q) await h.must('staff', 'rcmJoint', { op: 'resplit', jid, yes: 1, move: q.move, by: 'م' }) }
    ok(mv[0] === 6 * M && mv[1] === -2 * M, nm + ': split again twice, 6,000,000 to the first file and 2,000,000 back', mv); return { a, b, mine } };
  const partsOf = jid => h.sql(`select st from pays where kind='tr' and grp like 'js-${jid}-%'`), sa = jid => Number(h.sql(`select sa from joint_pay where jid='${jid}'`)[0].sa);
  for (const [nm, jid, own, order] of [['پنج', 'latersplit05', 1, 'ab'], ['شش', 'latersplit06', 1, 'ba'], ['هفت', 'latersplit07', 0, 'ab']]) { const { a, b, mine } = await twice(nm, jid, own), sum = await paid(a) + await paid(b), sa0 = sa(jid) - 4 * M;
    const [x, y] = order, r1 = await set('jt-' + jid + '-1' + x, 'del'), m1 = [await paid(a), await paid(b)], r2 = await set('jt-' + jid + '-1' + y, 'del'), P = partsOf(jid);
    ok(r1.ok && m1[0] >= mine && m1[1] >= 0 && m1[0] + m1[1] === sum - Number(h.sql(`select amount from pays where id='jt-${jid}-1${x}'`)[0].amount), nm + ': the first void takes its share out of the two files, nothing else', { r1, m1, sum });
    ok(r2.ok && await paid(a) === mine && await paid(b) === 0 && P.length === 4 && P.every(t => t.st === 'del') && sa(jid) === sa0, nm + ': after the second void each file has only its own money', { r2, a: await paid(a), b: await paid(b), mine, P, sa: sa(jid) });
    if (order === 'ab') ok(r2.splitBack === 4 * M, nm + ': the answer tells the 4,000,000 the second file got back', r2); }
  // ---- 4: the first file gave the part back to the patient; the second file has other money of its own
  { const { a, b } = await twice('هشت', 'latersplit08', 1); await pay(b, 30 * M); const now = new Date().toISOString(), all = await paid(a); exec('insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values (?,?,?,?,?,?,?,?,?,?,?,?)', 'rf-later-8', a, 'اول هشت', all, 'آزمون', 'paid', 'م', now, now, 'ح', 'cash', now); const b0 = await paid(b);
    const r = await set('jt-latersplit08-1b', 'del'); ok(r.ok === false && /اول هشت/.test(r.error) && r.error.includes('۴٬۰۰۰٬۰۰۰') && await paid(b) === b0 && partsOf('latersplit08').every(t => t.st === 'ok'), 'the share is not voided while the first file no longer holds the 4,000,000 of it', { r, b0 }); }
  // ---- 5: the consultation deposit
  { const a = await file('بیعانه نه'), b = await file('گیرنده نه'), T = total(a), pid = 'dep-' + a.slice(0, 36) + '-f'; await h.must('consultant', 'payAdd', { id: a, pid, pay: { kind: 'cash', pos: '', part: 's', amount: T + 20 * M, note: 'بیعانه', by: 'م' }, sendId: uuid() }); await move(a, b, 9 * M, 'latermove09');
    let r = await h.call('consultant', 'depEdit', { id: a, amount: T + 15 * M, prev: T + 20 * M, pay: { by: 'م' } }); ok(r.ok && await paid(a) === T + 6 * M && await paid(b) === 9 * M, 'the deposit is lowered by 5,000,000: the moved money stays covered', r);
    r = await h.call('consultant', 'depEdit', { id: a, amount: 5 * M, prev: T + 15 * M, pay: { by: 'م' } }); ok(refused(r) && r.error.includes('۴٬۰۰۰٬۰۰۰') && await paid(a) === T + 6 * M, 'it is not lowered below the moved money', r);
    const x = h.sql(`select id from pays where plan='${a}' and st='ok' and kind='cash'`); ok(x.length === 1, 'one live deposit row', x); }
  // ---- 6: a paper file below zero (an earlier version let its payment go)
  { const DOC = 'دکتر نمونه', L = [{ id: 'l' + uuid().slice(0, 10), k: 'imp', day: day(-200), doc: DOC, teeth: ['LL6'], n: 1, price: 10 * M, imp: { LL6: { b: 'JD', d: '4.3', l: '10' } } }];
    const save = (id, pays, pays0) => h.call('staff', 'fxArc', { id, by: 'م', sendId: uuid(), ackDup: 1, ackFile: 1, arc: { v6: 1, name: 'کاغذی ده', phone: '', nid: '', age: '40', city: 'یزد', doc: DOC, pfile: '', lines: L, disc: {}, settled: false, rem: '', open: false, pays, pays0 } });
    const p = { id: 'p' + uuid().slice(0, 12), amount: 13 * M, day: day(-100), meth: 'cash', note: '' }, w = { id: 'p' + uuid().slice(0, 12), amount: 2 * M, day: day(-90), meth: 'cash', note: '' }; let r = await save('', [p], []); const id = r.id, b = await file('گیرنده ده'); await move(id, b, 3 * M, 'latermove10'); exec("update pays set st='del' where id=?", p.id);
    r = await save(id, [w], []); const w0 = Object.assign({}, w, { upd: h.sql(`select upd from pays where id='${w.id}'`)[0].upd }), at = await paid(id); r = await save(id, [], [w0]);
    ok(at === -1 * M && r.ok && await paid(id) === -3 * M, 'a wrong payment of 2,000,000 added in the form is taken out again', { r, at }); }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
