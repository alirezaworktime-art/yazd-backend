/* a lab order that comes back (redo, reopen, renew): recording the return and listing the returns */
/* a return (redo, reopen, renew) with the designer and the person of the step */
async function prepareLabReturnInsert(db, l, kind, steps, step, reason, by) {
  const isD = s => /طراح|design|cad/i.test(String(s && s.dname || ''));
  const who = s => s && (s.done_name || s.acc_name || s.asg_name) || '';
  const dw = s => s && s.st !== 'skip' ? who(s) : '';
  let des = step && isD(step) && dw(step) ? dw(step) : ''; if (!des) for (const s of steps || []) if (isD(s) && dw(s)) des = dw(s);
  const d = parseJsonOr(l.data, {}) || {}; if (!des && d.designer) des = d.designer.name || '';
  return db.prepare('INSERT INTO lab_ret (id,lab,plan,at,day,kind,dept,dname,suser,designer,reason,by,wt,no,name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(uuid(), l.id, l.plan, nowIso(), tehranDay(), kind, step ? step.dept : null, step ? step.dname : '', step ? who(step) : '', des, trimToLength(reason, 1000), trimToLength(by, 60), trimToLength(d.wt, 120), l.no || null, l.name || '');
}
async function listLabReturns(db, req) {
  if (req && !req._m40in && await getPlainLabEmployee(db, req)) return LAB_SECTION_DENIED; /* not for a plain lab employee; _m40in: called from inside an allowed step */
  const from = isDay(req.from) ? req.from : addDays(-90), to = isDay(req.to) ? req.to : tehranDay();
  const { results } = await db.prepare('SELECT * FROM lab_ret WHERE day>=? AND day<=? ORDER BY at DESC LIMIT 1000').bind(from, to).all();
  return { ok: true, from, to, items: results };
}

/* «مرجوع سفارش» of a sent / delivered order (ret), its undo (retUndo) and the list of remakes (renewals) */
async function runLabReturnOp(db, req, role) {
  const op = String((req && req.op) || '');
  if (role !== 'lab' && role !== 'manager') return { ok: false, error: 'این بخش برای لابراتوار است.' };
  await initLabOfficeTables(db); try { await initLabLedgerTables(db); } catch (e) { }
  const me = await getLabActor(db, req), sup = role === 'manager' || (role === 'lab' && me.sup), now = nowIso();
  if (op === 'renewals') {
    const W = ["r.kind='refresh'"], B = [];
    if (isDay(req.from)) { W.push('r.day>=?'); B.push(req.from); } if (isDay(req.to)) { W.push('r.day<=?'); B.push(req.to); }
    const by = trimToLength(req.by, 60); if (by) { W.push('r.by=?'); B.push(by); }
    const items = (await db.prepare(`SELECT r.id, r.lab, r.at, r.day, r.by, r.reason, r.dname, r.no, r.name, json_extract(l.data,'$.acctName') AS acct, json_extract(l.data,'$.doc') AS doc FROM lab_ret r LEFT JOIN labs l ON l.id=r.lab WHERE ${W.join(' AND ')} ORDER BY r.at DESC LIMIT 1000`).bind(...B).all()).results;
    const staff = (await db.prepare("SELECT DISTINCT by FROM lab_ret WHERE kind='refresh' AND COALESCE(by,'')<>'' ORDER BY by").all()).results.map(x => x.by);
    return { ok: true, items, staff };
  }
  if (!sup && !me.recep) return { ok: false, error: 'مرجوع سفارش با حساب سرپرست یا پذیرش لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const d = parseJsonOr(l.data, {}) || {}, log = parseJsonOr(l.log, []) || []; if (d.del) return { ok: false, error: 'این سفارش حذف شده است؛ اول آن را برگردانید.' };
  if (op === 'ret') {
    if (!['ready', 'done'].includes(l.st)) return { ok: false, error: 'فقط سفارشی که به کلینیک ارسال یا تحویل شده مرجوع می‌شود.' };
    if (d.mrj) return { ok: false, error: 'این سفارش قبلاً مرجوع ثبت شده است.' };
    const free = req.free === true || req.free === 1 || req.free === '1', cost = free ? 0 : parseRoundedNumber(req.cost), payer = req.payer === 'lab' ? 'lab' : 'acct', note = trimToLength(req.note, 300);
    if (!free && !(cost > 0)) return { ok: false, error: 'هزینه‌ی بازگشت را بنویسید یا «بازگشت رایگان» را انتخاب کنید.' };
    if (!free && payer === 'acct' && !d.acct) return { ok: false, error: 'طرف حساب این سفارش مشخص نیست؛ پرداخت‌کننده را «لابراتوار» بگذارید یا اول طرف حساب سفارش را تعیین کنید.' };
    const ops = []; let inv = '';
    if (!free && payer === 'acct') { inv = uuid(); const t = 'هزینه‌ی مرجوعی سفارش ' + (l.no || ''), S = await getLabSettings(db), vat = Math.round(cost * (Number(S.vat) || 0) / 100); /* value-added tax as on every other row billed to an account */
      ops.push(db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,kind,mat,dpct,apart) VALUES (?,${getNextNumberSql('lab_inv')},?,?,?,?,?,?,0,?,?,'open',?,?,?,'manual',0,0,0)`).bind(inv, l.id, String(d.acct), now, tehranDay(), JSON.stringify([{ t, q: 1, u: 'item', p: cost, b: 0, amt: cost }]), cost, vat, cost + vat, t, trimToLength(me.name, 60), now)); }
    d.mrj = { at: now, by: trimToLength(me.name, 60), free: free ? 1 : 0, cost, payer: free ? '' : payer, note, inv };
    log.push({ st: '', at: now, by: trimToLength(me.name, 60), note: 'مرجوع سفارش: ' + (free ? 'بازگشت رایگان' : 'هزینه ' + cost + ' — پرداخت‌کننده: ' + (payer === 'lab' ? 'لابراتوار' : (d.acctName || 'طرف حساب'))) + (note ? ' — ' + note : ''), lab: 1 });
    ops.push(db.prepare('UPDATE labs SET data=?, log=?, upd=? WHERE id=?').bind(JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db));
    await db.batch(ops);
    const billed = inv ? await db.prepare('SELECT total FROM lab_inv WHERE id=?').bind(inv).first() : null;
    await recordLabEvent(db, req, l.id, 'ret', { detail: (free ? 'بازگشت رایگان' : 'هزینه ' + formatPersianNumber(cost) + (billed && billed.total !== cost ? ' (با ارزش افزوده ' + formatPersianNumber(billed.total) + ')' : '') + ' — پرداخت‌کننده: ' + (payer === 'lab' ? 'لابراتوار' : (d.acctName || 'طرف حساب'))) + (note ? ' — ' + note : '') });
    return { ok: true, mrj: d.mrj };
  }
  /* retUndo */
  if (!sup) return { ok: false, error: 'لغو مرجوعی با حساب سرپرست لابراتوار است.' };
  if (!d.mrj) return { ok: false, error: 'این سفارش مرجوع ثبت نشده است.' };
  const ops = []; let undone = '';
  if (d.mrj.inv) { const i = await db.prepare('SELECT id, fac, st, total FROM lab_inv WHERE id=?').bind(String(d.mrj.inv)).first(); if (i && i.st !== 'void') { if (i.fac) return { ok: false, error: 'هزینه‌ی این مرجوعی در فاکتور صادرشده آمده است؛ اول آن فاکتور را باطل کنید.' }; ops.push(db.prepare("UPDATE lab_inv SET st='void', upd=? WHERE id=?").bind(now, i.id)); undone = 'ردیف هزینه‌ی مرجوعی باطل شد: ' + formatPersianNumber(i.total); } }
  const wasFree = !!d.mrj.free; delete d.mrj; log.push({ st: '', at: now, by: trimToLength(me.name, 60), note: 'لغو مرجوعی سفارش', lab: 1 });
  ops.push(db.prepare('UPDATE labs SET data=?, log=?, upd=? WHERE id=?').bind(JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db));
  await db.batch(ops); await recordLabEvent(db, req, l.id, 'retUndo', { detail: undone || (wasFree ? 'بازگشت رایگان بود' : 'هزینه به حساب طرف حساب نرفته بود') });
  return { ok: true };
}
