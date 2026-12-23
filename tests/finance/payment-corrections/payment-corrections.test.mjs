// payment-corrections.test.mjs (server): correcting a payment (history, closed cash day = manager only, cash box / accounting follow), «باطل» keeps the old
// note, credit transfer between two files (not new money, reversible), joint payment split by the server (first file's surgery part first) and the
// re-split question after the first file's surgery cost grew — balances, cash day, reports, accounting vouchers, history. Run: WORKER=<bundle> node payment-corrections.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const OLD = REC.queueAdd[0].req.id;
const body = (id, finish, f) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (f) f(q); return q };
const pre = async (nm, appt = true) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); if (appt) { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id) } return id };
const tot = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const cash = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: 'نقد پذیرش' }, sendId: uuid() });
const bal = async id => (await h.call('staff', 'get', { id })).bal;
const row = id => h.sql(`select * from pays where id='${id}'`)[0];
const doc = ref => h.sql(`select d.st, d.day, l.acc, l.dr, l.cr, l.party from fin_doc d join fin_line l on l.doc=d.id where d.src='pay' and d.ref='${ref}' and d.st='ok' order by l.dr desc`);
const sync = () => h.call('accountant', 'finSync', {});
const dayCash = async () => (await h.call('accountant', 'cashDay', { day: h.today() })).cashIn;
try {
  // ---------- #7 correction of a payment
  const d = await pre('نمونه اصلاح پرداخت', false); const c0 = await dayCash();
  const p1 = await cash(d, 5000000); const pid = p1.id;
  ok(await dayCash() === c0 + 5000000, '(7) the cash box counts the payment', await dayCash());
  let r = await h.call('staff', 'payEdit', { pid, day: h.today(), pay: { kind: 'cash', part: 's', amount: 4000000, note: 'نقد پذیرش' } });
  ok(r.ok === false && /دلیل/.test(r.error) && Number(row(pid).amount) === 5000000, '(7) a correction without a reason is refused', r);
  r = await h.call('doctor', 'payEdit', { pid, reason: 'اشتباه تایپی', pay: { kind: 'cash', amount: 4000000 } }); ok(r.ok === false, '(7) a doctor cannot correct a payment', r);
  r = await h.call('staff', 'payEdit', { pid, day: h.today(), reason: 'اشتباه تایپی', by: 'منشی نمونه', pay: { kind: 'cash', part: 's', amount: 4000000, note: 'نقد پذیرش' } });
  ok(r.ok && Number(row(pid).amount) === 4000000 && Number(row(pid).ed) === 1 && row(pid).st === 'ok', '(7) reception corrects 5,000,000 → 4,000,000 (same row, marked corrected)', { r, row: row(pid) });
  ok(await dayCash() === c0 + 4000000, '(7) the cash box follows the correction', await dayCash());
  let g = await h.call('staff', 'get', { id: d });
  ok(g.bal.paid === 4000000 && Array.isArray(g.payHist) && g.payHist.length === 1 && g.payHist[0].act === 'edit' && g.payHist[0].old.amount === 5000000 && g.payHist[0].nw.amount === 4000000 && g.payHist[0].reason === 'اشتباه تایپی' && g.payHist[0].by === 'منشی نمونه',
    '(7) balance 4,000,000; the history keeps the old version, the new one, who and why', { bal: g.bal, h: g.payHist });
  ok((h.sql(`select title, detail from events where plan='${d}' and kind='payEdit'`)[0] || {}).detail.includes('مبلغ'), '(7) the patient history says what changed', h.sql(`select title, detail from events where plan='${d}' and kind='payEdit'`));
  await sync(); let v = doc(pid); ok(v.length === 2 && v[0].dr === 4000000 && v[0].acc !== '1106' && v[1].acc === '1106' && v[1].cr === 4000000, '(7) accounting: the receipt voucher is 4,000,000 now', v);
  const yd = h.sql(`select date('${h.today()}', '-1 day') d`)[0].d;
  r = await h.call('accountant', 'payEdit', { pid, day: yd, reason: 'روز و روش اشتباه', pay: { kind: 'card', part: 's', pos: '', acct: 'K10', amount: 4000000, note: 'نقد پذیرش' } });
  ok(r.ok && row(pid).kind === 'card' && row(pid).meth === 'xfer' && row(pid).acct === 'K10' && r.pay.day === yd, '(7) the accountant moves it to card-to-card (K10), yesterday', { r, row: row(pid) });
  ok(await dayCash() === c0, '(7) today’s cash box no longer has it', await dayCash());
  await sync(); v = doc(pid); ok(v.length === 2 && v[0].day === yd && v[0].acc !== '1101', '(7) accounting: the voucher moved to yesterday on the account of K10', v);
  ok((await bal(d)).paid === 4000000, '(7) the balance did not change with the method / day', await bal(d));
  // ---------- #13 credit transfer
  const cA = await pre('نمونه بستانکار برادر', false), cB = await pre('نمونه برادر جراحی', false);
  await cash(cA, tot(cA) + 3000000); const bB0 = await bal(cB), c1 = await dayCash();
  ok((await bal(cA)).credit === 3000000, '(13) the first brother has 3,000,000 credit', await bal(cA));
  const mid = 'mv' + uuid().replace(/-/g, '').slice(0, 14);
  r = await h.call('staff', 'creditMove', { from: cA, to: cB, amount: 4000000, mid, note: 'برای جراحی برادر', by: 'م' }); ok(r.ok === false && /۳|3/.test(r.error), '(13) more than the credit is refused', r);
  r = await h.call('consultant', 'creditMove', { from: cA, to: cB, amount: 2000000, mid, by: 'م' }); ok(r.ok === false, '(13) the consultant cannot (reception, accountant, manager)', r);
  r = await h.call('staff', 'creditMove', { from: cA, to: cB, amount: 2000000, mid, note: 'برای جراحی برادر', by: 'م' });
  const ra = row('cm-' + mid + '-a'), rb = row('cm-' + mid + '-b');
  ok(r.ok && ra && rb && ra.kind === 'tr' && rb.kind === 'tr' && Number(ra.amount) === -2000000 && Number(rb.amount) === 2000000 && ra.grp === rb.grp && ra.plan === cA && rb.plan === cB, '(13) two linked rows: −2,000,000 in the creditor file, +2,000,000 in the brother’s', { ra, rb });
  ok((await bal(cA)).credit === 1000000 && (await bal(cB)).paid === bB0.paid + 2000000 && (await bal(cB)).rest === bB0.rest - 2000000, '(13) credit 3,000,000 → 1,000,000; the brother owes 2,000,000 less', { a: await bal(cA), b: await bal(cB) });
  r = await h.call('staff', 'creditMove', { from: cA, to: cB, amount: 2000000, mid, by: 'م' }); ok(r.ok && r.dup && h.sql(`select count(*) n from pays where grp='cm-${mid}'`)[0].n === 2, '(13) the same form again doubles nothing', r);
  ok(await dayCash() === c1, '(13) not new money: today’s cash box is unchanged', await dayCash());
  { const rp = await h.call('accountant', 'accReport', { from: h.today(), to: h.today() }), m1 = await h.call('accountant', 'm1Rep', { from: h.today(), to: h.today() });
    ok(rp.ok && !J(rp.inc).includes('-2000000'), '(13) the accountant’s income report does not count it', rp.inc);
    ok(m1.ok === false || !((m1.rcv || {}).rows || []).some(x => x.kind === 'tr'), '(13) the «مالی» receipts list does not show it', (m1.rcv || {}).by) }
  await sync(); v = doc('cm-' + mid + '-b');
  ok(v.length === 2 && v.every(l => l.acc === '1106') && v[0].dr === 2000000 && v[0].party === 'p:' + cA && v[1].cr === 2000000 && v[1].party === 'p:' + cB && doc('cm-' + mid + '-a').length === 0, '(13) accounting: one voucher from the creditor’s receivable to the brother’s', v);
  ok(h.sql(`select count(*) n from events where plan in ('${cA}','${cB}') and title like 'انتقال بستانکاری%'`)[0].n === 2, '(13) the history of both files');
  r = await h.call('staff', 'paySet', { pid: rb.id, st: 'del', note: 'x' }); ok(r.ok === false && rb.st === row(rb.id).st, '(13) a transfer row is not voided alone', r);
  r = await h.call('staff', 'payEdit', { pid: rb.id, reason: 'xxx', pay: { kind: 'cash', amount: 1 } }); ok(r.ok === false, '(13) a transfer row is not corrected', r);
  r = await h.call('staff', 'creditMove', { op: 'undo', grp: 'cm-' + mid }); ok(r.ok === false && /دلیل/.test(r.error), '(13) undo needs a reason', r);
  r = await h.call('accountant', 'creditMove', { op: 'undo', grp: 'cm-' + mid, reason: 'بیمار منصرف شد' });
  ok(r.ok && row(ra.id).st === 'del' && row(rb.id).st === 'del' && (await bal(cA)).credit === 3000000 && (await bal(cB)).rest === bB0.rest, '(13) undone: both rows void, the credit and the debt are back', r);
  await sync(); ok(doc('cm-' + mid + '-b').length === 0, '(13) the voucher is voided with it');
  // ---------- #10 / #11 joint payment, re-split when the first file's surgery cost grows
  const ja = await pre('نمونه مشترک اول'), jb = await pre('نمونه مشترک دوم', false);
  r = await h.call('staff', 'rcmJoint', { op: 'bal', ids: [ja, jb] }); const oweA = r.files[0].sOwe, needA = r.files[0].sNeed;
  ok(oweA > 0 && oweA < tot(ja), '(11) the first file owes its surgery part only (prosthesis not in the split)', r.files[0]);
  const jid = 'jid' + uuid().replace(/-/g, '').slice(0, 14);
  r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [ja, jb], jid, rows: [{ kind: 'cash', amount: oweA + 5000000 }], by: 'م', sendId: uuid() });
  ok(r.ok && r.sa === oweA && r.sb === 5000000 && Number(row('jt-' + jid + '-1a').amount) === oweA && Number(row('jt-' + jid + '-1b').amount) === 5000000, '(10) one payment: the first file’s surgery part first, the rest to the second', r);
  ok(/از پرداخت مشترک با پرونده/.test(row('jt-' + jid + '-1b').note), '(10) each share is labelled «از پرداخت مشترک با پرونده‌ی …»', row('jt-' + jid + '-1b').note);
  g = await h.call('staff', 'get', { id: jb }); ok(g.joint && g.joint.length === 1 && g.joint[0].sa === oweA && g.joint[0].sb === 5000000 && !g.joint[0].ask, '(10) both files list the joint payment, no question yet', g.joint);
  await h.must('staff', 'toSurgery', { id: ja });
  await h.must('surgery', 'surgSave', body(ja, true, q => { q.actual = tot(ja) + 2000000; q.session.oth = [{ t: 'سینوس لیفت', amt: '2000000' }] }));
  g = await h.call('staff', 'get', { id: ja }); const jq = (g.joint || [])[0];
  const M = jq && jq.ask ? jq.ask.move : 0, dA = Number(JSON.parse(h.sql(`select surg from plans where id='${ja}'`)[0].surg).diff) || 0;
  ok(jq && jq.ask && M > 0 && M === dA && jq.ask.from === needA && jq.ask.to === needA + dA, '(10) the first file’s surgery cost grew (surgery-day difference): a re-split question for exactly that amount (never silently)', { joint: g.joint, dA });
  ok(Number(row('jt-' + jid + '-1a').amount) === oweA, '(10) nothing moved before the answer');
  r = await h.call('staff', 'rcmJoint', { op: 'resplit', jid, move: M - 1, yes: 1, by: 'م' }); ok(r.ok === false, '(10) an answer for another amount is refused', r);
  const bJb = await bal(jb);
  r = await h.call('staff', 'rcmJoint', { op: 'resplit', jid, move: M, yes: 1, by: 'م' });
  ok(r.ok && r.moved === M && Number(row('js-' + jid + '-1-a').amount) === -M && row('js-' + jid + '-1-a').plan === jb && row('js-' + jid + '-1-b').plan === ja, '(10) yes: the difference moves from the second file to the first (two linked rows)', r);
  ok((await bal(jb)).paid === bJb.paid - M, '(10) the second file’s share is that much less', await bal(jb));
  r = await h.call('staff', 'rcmJoint', { op: 'bal', ids: [ja, jb] }); ok(r.files[0].sOwe === 0, '(10) the first file’s surgery part is fully paid again', r.files[0]);
  g = await h.call('staff', 'get', { id: ja }); ok(g.joint[0].sa === oweA + M && !g.joint[0].ask, '(10) the question is gone; the split is recorded', g.joint);
  await sync(); ok(doc('js-' + jid + '-1-b').length === 2, '(10) accounting: the re-split moves between the two receivables');
  ok(h.sql(`select count(*) n from events where plan in ('${ja}','${jb}') and title like 'تقسیم دوباره%'`)[0].n === 2, '(10) the history of both files');
  // ---------- #10 re-split out of a cheque still in hand: the moved part follows the cheque (wait / bounce / ok), never booked as received before
  { const ka = await pre('نمونه مشترک چکی اول'), kb = await pre('نمونه مشترک چکی دوم', false);
    const ow = (await h.call('staff', 'rcmJoint', { op: 'bal', ids: [ka, kb] })).files[0].sOwe, kj = 'jid' + uuid().replace(/-/g, '').slice(0, 14);
    r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [ka, kb], jid: kj, rows: [{ kind: 'cash', amount: ow }, { kind: 'chq', amount: 5000000, due: h.today(), no: '1234567890123499', bank: 'ملی', ctype: 'sayad', payee: 'مریم بیرجندی' }], by: 'م', sendId: uuid() });
    ok(r.ok && r.sa === ow && r.sb === 5000000, '(10c) cash fills the first file, the cheque goes to the second', r);
    await h.must('staff', 'toSurgery', { id: ka }); await h.must('surgery', 'surgSave', body(ka, true, q => { q.actual = tot(ka) + 2000000; q.session.oth = [{ t: 'سینوس لیفت', amt: '2000000' }] }));
    const q = ((await h.call('staff', 'get', { id: kb })).joint || [])[0]; const M2 = q && q.ask ? q.ask.move : 0; ok(M2 > 0, '(10c) the re-split question', q);
    const a0 = await bal(ka), b0 = await bal(kb), cd0 = await dayCash();
    r = await h.call('staff', 'rcmJoint', { op: 'resplit', jid: kj, move: M2, yes: 1, by: 'م' }); ok(r.ok && r.moved === M2, '(10c) yes', r);
    const T = h.sql(`select * from pays where kind='tr' and grp='js-${kj}-1' order by id`), chq = h.sql(`select * from pays where id like 'jt-${kj}-%' and kind='chq'`)[0];
    ok(T.length === 2 && T.every(t => t.st === 'wait' && t.fol && (t.fol === chq.grp || t.fol === chq.id)), '(10c) the moved part is a part of the cheque: both rows wait and follow it', T);
    let a1 = await bal(ka), b1 = await bal(kb);
    ok(a1.paid === a0.paid && a1.wait === a0.wait + M2 && b1.paid === b0.paid && b1.wait === b0.wait - M2 && await dayCash() === cd0, '(10c) not received yet: the first file’s cheque in hand grows, nothing is paid, the cash box is unchanged', { a0, a1, b0, b1 });
    r = await h.call('staff', 'paySet', { pid: chq.id, st: 'bounce', note: 'برگشت' }); ok(r && r.ok !== false, '(10c) the cheque bounces', r);
    const T2 = h.sql(`select st from pays where kind='tr' and grp='js-${kj}-1'`); a1 = await bal(ka); b1 = await bal(kb);
    ok(T2.every(t => t.st === 'bounce') && a1.paid === a0.paid && a1.wait === a0.wait && b1.wait === b0.wait - 5000000, '(10c) the moved part bounces with it; neither file counts it', { T2, a1, b1 });
    await sync(); ok(doc('js-' + kj + '-1-b').length === 0, '(10c) no transfer voucher while the cheque is bounced');
    ok(h.sql(`select count(*) n from pay_hist where pid like 'js-${kj}-%' and act='bounce'`)[0].n === 2, '(10c) the history of both moved rows says why');
    r = await h.call('accountant', 'paySet', { pid: chq.id, st: 'ok', note: 'وصول' }); a1 = await bal(ka); b1 = await bal(kb);
    ok(r && r.ok !== false && h.sql(`select st from pays where kind='tr' and grp='js-${kj}-1'`).every(t => t.st === 'ok') && a1.paid === a0.paid + M2 && b1.paid === b0.paid + 5000000 - M2, '(10c) the cheque clears: the moved part is received by the first file, the rest by the second', { r, a1, b1 });
    await sync(); v = doc('js-' + kj + '-1-b'); ok(v.length === 2 && v.every(l => l.acc === '1106'), '(10c) accounting: the transfer voucher appears once the cheque is cleared', v); }
  // ---------- #7 again, last (it closes today's cash box)
  // closed cash day: only the manager; the closed day's expected cash follows
  const p2 = await cash(d, 1000000), cl = await h.call('accountant', 'cashClose', { day: h.today(), counted: String(Math.max(0, (await h.call('accountant', 'cashDay', { day: h.today() })).expected)), opening: '0' });
  ok(cl.ok, '(7) the accountant closes today’s cash box', cl);
  const ex0 = Number(h.sql(`select expected from cash where day='${h.today()}'`)[0].expected);
  r = await h.call('staff', 'payEdit', { pid: p2.id, reason: 'مبلغ اشتباه', pay: { kind: 'cash', part: 's', amount: 1500000, note: 'نقد پذیرش' } });
  ok(r.ok === false && /مدیر/.test(r.error) && Number(row(p2.id).amount) === 1000000, '(7) a payment of a closed cash day: reception is refused (only the manager)', r);
  r = await h.call('manager', 'payEdit', { pid: p2.id, reason: 'مبلغ اشتباه', pay: { kind: 'cash', part: 's', amount: 1500000, note: 'نقد پذیرش' } });
  const cr = h.sql(`select expected, counted, diff from cash where day='${h.today()}'`)[0];
  ok(r.ok && Number(row(p2.id).amount) === 1500000 && Number(cr.expected) === ex0 + 500000 && Number(cr.diff) === Number(cr.counted) - Number(cr.expected), '(7) the manager corrects it; the closed day’s expected cash moves by 500,000 (its count stays)', { r, cr, ex0 });
  // «باطل»: the row stays, the old note stays in the history
  r = await h.call('manager', 'paySet', { pid: p2.id, st: 'del', note: 'دو بار ثبت شده' });
  ok(r.ok === false, '(7) «باطل» on a closed cash day keeps the old rule (accountant)', r);
  r = await h.call('accountant', 'paySet', { pid: p2.id, st: 'del', note: 'دو بار ثبت شده' });
  g = await h.call('accountant', 'get', { id: d }); const hv = g.payHist.find(x => x.pid === p2.id && x.act === 'del');
  ok(r.ok && row(p2.id).st === 'del' && hv && hv.old.note === 'نقد پذیرش' && hv.old.amount === 1500000 && hv.reason === 'دو بار ثبت شده' && g.bal.paid === 4000000, '(7) «باطل»: the row stays (st del), the history keeps the old note and the reason; balance back to 4,000,000', { r, hv, bal: g.bal });
  // a joint cheque in two parts, cashed, the period closed, then bounced: no refund question (nothing was refunded), the closed period stays as it was
  { const T = h.sql("select id, fol, plan from pays where kind='tr' and fol<>'' and st='ok' order by id desc"), x = T.find(t => /-b$/.test(t.id)), q = h.sql("select id from pays where kind='chq' and st='ok' and (id='" + x.fol + "' or grp='" + x.fol + "')")[0]; await sync();
    const D0 = h.today(), book = () => J(h.sql("select d.id, d.st, l.acc, l.party, l.dr, l.cr, l.live from fin_doc d join fin_line l on l.doc=d.id where d.day<='" + D0 + "' order by d.id, l.id"), 1e7), of = src => h.sql("select id, day from fin_doc where src='" + src + "' and ref='" + x.id + "' and st='ok'"), net = () => Number(h.sql("select coalesce(sum(l.dr-l.cr),0) s from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and d.ref='" + x.id + "' and l.party like '%" + x.plan + "%'")[0].s);
    await h.travel(3); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: D0 } }); await sync(); const B = book(); ok(of('pay').length === 1 && net() !== 0, 'the moved part of the cheque is booked in the closed period', [of('pay'), net()]);
    r = await h.call('accountant', 'paySet', { pid: q.id, st: 'bounce', note: 'برگشت' }); ok(r.ok, 'the joint cheque bounces without a refund question', r); await sync();
    ok(book() === B && of('pchr').length === 1 && of('pchr')[0].day === h.today() && net() === 0, 'its moved part is reversed today, the closed period is exactly as it was', [of('pay'), of('pchr'), net()]);
    r = await h.call('accountant', 'paySet', { pid: q.id, st: 'ok', note: 'وصول' }); await sync(); ok(r.ok && book() === B && net() !== 0, 'cashed again: booked once more, after the closing', [r, net()]);
    r = await h.call('accountant', 'paySet', { pid: q.id, st: 'del', note: 'اشتباه' }); ok(!r.ok && /بسته شده/.test(r.error), 'a payment of a closed period cannot be voided', r);
    await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }); r = await h.call('accountant', 'paySet', { pid: q.id, st: 'del', note: 'اشتباه' }); await sync(); ok(r.ok && net() === 0, 'with the period open it is voided, again without a refund question', [r, net()]); }
  ok(!(await h.call('surgery', 'get', { id: d })).payHist, '(7) the surgery role gets no payment history');
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
