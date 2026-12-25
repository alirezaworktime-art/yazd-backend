/* money movements of the accountant: payment, receipt, transfer, purchase, cheque issue, manual voucher */
async function recordMoneyMovement(db, req) {
  const x = req.m || {}, set = await readAccountingSettings(db), accs = await loadAccountMap(db), day = isDay(x.day) ? x.day : '', amt = parseNonNegativeAmount(x.amount), t = String(x.t || ''), desc = trimToLength(x.desc, 300);
  if (!day) return { ok: false, error: 'تاریخ را درست بنویسید.' };
  let L = [], src = t === 'pay' ? 'mpay' : t;
  const money = String(x.from || x.to || ''), party = trimToLength(x.party, 80), pname = trimToLength(x.pname, 120), acc = String(x.acc || '');
  if (t !== 'voucher' && !amt) return { ok: false, error: 'مبلغ را وارد کنید.' };
  if (t === 'pay') { if (!acc || !money) return { ok: false, error: 'طرف حساب و محل پرداخت را انتخاب کنید.' }; L = [{ acc, dr: amt, party, pname }, { acc: money, cr: amt }]; }
  else if (t === 'rcv') { if (!acc || !money) return { ok: false, error: 'محل دریافت و حساب مقابل را انتخاب کنید.' }; L = [{ acc: money, dr: amt }, { acc, cr: amt, party, pname }]; }
  else if (t === 'xfer') { if (!x.from || !x.to || x.from === x.to) return { ok: false, error: 'دو حساب متفاوت انتخاب کنید.' }; L = [{ acc: String(x.to), dr: amt }, { acc: String(x.from), cr: amt }]; const fee = parseNonNegativeAmount(x.fee); if (fee) L.push({ acc: '6107', dr: fee }, { acc: String(x.from), cr: fee }); }
  else if (t === 'buy') { if (!acc || !pname) return { ok: false, error: 'تأمین‌کننده و حساب خرید را انتخاب کنید.' }; const vat = parseNonNegativeAmount(x.vat);
    L = [{ acc, dr: amt }, { acc: '2101', cr: amt + vat, party: 'v:' + normalizeName(pname), pname }]; if (vat) L.push({ acc: '2107', dr: vat, note: 'ارزش افزوده‌ی خرید' }); }
  else if (t === 'voucher') { L = (Array.isArray(x.lines) ? x.lines : []).slice(0, 60); src = x.open ? 'open' : 'man'; }
  else return { ok: false, error: 'نوع نامعتبر' };
  const r = buildVoucherStatements(db, { day, desc: desc || ({ pay: 'پرداخت', rcv: 'دریافت', xfer: 'انتقال بین حساب‌ها', buy: 'خرید از ' + pname }[t] || 'سند دستی'), src, ref: trimToLength(x.ref, 80), by: req.by, lines: L }, set, accs);
  if (r.error) return { ok: false, error: r.error };
  await db.batch([...(src === 'open' ? [] : await closedCashVoucherOps(db, set, day, src, L, r.id)), ...r.ops]); return { ok: true, id: r.id }; /* on the cash account of a closed cash day: that day follows */
}
/* undoing a voucher of an issued cheque: an open day → the voucher is voided; a day of a closed period → it stays and the reversing voucher is posted today */
async function chqoBackOps(db, id, by, note, set) {
  const d = await db.prepare('SELECT * FROM fin_doc WHERE id=?').bind(String(id || '')).first();
  if (!d || d.st !== 'ok' || !set.lockDay || d.day > set.lockDay) return { ops: [...await closedCashVoidOps(db, set, d), ...buildVoucherVoidStatements(db, id, by, note)] };
  const L = (await db.prepare('SELECT acc, party, pname, dr, cr, note FROM fin_line WHERE doc=?').bind(d.id).all()).results.map(l => Object.assign({}, l, { dr: l.cr, cr: l.dr })), day = tehranDay();
  const r = buildVoucherStatements(db, { id: 'rv-' + d.id, day, desc: note + ' — برگشت سند ' + d.no + ' (دوره‌ی بسته‌شده): ' + d.desc, src: 'chqr', ref: d.ref, by, lines: L }, set);
  return r.error ? r : Object.assign(r, { ops: [...await closedCashVoucherOps(db, set, day, 'chqr', L, 'rv-' + d.id, 'NOT EXISTS (SELECT 1 FROM fin_doc WHERE id=?)', 'rv-' + d.id), ...r.ops] });
}
async function runIssuedChequeOp(db, req) {
  const x = req.c || {}, set = await readAccountingSettings(db), accs = await loadAccountMap(db), op = String(req.op || '');
  if (op === 'new') { const amt = parseNonNegativeAmount(x.amount); if (!amt || !isDay(x.due) || !isDay(x.day) || !x.bank || !x.acc) return { ok: false, error: 'بانک، شماره، مبلغ، تاریخ صدور، سررسید و طرف حساب را کامل کنید.' };
    { const no = toEnglishDigits(trimToLength(x.no, 30)).trim(), same = no ? (await db.prepare("SELECT no, amount FROM fin_chqo WHERE bank=? AND st IN ('wait','paid')").bind(trimToLength(x.bank, 40)).all()).results.find(c => toEnglishDigits(c.no).trim() === no) : null;
      if (same) return { ok: false, error: 'چک شماره‌ی ' + no + ' از همین بانک قبلاً به مبلغ ' + formatPersianNumber(Number(same.amount) || 0) + ' تومان صادر شده است؛ دوباره ثبت نشد.' }; }
    const id = uuid(), pname = trimToLength(x.pname, 120), party = trimToLength(x.party, 80);
    const L = [{ acc: String(x.acc), dr: amt, party, pname }, { acc: '2102', cr: amt, party: 'c:' + id, pname }];
    const r = buildVoucherStatements(db, { day: x.day, desc: 'صدور چک ' + trimToLength(x.no, 30) + ' در وجه ' + pname + ' سررسید ' + formatJalaliDateOrText(x.due), src: 'chqo', ref: id, by: req.by, lines: L }, set, accs);
    if (r.error) return { ok: false, error: r.error };
    await db.batch([...await closedCashVoucherOps(db, set, x.day, 'chqo', L, r.id), ...r.ops, db.prepare('INSERT INTO fin_chqo (id,no,bank,payee,party,acc,amount,day,due,st,note,by,at,doc,pdoc) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, trimToLength(x.no, 30), trimToLength(x.bank, 40), pname, party, String(x.acc), amt, x.day, x.due, 'wait', trimToLength(x.note, 200), trimToLength(req.by, 60), nowIso(), r.id, '')]);
    return { ok: true, id }; }
  const c = await db.prepare('SELECT * FROM fin_chqo WHERE id=?').bind(String(req.id || '')).first(); if (!c) return { ok: false, error: 'چک پیدا نشد.' };
  const bk = await db.prepare('SELECT * FROM fin_bank WHERE id=?').bind(c.bank).first();
  if (op === 'paid') { if (c.st !== 'wait') return { ok: false, error: 'وضعیت این چک «در انتظار» نیست.' }; const day = isDay(req.day) ? req.day : c.due;
    const L = [{ acc: '2102', dr: c.amount, party: 'c:' + c.id, pname: c.payee }, { acc: bk ? bk.acc : '1103', cr: c.amount }];
    const r = buildVoucherStatements(db, { day, desc: 'پاس شدن چک ' + c.no + ' — ' + c.payee, src: 'chqp', ref: c.id, by: req.by, lines: L }, set, accs);
    if (r.error) return { ok: false, error: r.error }; await db.batch([...await closedCashVoucherOps(db, set, day, 'chqp', L, r.id, "EXISTS (SELECT 1 FROM fin_chqo WHERE id=? AND st='wait')", c.id), ...r.ops, db.prepare(`UPDATE fin_chqo SET st='paid', pdoc=? WHERE id=?`).bind(r.id, c.id)]); return { ok: true }; }
  if (op === 'undo') { if (c.st !== 'paid') return { ok: false, error: 'این چک پاس نشده است.' }; const r = await chqoBackOps(db, c.pdoc, req.by, 'برگشت پاس چک', set); if (r.error) return { ok: false, error: r.error }; await db.batch([...r.ops, db.prepare(`UPDATE fin_chqo SET st='wait', pdoc='' WHERE id=?`).bind(c.id)]); return { ok: true }; }
  if (op === 'void' || op === 'bounce') { if (c.st === 'paid') return { ok: false, error: 'اول پاس شدن را برگردانید.' }; if (c.st !== 'wait') return { ok: false, error: 'وضعیت نامعتبر' };
    const r = await chqoBackOps(db, c.doc, req.by, op === 'void' ? 'ابطال چک' : 'برگشت چک', set); if (r.error) return { ok: false, error: r.error };
    await db.batch([...r.ops, db.prepare('UPDATE fin_chqo SET st=? WHERE id=?').bind(op === 'void' ? 'void' : 'bounce', c.id)]); return { ok: true }; }
  return { ok: false, error: 'عملیات نامعتبر' };
}
async function voidVoucher(db, req) {
  const d = await db.prepare('SELECT * FROM fin_doc WHERE id=?').bind(String(req.did || '')).first(); if (!d || d.st !== 'ok') return { ok: false, error: 'سند پیدا نشد.' };
  if (!['man', 'open', 'pay', 'mpay', 'rcv', 'xfer', 'buy', 'payroll', 'salary'].includes(d.src) || (d.src === 'pay' && d.ref && await db.prepare('SELECT id FROM pays WHERE id=?').bind(d.ref).first())) return { ok: false, error: 'این سند خودکار است؛ از همان بخش (صورتحساب، دریافت، چک، هزینه) اصلاح کنید.' };
  const set = await readAccountingSettings(db); if (set.lockDay && d.day <= set.lockDay) return { ok: false, error: 'دوره‌ی این سند بسته شده است.' };
  if (!trimToLength(req.note, 200)) return { ok: false, error: 'علت ابطال را بنویسید.' };
  const ops = [...await closedCashVoidOps(db, set, d), ...buildVoucherVoidStatements(db, d.id, req.by, req.note)]; /* off the cash account of a closed cash day: that day follows */ if (d.src === 'payroll') ops.push(db.prepare(`UPDATE fin_payroll SET st='draft', doc='' WHERE doc=?`).bind(d.id));
  await db.batch(ops); return { ok: true };
}
async function markLineReconciled(db, req) { await db.prepare('UPDATE fin_line SET rec=? WHERE id=?').bind(req.on ? 1 : 0, String(req.lid || '')).run(); return { ok: true }; }
