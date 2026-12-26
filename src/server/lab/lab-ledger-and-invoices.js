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
  await initLabOfficeTables(db); const S = await getLabSettings(db); if (!Number(S.auto_invoice)) return;
  const r = await createLabLedgerRowsForOrder(db, lid, 'خودکار', false); /* nobody reads the answer here: what it says about the amount goes to «نظارت» */
  if (r && r.warn) await recordLabEvent(db, { _role: 'lab' }, lid, 'mrow', { who: { name: 'خودکار', role: 'lab' }, detail: r.warn });
}

const KEPT_TYPED_LAB_AMOUNT = 'مبلغ این کار دستی نوشته شده بود و عوض نشد؛ اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.';
const KEPT_LAB_AMOUNT_NOTE = 'این طرف حساب برای این کار قیمت ندارد؛ مبلغ قبلی ماند';
const nameLabAccount = (A, id) => '«' + ((A.find(x => x.id === id) || {}).name || '؟') + '»';
const nameLabWork = (d, p) => p.wt || d.wt ? '«' + (p.wt || d.wt) + '»' : 'این کار';
/* the teeth of a part (or of the whole order) that no row of an earlier shape has in an issued invoice; empty: it had teeth and has none now, so it counts no unit */
const getUnbilledLabTeeth = (d, p, billed) => { const teeth = (p.teeth || []).filter(k => !billed.has(k)); return { teeth, empty: (d.teeth || []).length > 0 && (!!p.empty || (!teeth.length && (p.teeth || []).length > 0)) }; };
/* the order as the ledger bills it: its parts, or the whole order as one */
const listBilledLabParts = d => Array.isArray(d.parts) && d.parts.length ? d.parts : [{ p: '', teeth: d.teeth || [], wtid: d.wtid, wt: d.wt, label: '' }];
/* what the rows in issued invoices stand for in the order d: one piece for each row, with the teeth it was written for that are still in the order, each tooth in one piece only.
   A row of the present shape is its part (or the whole order); for a row of an earlier shape (other) the teeth are those of the earlier part, and the work is the work its
   teeth have now (mixed: they are in parts of different works now; wt0: the work the row was written for, when known) */
function listInvoicedLabPieces(d, issued) {
  const parts = listBilledLabParts(d), all = (d.partsOld || []).concat(d.parts || []), here = [...new Set(parts.flatMap(p => p.teeth || []))], taken = new Set();
  return issued.map(r => {
    const own = parts.find(p => p.p === (r.part || '')), src = own || all.filter(p => p.p === (r.part || '')).pop(), had = r.part ? (src || {}).teeth || [] : here, teeth = had.filter(k => here.includes(k) && !taken.has(k)); teeth.forEach(k => taken.add(k));
    const at = own ? [own] : parts.filter(p => (p.teeth || []).some(k => teeth.includes(k))), w = at[0] || parts[0], work = p => Number(p.wtid || d.wtid || 0);
    return { p: r.part || '', label: (src || {}).label || '', teeth, empty: (src || {}).empty || (had.length && !teeth.length) ? 1 : 0, wtid: w.wtid || d.wtid, wt: w.wt || d.wt, other: !own, mixed: at.some(p => work(p) !== work(w)), wt0: own || !src ? 0 : Number(src.wtid) || 0 };
  });
}
/* the amounts of a ledger row in one text: what is kept beside a row (asopen) belongs to exactly these amounts */
const getLabRowKey = r => [r.sum, r.disc, r.mat, r.dpct].map(v => Number(v) || 0).join('|') + '|' + r.lines;
const readLabRowAsOpen = r => { const k = parseJsonOr(r.asopen, null); return k && k.key === getLabRowKey(r) ? k : null; };
/* moein rows (lab_inv): one per order, or one per part. They follow the order's shape; a shape change never
   bills the same teeth twice; 'keep' re-price keeps the agreed unit price.
   After an edit of the order ('keep', or 'list' = priced again from the price list; old = the order's data before the edit) only the order's own line
   (the first) is priced: the extra lines, the typed discount and, with 'keep', a total typed over the lines stay. The same number of units of the same
   work keeps the whole row. true = everything from the price list */
async function writeLabLedgerRows(db, l, d, by, force, old) {
  const S = await getLabSettings(db), A = await listLabAccounts(db); let acct = await findLabOrderAccount(db, l, d, S, A); const lost = !acct;
  /* an edit of an order that has no account now: its money stays on the last account it had, and the amount follows the teeth and the work there, so nothing is missing when an account is set again */
  if (lost && old) acct = await findAccountOfOrderWithoutAccount(db, l, d, S, A);
  if (!acct) return { ok: false, error: 'اول «طرف حساب» این سفارش را در «ویرایش سفارش» تعیین کنید.' };
  if (lost && force === 'list' && Number(old.wtid || 0) === Number(d.wtid || 0)) force = 'keep'; /* taking the account away is no reason to price the row again from the list */
  const isP = Array.isArray(d.parts) && d.parts.length > 0, parts = listBilledLabParts(d);
  const rows = (await db.prepare(`SELECT * FROM lab_inv WHERE lab=? AND st<>'void' AND COALESCE(kind,'')='' ORDER BY no`).bind(l.id).all()).results, ops = [], now = nowIso(); let first = null; const warn = lost ? ['این سفارش الان طرف حساب ندارد؛ مبلغ آن روی آخرین طرف حسابش، ' + nameLabAccount(A, acct) + '، حساب می‌شود. طرف حساب درست را در «ویرایش سفارش» تعیین کنید.'] : [];
  /* the rows of an earlier shape of the order: whole against parts, or (partNo: the parts were divided anew) parts that are no longer there */
  const other = rows.filter(r => isP ? !r.part || (d.partNo && !parts.some(p => p.p === r.part)) : !!r.part), allP = (d.partsOld || []).concat(d.parts || []), billed = new Set();
  /* the accounts the order's money was on before this pricing: those of its open rows (a row returned from an issued invoice is still on the account of that invoice), and the account of the order before the edit */
  const before = old ? await findPreviousLabOrderAccount(db, l, old, S, A) || (rows[0] || {}).acct || '' : '', was = !force ? [] : rows.filter(r => !r.fac).map(r => r.acct).concat(before);
  const gaps = [], teethOf = r => r.part ? (allP.filter(p => p.p === r.part).pop() || {}).teeth || [] : (d.teeth || []).concat(...parts.map(p => p.teeth || [])), rowOf = p => rows.find(r => !other.includes(r) && (r.part || '') === (p.p || ''));
  /* an open row of an earlier part whose teeth belong now to a row that is in an issued invoice: no row can take them over, so it stays when the order is priced again from the list, or by an
     edit that changes neither its teeth, its work nor its account (with such a change it is voided and the difference to the invoice is named) */
  const shapeOf = x => JSON.stringify([x.acct || '', x.doc || '', listBilledLabParts(x).map(p => [Number(p.wtid || x.wtid || 0), [...(p.teeth || [])].sort()])]), untouched = force === true || (!!old && shapeOf(old) === shapeOf(d));
  /* the same when every tooth is in the rows of issued invoices and these were written for fewer units than the work has: a tooth went to another part after the invoice, so no new row would be made for it. Then the row stays when the order is only sent, too */
  const inInvoice = new Set(rows.filter(r => r.fac).flatMap(teethOf)), short = r => { const u = ((parseJsonOr(r.lines, []) || [])[0] || {}).u || 'tooth'; return inInvoice.size > 0 && parts.every(p => (p.teeth || []).every(k => inInvoice.has(k))) && parts.reduce((s, p) => s + countLabBillingUnits(getUnbilledLabTeeth(d, p, new Set()), u), 0) > rows.filter(x => x.fac).reduce((s, x) => s + (Number(((parseJsonOr(x.lines, []) || [])[0] || {}).q) || 0), 0); };
  const staying = force && !untouched ? [] : other.filter(r => !r.fac && r.part && Number(r.total) && ((force && parts.some(p => (rowOf(p) || {}).fac && (p.teeth || []).some(k => teethOf(r).includes(k)))) || short(r))), replaced = other.filter(r => !r.fac && !staying.includes(r));
  if (staying.length && (force === true || !force)) warn.push('ردیف باز این سفارش از تقسیم پیش از شروع دوباره (جمع ' + formatPersianNumber(staying.reduce((s, r) => s + (Number(r.total) || 0), 0)) + ') عوض نشد، چون دندان‌های آن الان جزو ردیفی است که در فاکتور صادرشده است.');
  for (const r of other) if (r.fac || staying.includes(r)) teethOf(r).forEach(k => billed.add(k));
  /* the teeth the present rows did not count until now: those in an issued invoice, and those of the open rows of an earlier shape, which the present rows take over when these are voided */
  const apart = new Set([...billed, ...replaced.flatMap(teethOf)]);
  const priceNew = async p => { const t = getUnbilledLabTeeth(d, p, billed); return priceLabOrder(db, l, Object.assign({}, d, t, { wtid: p.wtid || d.wtid }), acct, A); }, isPriced = pr => pr.lines.some(x => Number(x.p) > 0 || Number(x.b) > 0);
  /* a part that needs a new row: it has none, and it has teeth that are in no issued invoice */
  const fresh = []; for (const p of parts) if (!rowOf(p)) { const t = getUnbilledLabTeeth(d, p, billed), pr = await priceNew(p); if ((billed.size && !t.teeth.length) || (t.empty && !(pr.lines[0] || {}).q)) continue; fresh.push({ p, pr }); }
  /* owner, 2026-12-24: an account without a price for the work keeps the amount, with a warning. The same when the order was started again in another shape: the open
     rows of the earlier shape stay (on the order's account) until the list has a price for every part of the new shape */
  const taking = []; if (force && replaced.length) for (const p of parts) if (rowOf(p) && !rowOf(p).fac) taking.push({ p, pr: await priceNew(p) }); /* rows the teeth of the earlier rows would go to */
  const noPrice = fresh.concat(taking).filter(x => !isPriced(x.pr)), money = replaced.reduce((s, r) => s + (Number(r.total) || 0), 0), noList = noPrice.length > 0 && money > 0, byHand = [];
  /* units written by hand: not the units of the teeth the row was made for (looked at only when no person asked: an edit may have changed the teeth just now) */
  const ownUnits = r => { const a = (parseJsonOr(r.lines, []) || [])[0] || {}; return !force && Number(r.sum) > 0 && !String(r.note || '').includes(KEPT_LAB_AMOUNT_NOTE) && Number(a.q) !== countLabBillingUnits({ teeth: [...new Set(teethOf(r))] }, a.u); };
  for (const r of replaced) if (ownUnits(r) || await isLabRowAgreedByHand(db, r, A)) byHand.push(r);
  /* no person asked for the pricing (the order was sent, or a row is made only when there is none). Earlier rows stay in two cases: rows returned from an invoice beside the row of the later
     teeth, which has only those teeth; and rows with something agreed by hand when only the division into parts is another one (the same teeth, each with the same work). When the list
     gives another amount the answer says so. Else the order is priced here too in its present shape: the work type and the teeth are those of the restart, not of the earlier rows.
     An edit or «محاسبه‌ی دوباره» always prices the present shape */
  const workOf = p => Number((p || {}).wtid || d.wtid || 0), toothWork = (teeth, p) => teeth.map(k => k + ':' + workOf(p)), partOf = r => allP.filter(p => p.p === r.part).pop(), billedNow = parts.flatMap(p => toothWork((p.teeth || []).filter(k => !billed.has(k)), p)).sort().join();
  const sameWork = isP && !!billedNow && replaced.every(r => r.part && (Number(r.sum) > 0 || !teethOf(r).length)) && replaced.flatMap(r => toothWork(teethOf(r), partOf(r))).sort().join() === billedNow;
  const waits = !force && !noList && money > 0 && (parts.some(rowOf) || (byHand.length > 0 && sameWork)), held = noList || waits;
  if (waits) { first = replaced[0].id; const has = rows.filter(r => !(r.fac && other.includes(r))).reduce((s, r) => s + (Number(r.sum) || 0), 0), P = []; for (const p of parts) P.push(await priceNew(p)); const list = P.reduce((s, pr) => s + pr.lines.reduce((t, x) => t + x.amt, 0), 0);
    if (list !== has && P.every(isPriced)) warn.push('ردیف‌های سفارش از تقسیم پیش از شروع دوباره سر جایشان ماندند: جمع ردیف‌های کار ' + formatPersianNumber(has) + ' است و با لیست قیمت الان ' + formatPersianNumber(list) + ' می‌شود' + BEFORE_DISCOUNT_AND_TAX + (billed.size ? '؛ دندان‌هایی که با تقسیم قبلی در فاکتور صادرشده‌اند در این دو عدد نیستند' : '') + '. اگر باید عوض شود، در برگه‌ی فاکتور سفارش «محاسبه‌ی دوباره از لیست قیمت» را بزنید.'); }
  if (!force && !held && byHand.length) warn.push('سفارش با تقسیم دیگری دوباره شروع شده بود و الان با لیست قیمت حساب شد: ' + formatPersianNumber(fresh.reduce((s, x) => { const v = x.pr.lines.reduce((t, y) => t + y.amt, 0); return s + v + Math.round(v * (Number(S.vat) || 0) / 100); }, 0)) + ' به جای ' + formatPersianNumber(money) + '.');
  if (noList) { first = replaced[0].id; warn.push(nameLabAccount(A, acct) + ' برای ' + [...new Set(noPrice.map(x => nameLabWork(d, x.p)))].join(' و ') + ' قیمت ندارد؛ مبلغ قبلی (' + formatPersianNumber(money) + ') عوض نشد. اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.'); }
  if (!waits) for (const r of replaced) {
    if (noList) { const note = String(r.note || ''), kept = note.includes(KEPT_LAB_AMOUNT_NOTE); if (r.acct !== acct || !kept) ops.push(db.prepare('UPDATE lab_inv SET acct=?, note=?, upd=? WHERE id=?').bind(acct, kept ? note : (note ? note + ' — ' : '') + KEPT_LAB_AMOUNT_NOTE, now, r.id)); continue; }
    if (byHand.includes(r)) warn.push('ردیف قبلی این سفارش (' + formatPersianNumber(r.total) + ') باطل شد چون تقسیم بخش‌های آن عوض شده؛ اگر ردیف اضافه، تخفیف یا قیمت توافقی داشت، آن را در ردیف تازه بنویسید.');
    ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, r.id));
  }
  /* rows returned from an issued invoice after the order was edited: the edits are in asopen, the row itself still has the amounts of the invoice */
  const returned = force ? rows.filter(r => !r.fac).map(readLabRowAsOpen).filter(Boolean) : [], open = []; /* open: the parts with a row that is in no invoice, and the row's own line */
  for (const p of parts) {
    const row = rowOf(p), as = row && !row.fac && force && force !== true ? readLabRowAsOpen(row) : null, ex = as ? Object.assign({}, row, as.row) : row;
    if (ex && (!force || ex.fac)) { first = first || ex.id; continue; }
    if (ex) { const r = await repriceLabLedgerRow(db, l, d, old, p, ex, acct, A, S, force, held ? apart : billed, apart); warn.push(...r.warn); first = first || ex.id; open.push(Object.assign({}, p, getUnbilledLabTeeth(d, p, billed), { line: (parseJsonOr(r.row.lines, []) || [])[0] || {}, agreed: await isLabRowAgreedByHand(db, Object.assign({}, ex, r.row), A, true) }));
      if (!r.kept || as) ops.push(db.prepare('UPDATE lab_inv SET acct=?, lines=?, sum=?, disc=?, vat=?, total=?, note=?, asopen=NULL, upd=? WHERE id=?').bind(acct, r.row.lines, r.row.sum, r.row.disc, r.row.vat, r.row.total, r.row.note, now, ex.id));
      else if (ex.acct !== acct || r.row.note !== String(ex.note || '') || r.row.lines !== ex.lines) ops.push(db.prepare('UPDATE lab_inv SET acct=?, lines=?, note=?, upd=? WHERE id=?').bind(acct, r.row.lines, r.row.note, now, ex.id));
      continue; }
    const f = fresh.find(x => x.p === p); if (!f || held) continue;
    const pr = f.pr, sum = pr.lines.reduce((s, x) => s + x.amt, 0), vat = Math.round(sum * (Number(S.vat) || 0) / 100), id = uuid(); if (p.label) pr.lines.forEach(x => { x.t += ' — ' + p.label; });
    open.push(Object.assign({}, p, getUnbilledLabTeeth(d, p, billed), { line: pr.lines[0] || {} }));
    if (force && !isPriced(pr)) warn.push(nameLabAccount(A, acct) + ' برای ' + nameLabWork(d, p) + ' قیمت ندارد؛ ردیف آن با مبلغ ۰ ساخته شد. مبلغ درست را در «دفتر معین فاکتورها» بنویسید.');
    first = first || id; ops.push(db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,part,mat,dpct) VALUES (?,${getNextNumberSql('lab_inv')},?,?,?,?,?,?,0,?,?,'open',?,?,?,?,0,0)`).bind(id, l.id, acct, now, tehranDay(), JSON.stringify(pr.lines), sum, vat, sum + vat, pr.note || '', trimToLength(by, 60) || 'لابراتوار', now, p.p || null));
  }
  const issued = force ? rows.filter(r => r.fac).sort((a, b) => (a.part ? 0 : 1) - (b.part ? 0 : 1)) : []; /* a row of the whole order stands for the teeth no part's row has */
  if (issued.length) {
    const P = listInvoicedLabPieces(d, issued), P0 = old ? listInvoicedLabPieces(old, issued) : [], teeth = x => listBilledLabParts(x).flatMap(p => p.teeth || []).sort().join(), edited = !!old && teeth(old) !== teeth(d);
    for (let i = 0; i < issued.length; i++) gaps.push(await describeIssuedLabRowGap(db, l, d, old, P[i], P0[i], issued[i], acct, A, S, force, ops));
    if (old && !held && P.some(p => p.other)) gaps.push(describeLabShapeGap(d, parts, P, gaps, open, edited));
    /* with the teeth or one part changed, every part whose row differs from the work is named, so the amounts add up */
    if (!old || edited || gaps.some(g => g.changed)) warn.push(...gaps.map(g => g.text).filter(Boolean));
  }
  const hand = (old && await describeManualRowsOfGap(db, l, d, gaps)) || await describeManualRowsOfReturned(db, l, d, returned); if (hand) warn.push(hand);
  if (ops.length) await db.batch(ops);
  const moved = force ? await moveOpenManualLabRows(db, l.id, was, acct, A) : ''; /* moved is part of warn, and alone too: it is no doubt about the amount of the order's row */
  return Object.assign({ ok: true, id: first }, warn.length || moved ? { warn: [...new Set(warn), moved].filter(Boolean).join(' ') } : {}, moved ? { moved } : {});
}
/* the account the order's money is on while no account is found for the order: the last one it had, else that of its latest row. '' when it has no row of its own */
async function findAccountOfOrderWithoutAccount(db, l, d, S, A) {
  const row = await db.prepare(`SELECT acct FROM lab_inv WHERE lab=? AND st<>'void' AND COALESCE(kind,'')='' ORDER BY (fac IS NULL) DESC, no DESC LIMIT 1`).bind(l.id).first(); if (!row) return '';
  return await findPreviousLabOrderAccount(db, l, d, S, A) || row.acct || '';
}
/* the unit price of the row is not in the price list of its account: it was agreed by hand (not so for an amount that stayed because the account has no price).
   any: not in the list of any account, so it is not a price the row brought from an account the order was on before */
async function isAgreedLabPrice(db, r, line, A, any) {
  if (!line || !Number(line.p) || String(r.note || '').includes(KEPT_LAB_AMOUNT_NOTE)) return false; const id = (A.find(x => x.id === r.acct) || {}).plist || 0;
  const lists = (await db.prepare('SELECT id, items FROM lab_plist').all()).results.filter(l => any || Number(l.id) === Number(id));
  return !lists.some(l => (parseJsonOr(l.items, []) || []).some(i => Number(i.p) === Number(line.p)));
}
/* the row is more than its units at the price of the list: a further line, a discount, material, a typed total or an agreed unit price */
async function isLabRowAgreedByHand(db, r, A, any) {
  const ln = parseJsonOr(r.lines, []) || [], amts = ln.reduce((s, x) => s + (Number(x.amt) || 0), 0) + (Number(r.mat) || 0);
  return ln.length > 1 || !!(ln[0] || {}).whole || !!Number(r.disc) || !!Number(r.mat) || (Number(r.sum) || 0) !== amts || isAgreedLabPrice(db, r, ln[0], A, any);
}
/* what a pricing of the order (force, see above) makes of one row of the present shape. Nothing is written here: the caller writes it on an open row; for a row in an
   issued invoice it is only what the row would be now (describeIssuedLabRowGap). kept: the amounts of the row stay, only its account and note may change.
   list: the row's own line at the price of the list, null without a price. typed: a total typed over the lines stayed although the work changed. billed: the teeth that are in an issued invoice; apart: the same before this pricing (teeth of another row that go to
   this one are in apart only). issued: ex stands for a row in an issued invoice; it is only compared, so teeth it has not counted yet are counted here */
async function repriceLabLedgerRow(db, l, d, old, p, ex, acct, A, S, force, billed, apart = billed, issued = false) {
  const warn = [], units = getUnbilledLabTeeth(d, p, billed), pr = await priceLabOrder(db, l, Object.assign({}, d, units, { wtid: p.wtid || d.wtid }), acct, A); if (p.label) pr.lines.forEach(x => { x.t += ' — ' + p.label; });
  /* owner, 2026-12-24: moved to an account that has no price for this work — the row keeps its amount (lines, discount, tax), with a warning, also when it is moved by pricing it
     again from the list (a row returned from an issued invoice of the first account); also at every later change of the
     order while the account has no price for it. The note goes when there is a price */
  const priced = pr.lines.some(x => Number(x.p) > 0 || Number(x.b) > 0), old0 = String(ex.note || ''), noted = old0.includes(KEPT_LAB_AMOUNT_NOTE), note = priced ? old0.split(' — ').filter(t => t !== KEPT_LAB_AMOUNT_NOTE).join(' — ') : old0;
  /* the row's own line against the order before and after the edit: n0 and n1 units, counted by the line's own unit */
  const keep = force === 'keep', x = pr.lines[0], ln = parseJsonOr(ex.lines, []) || [], a = ln[0] || {}, rest = ln.slice(1), mat = Number(ex.mat) || 0, pq = (Number(a.p) || 0) * (Number(a.q) || 0), own = (Number(ex.sum) || 0) - mat - rest.reduce((s, x) => s + (Number(x.amt) || 0), 0);
  const typed = force !== true && own !== (Number(a.amt) || 0) && own !== pq + (Number(a.b) || 0) ? Number(ex.sum) || 0 : null; /* mset sum: not the total of the lines */
  const po = findLabPartBefore(old, p), had0 = getUnbilledLabTeeth(old || d, po || p, apart), n = countLabBillingUnits, u = getLabLineUnit(a, had0, x), n0 = n(had0, u), n1 = n(units, u);
  /* units typed by hand are not kept beside the teeth: after an edit of the teeth the row has as many units as the work, and the answer says so. One amount for the whole work (whole, readTypedLabUnits) stays */
  const stay = (note, list) => ({ kept: true, list, warn, row: { acct, lines: ex.lines, sum: Number(ex.sum) || 0, disc: Number(ex.disc) || 0, vat: Number(ex.vat) || 0, total: Number(ex.total) || 0, note } });
  if (!priced && (noted || ex.acct !== acct)) {
    warn.push(sayKeptLabAmount(A, acct, d, p, ex));
    return stay(noted ? old0 : (old0 ? old0 + ' — ' : '') + KEPT_LAB_AMOUNT_NOTE, null); }
  const dpct = Number(ex.dpct) || 0, list1 = x ? x.p : null; let list = priced ? x.amt : null; /* list1: the unit price of the list */
  if (force !== true) {
    const sameWt = !!po && Number(po.wtid || old.wtid || 0) === Number(p.wtid || d.wtid || 0), other = !!x && !!u && x.u !== u, sameTeeth = [...had0.teeth].sort().join() === [...units.teeth].sort().join(); /* other: the list prices the work by another unit than the row */
    const amount = () => { x.amt = units.empty && !x.q ? 0 : Math.round(x.p * x.q + Number(x.b || 0)); }; /* a part without teeth costs nothing, not even the base fee */
    if (x && rest.length && po && x.u === u) { x.q = Math.max(0, (Number(a.q) || 0) + n1 - n0); amount(); if (priced) list = x.amt; } /* the units may be split over several lines: the own line takes only the difference */
    /* the account had no price, or a price by another unit, and the amount stayed there: it stays here too. Teeth changed in between may be on a manual row by now, so they are not counted: the answer says it */
    const back = keep && priced && typed === null && ln.length > 0 && (noted || ex.acct !== acct), behind = back && !other && !rest.length && Number(a.q) !== n1;
    if (keep && sameWt && n0 === n1 && !(issued && behind) && (typed !== null || ln.length) && (!other || (sameTeeth && n(had0, x.u) === n(units, x.u) && (typed !== null || ex.acct === acct)))) {
      if (behind) { warn.push('مبلغ قبلی (' + formatPersianNumber(ex.total) + ') عوض نشد: ردیف ' + (p.label ? '«' + p.label + '» ' : '') + formatPersianNumber(a.q) + ' واحد دارد و کار الان ' + formatPersianNumber(n1) + ' واحد است. اگر اختلاف با «ردیف دستی» حساب نشده، از «دفتر معین فاکتورها» اصلاح کنید.'); return stay(note, list); }
      if (back && noted && rest.length) warn.push('مبلغ قبلی (' + formatPersianNumber(ex.total) + ') عوض نشد. اگر دندان‌ها در مدتی که طرف حساب قیمت نداشت عوض شده‌اند، از «دفتر معین فاکتورها» اصلاح کنید.');
      if (priced || sameTeeth || u === 'tooth' || u === 'jaw') return stay(note, list);
      warn.push(sayKeptLabAmount(A, acct, d, p, ex)); return Object.assign(stay(note, list), { unfollowed: true }); } /* written by hand for the whole work, and no list says what the teeth cost */
    /* the units and the unit price of the list: the line is by the unit of the list (it was typed where no list said which unit it is) */
    if (keep && other && typed === null && Number(a.q) === x.q && Number(a.p) === x.p) { const r = stay(note, list); r.row.lines = JSON.stringify([Object.assign({}, a, { u: x.u, whole: undefined })].concat(rest)); return r; }
    /* a unit price by tooth says nothing about a price by jaw or by item: the amount stays, with a warning */
    if (keep && other && typed === null) { warn.push('لیست قیمت ' + nameLabAccount(A, acct) + ' برای ' + nameLabWork(d, p) + ' قیمت ' + nameLabUnit(x.u) + ' دارد و این ردیف قیمت ' + nameLabUnit(u) + '؛ مبلغ قبلی (' + formatPersianNumber(ex.total) + ') عوض نشد. اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.'); return Object.assign(stay(note, list), { otherUnit: true }); }
    if (keep && other) { warn.push(KEPT_TYPED_LAB_AMOUNT); return Object.assign(stay(note, list), { typed: true }); } /* a typed total: the line keeps its unit price with its unit */
    if (keep && a.t !== undefined && x) { x.p = Number(a.p) || 0; if (sameWt) x.b = Number(a.q) || Number(a.amt) ? Math.round((Number(a.amt) || 0) - pq) : Number(a.b) || 0; amount(); }
    else if (keep && !x) pr.lines = ln.slice(0, 1);
    else if (!x && rest.length) pr.lines = [{ t: trimToLength(p.wt || d.wt, 120) || 'ردیف', q: 1, u: 'item', p: 0, b: 0, amt: 0 }]; /* no price in the list: the first line stays the order's own */
    pr.lines = pr.lines.concat(rest);
    /* more units came or went than by this edit (teeth of an earlier edit that were not counted, or units typed by hand before the list): said, because they may be on a manual row or agreed */
    const q0 = Number(a.q) || 0, name = p.label ? '«' + p.label + '» ' : '', moved = priced && old && ln.length > 0 && typed === null && !other && n1 !== n0, sums = q0 + rest.reduce((s, y) => s + (Number(y.q) || 0), 0);
    if (moved && keep && !rest.length && x.q === q0) warn.push('ردیف ' + name + 'این سفارش از قبل ' + formatPersianNumber(q0) + ' واحد داشت، به اندازه‌ی کار الان؛ مبلغ آن عوض نشد. اگر این تعداد برای دندان‌های قبلی توافق شده بود، از «دفتر معین فاکتورها» اصلاح کنید.');
    /* one unit at a price the list does not have, for an order without teeth or beside further lines: it may be one amount for the whole work, which nobody can tell from the units */
    else if (moved && keep && x.q > q0 && q0 === 1 && Number(a.p) !== list1 && (rest.length ? n0 > 1 : !had0.teeth.length && !had0.empty)) warn.push('قیمت دستی ردیف ' + name + '(' + formatPersianNumber(a.p) + ') قیمت هر واحد حساب شد و الان ' + formatPersianNumber(x.q) + ' واحد است. اگر مبلغ کل کار بود، از «دفتر معین فاکتورها» اصلاح کنید.');
    /* neither the own line nor all lines together had the units of the work before this edit */
    else if (moved && rest.length && x.q !== q0 && q0 !== n0 && sums !== n0) warn.push('تعداد واحد ردیف ' + name + 'با تعداد کار یکی نبود؛ فقط اختلاف همین ویرایش حساب شد و از ' + formatPersianNumber(q0) + ' به ' + formatPersianNumber(x.q) + ' رسید. اگر درست نیست، از «دفتر معین فاکتورها» اصلاح کنید.');
    else if (priced && old && ln.length && !rest.length && typed === null && !other && x.q - q0 !== n1 - n0) warn.push('تعداد واحد ردیف ' + name + 'این سفارش از ' + formatPersianNumber(q0) + ' به ' + formatPersianNumber(x.q) + ' رسید، نه فقط به اندازه‌ی این ویرایش. اگر تعداد قبلی توافقی بود یا دندانی با «ردیف دستی» حساب شده است، از «دفتر معین فاکتورها» اصلاح کنید.');
    if (!keep && a.whole && priced && other) warn.push('مبلغ دستی قبلی این کار (' + formatPersianNumber(a.amt) + ') کنار رفت و از لیست قیمت حساب شد.');
    if (typed !== null) warn.push(keep ? KEPT_TYPED_LAB_AMOUNT : 'مبلغ دستی قبلی این کار (' + formatPersianNumber(typed) + ') کنار رفت و از لیست قیمت حساب شد.');
  }
  /* the discount typed on the row. When the row gets smaller than it (a part lost its teeth), the rest is kept in the own line (cut) and comes back with the teeth, as long as nobody wrote another discount */
  const had = Number(ex.disc) || 0, off = force === true || dpct ? 0 : Number(a.cut) > had && had === (Number(ex.sum) || 0) ? Number(a.cut) : had;
  const sum = keep && typed !== null ? typed : pr.lines.reduce((s, x) => s + x.amt, 0) + mat, disc = dpct ? Math.round(sum * dpct / 100) : Math.min(sum, off), vat = Math.round((sum - disc) * (Number(S.vat) || 0) / 100);
  if (pr.lines.length) { const x0 = Object.assign({}, pr.lines[0]); delete x0.cut; if (off > disc && !dpct) x0.cut = off; pr.lines[0] = x0; }
  if (had > disc && !dpct && force !== true) warn.push('تخفیف نوشته‌شده‌ی ردیف ' + (p.label ? '«' + p.label + '» ' : '') + '(' + formatPersianNumber(off) + ') از مبلغ تازه‌ی آن بیشتر است و الان ' + formatPersianNumber(disc) + ' حساب شد؛ با برگشتن دندان‌ها تخفیف هم برمی‌گردد.');
  /* the same account, no price for the work: the amount could not follow the order, so the answer says what the row is now */
  if (!priced) warn.push(nameLabAccount(A, acct) + ' برای ' + nameLabWork(d, p) + ' قیمت ندارد؛ مبلغ ردیف ' + (sum - disc + vat === (Number(ex.total) || 0) ? '(' + formatPersianNumber(ex.total) + ') عوض نشد' : 'از ' + formatPersianNumber(ex.total) + ' به ' + formatPersianNumber(sum - disc + vat) + ' رسید') + '. مبلغ درست را در «دفتر معین فاکتورها» بنویسید.');
  return { kept: false, list, warn, typed: keep && typed !== null, row: { acct, lines: JSON.stringify(pr.lines), sum, disc, vat, total: sum - disc + vat, note: pr.note || note } };
}
const sayKeptLabAmount = (A, acct, d, p, r) => nameLabAccount(A, acct) + ' برای ' + nameLabWork(d, p) + ' قیمت ندارد؛ مبلغ قبلی (' + formatPersianNumber(r.total) + ') عوض نشد. اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.';
/* the unit of the row's own line (units: the teeth it is for; x: the line of the price list). As many units as teeth, typed where no list gave the line a unit, are teeth */
const getLabLineUnit = (a, units, x) => a.u === 'item' && !a.whole && Number(a.q) > 1 && Number(a.q) === countLabBillingUnits(units, 'tooth') && (x || {}).u !== 'item' ? 'tooth' : a.u || (x || {}).u;
/* the work of an order's row: n counts its units, x is the line of the price list for it (none without a list). null for a row that is not an order's own */
async function getLabRowWork(db, r) {
  const l = r.lab && !r.kind ? await db.prepare('SELECT * FROM labs WHERE id=?').bind(r.lab).first() : null; if (!l) return null;
  const d = parseJsonOr(l.data, {}) || {}, parts = (d.partsOld || []).concat(d.parts || []), partOf = id => parts.filter(p => p.p === id).pop(), p = r.part && partOf(r.part) || { teeth: d.teeth || [] };
  const billed = new Set((await db.prepare(`SELECT part FROM lab_inv WHERE lab=? AND id<>? AND fac IS NOT NULL AND st<>'void' AND COALESCE(kind,'')='' AND part IS NOT NULL`).bind(l.id, r.id).all()).results.flatMap(x => (partOf(x.part) || {}).teeth || []));
  const units = getUnbilledLabTeeth(d, p, billed), x = (await priceLabOrder(db, l, Object.assign({}, d, units, { wtid: p.wtid || d.wtid }), r.acct, await listLabAccounts(db))).lines[0];
  return { n: v => countLabBillingUnits(units, v), x };
}
/* what getLabLineBase needs to know: the unit price and the base fee «پایه» of the list (else of the line itself), and whether the work has several units of the list */
const getLabBaseRule = ({ n, x }, line) => { const several = x ? x.u !== 'item' && n(x.u) > 1 : n('tooth') > 1; return { several, list: !!x, p: x ? x.p : several ? null : Number(line.p) || 0, b: Number((x || line).b) || 0 }; };
/* the base fee that belongs to q units at the unit price p, typed on the own line of a row (line: as it was before). It stays with units at a unit price; free work has none, nor has one amount for
   the whole work: one unit for several at another price than the list's, or one unit that costs no less than the unit price and the base fee together. It comes back with the price of the list.
   The invoice sheet of the page counts the same (lab-invoice-sheet.js) */
function getLabLineBase(rule, line, q, p) {
  if (!q || !p || (q === 1 && (rule.several ? p !== rule.p : rule.b > 0 && p >= rule.p + rule.b))) return 0;
  return Number(line.b) || (rule.list && p === rule.p && (line.whole || !Number(line.q) || !Number(line.p)) ? rule.b : 0);
}
/* q units at the unit price p, typed by hand on the own line of an order's row (line: as it was before; rest: the further lines). u: the unit. With a price list by another unit the line takes that
   unit when the typed units or the price are of it; without a list as many units as teeth are teeth. whole: one amount for the whole work, so its unit is «item» and it is never multiplied by teeth:
   no unit at all (free work), or one unit for several teeth at another price than the list's, unless the units are split over the lines. b: getLabLineBase */
async function readTypedLabUnits(db, r, line, q, p, rest) {
  const w = await getLabRowWork(db, r); if (!w) return {}; const { n, x } = w, rule = getLabBaseRule(w, line), b = getLabLineBase(rule, line, q, p);
  const was = Number(line.q) || 0, split = rest.length > 0 && q + rest.reduce((s, y) => s + (Number(y.q) || 0), 0) === n('tooth') && !(rule.b > 0 && p >= Number(rule.p) + rule.b); let u = line.u;
  if (x) { if (x.u !== u && (q === n(x.u) || p === x.p || (!split && q !== n(u) && q !== was))) u = x.u; }
  else if (!split && q === n('tooth') && (q !== n(u) || (!was && !Number(line.p)))) u = 'tooth';
  else if (!split && q !== n(u) && u === 'item' && q === n('jaw')) u = 'jaw';
  const several = n('tooth') > 1 && (!x || x.u !== 'item') && (u === 'item' || n(u) > 1);
  if (!split && (!q || (q === 1 && (several ? !x || p !== x.p : rule.b > 0 && p >= Number(rule.p) + rule.b)))) return { u: 'item', whole: 1, b };
  return { u, whole: undefined, b };
}
const nameLabUnit = u => ({ tooth: '«هر دندان»', jaw: '«هر فک»' })[u] || '«کل کار»';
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
   it were open» is kept beside the invoiced one (column asopen) and every edit prices it by the ledger's own rule. An
   edit made before it was kept is found by the account of the order or its list of edits, and another work type since the row was written by the row's earlier part;
   then the row starts from the price list. p, po: what the row stands for in the order now and before the edit (listInvoicedLabPieces). When the order was started again in
   another shape the teeth of the row keep its own prices, and later teeth are on the open rows, so nothing is counted twice. The amounts are of
   the lines, before the discount and value-added tax of the row. Gives { text, diff (null: not known), changed, at (time of the invoice), row (as if open) } */
async function describeIssuedLabRowGap(db, l, d, old, p, po, ex, acct, A, S, force, ops) {
  const num = formatPersianNumber, none = new Set(), fac = await db.prepare('SELECT no, at FROM lab_fac WHERE id=?').bind(ex.fac).first() || { no: 0, at: '' };
  const head = 'ردیف ' + (p.label ? '«' + p.label + '» ' : '') + 'این سفارش در فاکتور صادرشده‌ی شماره‌ی ' + num(fac.no) + ' است و عوض نشد (' + num(ex.total) + ')' + (p.other ? '؛ سفارش بعد از آن با تقسیم دیگری دوباره شروع شده است.' : '.');
  if (!old) return { text: head + ' برای حساب دوباره از لیست قیمت، اول ردیف را از فاکتور برگردانید.' };
  /* since: the invoice after which the order first differed from the row. The row may have been returned and invoiced again unchanged: a manual row written before that is for the same difference */
  const k = readLabRowAsOpen(ex), since = (k && k.since) || fac.at, acct0 = await findPreviousLabOrderAccount(db, l, old, S, A) || ex.acct, dP = Object.assign({}, d, { parts: [p] }), oP = Object.assign({}, old, { parts: [po] }), ln = parseJsonOr(ex.lines, []) || [], a = ln[0] || {}, plain = a.u === 'item' && !a.whole && Number(a.q) > 1 && ((await priceLabOrder(db, l, Object.assign({}, old, { teeth: po.teeth, wtid: po.wtid || old.wtid }), ex.acct, A)).lines[0] || {}).u !== 'item', unit = plain ? 'tooth' : a.u || 'tooth', n = (dd, pp) => countLabBillingUnits(getUnbilledLabTeeth(dd, pp, none), unit);
  /* plain: several units typed where no list gave the line a unit are compared with the teeth */
  const one = ln.length === 1, q1 = n(d, p), q0 = a.whole ? q1 : one ? Number(a.q) || 0 : n(old, po); /* several lines may share the units: then the units before this edit count */
  /* the units of the invoiced line were not those of the order although no tooth was changed since the invoice and the order was not started again: they were typed by hand, so no amount is named, until the
     work has the units of the invoice (one unit may be an amount for the whole work) */
  const unsure = !(q0 > 1 && q0 === q1) && (k ? !!k.unsure : one && !a.whole && q0 !== n(old, po) && !(old.partsOld || []).length && !(old.editLog || []).some(e => e.at > fac.at && (e.ch || []).some(c => c.k === 'teeth')));
  const wtCh = Number(po.wtid || 0) !== Number(p.wtid || 0), acNew = String(old.acct || '') !== String(d.acct || ''), acCh = acNew && ex.acct !== acct;
  const again = p.other && (k ? k.wtid : po.wt0) && Number(k ? k.wtid : po.wt0) !== Number(po.wtid || 0); /* started again in another shape with another work type: priced from the list, as an open row is */
  let was = Object.assign({}, ex, k ? k.row : {});
  if (was.acct !== acct0 || again || (old.editLog || []).some(e => e.at > (k ? k.at : fac.at) && (e.ch || []).some(c => c.k === 'wt'))) was = Object.assign(was, (await repriceLabLedgerRow(db, l, oP, oP, po, was, acct0, A, S, 'list', none)).row);
  const teethOf = (dd, pp) => getUnbilledLabTeeth(dd, pp, none).teeth.length, r = await repriceLabLedgerRow(db, l, dP, oP, p, was, acct, A, S, force, none, none, true), now = r.row, moved = n(old, po) !== n(d, p) || ((!!r.otherUnit || unsure) && teethOf(old, po) !== teethOf(d, p)), res = { diff: null, changed: wtCh || acNew || moved || now.sum !== was.sum || !!r.unfollowed, at: since, later: since < fac.at, row: now, text: '', kept: wtCh || acNew ? (force === 'keep' ? 1 : 0) : (k && k.kept) || 0 }; /* kept: the unit price stayed (lab reception) through another work type or account */
  const touched = wtCh || moved || !!(k && k.touched); /* the teeth or the work are not those of the invoice's time */
  ops.push(db.prepare('UPDATE lab_inv SET asopen=? WHERE id=?').bind(JSON.stringify({ key: getLabRowKey(ex), at: nowIso(), since, wtid: Number(p.wtid || 0), kept: res.kept, unsure: unsure ? 1 : undefined, touched: touched ? 1 : undefined, row: now }), ex.id));
  const net = Number(ex.disc) || Number(ex.vat) ? BEFORE_DISCOUNT_AND_TAX : '';
  /* the teeth of one invoiced row are in parts of different works now: no unit price of the row fits them all, so only the price of the list is named */
  if (p.mixed || po.mixed) { let list = 0; for (const q of listBilledLabParts(d)) { const teeth = (q.teeth || []).filter(x => p.teeth.includes(x)); if (!teeth.length) continue; const pr = await priceLabOrder(db, l, Object.assign({}, d, { teeth, wtid: q.wtid || d.wtid }), acct, A); list = list === null || !pr.lines.length ? null : list + pr.lines[0].amt; }
    return Object.assign(res, { text: head + ' دندان‌های این ردیف الان در بخش‌هایی با نوع کار متفاوت‌اند' + (list === null ? '' : '؛ با لیست قیمت الان ' + num(list) + net + ' می‌شوند') + '. اگر باید عوض شود، ردیف را از فاکتور برگردانید و در برگه‌ی فاکتور آن «محاسبه‌ی دوباره از لیست قیمت» را بزنید.' }); }
  const diff = r.list === null || r.typed || r.otherUnit || unsure ? null : now.sum - (Number(ex.sum) || 0), changed = res.changed; res.diff = diff;
  if (ex.acct === acct && !diff && !(changed && (wtCh || diff === null) && (!unsure || touched))) return res;
  const units = q0 === q1 ? '' : one ? 'فاکتور ' + num(q0) + ' واحد دارد و کار الان ' + num(q1) + ' واحد است' : 'کار پیش از این ویرایش ' + num(q0) + ' واحد بود و الان ' + num(q1) + ' واحد است';
  /* another account: the whole row is on the invoice of the first account, so the difference is not written as a manual row */
  if (ex.acct !== acct) { const own = getOwnLabAmount(Object.assign({}, ex, now));
    return Object.assign(res, { diff: null, text: head + ' ' + [acCh ? 'طرف حساب سفارش عوض شد و این ردیف در فاکتور طرف حساب قبلی ماند' : 'طرف حساب سفارش دیگر طرف حساب این فاکتور نیست', wtCh ? 'نوع کار عوض شد' : '', units, r.list !== null && !r.otherUnit && !unsure && own !== r.list ? 'با قیمت واحد همین ردیف ' + num(own) + net + ' می‌شود' : '', r.list === null ? 'طرف حساب تازه برای این کار قیمت ندارد' : 'با لیست قیمت طرف حساب تازه ' + num(r.list) + net + ' می‌شود'].filter(Boolean).join('؛ ')
      + '. برای اصلاح، ردیف را از فاکتور برگردانید و در برگه‌ی فاکتور آن «محاسبه‌ی دوباره از لیست قیمت» را بزنید' + (r.list === null ? '؛ به طرف حساب تازه می‌رود و مبلغش می‌ماند.' : '.') }); }
  const why = [wtCh ? 'نوع کار عوض شد' : again ? 'نوع کار در شروع دوباره عوض شده است' : '', units, r.typed || (a.whole && r.list !== null) ? 'مبلغ این ردیف دستی نوشته شده بود' : unsure ? 'تعداد واحد این ردیف دستی نوشته شده بود' : r.otherUnit ? 'لیست قیمت برای این کار قیمت با واحد دیگری دارد' : r.list === null ? 'لیست قیمت برای این کار قیمت ندارد' : ''].filter(Boolean).join('؛ ') || (diff ? 'اختلاف کار با این فاکتور مانده است' : '');
  return Object.assign(res, { text: head + (why ? ' ' + why : '') + sayLabGap(diff, net) + '. برای اصلاح، ردیف را از فاکتور برگردانید و در «دفتر معین» درست کنید' + (diff > 0 ? '، یا اختلاف را با «ردیف دستی» بنویسید.' : '.') });
}
const BEFORE_DISCOUNT_AND_TAX = ' (پیش از تخفیف و ارزش افزوده‌ی ردیف)';
const sayLabGap = (diff, net) => diff ? '؛ ' + formatPersianNumber(Math.abs(diff)) + net + (diff > 0 ? ' هنوز حساب نشده است' : ' بیشتر حساب شده است') : '';
/* the order was started again in another shape after its row was put in an issued invoice. Every tooth is on the invoiced rows (pieces, gaps) or on the open rows of the later teeth
   (open), but the base fee and the units by jaw are billed once for each row, so with another division they may be billed more or fewer times than the present shape has. The later teeth have the price of their own row: only what is billed twice counts, and,
   when lab reception kept the unit price through another work type or account, how far the row of the later teeth (priced from the list) is from that price */
function describeLabShapeGap(d, parts, pieces, gaps, open, edited) {
  const res = { diff: 0, changed: edited, at: gaps.map(g => g.at).sort()[0], text: '' }; let price = 0; if (gaps.some(g => g.diff === null || ((parseJsonOr(g.row.lines, []) || [])[0] || {}).whole)) return res;
  const work = p => Number(p.wtid || d.wtid || 0), lines = gaps.map(g => (parseJsonOr(g.row.lines, []) || [])[0] || {});
  for (const wt of new Set(pieces.map(work))) {
    const a = lines[pieces.findIndex(p => work(p) === wt)], o = (open.find(p => work(p) === wt) || {}).line || a, count = X => { const q = X.filter(p => work(p) === wt).map(p => countLabBillingUnits(p, a.u || 'tooth')); return [q.reduce((s, v) => s + v, 0), q.filter(Boolean).length]; };
    const now = count(parts), inv = count(pieces), later = count(open), kept = gaps.some((g, i) => work(pieces[i]) === wt && g.kept) && !open.some(p => work(p) === wt && p.agreed);
    ['p', 'b'].forEach((k, i) => { const own = Math.min(later[i], Math.max(0, now[i] - inv[i])); res.diff += Math.round((now[i] - inv[i] - own) * (Number(a[k]) || 0) - (later[i] - own) * (Number(o[k]) || 0)); if (kept) price += Math.round(own * ((Number(a[k]) || 0) - (Number(o[k]) || 0))); });
  }
  const why = [res.diff ? '«پایه»ی قیمت یا واحد فک در ردیف‌ها به تعداد دیگری آمده است' : '', price ? 'ردیف باز دندان‌های بعدی قیمت واحد دیگری از بقیه‌ی کار دارد' : ''].filter(Boolean).join(' و '); res.diff += price;
  if (why) res.text = 'تقسیم سفارش بعد از فاکتور عوض شده: ' + why + sayLabGap(res.diff, gaps.some(g => Number(g.row.disc) || Number(g.row.vat)) ? BEFORE_DISCOUNT_AND_TAX : '') + '. برای اصلاح، ردیف‌ها را از فاکتور برگردانید و در برگه‌ی فاکتور سفارش «محاسبه‌ی دوباره از لیست قیمت» را بزنید.';
  return res;
}
/* the warnings above propose a manual row for the difference: the manual rows written for the order after the invoice are named, so that the same tooth is not
   billed twice, nor left billed after it is taken off again. Whether a manual row was for this difference is only known to who wrote it */
async function describeManualRowsOfGap(db, l, d, gaps) {
  gaps = gaps.filter(g => g.at); if (!gaps.some(g => g.changed)) return '';
  const at = gaps.map(g => g.at).sort()[0], R = await listManualLabRowsSince(db, l, d, at); if (!R.length) return '';
  const num = formatPersianNumber, sum = R.reduce((s, r) => s + (Number(r.sum) || 0), 0), known = gaps.every(g => g.diff !== null), rest = gaps.reduce((s, g) => s + (g.diff || 0), 0) - sum;
  return (gaps.some(g => g.text) ? '' : 'کار الان با فاکتور صادرشده‌ی آن برابر است. ') + (gaps.some(g => g.later) ? 'از فاکتور اول این کار تا الان ' : 'بعد از این فاکتور ') + num(R.length) + ' ردیف دستی (جمع ' + num(sum) + ') هم برای این سفارش نوشته شده است؛ ' + (!known ? 'اگر برای همین تغییرها بوده، آن را هم حساب کنید.' : 'اگر برای همین تغییرها بوده، ' + (rest > 0 ? 'فقط ' + num(rest) + ' هنوز حساب نشده است.' : rest < 0 ? num(-rest) + ' بیشتر حساب شده است.' : 'چیزی کم نیست.'));
}
/* a row returned from its invoice is priced again after the order was edited: the manual rows written since that invoice may be for the same difference, which is now in the row too */
async function describeManualRowsOfReturned(db, l, d, returned) {
  const at = returned.map(k => k.since).filter(Boolean).sort()[0]; if (!at) return '';
  const R = (await listManualLabRowsSince(db, l, d, at)); if (!R.length) return '';
  return 'بعد از فاکتور قبلی این سفارش ' + formatPersianNumber(R.length) + ' ردیف دستی (جمع ' + formatPersianNumber(R.reduce((s, r) => s + (Number(r.sum) || 0), 0)) + ') هم نوشته شده و سر جایش است؛ اگر برای همین تغییرها بوده، الان دو بار حساب شده است: آن را از «دفتر معین» حذف کنید.';
}
/* the manual rows written for the order since then, without the cost of its return */
const listManualLabRowsSince = async (db, l, d, at) => (await db.prepare(`SELECT id, sum FROM lab_inv WHERE lab=? AND st<>'void' AND kind='manual' AND at>=?`).bind(l.id, at).all()).results.filter(r => r.id !== (d.mrj || {}).inv);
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
