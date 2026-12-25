/* the lab ledger «دفتر معین»: a row for each order, invoices made of rows, and their totals */
async function createLabLedgerRowsForOrder(db, lid, by, force, old) {
  await initLabLedgerTables(db);
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const d = parseJsonOr(l.data, {}) || {}; if (d.del) return { ok: false, error: 'این سفارش حذف شده است.' };
  return writeLabLedgerRows(db, l, d, by, force, old);
}
async function fillMissingLabOrderAccounts(db) {
  const rows = (await db.prepare(`SELECT id, plan, data FROM labs WHERE json_extract(data,'$.acct') IS NULL LIMIT 400`).all()).results; if (!rows.length) return;
  const S = await getLabSettings(db), A = await listLabAccounts(db), an = Object.fromEntries(A.map(a => [a.id, a.name])), ops = [];
  for (const r of rows) { const d = parseJsonOr(r.data, {}) || {}; d.acct = await findLabOrderAccount(db, r, d, S, A); if (d.acct) d.acctName = an[d.acct]; ops.push(db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), r.id)); }
  for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
}
/* createAutomaticLabLedgerRows: the automatic invoice of a ready order (when it is switched on in the settings). No automatic invoice of 0 when the price list has no price
   for the work type: the supervisor issues it by hand. The order's readyAt is stamped before the invoice; an error there is swallowed. */
async function createAutomaticLabLedgerRows(db, lid) {
  try {
    await initLabOfficeTables(db); const S = await getLabSettings(db); if (!Number(S.auto_invoice)) return;
    const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(lid || '')).first(); if (!l) return;
    const d = parseJsonOr(l.data, {}) || {}, A = await listLabAccounts(db), acct = await findLabOrderAccount(db, l, d, S, A);
    if (acct && !(await db.prepare(`SELECT 1 x FROM lab_inv WHERE lab=? AND st<>'void' LIMIT 1`).bind(l.id).first())) { const pr = await priceLabOrder(db, l, d, acct, A); if (!pr.lines.length) return; }
  } catch (e) { console.error('fix7c inv', e && e.message); }
  try { const l = await db.prepare('SELECT id, data FROM labs WHERE id=?').bind(String(lid || '')).first(); if (l) { const d = parseJsonOr(l.data, {}) || {}; d.readyAt = nowIso(); await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), l.id).run(); } } catch (e) { }
  await initLabOfficeTables(db); const S = await getLabSettings(db); if (Number(S.auto_invoice)) await createLabLedgerRowsForOrder(db, lid, 'خودکار', false);
}

const KEPT_LAB_AMOUNT_NOTE = 'این طرف حساب برای این کار قیمت ندارد؛ مبلغ قبلی ماند';
const nameLabAccount = (A, id) => '«' + ((A.find(x => x.id === id) || {}).name || '؟') + '»';
const nameLabWork = (d, p) => p.wt || d.wt ? '«' + (p.wt || d.wt) + '»' : 'این کار';
/* the teeth of a part (or of the whole order) that no row of an earlier shape has in an issued invoice; empty: it had teeth and has none now, so it counts no unit */
const getUnbilledLabTeeth = (d, p, billed) => { const teeth = (p.teeth || []).filter(k => !billed.has(k)); return { teeth, empty: (d.teeth || []).length > 0 && (!!p.empty || (!teeth.length && (p.teeth || []).length > 0)) }; };
/* moein rows (lab_inv): one per order, or one per part. They follow the order's shape; a shape change never
   bills the same teeth twice; 'keep' re-price keeps the agreed unit price.
   After an edit of the order ('keep', or 'list' = priced again from the price list; old = the order's data before the edit) only the order's own line
   (the first) is priced: the extra lines, the typed discount and, with 'keep', a total typed over the lines stay. The same number of units of the same
   work keeps the whole row. true = everything from the price list */
async function writeLabLedgerRows(db, l, d, by, force, old) {
  const S = await getLabSettings(db), A = await listLabAccounts(db), acct = await findLabOrderAccount(db, l, d, S, A);
  if (!acct) return { ok: false, error: 'اول «طرف حساب» این سفارش را در «ویرایش سفارش» تعیین کنید.' };
  const isP = Array.isArray(d.parts) && d.parts.length > 0, parts = isP ? d.parts : [{ p: '', teeth: d.teeth || [], wtid: d.wtid, label: '' }];
  const rows = (await db.prepare(`SELECT * FROM lab_inv WHERE lab=? AND st<>'void' AND COALESCE(kind,'')=''`).bind(l.id).all()).results, ops = [], now = nowIso(); let first = null; const warn = [];
  /* the rows of an earlier shape of the order: whole against parts, or (partNo: the parts were divided anew) parts that are no longer there */
  const other = rows.filter(r => isP ? !r.part || (d.partNo && !parts.some(p => p.p === r.part)) : !!r.part), allP = (d.partsOld || []).concat(d.parts || []), billed = new Set();
  /* the accounts the order's money was on before this pricing: those of its open rows (a row returned from an issued invoice is still on the account of that invoice), and the account of the order before the edit */
  const before = old ? await findPreviousLabOrderAccount(db, l, old, S, A) || (rows[0] || {}).acct || '' : '', was = !force ? [] : rows.filter(r => !r.fac).map(r => r.acct).concat(before);
  const issued = other.filter(r => r.fac), replaced = other.filter(r => !r.fac), gaps = [];
  for (const r of issued) (r.part ? ((allP.filter(p => p.p === r.part).pop() || {}).teeth || []) : (d.teeth || [])).forEach(k => billed.add(k));
  const priceNew = async p => { const t = getUnbilledLabTeeth(d, p, billed); return priceLabOrder(db, l, Object.assign({}, d, t, { wtid: p.wtid || d.wtid }), acct, A); }, isPriced = pr => pr.lines.some(x => Number(x.p) > 0 || Number(x.b) > 0);
  /* a part that needs a new row: it has none, and it has teeth that are in no issued invoice */
  const fresh = []; for (const p of parts) if (!rows.some(r => !other.includes(r) && (r.part || '') === (p.p || ''))) { const t = getUnbilledLabTeeth(d, p, billed), pr = await priceNew(p); if ((billed.size && !t.teeth.length) || (t.empty && !(pr.lines[0] || {}).q)) continue; fresh.push({ p, pr }); }
  /* owner, 2026-12-24: an account without a price for the work keeps the amount, with a warning. The same when the order was started again in another shape: the open
     rows of the earlier shape stay (on the order's account) until the list has a price for every part of the new shape */
  const noPrice = fresh.filter(x => !isPriced(x.pr)), money = replaced.reduce((s, r) => s + (Number(r.total) || 0), 0), held = noPrice.length > 0 && money > 0;
  if (held) { first = replaced[0].id; warn.push(nameLabAccount(A, acct) + ' برای ' + [...new Set(noPrice.map(x => nameLabWork(d, x.p)))].join(' و ') + ' قیمت ندارد؛ مبلغ قبلی (' + formatPersianNumber(money) + ') عوض نشد. اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.'); }
  for (const r of replaced) {
    if (held) { const note = String(r.note || ''), kept = note.includes(KEPT_LAB_AMOUNT_NOTE); if (r.acct !== acct || !kept) ops.push(db.prepare('UPDATE lab_inv SET acct=?, note=?, upd=? WHERE id=?').bind(acct, kept ? note : (note ? note + ' — ' : '') + KEPT_LAB_AMOUNT_NOTE, now, r.id)); continue; }
    const ln = parseJsonOr(r.lines, []) || [], amts = ln.reduce((s, x) => s + (Number(x.amt) || 0), 0) + (Number(r.mat) || 0);
    if (ln.length > 1 || Number(r.disc) || Number(r.mat) || (Number(r.sum) || 0) !== amts || await isAgreedLabPrice(db, r, ln[0], A)) warn.push('ردیف قبلی این سفارش (' + formatPersianNumber(r.total) + ') باطل شد چون تقسیم بخش‌های آن عوض شده؛ ردیف اضافه، تخفیف یا مبلغ دستی آن را در ردیف تازه بنویسید.');
    ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, r.id));
  }
  let ownNow = 0; /* the own lines of the open rows of the present shape */
  for (const p of parts) {
    const ex = rows.find(r => !other.includes(r) && (r.part || '') === (p.p || ''));
    if (ex && (!force || ex.fac)) { first = first || ex.id; if (ex.fac && force && !issued.length) gaps.push(await describeIssuedLabRowGap(db, l, d, old, p, ex, acct, A, S, billed, force, ops)); else if (ex.fac) issued.push(ex); continue; }
    if (ex) { const r = await repriceLabLedgerRow(db, l, d, old, p, ex, acct, A, S, force, billed); warn.push(...r.warn); first = first || ex.id; ownNow += getOwnLabAmount(Object.assign({}, ex, r.row));
      if (!r.kept) ops.push(db.prepare('UPDATE lab_inv SET acct=?, lines=?, sum=?, disc=?, vat=?, total=?, note=?, upd=? WHERE id=?').bind(acct, r.row.lines, r.row.sum, r.row.disc, r.row.vat, r.row.total, r.row.note, now, ex.id));
      else if (ex.acct !== acct || r.row.note !== String(ex.note || '')) ops.push(db.prepare('UPDATE lab_inv SET acct=?, note=?, upd=? WHERE id=?').bind(acct, r.row.note, now, ex.id));
      continue; }
    const f = fresh.find(x => x.p === p); if (!f || held) continue;
    const pr = f.pr, sum = pr.lines.reduce((s, x) => s + x.amt, 0), vat = Math.round(sum * (Number(S.vat) || 0) / 100), id = uuid(); if (p.label) pr.lines.forEach(x => { x.t += ' — ' + p.label; });
    if (force && !isPriced(pr)) warn.push(nameLabAccount(A, acct) + ' برای ' + nameLabWork(d, p) + ' قیمت ندارد؛ ردیف آن با مبلغ ۰ ساخته شد. مبلغ درست را در «دفتر معین فاکتورها» بنویسید.');
    first = first || id; ownNow += sum; ops.push(db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,part,mat,dpct) VALUES (?,${getNextNumberSql('lab_inv')},?,?,?,?,?,?,0,?,?,'open',?,?,?,?,0,0)`).bind(id, l.id, acct, now, tehranDay(), JSON.stringify(pr.lines), sum, vat, sum + vat, pr.note || '', trimToLength(by, 60) || 'لابراتوار', now, p.p || null));
  }
  if (force && issued.length) gaps.push(await describeReshapedLabOrderGap(db, l, d, old, parts, issued, held ? null : ownNow, acct, A, S, force, ops));
  if (!old || gaps.some(g => g.changed)) warn.push(...gaps.map(g => g.text).filter(Boolean)); /* with one part changed, every part whose row differs from the work is named, so the amounts add up */
  const hand = old ? await describeManualRowsOfGap(db, l, d, gaps) : ''; if (hand) warn.push(hand);
  if (ops.length) await db.batch(ops);
  const moved = force ? await moveOpenManualLabRows(db, l.id, was, acct, A) : ''; /* moved is part of warn, and alone too: it is no doubt about the amount of the order's row */
  return Object.assign({ ok: true, id: first }, warn.length || moved ? { warn: [...new Set(warn), moved].filter(Boolean).join(' ') } : {}, moved ? { moved } : {});
}
/* the unit price of the row is not in the price list of its account: it was agreed by hand (not so for an amount that stayed because the account has no price) */
async function isAgreedLabPrice(db, r, line, A) {
  if (!line || !Number(line.p) || String(r.note || '').includes(KEPT_LAB_AMOUNT_NOTE)) return false; const a = A.find(x => x.id === r.acct), pl = a && a.plist ? await db.prepare('SELECT items FROM lab_plist WHERE id=?').bind(a.plist).first() : null;
  return !(pl ? parseJsonOr(pl.items, []) || [] : []).some(i => Number(i.p) === Number(line.p));
}
/* what a pricing of the order (force, see above) makes of one row of the present shape. Nothing is written here: the caller writes it on an open row; for a row in an
   issued invoice it is only what the row would be now (describeIssuedLabRowGap). kept: the amounts of the row stay, only its account and note may change.
   list: the row's own line at the price of the list, null without a price. typed: a total typed over the lines stayed although the work changed */
async function repriceLabLedgerRow(db, l, d, old, p, ex, acct, A, S, force, billed) {
  const warn = [], units = getUnbilledLabTeeth(d, p, billed), pr = await priceLabOrder(db, l, Object.assign({}, d, units, { wtid: p.wtid || d.wtid }), acct, A); if (p.label) pr.lines.forEach(x => { x.t += ' — ' + p.label; });
  /* owner, 2026-12-24: moved to an account that has no price for this work — the row keeps its amount (lines, discount, tax), with a warning, also when it is moved by pricing it
     again from the list (a row returned from an issued invoice of the first account); also at every later change of the
     order while the account has no price for it. The note goes when there is a price */
  const priced = pr.lines.some(x => Number(x.p) > 0 || Number(x.b) > 0), old0 = String(ex.note || ''), noted = old0.includes(KEPT_LAB_AMOUNT_NOTE), note = priced ? old0.split(' — ').filter(t => t !== KEPT_LAB_AMOUNT_NOTE).join(' — ') : old0;
  const stay = (note, list) => ({ kept: true, list, warn, row: { acct, lines: ex.lines, sum: Number(ex.sum) || 0, disc: Number(ex.disc) || 0, vat: Number(ex.vat) || 0, total: Number(ex.total) || 0, note } });
  if (!priced && (noted || ex.acct !== acct)) {
    warn.push(nameLabAccount(A, acct) + ' برای ' + nameLabWork(d, p) + ' قیمت ندارد؛ مبلغ قبلی (' + formatPersianNumber(ex.total) + ') عوض نشد. اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.');
    return stay(noted ? old0 : (old0 ? old0 + ' — ' : '') + KEPT_LAB_AMOUNT_NOTE, null); }
  const mat = Number(ex.mat) || 0, dpct = Number(ex.dpct) || 0, keep = force === 'keep', x = pr.lines[0]; let typed = null, list = priced ? x.amt : null;
  if (force !== true) {
    const ln = parseJsonOr(ex.lines, []) || [], a = ln[0] || {}, rest = ln.slice(1), pq = (Number(a.p) || 0) * (Number(a.q) || 0), own = (Number(ex.sum) || 0) - mat - rest.reduce((s, x) => s + (Number(x.amt) || 0), 0);
    if (own !== (Number(a.amt) || 0) && own !== pq + (Number(a.b) || 0)) typed = Number(ex.sum) || 0; /* mset sum: not the total of the lines */
    const po = findLabPartBefore(old, p), sameWt = !!po && Number(po.wtid || old.wtid || 0) === Number(p.wtid || d.wtid || 0), u = a.u || (x || {}).u, n = (dd, pp) => countLabBillingUnits(getUnbilledLabTeeth(dd, pp, billed), u);
    const amount = () => { x.amt = units.empty && !x.q ? 0 : Math.round(x.p * x.q + Number(x.b || 0)); }; /* a part without teeth costs nothing, not even the base fee */
    if (x && rest.length && po && x.u === u) { x.q = Math.max(0, (Number(a.q) || 0) + n(d, p) - n(old, po)); amount(); if (priced) list = x.amt; } /* the units may be split over several lines: the own line takes only the difference */
    if (keep && sameWt && (ln.length || typed !== null) && n(old, po) === n(d, p)) return stay(note, list);
    if (keep && a.t !== undefined && x) { x.p = Number(a.p) || 0; if (sameWt) x.b = Number(a.q) || Number(a.amt) ? Math.round((Number(a.amt) || 0) - pq) : Number(a.b) || 0; amount(); }
    else if (keep && !x) pr.lines = ln.slice(0, 1);
    else if (!x && rest.length) pr.lines = [{ t: trimToLength(p.wt || d.wt, 120) || 'ردیف', q: 1, u: 'item', p: 0, b: 0, amt: 0 }]; /* no price in the list: the first line stays the order's own */
    pr.lines = pr.lines.concat(rest);
    if (typed !== null) warn.push(keep ? 'مبلغ این کار دستی نوشته شده بود و عوض نشد؛ اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.' : 'مبلغ دستی قبلی این کار (' + formatPersianNumber(typed) + ') کنار رفت و از لیست قیمت حساب شد.');
  }
  const sum = keep && typed !== null ? typed : pr.lines.reduce((s, x) => s + x.amt, 0) + mat, disc = dpct ? Math.round(sum * dpct / 100) : force !== true ? Math.min(sum, Number(ex.disc) || 0) : 0, vat = Math.round((sum - disc) * (Number(S.vat) || 0) / 100);
  /* the same account, no price for the work: the amount could not follow the order, so the answer says what the row is now */
  if (!priced) warn.push(nameLabAccount(A, acct) + ' برای ' + nameLabWork(d, p) + ' قیمت ندارد؛ مبلغ ردیف ' + (sum - disc + vat === (Number(ex.total) || 0) ? '(' + formatPersianNumber(ex.total) + ') عوض نشد' : 'از ' + formatPersianNumber(ex.total) + ' به ' + formatPersianNumber(sum - disc + vat) + ' رسید') + '. مبلغ درست را در «دفتر معین فاکتورها» بنویسید.');
  return { kept: false, list, warn, typed: keep && typed !== null, row: { acct, lines: JSON.stringify(pr.lines), sum, disc, vat, total: sum - disc + vat, note: pr.note || note } };
}
/* the amount of a row without its extra lines and material: the order's own line, or what was typed for it */
const getOwnLabAmount = r => (Number(r.sum) || 0) - (Number(r.mat) || 0) - (parseJsonOr(r.lines, []) || []).slice(1).reduce((s, x) => s + (Number(x.amt) || 0), 0);
/* the part of the order (or the whole order) as it was before the edit */
const findLabPartBefore = (old, p) => old ? (old.parts || []).find(x => x.p === p.p) || old : null;
/* the invoice discount is taken before VAT */
async function recalculateLabInvoice(db, fid) {
  const f = await db.prepare('SELECT * FROM lab_fac WHERE id=?').bind(fid).first(); if (!f) return;
  const r = await db.prepare(`SELECT COALESCE(SUM(total),0) s FROM lab_inv WHERE fac=? AND st<>'void' AND COALESCE(kind,'')<>'fdisc'`).bind(fid).first(), S = await getLabSettings(db);
  const disc = Math.min(Number(f.disc) || 0, r.s), dv = Math.round(disc * (Number(S.vat) || 0) / 100), cut = Math.min(r.s, disc + dv);
  await db.batch([db.prepare('UPDATE lab_fac SET sum=?, disc=?, total=? WHERE id=?').bind(r.s, disc, r.s - cut, fid), db.prepare(`UPDATE lab_inv SET sum=?, vat=?, total=?, upd=? WHERE fac=? AND kind='fdisc'`).bind(-disc, -(cut - disc), -cut, nowIso(), fid)]);
}
/* a row in an issued invoice is never changed. When an edit of the order changes what that row would cost (its units, the work type or the account), or the
   row is asked to be priced again from the list (no old), the answer says so and how far the order now is from the invoice, so the difference is not lost in
   silence (owner, 2026-12-13: the amount follows the teeth). The amount named is what the same edits, by the same persons, make of an open row: the row «as if
   it were open» is kept beside the invoiced one (column asopen, with the invoice it belongs to) and every edit prices it by the ledger's own rule. An
   edit made before it was kept is found by the account of the order or its list of edits; then the row starts from the price list. The amounts are of
   the lines, before the discount and value-added tax of the row. Gives { text, diff (null: not known), changed, at (time of the invoice) } */
async function describeIssuedLabRowGap(db, l, d, old, p, ex, acct, A, S, billed, force, ops) {
  const num = formatPersianNumber, fac = await db.prepare('SELECT no, at FROM lab_fac WHERE id=?').bind(ex.fac).first() || { no: 0, at: '' };
  const head = 'ردیف ' + (p.label ? '«' + p.label + '» ' : '') + 'این سفارش در فاکتور صادرشده‌ی شماره‌ی ' + num(fac.no) + ' است و عوض نشد (' + num(ex.total) + ').';
  if (!old) return { text: head + ' برای حساب دوباره از لیست قیمت، اول ردیف را از فاکتور برگردانید.' };
  const key = ex.fac + '|' + ex.sum + '|' + ex.lines, k0 = parseJsonOr(ex.asopen, null), k = k0 && k0.key === key ? k0 : null, po = findLabPartBefore(old, p), acct0 = await findPreviousLabOrderAccount(db, l, old, S, A) || ex.acct;
  let was = Object.assign({}, ex, k ? k.row : {});
  if (was.acct !== acct0 || (old.editLog || []).some(e => e.at > (k ? k.at : fac.at) && (e.ch || []).some(c => c.k === 'wt'))) was = Object.assign(was, (await repriceLabLedgerRow(db, l, old, old, po === old ? Object.assign({}, p, { teeth: old.teeth || [], wtid: old.wtid, wt: old.wt }) : po, was, acct0, A, S, 'list', billed)).row);
  const r = await repriceLabLedgerRow(db, l, d, old, p, was, acct, A, S, force, billed), now = r.row;
  const wtCh = Number(po.wtid || old.wtid || 0) !== Number(p.wtid || d.wtid || 0), acNew = String(old.acct || '') !== String(d.acct || ''), acCh = acNew && ex.acct !== acct;
  ops.push(db.prepare('UPDATE lab_inv SET asopen=? WHERE id=?').bind(JSON.stringify({ key, at: nowIso(), row: now }), ex.id));
  const ln = parseJsonOr(ex.lines, []) || [], a = ln[0] || {}, one = ln.length === 1, n = (dd, pp) => countLabBillingUnits(getUnbilledLabTeeth(dd, pp, billed), a.u || 'tooth'), q1 = n(d, p), q0 = one ? Number(a.q) || 0 : n(old, po); /* several lines may share the units: then the units before this edit count */
  const diff = r.list === null || r.typed ? null : now.sum - (Number(ex.sum) || 0), changed = wtCh || acNew || n(old, po) !== q1 || now.sum !== was.sum, res = { diff, changed, at: fac.at, text: '' };
  if (ex.acct === acct && !diff && !(changed && (wtCh || diff === null))) return res;
  const net = Number(ex.disc) || Number(ex.vat) ? ' (پیش از تخفیف و ارزش افزوده‌ی ردیف)' : '', units = q0 === q1 ? '' : one ? 'فاکتور ' + num(q0) + ' واحد دارد و کار الان ' + num(q1) + ' واحد است' : 'کار پیش از این ویرایش ' + num(q0) + ' واحد بود و الان ' + num(q1) + ' واحد است';
  /* another account: the whole row is on the invoice of the first account, so the difference is not written as a manual row */
  if (ex.acct !== acct) { const own = getOwnLabAmount(Object.assign({}, ex, now));
    return Object.assign(res, { diff: null, text: head + ' ' + [acCh ? 'طرف حساب سفارش عوض شد و این ردیف در فاکتور طرف حساب قبلی ماند' : 'طرف حساب سفارش دیگر طرف حساب این فاکتور نیست', wtCh ? 'نوع کار عوض شد' : '', units, r.list !== null && own !== r.list ? 'با قیمت واحد همین ردیف ' + num(own) + net + ' می‌شود' : '', r.list === null ? 'طرف حساب تازه برای این کار قیمت ندارد' : 'با لیست قیمت طرف حساب تازه ' + num(r.list) + net + ' می‌شود'].filter(Boolean).join('؛ ')
      + '. برای اصلاح، ردیف را از فاکتور برگردانید و در برگه‌ی فاکتور آن «محاسبه‌ی دوباره از لیست قیمت» را بزنید' + (r.list === null ? '؛ به طرف حساب تازه می‌رود و مبلغش می‌ماند.' : '.') }); }
  const why = [wtCh ? 'نوع کار عوض شد' : '', units, r.typed ? 'مبلغ این ردیف دستی نوشته شده بود' : r.list === null ? 'لیست قیمت برای این کار قیمت ندارد' : ''].filter(Boolean).join('؛ ');
  return Object.assign(res, { text: head + (why ? ' ' + why : '') + sayLabGap(diff, net) + '. برای اصلاح، ردیف را از فاکتور برگردانید و در «دفتر معین» درست کنید' + (diff > 0 ? '، یا اختلاف را با «ردیف دستی» بنویسید.' : '.') });
}
const sayLabGap = (diff, net) => diff ? '؛ ' + formatPersianNumber(Math.abs(diff)) + net + (diff > 0 ? ' هنوز حساب نشده است' : ' بیشتر حساب شده است') : '';
/* the order was started again in another shape (whole, in parts, or divided anew) after its row was put in an issued invoice: no row of the present shape stands
   for the invoiced one, so the work as a whole is compared: what the rows of the present shape would be if nothing were invoiced (a new shape is first priced from the
   list, then every edit follows the ledger's own rule; kept in asopen of the first invoiced row) against the invoiced rows and the open rows made for the
   teeth that are not in an invoice (openSum; null: not known) */
async function describeReshapedLabOrderGap(db, l, d, old, parts, issued, openSum, acct, A, S, force, ops) {
  const num = formatPersianNumber, facs = [], many = issued.length > 1, billed = issued.reduce((s, r) => s + getOwnLabAmount(r), 0), none = new Set();
  for (const id of new Set(issued.map(r => r.fac))) facs.push(await db.prepare('SELECT no, at FROM lab_fac WHERE id=?').bind(id).first() || { no: 0, at: '' });
  const head = (many ? 'ردیف‌های این سفارش در فاکتور صادرشده‌ی شماره‌ی ' : 'ردیف این سفارش در فاکتور صادرشده‌ی شماره‌ی ') + facs.map(f => num(f.no)).join(' و ') + (many ? ' هستند و عوض نشدند (جمع ' : ' است و عوض نشد (') + num(issued.reduce((s, r) => s + (Number(r.total) || 0), 0)) + ')؛ سفارش بعد از آن با تقسیم دیگری دوباره شروع شده است.';
  const back = many ? 'ردیف‌ها را از فاکتور برگردانید' : 'ردیف را از فاکتور برگردانید';
  if (!old) return { text: head + ' برای حساب دوباره از لیست قیمت، اول ' + back + '.' };
  const key = issued.map(r => [r.id, r.fac, r.sum].join()).join('|') + '|' + parts.map(p => p.p).join(), k0 = parseJsonOr(issued[0].asopen, null), k = k0 && k0.key === key && !(old.editLog || []).some(e => e.at > k0.at && (e.ch || []).some(c => ['acct', 'teeth', 'wt'].includes(c.k))) ? k0 : null;
  let due = 0, list = 0; const asOpen = {}; /* due: by the ledger's rule for this edit; list: by the price list. null: no price */
  for (const p of parts) {
    const pr = await priceLabOrder(db, l, Object.assign({}, d, getUnbilledLabTeeth(d, p, none), { wtid: p.wtid || d.wtid }), acct, A), x = pr.lines[0], ok = !!x && (x.p > 0 || x.b > 0), was = k && k.rows[p.p || ''];
    const now = was ? (await repriceLabLedgerRow(db, l, d, old, p, was, acct, A, S, force, none)).row : { acct, lines: JSON.stringify(pr.lines), sum: ok ? x.amt : 0 };
    asOpen[p.p || ''] = now; list = list === null || !ok ? null : list + x.amt; due = due === null || !ok ? null : due + now.sum;
  }
  ops.push(db.prepare('UPDATE lab_inv SET asopen=? WHERE id=?').bind(due === null ? null : JSON.stringify({ key, at: nowIso(), rows: asOpen }), issued[0].id));
  const wtCh = parts.some(p => Number((findLabPartBefore(old, p) || {}).wtid || old.wtid || 0) !== Number(p.wtid || d.wtid || 0)), away = issued.some(r => r.acct !== acct), acNew = String(old.acct || '') !== String(d.acct || '');
  const teethCh = [...(old.teeth || [])].sort().join() !== [...(d.teeth || [])].sort().join(), diff = due === null || openSum === null || away || issued.some(r => (parseJsonOr(r.lines, []) || []).length > 1) ? null : due - billed - openSum, changed = wtCh || acNew || teethCh, res = { diff, changed, at: facs.map(f => f.at).sort()[0], text: '' };
  if (!changed || (!wtCh && !away && diff === 0)) return res;
  const net = issued.some(r => Number(r.disc) || Number(r.vat)) ? ' (پیش از تخفیف و ارزش افزوده‌ی ردیف)' : '', whole = due === null ? (away ? 'طرف حساب تازه' : 'لیست قیمت') + ' برای این کار قیمت ندارد' : (due !== list ? 'با قیمت واحدی که تا الان مانده، کل کار الان ' + num(due) + net + ' می‌شود؛ ' : '') + 'با لیست قیمت' + (away ? ' طرف حساب تازه' : '') + '، کل کار الان ' + num(list) + net + ' می‌شود';
  const why = [away && acNew ? 'طرف حساب سفارش عوض شد و آنچه فاکتور شده در فاکتور طرف حساب قبلی ماند' : away ? 'طرف حساب سفارش دیگر طرف حساب این فاکتور نیست' : '', wtCh ? 'نوع کار عوض شد' : '', whole].filter(Boolean).join('؛ ');
  return Object.assign(res, { text: head + ' ' + why + sayLabGap(diff, net) + '. برای اصلاح، ' + back + ' و در برگه‌ی فاکتور سفارش «محاسبه‌ی دوباره از لیست قیمت» را بزنید' + (diff > 0 ? '، یا اختلاف را با «ردیف دستی» بنویسید.' : '.') });
}
/* the warnings above propose a manual row for the difference: the manual rows written for the order after the invoice are named, so that the same tooth is not
   billed twice, nor left billed after it is taken off again. Whether a manual row was for this difference is only known to who wrote it */
async function describeManualRowsOfGap(db, l, d, gaps) {
  gaps = gaps.filter(g => g.at); if (!gaps.some(g => g.changed)) return '';
  const at = gaps.map(g => g.at).sort()[0], R = (await db.prepare(`SELECT id, sum FROM lab_inv WHERE lab=? AND st<>'void' AND kind='manual' AND at>=?`).bind(l.id, at).all()).results.filter(r => r.id !== (d.mrj || {}).inv); if (!R.length) return '';
  const num = formatPersianNumber, sum = R.reduce((s, r) => s + (Number(r.sum) || 0), 0), known = gaps.every(g => g.diff !== null), rest = gaps.reduce((s, g) => s + (g.diff || 0), 0) - sum;
  return (gaps.some(g => g.text) ? '' : 'کار الان با فاکتور صادرشده‌ی آن برابر است. ') + 'بعد از این فاکتور ' + num(R.length) + ' ردیف دستی (جمع ' + num(sum) + ') هم برای این سفارش نوشته شده است؛ ' + (!known ? 'اگر برای همین تغییرها بوده، آن را هم حساب کنید.' : 'اگر برای همین تغییرها بوده، ' + (rest > 0 ? 'فقط ' + num(rest) + ' هنوز حساب نشده است.' : rest < 0 ? num(-rest) + ' بیشتر حساب شده است.' : 'چیزی کم نیست.'));
}
/* the money of an order is on the order's account: when the order's own row is priced on another account than before (the account of the order was changed,
   or another account is now found for it), its open manual rows (extra work, return cost) that were on the accounts it leaves go with it, amounts unchanged.
   A manual row in an issued invoice stays there, and a manual row written to another account than the order's (apart) is never moved, not even when the order was on
   that account for a while. The text says what moved and what stayed, so no row is left on another account in silence */
async function moveOpenManualLabRows(db, lid, from, to, A) {
  from = [...new Set(from)].filter(a => a && a !== to); if (!to || !from.length) return '';
  const R = (await db.prepare(`SELECT id, total, fac, acct, apart FROM lab_inv WHERE lab=? AND acct<>? AND st<>'void' AND kind='manual' ORDER BY no`).bind(lid, to).all()).results, now = nowIso();
  const goes = r => !r.fac && !r.apart && from.includes(r.acct), open = R.filter(goes), kept = R.filter(r => r.fac && from.includes(r.acct)), third = R.filter(r => !r.fac && !goes(r));
  const say = (X, t) => X.length ? formatPersianNumber(X.length) + ' ردیف دستی این سفارش (جمع ' + formatPersianNumber(X.reduce((s, r) => s + (Number(r.total) || 0), 0)) + ') ' + t : '', names = X => [...new Set(X.map(r => (A.find(a => a.id === r.acct) || {}).name || '؟'))].map(n => '«' + n + '»').join('، ');
  if (open.length) await db.batch(open.map(r => db.prepare('UPDATE lab_inv SET acct=?, upd=? WHERE id=?').bind(to, now, r.id)));
  return [say(open, 'هم به طرف حساب تازه رفت.'), say(kept, 'در فاکتور صادرشده‌ی طرف حساب قبلی است و همان‌جا ماند.'), say(third, 'روی حساب ' + names(third) + ' است و همان‌جا ماند.')].filter(Boolean).join(' ');
}
const LAB_LEDGER_ROW_SQL = `SELECT i.*, l.no AS lno, l.name AS lname, l.data AS ldata, l.created AS lcreated, l.due AS ldue, l.st AS lst, (SELECT MAX(done_at) FROM lab_step s WHERE s.lab=i.lab) AS last_at FROM lab_inv i LEFT JOIN labs l ON l.id=i.lab`;
const toLabLedgerRow = r => { const d = parseJsonOr(r.ldata, {}) || {}, ln = parseJsonOr(r.lines, []) || [], pt = (d.parts || []).find(p => p.p === r.part);
  return { id: r.id, no: r.no, day: r.day, lab: r.lab, lno: r.lno, lname: r.lname || '', doc: d.doc || '', file: d.file || '', box: d.box || '', shade: d.shade || '', wt: pt ? pt.wt + ' — ' + pt.label : (d.wt || ''), teeth: pt ? pt.teeth : (d.teeth || []), pon: d.pon || [], part: r.part || '', kind: r.kind || '',
    q: ln[0] ? ln[0].q : 0, p: ln[0] ? ln[0].p : 0, t: ln[0] ? ln[0].t : '', lines: ln, mat: r.mat || 0, matinfo: r.matinfo || '', sum: r.sum || 0, dpct: r.dpct || 0, disc: r.disc || 0, vat: r.vat || 0, total: r.total || 0, note: r.note || '', fac: r.fac || null, st: r.st,
    done: d.readyAt || r.last_at || '', created: r.lcreated || '', due: r.ldue || '' }; };
async function listUninvoicedLedgerRows(db, req) {
  const acct = String(req.acct || ''), a = await db.prepare('SELECT * FROM lab_acct WHERE id=?').bind(acct).first(); if (!a) return { ok: false, error: 'طرف حساب را انتخاب کنید.' };
  const W = ["i.acct=?", "i.st<>'void'", "i.fac IS NULL", "COALESCE(i.kind,'')<>'fdisc'"], B = [acct];
  if (isDay(req.from)) { W.push('i.day>=?'); B.push(req.from); } if (isDay(req.to)) { W.push('i.day<=?'); B.push(req.to); }
  const rows = (await db.prepare(`${LAB_LEDGER_ROW_SQL} WHERE ${W.join(' AND ')} ORDER BY i.day, i.no`).bind(...B).all()).results.map(toLabLedgerRow);
  return { ok: true, acct: a, rows, b: await getLabAccountBalance(db, acct) };
}
async function listLabAccountInvoices(db, acct) {
  const a = await db.prepare('SELECT * FROM lab_acct WHERE id=?').bind(acct).first(); if (!a) return { ok: false, error: 'طرف حساب پیدا نشد.' };
  const facs = (await db.prepare(`SELECT f.*, (SELECT COUNT(*) FROM lab_inv i WHERE i.fac=f.id AND COALESCE(i.kind,'')<>'fdisc') AS n FROM lab_fac f WHERE f.acct=? AND f.del=0 ORDER BY f.no DESC`).bind(acct).all()).results;
  const pays = (await db.prepare('SELECT * FROM lab_pay WHERE acct=? AND del=0 ORDER BY day DESC, created DESC').bind(acct).all()).results;
  const chq = pays.filter(p => p.type === 'cheque' || p.method === 'چک').reduce((s, p) => s + p.amount, 0), cash = pays.reduce((s, p) => s + p.amount, 0) - chq;
  const un = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM lab_inv WHERE acct=? AND st<>'void' AND fac IS NULL AND COALESCE(kind,'')<>'fdisc'`).bind(acct).first();
  const issued = facs.reduce((s, f) => s + (f.total || 0), 0);
  return { ok: true, acct: a, facs, pays, chq, cash, issued, rem: issued - chq - cash, un: un.n, unSum: un.s, b: await getLabAccountBalance(db, acct) };
}
async function getLabInvoice(db, id) {
  const f = await db.prepare('SELECT * FROM lab_fac WHERE id=?').bind(String(id || '')).first(); if (!f) return { ok: false, error: 'فاکتور پیدا نشد.' };
  const a = await db.prepare('SELECT * FROM lab_acct WHERE id=?').bind(f.acct).first();
  const rows = (await db.prepare(`${LAB_LEDGER_ROW_SQL} WHERE i.fac=? AND i.st<>'void' AND COALESCE(i.kind,'')<>'fdisc' ORDER BY i.day, i.no`).bind(f.id).all()).results.map(toLabLedgerRow);
  const upto = await db.prepare('SELECT COALESCE(SUM(total),0) s FROM lab_fac WHERE acct=? AND del=0 AND no<=?').bind(f.acct, f.no).first(), pay = await db.prepare('SELECT COALESCE(SUM(amount),0) s FROM lab_pay WHERE acct=? AND del=0').bind(f.acct).first();
  return { ok: true, fac: f, acct: a, rows, set: await getLabSettings(db), rem: upto.s - pay.s };
}
async function summarizeLabLedger(db, req) {
  const acct = String(req.acct || ''), rows = (await db.prepare(`${LAB_LEDGER_ROW_SQL} WHERE i.acct=? AND i.st<>'void' AND COALESCE(i.kind,'')<>'fdisc' ORDER BY i.day`).bind(acct).all()).results.map(toLabLedgerRow), M = {};
  for (const r of rows) { const k = req.by === 'month' ? toEnglishDigits(formatJalaliDate(r.day || '')).slice(0, 7) /* the Jalali month, 1405/08 */ : (r.doc || '—'); M[k] = M[k] || { k, n: 0, teeth: 0, sum: 0 }; M[k].n++; M[k].teeth += (r.teeth || []).length; M[k].sum += r.total; }
  return { ok: true, items: Object.values(M).sort((a, b) => req.by === 'month' ? (a.k < b.k ? 1 : -1) : b.n - a.n) };
}
