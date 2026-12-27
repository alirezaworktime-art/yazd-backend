/* cancelling a lab order from the order sheet, without or with an invoice, and taking the cancel back */
/* owner, 2026-12-27: «کنسل بدون صدور فاکتور» leaves no amount in the ledger; «کنسل با صدور فاکتور» keeps the rows of the order, or makes them from the
   price list, and the supervisor may change each amount. Only a work not sent yet; a sent one has «مرجوع سفارش». What the ledger was before
   is kept in kv (never in the order itself, which the clinic and the lab employees also read), so that the cancel can be taken back. */
const getLabCancelKey = lid => 'labcancel:' + lid;
const CANCELLABLE_LAB_STATUSES = ['new', 'recv', 'making', 'redo'];
const sumOfLabLines = L => L.reduce((s, x) => s + (Number(x.amt) || 0), 0);
/* the ledger rows as they are, and for a part without a row what the price list says */
async function listLabCancelRows(db, l, d) {
  const S = await getLabSettings(db), A = await listLabAccounts(db), acct = await findLabOrderAccount(db, l, d, S, A), parts = Array.isArray(d.parts) && d.parts.length ? d.parts : [{ p: '', teeth: d.teeth || [], wtid: d.wtid, wt: d.wt, label: '' }];
  const have = (await db.prepare(`SELECT * FROM lab_inv WHERE lab=? AND st<>'void' ORDER BY no`).bind(l.id).all()).results, out = [];
  for (const r of have) { const p = parts.find(x => (x.p || '') === (r.part || '')) || {}; out.push({ id: r.id, part: r.part || '', title: r.kind ? (r.note || 'ردیف دستی') : [p.wt || d.wt, p.label].filter(Boolean).join(' — ') || 'این کار', sum: Number(r.sum) || 0, disc: Number(r.disc) || 0, vat: Number(r.vat) || 0, total: Number(r.total) || 0, fixed: r.fac || r.kind ? 1 : 0, fac: r.fac ? 1 : 0 }); }
  if (!have.some(r => !r.kind && !r.part && parts[0].p)) for (const p of parts) { if (have.some(r => !r.kind && (r.part || '') === (p.p || ''))) continue;
    const pr = acct ? await priceLabOrder(db, l, Object.assign({}, d, { teeth: p.teeth || [], wtid: p.wtid || d.wtid }), acct, A) : { lines: [] }, sum = sumOfLabLines(pr.lines), vat = Math.round(sum * (Number(S.vat) || 0) / 100);
    out.push({ id: '', part: p.p || '', title: [p.wt || d.wt, p.label].filter(Boolean).join(' — ') || 'این کار', sum, disc: 0, vat, total: sum + vat, fixed: 0, fac: 0 }); }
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
  let info = await listLabCancelRows(db, l, d);
  if (op === 'cancelInfo') return Object.assign({ ok: true }, info);
  const reason = trimToLength(String(req.reason || '').trim(), 300), withInv = req.inv === 1 || req.inv === '1' || req.inv === true, ops = [], back = { made: [], voided: [], was: [] };
  if (reason.length < 2) return { ok: false, error: 'دلیل کنسل را بنویسید.' };
  let total = 0;
  if (withInv) {
    if (!info.acct) return { ok: false, error: 'اول «طرف حساب» این سفارش را در «ویرایش سفارش» تعیین کنید.' };
    const typed = req.amounts && typeof req.amounts === 'object' ? req.amounts : {}, want = {};
    for (const r of info.rows) { if (r.fixed) { total += r.total; continue; } const v = typed[r.part] === undefined || typed[r.part] === '' || typed[r.part] === null ? r.sum : parseRoundedNumber(typed[r.part]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: 'مبلغ «' + r.title + '» درست نیست.' }; want[r.part] = v; total += v; }
    if (!(total > 0)) return { ok: false, error: 'مبلغ را بنویسید، یا «کنسل بدون صدور فاکتور» را بزنید.' };
    if (info.rows.some(r => !r.id)) { const had = info.rows.map(r => r.id).filter(Boolean), c = await createLabLedgerRowsForOrder(db, l.id, by, false); if (!c.ok) return c;
      info = await listLabCancelRows(db, l, d); back.made = info.rows.map(r => r.id).filter(id => id && !had.includes(id)); }
    total = 0;
    for (const r of info.rows) {
      if (r.fixed || !r.id || want[r.part] === undefined || want[r.part] === r.sum) { total += r.total; continue; }
      const i = await db.prepare('SELECT * FROM lab_inv WHERE id=?').bind(r.id).first(), L = parseJsonOr(i.lines, []) || [], sum = want[r.part], dpct = Number(i.dpct) || 0;
      const disc = dpct ? Math.round(sum * dpct / 100) : Math.min(sum, Number(i.disc) || 0), vat = Math.round((sum - disc) * info.vatPct / 100);
      if (!back.made.includes(i.id)) back.was.push({ id: i.id, lines: i.lines, sum: i.sum, disc: i.disc, vat: i.vat, total: i.total, note: i.note });
      ops.push(db.prepare('UPDATE lab_inv SET lines=?, sum=?, disc=?, vat=?, total=?, note=?, upd=? WHERE id=?').bind(L.length ? i.lines : JSON.stringify([{ t: r.title, q: 1, u: 'item', p: sum, b: 0, amt: sum }]), sum, disc, vat, sum - disc + vat, trimToLength([i.note, 'مبلغ هنگام کنسل نوشته شد'].filter(Boolean).join(' — '), 300), now, i.id));
      total += sum - disc + vat;
    }
  } else {
    if (info.rows.some(r => r.fac)) return { ok: false, error: 'این سفارش در فاکتور صادرشده است؛ اول ردیف آن را از فاکتور برگردانید، یا «کنسل با صدور فاکتور» را بزنید.' };
    back.voided = info.rows.map(r => r.id).filter(Boolean);
    back.voided.forEach(id => ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, id)));
  }
  const open = (await listLabSteps(db, l.id)).filter(s => !isLabStepFinished(s)).map(s => s.id), title = withInv ? 'کنسل سفارش با صدور فاکتور' : 'کنسل سفارش بدون صدور فاکتور';
  d.cancel = { at: now, by, reason, prev: l.st, withInv: withInv ? 1 : 0 };
  const log = parseJsonOr(l.log, []) || []; log.push({ st: 'cancel', at: now, by, note: title + ': ' + reason + closeOutsourcingOfSteps(d, open, by), lab: 1 });
  ops.push(kvSet(db, getLabCancelKey(l.id), JSON.stringify(back)), db.prepare(`UPDATE labs SET st='cancel', data=?, log=?, upd=? WHERE id=?`).bind(JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db));
  await db.batch(ops);
  if (!d.byLab) await followClinicCancelOrReopen(db, { st: 'cancel', by: 'لابراتوار' }, 'clinic', { ok: true }, l); /* the case learns that nothing is being made */
  await recordLabEvent(db, req, l.id, 'cancel', { detail: title + ' — ' + reason });
  return Object.assign({ ok: true }, withInv ? { total } : {});
}
/* the order goes on from where it was; the ledger gets back what it had before the cancel */
async function takeBackLabCancel(db, req, l, d, by) {
  const last = (parseJsonOr(l.log, []) || []).filter(x => x.st).pop(); /* reopened and cancelled again by the clinic: that is not the lab's cancel */
  if (l.st !== 'cancel' || !d.cancel || !last || last.at !== d.cancel.at) return { ok: false, error: 'این سفارش از لابراتوار کنسل نشده است.' };
  const e = await checkLabOrderRestore(db, req); if (e) return e;
  const b = parseJsonOr(await kvGet(db, getLabCancelKey(l.id)), {}) || {}, now = nowIso(), ops = [], ids = (b.made || []).concat((b.was || []).map(x => x.id));
  for (const id of ids) { const i = await db.prepare('SELECT fac, st FROM lab_inv WHERE id=?').bind(id).first(); if (i && i.fac && i.st !== 'void') return { ok: false, error: 'مبلغ این کنسل در فاکتور صادرشده آمده است؛ اول ردیف آن را از فاکتور برگردانید.' }; }
  (b.made || []).forEach(id => ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, id)));
  (b.voided || []).forEach(id => ops.push(db.prepare(`UPDATE lab_inv SET st='open', upd=? WHERE id=? AND st='void'`).bind(now, id)));
  (b.was || []).forEach(x => ops.push(db.prepare('UPDATE lab_inv SET lines=?, sum=?, disc=?, vat=?, total=?, note=?, upd=? WHERE id=?').bind(x.lines, x.sum, x.disc, x.vat, x.total, x.note, now, x.id)));
  const prev = CANCELLABLE_LAB_STATUSES.includes(d.cancel.prev) ? d.cancel.prev : 'new'; delete d.cancel;
  const log = parseJsonOr(l.log, []) || []; log.push({ st: prev, at: now, by, note: 'برگرداندن سفارش کنسل‌شده', lab: 1 });
  ops.push(db.prepare('DELETE FROM kv WHERE k=?').bind(getLabCancelKey(l.id)), db.prepare('UPDATE labs SET st=?, data=?, log=?, upd=? WHERE id=?').bind(prev, JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db));
  const o = l.plan && !d.byLab ? await getRow(db, l.plan) : null, pr = o ? parseJsonOr(o.pros, null) : null;
  if (pr && pr.stage === 'lab') { pr.log = (pr.log || []).concat([{ k: 'lab', at: now, by: 'لابراتوار', note: 'سفارش کنسل‌شده‌ی لابراتوار برگردانده شد' }]).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); }
  await db.batch(ops); await recordLabEvent(db, req, l.id, 'undel', { detail: 'برگرداندن سفارش کنسل‌شده' });
  return { ok: true, st: prev };
}
