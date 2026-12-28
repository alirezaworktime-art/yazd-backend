/* cancelling a lab order from the order sheet, without or with an invoice, and taking the cancel back */
/* owner, 2026-12-27: «کنسل بدون صدور فاکتور» leaves no amount in the ledger; «کنسل با صدور فاکتور» keeps the rows of the order, or makes them from the
   price list, and the supervisor may change each amount. Only a work not sent yet; a sent one has «مرجوع سفارش». What the ledger was before
   is kept in kv (never in the order itself, which the clinic and the lab employees also read), so that the cancel can be taken back. */
const getLabCancelKey = lid => 'labcancel:' + lid;
const CANCELLABLE_LAB_STATUSES = ['new', 'recv', 'making', 'redo'];
const sumOfLabLines = L => L.reduce((s, x) => s + (Number(x.amt) || 0), 0);
/* the ledger rows as they are, and for the teeth no row covers what the price list says. The rows stay as they are even when the order was made whole
   or in parts after they were written, so no tooth is counted twice and no agreed amount is lost. key = the row, or the part of a row not written yet */
async function listLabCancelRows(db, l, d) {
  const S = await getLabSettings(db), A = await listLabAccounts(db), acct = await findLabOrderAccount(db, l, d, S, A), isP = Array.isArray(d.parts) && d.parts.length > 0, parts = isP ? d.parts : [{ p: '', teeth: d.teeth || [], wtid: d.wtid, wt: d.wt, label: '' }];
  const have = (await db.prepare(`SELECT * FROM lab_inv WHERE lab=? AND st<>'void' ORDER BY no`).bind(l.id).all()).results, own = have.filter(r => !r.kind), allP = (d.partsOld || []).concat(d.parts || []), out = [], covered = new Set();
  const partOf = r => allP.filter(x => x.p === r.part).pop() || {}, title = p => [p.wt || d.wt, p.label].filter(Boolean).join(' — ') || 'این کار';
  for (const r of have) { const fixed = r.fac || r.kind ? 1 : 0; out.push({ key: r.id, id: r.id, part: r.part || '', title: r.kind ? (r.note || 'ردیف دستی') : title(r.part ? partOf(r) : {}), sum: Number(r.sum) || 0, disc: Number(r.disc) || 0, dpct: Number(r.dpct) || 0, vat: Number(r.vat) || 0, total: Number(r.total) || 0, fixed, fac: r.fac ? 1 : 0 }); }
  own.filter(r => isP ? !r.part : !!r.part).forEach(r => (r.part ? partOf(r).teeth || [] : d.teeth || []).forEach(k => covered.add(k)));
  for (const p of parts) { if (own.some(r => (r.part || '') === (p.p || ''))) continue;
    const teeth = (p.teeth || []).filter(k => !covered.has(k)); if (covered.size && !teeth.length) continue;
    const pr = acct ? await priceLabOrder(db, l, Object.assign({}, d, { teeth, wtid: p.wtid || d.wtid }), acct, A) : { lines: [] }, sum = sumOfLabLines(pr.lines), vat = Math.round(sum * (Number(S.vat) || 0) / 100); if (p.label) pr.lines.forEach(x => { x.t += ' — ' + p.label; });
    out.push({ key: 'new:' + (p.p || ''), id: '', part: p.p || '', title: title(p), sum, disc: 0, vat, total: sum + vat, fixed: 0, fac: 0, lines: pr.lines }); }
  return { acct, acctName: (A.find(a => a.id === acct) || {}).name || '', rows: out, vatPct: Number(S.vat) || 0 };
}
async function runLabOrderCancelOp(db, req, role) {
  const op = String(req.op || ''), me = await getLabActor(db, req);
  if (!(role === 'manager' || (role === 'lab' && me.sup))) return { ok: false, error: 'کنسل کردن سفارش با حساب سرپرست لابراتوار است.' };
  await initLabSupervisionTables(db); await initLabOfficeTables(db); await initLabLedgerTables(db);
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const d = parseJsonOr(l.data, {}) || {}, now = nowIso(), by = trimToLength(me.name, 60);
  if (d.del) return { ok: false, error: 'این سفارش حذف شده است.' };
  if (op === 'uncancel') return takeBackLabCancel(db, req, l, d, by);
  if (l.st === 'cancel') return op === 'cancelOrder' ? { ok: true, same: 1 } : { ok: false, error: 'این سفارش قبلاً کنسل شده است.' };
  if (!CANCELLABLE_LAB_STATUSES.includes(l.st)) return { ok: false, error: 'این کار به کلینیک ارسال شده است؛ به‌جای کنسل «مرجوع سفارش» را بزنید.' };
  const info = await listLabCancelRows(db, l, d);
  if (op === 'cancelInfo') return Object.assign({ ok: true }, info);
  const reason = trimToLength(String(req.reason || '').trim(), 300), withInv = req.inv === 1 || req.inv === '1' || req.inv === true, ops = [], back = { made: [], voided: [], was: [] };
  if (reason.length < 2) return { ok: false, error: 'دلیل کنسل را بنویسید.' };
  let total = 0;
  if (withInv) {
    if (!info.acct) return { ok: false, error: 'اول «طرف حساب» این سفارش را در «ویرایش سفارش» تعیین کنید.' };
    const typed = req.amounts && typeof req.amounts === 'object' ? req.amounts : {}, seen = req.seen && typeof req.seen === 'object' ? req.seen : {}, was = {}, mark = 'مبلغ هنگام کنسل نوشته شد';
    /* seen = the totals the window was opened with: an amount changed or invoiced meanwhile by somebody else is not written over */
    if (Object.keys(typed).some(k => !info.rows.some(r => r.key === k)) || info.rows.some(r => (r.fixed && typed[r.key] !== undefined) || (seen[r.key] !== undefined && Number(seen[r.key]) !== r.total))) return { ok: false, error: 'ردیف‌های حساب این سفارش همین الان تغییر کرد؛ پنجره را ببندید و دوباره باز کنید.' };
    if (Object.values(typed).some(v => !/^[\d۰-۹٠-٩]*$/.test(String(v === null || v === undefined ? '' : v).replace(/[,٬\s]/g, '')))) return { ok: false, error: 'مبلغ را فقط با رقم بنویسید (بدون نقطه و منفی).' };
    (await db.prepare(`SELECT * FROM lab_inv WHERE lab=? AND st<>'void'`).bind(l.id).all()).results.forEach(i => { was[i.id] = i; });
    for (const r of info.rows) {
      const raw = typed[r.key], sum = r.fixed || raw === undefined || raw === null || raw === '' ? r.sum : parseRoundedNumber(raw), i = was[r.id];
      if (i && !r.fixed) back.was.push({ id: i.id, st: i.st, lines: i.lines, sum: i.sum, disc: i.disc, vat: i.vat, total: i.total, note: i.note, mat: i.mat, matinfo: i.matinfo, dpct: i.dpct });
      if (r.fixed || (i && sum === r.sum)) { total += r.total; continue; }
      if (!i && !sum) continue;
      const dpct = i ? Number(i.dpct) || 0 : 0, disc = !i ? 0 : dpct ? Math.round(sum * dpct / 100) : Math.min(sum, Number(i.disc) || 0), vat = Math.round((sum - disc) * info.vatPct / 100);
      const has = i ? parseJsonOr(i.lines, []) || [] : r.lines, lines = JSON.stringify(has.length ? has : [{ t: r.title, q: 1, u: 'item', p: sum, b: 0, amt: sum }]), note = trimToLength([i && i.note, sum === r.sum ? '' : mark].filter(Boolean).join(' — '), 300);
      total += sum - disc + vat;
      if (i) ops.push(db.prepare('UPDATE lab_inv SET lines=?, sum=?, disc=?, vat=?, total=?, note=?, upd=? WHERE id=?').bind(lines, sum, disc, vat, sum - disc + vat, note, now, i.id));
      else { const id = uuid(); back.made.push(id); ops.push(db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,part,mat,dpct) VALUES (?,${getNextNumberSql('lab_inv')},?,?,?,?,?,?,0,?,?,'open',?,?,?,?,0,0)`).bind(id, l.id, info.acct, now, tehranDay(), lines, sum, vat, sum + vat, note, by || 'لابراتوار', now, r.part || null)); }
    }
    if (!(total > 0)) return { ok: false, error: info.rows.some(r => r.disc) ? 'با تخفیف ثبت‌شده چیزی از این مبلغ نمی‌ماند؛ مبلغ را بیشتر بنویسید، یا «کنسل بدون صدور فاکتور» را بزنید.' : 'مبلغ را بنویسید، یا «کنسل بدون صدور فاکتور» را بزنید.' };
  } else {
    if (info.rows.some(r => r.fac)) return { ok: false, error: 'این سفارش در فاکتور صادرشده است؛ اول ردیف آن را از فاکتور برگردانید، یا «کنسل با صدور فاکتور» را بزنید.' };
    back.voided = info.rows.map(r => r.id).filter(Boolean);
    back.voided.forEach(id => ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, id)));
  }
  const open = (await listLabSteps(db, l.id)).filter(s => !isLabStepFinished(s)).map(s => s.id), title = withInv ? 'کنسل سفارش با صدور فاکتور' : 'کنسل سفارش بدون صدور فاکتور';
  back.outs = open.filter(sid => d.outs && d.outs[sid] && d.outs[sid].st === 'out');
  d.cancel = { at: now, by, reason, prev: l.st, withInv: withInv ? 1 : 0 };
  const log = parseJsonOr(l.log, []) || []; log.push({ st: 'cancel', at: now, by, note: title + ': ' + reason + closeOutsourcingOfSteps(d, open, by), lab: 1 });
  ops.push(kvSet(db, getLabCancelKey(l.id), JSON.stringify(back)), db.prepare(`UPDATE labs SET st='cancel', data=?, log=?, upd=? WHERE id=?`).bind(JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db));
  await db.batch(ops);
  /* a renewed work was already reported as ready: that task of the clinic is over, unless another work of the patient is ready */
  if (l.plan && !d.byLab && d.for !== 'tmp' && !(await db.prepare(`SELECT id FROM labs WHERE plan=? AND st='ready' LIMIT 1`).bind(l.plan).first())) await db.batch([closeTasks(db, l.plan, ['labready'], 'سفارش لابراتوار لغو شد'), bumpQueueVersion(db)]);
  if (!d.byLab) await followClinicCancelOrReopen(db, { st: 'cancel', by: 'لابراتوار' }, 'clinic', { ok: true }, l); /* the case learns that nothing is being made */
  await recordLabEvent(db, req, l.id, 'labCancel', { detail: title + ' — ' + reason });
  return Object.assign({ ok: true }, withInv ? { total } : {});
}
/* the order goes on from where it was; the ledger gets back what it had before the cancel */
async function takeBackLabCancel(db, req, l, d, by) {
  const last = (parseJsonOr(l.log, []) || []).filter(x => x.st).pop(); /* reopened and cancelled again by the clinic: that is not the lab's cancel */
  if (l.st !== 'cancel' || !d.cancel || !last || last.at !== d.cancel.at) return { ok: false, error: 'این سفارش از لابراتوار کنسل نشده است.' };
  const e = await checkLabOrderRestore(db, req); if (e) return e;
  const b = parseJsonOr(await kvGet(db, getLabCancelKey(l.id)), {}) || {}, now = nowIso(), ops = [], ids = (b.made || []).concat((b.was || []).map(x => x.id));
  for (const id of ids) { const i = await db.prepare('SELECT fac, st FROM lab_inv WHERE id=?').bind(id).first(); if (i && i.fac && i.st !== 'void') return { ok: false, error: 'مبلغ این کنسل در فاکتور صادرشده آمده است؛ اول ردیف آن را از فاکتور برگردانید.' }; }
  if ((b.voided || []).length && await db.prepare(`SELECT id FROM lab_inv WHERE lab=? AND st<>'void' AND COALESCE(kind,'')='' LIMIT 1`).bind(l.id).first()) return { ok: false, error: 'بعد از کنسل برای این سفارش مبلغ تازه‌ای ثبت شده است؛ اول آن ردیف را باطل کنید.' };
  (b.made || []).forEach(id => ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, id)));
  (b.voided || []).forEach(id => ops.push(db.prepare(`UPDATE lab_inv SET st='open', upd=? WHERE id=? AND st='void'`).bind(now, id)));
  (b.was || []).forEach(x => { ops.push(db.prepare('UPDATE lab_inv SET lines=?, sum=?, disc=?, vat=?, total=?, note=?, mat=?, dpct=?, st=?, upd=? WHERE id=?').bind(x.lines, x.sum, x.disc, x.vat, x.total, x.note, x.mat, x.dpct, x.st || 'open', now, x.id)); if ('matinfo' in x) ops.push(db.prepare('UPDATE lab_inv SET matinfo=? WHERE id=?').bind(x.matinfo, x.id)); });
  const prev = CANCELLABLE_LAB_STATUSES.includes(d.cancel.prev) ? d.cancel.prev : 'new'; delete d.cancel;
  for (const sid of b.outs || []) { const u = d.outs && d.outs[sid]; if (u) { u.st = 'out'; delete u.back_at; delete u.back_by; } } /* what was with an outside company still is */
  const log = parseJsonOr(l.log, []) || []; log.push({ st: prev, at: now, by, note: 'برگرداندن سفارش کنسل‌شده', lab: 1 });
  ops.push(db.prepare('DELETE FROM kv WHERE k=?').bind(getLabCancelKey(l.id)), db.prepare('UPDATE labs SET st=?, data=?, log=?, upd=? WHERE id=?').bind(prev, JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db));
  const o = l.plan && !d.byLab ? await getRow(db, l.plan) : null, pr = o ? parseJsonOr(o.pros, null) : null;
  if (pr && pr.stage === 'lab') { pr.log = (pr.log || []).concat([{ k: 'lab', at: now, by: 'لابراتوار', note: 'سفارش کنسل‌شده‌ی لابراتوار برگردانده شد' }]).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); }
  await db.batch(ops); await recordLabEvent(db, req, l.id, 'undel', { detail: 'برگرداندن سفارش کنسل‌شده' });
  return { ok: true, st: prev };
}
