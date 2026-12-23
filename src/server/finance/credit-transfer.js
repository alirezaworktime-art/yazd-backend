/* (3) credit transfer between two files: two linked rows, today. m.parts (re-split of a joint payment): one pair of rows per part; a part taken from a
   cheque share keeps that cheque's status (wait / ok / bounce) and follows it from then on (fol = the cheque's grp or id, see moveLinkedTransfersWithCheque) */
async function moveMoney(db, m) {
  const now = nowIso(), g = m.id, ff = rcmFile(m.from), ft = rcmFile(m.to), a = Math.round(m.amt);
  const parts = Array.isArray(m.parts) && m.parts.length ? m.parts : [{ amt: a, st: 'ok', fol: '' }];
  const nFrom = tcut(m.label + ' به پرونده‌ی ' + (ft ? ft + ' ' : '') + (m.to.name || '') + (m.why ? ' — ' + m.why : ''), 300);
  const nTo = tcut(m.label + ' از پرونده‌ی ' + (ff ? ff + ' ' : '') + (m.from.name || '') + (m.why ? ' — ' + m.why : ''), 300);
  const ins = (id, o, amt, part, note, x) => db.prepare("INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,grp,fol) VALUES (?,?,?,'tr',?,?,'','','',?,?,?,?,?,'',?,?)").bind(id, o.id, o.name || '', part, amt, x.st, now, tcut(m.by, 60), note, now, g, x.fol || '');
  const rows = []; parts.forEach((x, k) => { const id = k ? g + '-' + (k + 1) : g, q = Math.round(x.amt), w = x.fol ? ' (از چک؛ همراه وضعیت همان چک)' : ''; rows.push(ins(id + '-a', m.from, -q, '', tcut(nFrom + w, 300), x), ins(id + '-b', m.to, q, 's', tcut(nTo + w, 300), x)); });
  const r = await db.batch([...rows,
    rcmEv(db, m.from.id, m.by, m.role, m.label + ': ' + ux2N(a) + ' تومان به ' + (m.to.name || 'پرونده‌ی دیگر'), (ft ? 'پرونده‌ی ' + ft : '') + (m.why ? ' — ' + m.why : '')),
    rcmEv(db, m.to.id, m.by, m.role, m.label + ': ' + ux2N(a) + ' تومان از ' + (m.from.name || 'پرونده‌ی دیگر'), (ff ? 'پرونده‌ی ' + ff : '') + (m.why ? ' — ' + m.why : '') + (parts.some(x => x.fol && x.st !== 'ok') ? ' — بخشی از چک در جریان؛ با وصول چک دریافت می‌شود' : '')), bump(db)]);
  FIN_SYNC_AT = 0;
  return { ok: true, id: g, dup: !(r[0] && r[0].meta && r[0].meta.changes) };
}
async function creditMove(db, req, role) {
  if (!PAYFIX_ROLES[role]) return { ok: false, error: 'انتقال بستانکاری با پذیرش، حسابدار یا مدیر است.' };
  await fx7Init(db); await payFixInit(db);
  if (req.op === 'find') return rcmFindFiles(db, req);
  if (req.op === 'undo') return creditMoveUndo(db, req, role);
  const from = await getRow(db, tcut(req.from, 60)), to = await getRow(db, tcut(req.to, 60));
  if (!from || !to) return { ok: false, error: 'یکی از دو پرونده پیدا نشد.' };
  if (from.id === to.id) return { ok: false, error: 'پرونده‌ی مقصد باید پرونده‌ی دیگری باشد.' };
  if (!['confirmed', 'modified'].includes(to.status || '') || to.queue === 'lost') return { ok: false, error: '«' + (to.name || 'بیمار') + '» طرح درمان تأییدشده ندارد؛ بستانکاری فقط به پرونده‌ی تأییدشده منتقل می‌شود.' };
  const mid = String(req.mid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24); if (mid.length < 8) return { ok: false, error: 'شناسه‌ی فرم نامعتبر است؛ فرم را دوباره باز کنید.' };
  const id = 'cm-' + mid;
  { const ex = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(id + '-a').first(); if (ex) return ex.plan === from.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی فرم تکراری است؛ فرم را دوباره باز کنید.' }; }
  { const e = fx7AmtErr(req.amount, 'انتقال'); if (e) return { ok: false, error: e }; }
  const amt = rcmAmt(req.amount); if (!(amt > 0)) return { ok: false, error: 'مبلغ انتقال را وارد کنید.' };
  const b = await fx4Bal(db, from);
  if (amt > b.credit) return { ok: false, error: b.credit > 0 ? 'بستانکاری قابل انتقال این پرونده ' + ux2N(b.credit) + ' تومان است.' : 'این پرونده بستانکار نیست' + (b.rfOpen ? ' (استرداد باز ' + ux2N(b.rfOpen) + ' تومان ثبت شده)' : '') + '.' };
  const set = await finSet(db); if (set.lockDay && tehranDay() <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
  return moveMoney(db, { id, from, to, amt, by: payWho(req), role, label: 'انتقال بستانکاری', why: tcut(req.note, 200) });
}
async function creditMoveUndo(db, req, role) {
  const g = tcut(req.grp, 60); if (!/^cm-/.test(g)) return { ok: false, error: 'این انتقال پیدا نشد.' };
  const R = (await db.prepare("SELECT * FROM pays WHERE grp=? AND kind='tr'").bind(g).all()).results || [], a = R.find(x => Number(x.amount) < 0), b = R.find(x => Number(x.amount) > 0);
  if (!a || !b) return { ok: false, error: 'این انتقال پیدا نشد.' };
  if (a.st === 'del' && b.st === 'del') return { ok: true, same: 1 };
  const why = tcut(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل برگرداندن را بنویسید.' };
  const set = await finSet(db); if (set.lockDay && tehranDay(b.at) <= set.lockDay && role !== 'manager') return { ok: false, error: 'این انتقال در دوره‌ی بسته‌شده‌ی حسابداری است؛ برگرداندن آن فقط با مدیر است.' };
  const x = Number(b.amount) || 0;
  if ((await refundCover(db, b.plan, x)).short) return { ok: false, error: 'استرداد ثبت‌شده‌ی پرونده‌ی «' + (b.name || '') + '» به این انتقال تکیه دارد؛ اول استرداد آن پرونده را بررسی کنید. چیزی تغییر نکرد.' };
  const now = nowIso(), by = payWho(req);
  const u = await db.prepare(`UPDATE pays SET st='del', upd=? WHERE grp=? AND kind='tr' AND st<>'del'`).bind(now, g).run();
  if (!u.meta.changes) return { ok: true, same: 1 };
  await db.batch([payHistOp(db, a, 'del', why, by, role, paySnap(a), null), payHistOp(db, b, 'del', why, by, role, paySnap(b), null),
    rcmEv(db, a.plan, by, role, 'انتقال بستانکاری برگردانده شد: ' + ux2N(x) + ' تومان', 'دلیل: ' + why), rcmEv(db, b.plan, by, role, 'انتقال بستانکاری برگردانده شد: ' + ux2N(x) + ' تومان', 'دلیل: ' + why), bump(db)]);
  FIN_SYNC_AT = 0;
  return { ok: true, undone: x };
}
