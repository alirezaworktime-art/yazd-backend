/* correcting one payment or cheque of two files as a whole: its fields, its total and the share of each file */
/* ---------- owner, 2026-12-27: «همه جا در هر حالتی و به هر شکلی ما گزینه ویرایش باید داشته باشیم»
   payEdit with op 'joint' reads the whole payment of one share; payEdit with req.joint = { v, shares: [{ plan, amount }] } corrects it (correctPayment, finance/payment-edit.js,
   sends a joint share here). The payment is one paper: day, method, account, cheque fields and typed note are written on both shares, its status is one; pay.amount is the
   whole amount and the shares must add up to it. A share corrected to zero is voided («باطل»), a file that had no share gets its row. Everything is written in one batch
   or nothing: joinedPaymentIsStill stops the batch when a row changed after the form was opened (v). The parts moved by an earlier re-split («تقسیم دوباره») stay
   where they are and follow the payment when it turns from a cheque into money or back; a share cannot drop below what already left it. ---------- */
const JOINT_SHARE_ID = /^jt-([A-Za-z0-9]+)-(\d+)([ab])(-r\d+)?$/, JOINT_PAYMENT_CHANGED = 'این پرداخت مشترک هم‌زمان تغییر کرده است؛ پرونده را دوباره باز کنید و دوباره اصلاح کنید. چیزی تغییر نکرد.';
const getTypedPartOfJointNote = n => getTypedPartOfNote(n).split(' · ').filter(x => !/^از پرداخت مشترک با پرونده/.test(x)).join(' · ');
/* the whole payment behind one share: its two sides (row: the live row, else the voided one), its joint_pay record, the parts moved by re-splits */
async function loadJointPaymentOfShare(db, pid) {
  const m = JOINT_SHARE_ID.exec(String(pid)); if (!m) return { error: 'این پرداخت مشترک پیدا نشد.' };
  const jid = m[1], n = Number(m[2]), pre = 'jt-' + jid + '-', grp = 'jg-' + jid + '-' + n;
  const all = ((await db.prepare('SELECT * FROM pays WHERE id LIKE ? ORDER BY id').bind(pre + '%').all()).results || []).map(r => ({ r, k: JOINT_SHARE_ID.exec(r.id) })).filter(x => x.k && x.k[1] === jid);
  const rec = await db.prepare('SELECT * FROM joint_pay WHERE jid=?').bind(jid).first(), sides = [];
  for (const s of ['a', 'b']) {
    const L = all.filter(x => Number(x.k[2]) === n && x.k[3] === s).map(x => x.r), row = L.find(r => r.st !== 'del') || L[L.length - 1] || null, plan = row ? row.plan : rec ? rec[s] : ''; if (!plan) continue;
    const o = await getRow(db, plan);
    if (o) { sides.push({ s, plan, o, row, live: !!row && row.st !== 'del', amount: row && row.st !== 'del' ? Number(row.amount) || 0 : 0 }); continue; }
    let t = null; try { t = await db.prepare('SELECT name FROM m33_trash WHERE plan=?').bind(plan).first(); } catch (e) { } /* the table is made at the first delete */
    if (t) return { error: 'پرونده‌ی دیگر این پرداخت مشترک' + (t.name ? ' («' + t.name + '»)' : '') + ' حذف شده و هنوز قابل برگشت است؛ اول مدیر آن را برگرداند، بعد پرداخت را اصلاح کنید.' };
  }
  const live = sides.filter(x => x.live); if (!live.length) return { error: 'این پرداخت باطل شده است و اصلاح نمی‌شود.' };
  const ref = live[0].row, moves = (await db.prepare("SELECT * FROM pays WHERE kind='tr' AND grp LIKE ? AND st<>'del' ORDER BY id").bind('js-' + jid + '-%').all()).results || [];
  /* a moved part follows the cheque its fol names; the other parts came out of the money (not cheque) shares of this joint payment */
  const cheques = new Set(all.filter(x => x.r.kind === 'chq' && x.r.st !== 'del').flatMap(x => ['jg-' + jid + '-' + x.k[2], x.r.id]));
  const own = t => t.fol === grp || sides.some(x => x.row && x.row.id === t.fol), money = all.filter(x => x.r.st !== 'del' && x.r.kind !== 'chq'), onlyMoney = new Set(money.map(x => x.k[2])).size === 1;
  const poolMoves = moves.filter(t => !cheques.has(t.fol)), linked = ref.kind === 'chq' ? moves.filter(own) : onlyMoney ? poolMoves : [];
  const v = sides.map(x => x.row ? [x.row.id, x.row.st, x.row.upd || '', Number(x.row.ed) || 0].join(':') : x.s + '-').concat(rec ? [rec.total, rec.sa, (parseJsonOr(rec.log, []) || []).length].join(':') : '-').join('|');
  return { jid, n, grp, rec, sides, ref, linked, poolMoves, otherMoney: money.filter(x => Number(x.k[2]) !== n).map(x => x.r), total: live.reduce((s, x) => s + x.amount, 0), v };
}
const sumMovesOfFile = (T, plan) => T.reduce((s, t) => s + (t.plan === plan ? Number(t.amount) || 0 : 0), 0);
/* what the correction form shows */
async function readJointPayment(db, pid) {
  const J = await loadJointPaymentOfShare(db, pid); if (J.error) return { ok: false, error: J.error };
  const r = J.ref, note = [...new Set(J.sides.filter(x => x.live).map(x => getTypedPartOfJointNote(x.row.note)).filter(Boolean))].join(' · ');
  return { ok: true, v: J.v, pay: { id: r.id, kind: r.kind, st: r.st, at: r.at, amount: J.total, due: r.due || '', no: r.no || '', bank: r.bank || '', pos: r.pos || '', acct: r.acct || '', meth: r.meth || '', payee: r.payee || '', ctype: r.ctype || '', xnote: r.xnote || '', xok: r.xok || '', note },
    shares: J.sides.map(x => ({ plan: x.plan, name: x.o.name || '', file: getFileNumber(x.o), amount: x.amount, moved: sumMovesOfFile(J.linked, x.plan) })) };
}
/* first in the batch: an error (so nothing of the batch is written) unless every row is still the one that was read */
function joinedPaymentIsStill(db, J, moves) {
  const c = [], b = [], is = r => { c.push("EXISTS (SELECT 1 FROM pays WHERE id=? AND COALESCE(st,'')=? AND COALESCE(upd,'')=?)"); b.push(r.id, r.st || '', r.upd || ''); };
  J.sides.forEach(x => { if (x.row) is(x.row); else { c.push('NOT EXISTS (SELECT 1 FROM pays WHERE id=?)'); b.push('jt-' + J.jid + '-' + J.n + x.s); } }); moves.forEach(is);
  if (J.rec) { c.push('EXISTS (SELECT 1 FROM joint_pay WHERE jid=? AND total=? AND sa=? AND sh=?)'); b.push(J.jid, J.rec.total, J.rec.sa, J.rec.sh); }
  return db.prepare('SELECT CASE WHEN ' + c.join(' AND ') + ' THEN 1 ELSE json(?) END ok').bind(...b, 'joint payment changed');
}
async function correctJointPayment(db, req, row, role) {
  const J = await loadJointPaymentOfShare(db, row.id); if (J.error) return { ok: false, error: J.error };
  if (String(req.joint.v || '') !== J.v) return { ok: false, error: JOINT_PAYMENT_CHANGED };
  const why = trimToLength(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل اصلاح را بنویسید.' };
  /* the amounts: every file of the payment has its share, and together they are the whole */
  const L = Array.isArray(req.joint.shares) ? req.joint.shares : [], pay0 = req.pay && typeof req.pay === 'object' ? req.pay : {};
  { const e = getAmountError(pay0.amount) || findAmountError(L, 'سهم پرونده'); if (e) return { ok: false, error: e }; }
  const total = parseReceptionAmount(pay0.amount); if (!(total > 0)) return { ok: false, error: 'کل مبلغ را وارد کنید.' };
  for (const x of J.sides) { const q = L.filter(s => s && s.plan === x.plan); x.to = q.length === 1 ? parseReceptionAmount(q[0].amount) : NaN; if (!(x.to >= 0)) return { ok: false, error: 'سهم «' + (x.o.name || 'بیمار') + '» را بنویسید (اگر سهمی ندارد، صفر).' }; }
  const sum = J.sides.reduce((s, x) => s + x.to, 0);
  if (L.length !== J.sides.length || sum !== total) return { ok: false, error: 'جمع سهم‌ها (' + formatPersianNumber(sum) + ' تومان) با کل مبلغ (' + formatPersianNumber(total) + ' تومان) یکی نیست. چیزی تغییر نکرد.' };
  /* the fields, the same on every share; the note names the other file and the whole amount */
  const typed = getTypedPartOfJointNote(pay0.note), ref = J.ref, sideOf = s => J.sides.find(x => x.s === s);
  for (const x of J.sides) {
    const other = sideOf(x.s === 'a' ? 'b' : 'a'), kept = String((x.row || ref).note || '').split(' · ').find(t => /^از پرداخت مشترک با پرونده/.test(t)) || '';
    const label = other ? describeJointShare(other.o, pay0.kind, total) : kept, c = await cleanCorrectedPayment(db, Object.assign({}, pay0, { part: x.row ? x.row.part : 's', amount: x.to || total, note: [label, typed].filter(Boolean).join(' · '), xnote: pay0.xnote === undefined ? ref.xnote : pay0.xnote })); if (c.error) return { ok: false, error: c.error };
    x.p = c.p; x.f = c.f;
  }
  const p = J.sides[0].p, td = tehranDay(), d0 = tehranDay(ref.at), day = req.day == null || req.day === '' ? d0 : String(req.day);
  if (!isDay(day)) return { ok: false, error: 'تاریخ پرداخت درست نیست.' };
  if (day > td) return { ok: false, error: 'تاریخ پرداخت از امروز جلوتر است.' };
  const st = p.kind === ref.kind ? ref.st : p.kind === 'chq' ? 'wait' : 'ok', now = nowIso(), by = getPaymentRecorderName(req), turned = (p.kind === 'chq') !== (ref.kind === 'chq');
  for (const x of J.sides) { const r = x.live ? x.row : ref, rd = tehranDay(r.at);
    x.st = x.live && p.kind === x.row.kind ? x.row.st : st; x.at = day === rd ? r.at : new Date(Date.parse(r.at) + (Date.parse(day + 'T12:00:00Z') - Date.parse(rd + 'T12:00:00Z'))).toISOString();
    x.old = snapshotPayment(x.row); x.nw = Object.assign({ day, kind: p.kind, part: x.p.part, amount: x.to, due: p.due, no: p.no, bank: p.bank, pos: p.pos, note: x.p.note, st: x.st }, x.f); }
  const eq = (a, b, k) => String(a[k] == null ? '' : a[k]) === String(b[k] == null ? '' : b[k]);
  if (total === J.total && J.sides.every(x => x.to === x.amount && (!x.live || (PAYMENT_HISTORY_FIELDS.concat(['day']).every(k => k === 'note' || eq(x.old, x.nw, k)) && getTypedPartOfJointNote(x.old.note) === typed)))) return { ok: true, same: 1 };
  { const e = await getCorrectionDayError(db, role, J.sides.flatMap(x => (x.live ? [[tehranDay(x.row.at), x.row.kind === 'cash']] : []).concat(x.to ? [[day, p.kind === 'cash']] : []))); if (e) return { ok: false, error: e }; }
  /* the parts moved by a re-split: they turn with the payment, and a share cannot be less than what already left it */
  const follow = turned ? J.linked : [], stT = p.kind === 'chq' ? 'wait' : 'ok', pool = J.poolMoves.concat(ref.kind === 'chq' && turned ? J.linked : []).filter(t => !(p.kind === 'chq' && follow.includes(t)));
  for (const x of J.sides) {
    const others = J.otherMoney.reduce((s, r) => s + (r.plan === x.plan ? Number(r.amount) || 0 : 0), 0), leftPool = others + (p.kind === 'chq' ? 0 : x.to) + sumMovesOfFile(pool, x.plan), leftOwn = p.kind === 'chq' ? x.to + sumMovesOfFile(J.linked, x.plan) : 0;
    const low = Math.min(leftOwn, p.kind !== 'chq' || turned ? leftPool : 0);
    if (low < 0) return { ok: false, error: 'با «تقسیم دوباره» بخشی از سهم «' + (x.o.name || 'بیمار') + '» به پرونده‌ی دیگر رفته است؛ ' + (turned && p.kind === 'chq' && leftPool < 0 ? 'این پرداخت به چک تبدیل نمی‌شود' : 'سهم این پرونده نمی‌تواند کمتر از ' + formatPersianNumber(x.to - low) + ' تومان باشد') + '. چیزی تغییر نکرد.' };
  }
  /* a payment that backs a refund cannot drop below it, in either file */
  for (const x of J.sides) {
    const cut = (x.live && x.row.st === 'ok' ? x.amount : 0) - (x.to && x.st === 'ok' ? x.to : 0) + follow.reduce((s, t) => s + (t.plan === x.plan ? (Number(t.amount) || 0) * ((t.st === 'ok' ? 1 : 0) - (stT === 'ok' ? 1 : 0)) : 0), 0);
    if (cut > 0) { const { rf, short } = await refundCover(db, x.plan, cut); if (short) return { ok: false, error: 'استرداد ثبت‌شده‌ی «' + (x.o.name || 'بیمار') + '» (' + formatPersianNumber(rf) + ' تومان) به این پرداخت تکیه دارد؛ با این اصلاح دریافتی‌های آن پرونده از استرداد کمتر می‌شود. اول استرداد را بررسی کنید. چیزی تغییر نکرد.' }; }
  }
  const ticked = !!ref.xok && isSameTransfer(Object.assign({}, ref, { amount: J.total }), total, J.sides[0].f.acct); /* one transfer in the bank: only another split keeps its tick */
  const ops = [], cash = {}, grp = p.kind === 'chq' ? J.grp : '', addCash = (d, a) => { cash[d] = (cash[d] || 0) + a; };
  for (const x of J.sides) {
    const r = x.row, detail = describePaymentChanges(Object.assign({}, snapshotPayment(x.live ? r : ref), { amount: x.amount, note: '' }), Object.assign({}, x.nw, { note: '' })).concat(total !== J.total ? ['کل پرداخت ' + formatPersianNumber(J.total) + ' ← ' + formatPersianNumber(total)] : [], x.live && getTypedPartOfJointNote(r.note) !== typed ? ['توضیح'] : [], x.live && r.xok && !ticked ? [TRANSFER_CHECK_CLEARED] : []);
    if (x.live && r.kind === 'cash') addCash(tehranDay(r.at), -x.amount); if (x.to && p.kind === 'cash') addCash(day, x.to);
    if (!x.live && !x.to) continue;
    ops.push(prepareFinanceEventInsert(db, x.plan, 'payEdit', 'اصلاح پرداخت مشترک' + paymentPartTitle(x.nw.part), detail.join(' · ') + ' — دلیل: ' + why, by, role));
    if (!x.to) { ops.push(db.prepare("UPDATE pays SET st='del', upd=?, ed=COALESCE(ed,0)+1 WHERE id=?").bind(now, r.id), preparePaymentHistoryInsert(db, r, 'del', 'سهم این پرونده صفر شد: ' + why, by, role, x.old, null)); continue; }
    /* a cashed / bounced cheque keeps its day; a corrected amount or payee writes that voucher again (as in correctPayment) */
    const done = ref.kind === 'chq' && p.kind === 'chq' && ['ok', 'bounce'].includes(x.st), cday = done ? getChequeStatusDay(x.live ? r : ref) : '';
    if (r) { const cver = (Number(r.cver) || 0) + (done && (!x.live || x.old.amount !== x.to || String(x.old.payee) !== x.f.payee) ? 1 : 0);
      ops.push(db.prepare('UPDATE pays SET kind=?, amount=?, due=?, no=?, bank=?, at=?, note=?, pos=?, meth=?, acct=?, payee=?, ctype=?, xnote=?, xok=?, xokby=?, st=?, upd=?, cday=?, cver=?, grp=?, ed=COALESCE(ed,0)+1 WHERE id=?')
        .bind(p.kind, x.to, p.due, p.no, p.bank, x.at, x.p.note, p.pos, x.f.meth, x.f.acct, x.f.payee, x.f.ctype, x.f.xnote, ticked ? ref.xok : '', ticked ? ref.xokby || '' : '', x.st, now, cday, cver, grp, r.id), preparePaymentHistoryInsert(db, r, 'edit', why, by, role, x.old, x.nw)); }
    else { const id = 'jt-' + J.jid + '-' + J.n + x.s;
      ops.push(db.prepare('INSERT INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth,acct,payee,ctype,xnote,xok,xokby,cday,cver,grp,ed) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,1)')
        .bind(id, x.plan, x.o.name || '', p.kind, 's', x.to, p.due, p.no, p.bank, x.st, x.at, ref.by || '', x.p.note, now, p.pos, x.f.meth, x.f.acct, x.f.payee, x.f.ctype, x.f.xnote, ticked ? ref.xok : '', ticked ? ref.xokby || '' : '', cday, grp), preparePaymentHistoryInsert(db, { id, plan: x.plan }, 'edit', why, by, role, null, x.nw)); }
  }
  for (const t of follow) ops.push(db.prepare('UPDATE pays SET st=?, fol=?, upd=? WHERE id=?').bind(stT, J.grp, now, t.id), preparePaymentHistoryInsert(db, t, 'edit', 'همراه اصلاح پرداخت مشترک: ' + why, by, role, snapshotPayment(t), Object.assign(snapshotPayment(t), { st: stT })));
  /* the record of the split: this row and the sums; a resend of the payment form and the re-split question read it */
  let split = null;
  if (J.rec) { const SH = parseJsonOr(J.rec.sh, []) || [], was = (SH[J.n - 1] || [0, 0]).map(Number), is = ['a', 'b'].map((s, k) => sideOf(s) ? sideOf(s).to : was[k]);
    if (is[0] !== was[0] || is[1] !== was[1]) { SH[J.n - 1] = is; split = { sa: (Number(J.rec.sa) || 0) + is[0] - was[0], total: (Number(J.rec.total) || 0) + is[0] + is[1] - was[0] - was[1] };
      ops.push(db.prepare('UPDATE joint_pay SET sh=?, sa=?, total=? WHERE jid=?').bind(JSON.stringify(SH), split.sa, split.total, J.jid)); } }
  try { await db.batch([joinedPaymentIsStill(db, J, follow), ...closedCashOps(db, cash), ...ops, bumpQueueVersion(db)]); }
  catch (e) { if (/malformed JSON/i.test(String(e && e.message))) return { ok: false, error: JOINT_PAYMENT_CHANGED }; throw e; }
  FIN_SYNC_AT = 0;
  for (const d of Object.keys(cash)) { try { await cashCarry(db, d); } catch (e) { } }
  /* the typed split is the answer for today's cost of the first file; only a later change of that cost is asked again (listJointPayments) */
  if (split) { const o = await getRow(db, J.rec.a); if (o) { const s = await getSurgeryPartOwed(db, o); await db.prepare('UPDATE joint_pay SET oa=?, need0=?, nack=? WHERE jid=? AND sa=? AND total=?').bind(split.total > split.sa ? split.sa : split.sa + s.owed, s.need, s.need, J.jid, split.sa, split.total).run(); } }
  for (const x of J.sides) { try { if (String(x.plan).startsWith('arc-')) await syncPaperFileBalance(db, x.plan); } catch (e) { } }
  return { ok: true, plans: J.sides.map(x => x.plan), total, shares: J.sides.map(x => ({ plan: x.plan, amount: x.to })) };
}
