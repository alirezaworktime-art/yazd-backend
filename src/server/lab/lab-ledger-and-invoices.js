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
   for the work type (an order in parts: for the work of none of its parts): the supervisor issues it by hand. The order's readyAt is stamped before the invoice; an error there is swallowed. */
async function createAutomaticLabLedgerRows(db, lid) {
  try {
    await initLabOfficeTables(db); const S = await getLabSettings(db); if (!Number(S.auto_invoice)) return;
    const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(lid || '')).first(); if (!l) return;
    const d = parseJsonOr(l.data, {}) || {}, A = await listLabAccounts(db), acct = await findLabOrderAccount(db, l, d, S, A);
    if (acct && !(await db.prepare(`SELECT 1 x FROM lab_inv WHERE lab=? AND st<>'void' LIMIT 1`).bind(l.id).first())) { let priced = false; for (const p of Array.isArray(d.parts) && d.parts.length ? d.parts : [d]) if ((await priceLabOrder(db, l, Object.assign({}, d, { wtid: p.wtid || d.wtid }), acct, A)).lines.length) { priced = true; break; }
      if (!priced) return; }
  } catch (e) { console.error('fix7c inv', e && e.message); }
  try { const l = await db.prepare('SELECT id, data FROM labs WHERE id=?').bind(String(lid || '')).first(); if (l) { const d = parseJsonOr(l.data, {}) || {}; d.readyAt = nowIso(); await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), l.id).run(); } } catch (e) { }
  await initLabOfficeTables(db); const S = await getLabSettings(db); if (!Number(S.auto_invoice)) return;
  const r = await createLabLedgerRowsForOrder(db, lid, 'خودکار', false); /* nobody reads the answer here: what it says about the amount goes to «نظارت» */
  if (r && r.warn) await recordLabEvent(db, { _role: 'lab' }, lid, 'mrow', { who: { name: 'خودکار', role: 'lab' }, detail: r.warn });
}

const KEPT_LAB_AMOUNT_NOTE = 'این طرف حساب برای این کار قیمت ندارد؛ مبلغ قبلی ماند';
/* what is said about the amount of an open row that does not simply follow the edit: what happened, and the amount from and to (the row itself is written by writeLabLedgerRows) */
const sayLabRowAmount = (why, from, to) => why + '؛ مبلغ ' + (Number(from) === Number(to) ? 'ردیف (' + formatPersianNumber(to) + ') عوض نشد' : 'از ' + formatPersianNumber(from) + ' به ' + formatPersianNumber(to) + ' رسید') + '. اگر درست نیست، از «دفتر معین فاکتورها» اصلاح کنید.';
const nameLabUnit = u => ({ tooth: '«هر دندان»', jaw: '«هر فک»' })[u] || '«کل کار»';
/* moein rows (lab_inv): one per order, or one per part. They follow the order's shape; a shape change never
   bills the same teeth twice; 'keep' re-price keeps the agreed unit price.
   After an edit of the order ('keep', or 'list' = priced again from the price list; old = the order's data before the edit) only the order's own line
   (the first) is priced: the extra lines, the typed discount and, with 'keep', a total typed over the lines stay. The same number of units of the same
   work keeps the whole row. true = everything from the price list */
async function writeLabLedgerRows(db, l, d, by, force, old) {
  const S = await getLabSettings(db), A = await listLabAccounts(db), acct = await findLabOrderAccount(db, l, d, S, A);
  if (!acct) return { ok: false, error: 'اول «طرف حساب» این سفارش را در «ویرایش سفارش» تعیین کنید.' };
  const acct0 = old ? await findLabOrderAccount(db, l, old, S, A) : acct; /* the account before the edit */
  const isP = Array.isArray(d.parts) && d.parts.length > 0, parts = isP ? d.parts : [{ p: '', teeth: d.teeth || [], wtid: d.wtid, label: '' }];
  const rows = (await db.prepare(`SELECT * FROM lab_inv WHERE lab=? AND st<>'void' AND COALESCE(kind,'')=''`).bind(l.id).all()).results, ops = [], now = nowIso(); let first = null; const warn = [];
  const other = rows.filter(r => isP ? !r.part : !!r.part), allP = (d.partsOld || []).concat(d.parts || []), billed = new Set();
  for (const r of other) if (r.fac) (r.part ? ((allP.filter(p => p.p === r.part).pop() || {}).teeth || []) : (d.teeth || [])).forEach(k => billed.add(k));
  const rowOf = p => rows.find(r => !other.includes(r) && (r.part || '') === (p.p || '')), teethOf = p => (p.teeth || []).filter(k => !billed.has(k)), priceOf = p => priceLabOrder(db, l, Object.assign({}, d, { teeth: teethOf(p), wtid: p.wtid || d.wtid }), acct, A), isPriced = pr => pr.lines.some(x => Number(x.p) > 0 || Number(x.b) > 0);
  /* the row of a part is what the price list gives for the part as it was before the edit: no amount, discount, material or note was written by hand */
  const isPlainRow = async (r, p) => { const q = (old.parts || []).find(x => x.p === p.p), ln = parseJsonOr(r.lines, []) || [], a = ln[0] || {}; if (!q || ln.length !== 1 || r.disc || r.dpct || r.mat || r.matinfo || r.note || Number(r.sum) !== Number(a.amt)) return false;
    const x = (await priceLabOrder(db, l, Object.assign({}, old, { teeth: teethOf(q), wtid: q.wtid || old.wtid }), acct0, A)).lines[0]; return !!x && r.acct === acct0 && ['q', 'u', 'p', 'b', 'amt'].every(k => (x[k] || 0) === (a[k] || 0)); };
  const keepAmount = (R, p) => { for (const r of R) { const t = String(r.note || ''), has = t.includes(KEPT_LAB_AMOUNT_NOTE); if (r.acct !== acct || !has) ops.push(db.prepare('UPDATE lab_inv SET acct=?, note=?, upd=? WHERE id=?').bind(acct, has ? t : (t ? t + ' — ' : '') + KEPT_LAB_AMOUNT_NOTE, now, r.id)); } first = first || R[0].id;
    warn.push('«' + ((A.find(x => x.id === acct) || {}).name || '') + '» برای ' + (p.wt || d.wt ? '«' + (p.wt || d.wt) + '»' : 'این کار') + ' قیمت ندارد؛ مبلغ قبلی (' + formatPersianNumber(R.reduce((s, r) => s + (Number(r.total) || 0), 0)) + ') عوض نشد. اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.'); };
  /* the order was started again in another shape (parts, or whole). Its open rows of the earlier shape give way to rows of the new one. They stay
     - when nothing is priced now (force false) and there is a row of the new shape already: that row was made while they were in an invoice, for the other teeth only
     - when the account has no price for a new row: that would be a row of 0, so they keep their amount (the same owner's decision as below) until there is a price */
  const earlier = other.filter(r => !r.fac && (force || !parts.some(rowOf))), unpriced = []; if (earlier.some(r => Number(r.total) > 0)) for (const p of parts) if (!rowOf(p) && !isLabPartEmptied(d, p) && (!billed.size || teethOf(p).length) && !isPriced(await priceOf(p))) unpriced.push(p);
  const gone = unpriced.length ? [] : earlier; if (unpriced.length) keepAmount(earlier, unpriced[0]);
  for (const r of gone) { const ln = parseJsonOr(r.lines, []) || [], amts = ln.reduce((s, x) => s + (Number(x.amt) || 0), 0) + (Number(r.mat) || 0);
      if (ln.length > 1 || Number(r.disc) || Number(r.mat) || (Number(r.sum) || 0) !== amts) warn.push('ردیف قبلی این سفارش (' + formatPersianNumber(r.total) + ') باطل شد چون تقسیم بخش‌های آن عوض شده؛ ردیف اضافه، تخفیف یا مبلغ دستی آن را در ردیف تازه بنویسید.');
      ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, r.id)); }
  for (const p of parts) {
    const ex = rowOf(p), left = isP && isLabPartEmptied(d, p); if (ex && (!force || ex.fac)) { first = first || ex.id; continue; }
    /* a part whose teeth were all taken off: it gets no row, and a row with nothing written by hand (what the price list gave) goes; so does any row priced again from the list (below). A row that
       costs nothing is not priced again by an edit; another row stays, and every edit says that it is still billed */
    if (left && ex && old && await isPlainRow(ex, p)) { ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, ex.id)); continue; }
    if (left && ex && force !== true && !Number(ex.total)) { if (ex.acct !== acct) ops.push(db.prepare('UPDATE lab_inv SET acct=?, upd=? WHERE id=?').bind(acct, now, ex.id)); first = first || ex.id; continue; }
    if (!ex && (left || unpriced.length || (billed.size && !teethOf(p).length))) continue;
    const pr = await priceOf(p); if (p.label) pr.lines.forEach(x => { x.t += ' — ' + p.label; });
    /* owner, 2026-12-24: moved to an account that has no price for this work — the row keeps its amount (lines, discount, tax), with a warning; also at every later change of the
       order while the account has no price for it, and when the row is priced again from the list. The note goes when there is a price */
    const priced = isPriced(pr), old0 = String((ex && ex.note) || ''), kept = old0.includes(KEPT_LAB_AMOUNT_NOTE), note = priced ? old0.split(' — ').filter(t => t !== KEPT_LAB_AMOUNT_NOTE).join(' — ') : old0;
    if (ex && !priced && (kept || ex.acct !== acct)) { keepAmount([ex], p); continue; }
    if (ex && left && force === true && priced) { const mat = Number(ex.mat) || 0; if (Number(ex.total)) warn.push('«' + (p.label || p.wt || '') + '»: ' + sayLabRowAmount('این بخش دیگر دندانی ندارد و حساب نمی‌شود', ex.total, mat ? mat + Math.round(mat * (Number(S.vat) || 0) / 100) : 0));
      if (!mat) { ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, ex.id)); continue; } pr.lines.forEach(x => { x.q = 0; x.amt = 0; }); }
    const mat = ex ? Number(ex.mat) || 0 : 0, dpct = ex ? Number(ex.dpct) || 0 : 0, keep = force === 'keep', part = isP && p.label ? '«' + p.label + '»: ' : ''; let typed = null, why = ex && !priced ? 'طرف حساب برای این کار قیمت ندارد' : '';
    if (ex && force !== true) {
      const ln = parseJsonOr(ex.lines, []) || [], a = ln[0] || {}, rest = ln.slice(1), pq = (Number(a.p) || 0) * (Number(a.q) || 0), own = (Number(ex.sum) || 0) - mat - rest.reduce((s, x) => s + (Number(x.amt) || 0), 0);
      const refilled = isP && !!old && !left && !Number(ex.total) && isLabPartEmptied(old, (old.parts || []).find(x => x.p === p.p) || p); /* its teeth were taken off and its row was set to 0 by hand; a tooth is in the part again: priced from the list */
      if (!refilled && own !== (Number(a.amt) || 0) && own !== pq + (Number(a.b) || 0)) typed = Number(ex.sum) || 0; /* mset sum: not the total of the lines */
      const po = old ? (old.parts || []).find(x => x.p === p.p) || old : null, sameWt = !!po && Number(po.wtid || old.wtid || 0) === Number(p.wtid || d.wtid || 0), u = a.u || (pr.lines[0] || {}).u, n = (t, v = u) => countLabBillingUnits({ teeth: (t || []).filter(k => !billed.has(k)) }, v), num = v => formatPersianNumber(v);
      const x = pr.lines[0], had = !!po && (po.teeth || []).length > 0, has = (p.teeth || []).length > 0, emptied = left || (had && !has) ? 'این کار دیگر دندانی ندارد ولی هنوز حساب شده است (اگر نباید حساب شود، تعداد ردیف را صفر کنید)' : '';
      if (keep && sameWt && !refilled && !gone.length && (ln.length || typed !== null) && n(po.teeth) === n(p.teeth)) { const moved = ex.acct !== acct || note !== old0; if (moved) ops.push(db.prepare('UPDATE lab_inv SET acct=?, note=?, upd=? WHERE id=?').bind(acct, note, now, ex.id)); first = first || ex.id;
        /* the row stays as it is. Said when that is not plain: a row for the whole work while the list counts by tooth, or a row with fewer or more units than the work it now is for */
        const v = x ? x.u : 'tooth', q0 = n(po.teeth, v), q1 = n(p.teeth, v), odd = typed === null && !rest.length && u !== 'item' && Number(a.q) !== n(p.teeth) && (moved || acct0 !== acct || (!had && has));
        const say = Number(ex.total) > 0 && emptied ? emptied : Number(ex.total) > 0 && q0 !== q1 && !(q1 > 1 && q1 === Number(a.q)) ? 'تعداد این کار از ' + num(q0) + ' به ' + num(q1) + ' واحد رسید' : odd ? 'ردیف ' + num(a.q) + ' واحد دارد و کار الان ' + num(n(p.teeth)) + ' واحد است' : '';
        if (say) warn.push(part + sayLabRowAmount(say, ex.total, ex.total)); continue; }
      const list = x ? Object.assign({}, x) : null, sameUnit = !!x && (x.u === a.u || (a.u === 'item' && Number(a.q) > 1 && x.u === 'tooth')) /* a number of units typed without a list: they are teeth */, otherUnit = keep && priced && !!a.u && !sameUnit;
      if (x && rest.length && po && x.u === u && !gone.length) { x.q = Math.max(0, (Number(a.q) || 0) + n(p.teeth) - n(po.teeth)); x.amt = Math.round(x.p * x.q + x.b); } /* the units may be split over several lines: the own line takes only the difference */
      if (priced && typed === null) why = otherUnit ? 'قیمت این کار با واحد دیگری است (' + nameLabUnit(a.u) + ' ← ' + nameLabUnit(x.u) + ')' : sameUnit && !gone.length && po && x.q !== Number(a.q) && (Number(a.q) !== n(po.teeth, x.u) || !had) ? /* its units were not the teeth it stood for */ 'تعداد ردیف از ' + num(a.q) + ' به ' + num(x.q) + ' رسید' : emptied;
      if (refilled && priced) why = 'این بخش دوباره دندان دارد';
      else if (keep && a.t !== undefined && x) { x.p = Number(a.p) || 0; if (sameWt) x.b = Math.round((Number(a.amt) || 0) - pq); x.amt = Math.round(x.p * x.q + Number(x.b || 0));
        if (otherUnit && x.q !== Number(a.q)) Object.assign(x, list); /* a price by tooth times jaws (or the other way round) is no price: the list's own */ }
      else if (keep && !x) pr.lines = ln.slice(0, 1);
      else if (!x && rest.length) pr.lines = [{ t: trimToLength(p.wt || d.wt, 120) || 'ردیف', q: 1, u: 'item', p: 0, b: 0, amt: 0 }]; /* no price in the list: the first line stays the order's own */
      pr.lines = pr.lines.concat(rest);
      if (typed !== null) warn.push(keep ? 'مبلغ این کار دستی نوشته شده بود و عوض نشد؛ اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.' : 'مبلغ دستی قبلی این کار (' + formatPersianNumber(typed) + ') کنار رفت و از لیست قیمت حساب شد.');
    }
    const sum = keep && typed !== null ? typed : pr.lines.reduce((s, x) => s + x.amt, 0) + mat, disc = dpct ? Math.round(sum * dpct / 100) : ex && force !== true ? Math.min(sum, Number(ex.disc) || 0) : 0, vat = Math.round((sum - disc) * (Number(S.vat) || 0) / 100);
    if (why && (Number(ex.total) || sum - disc + vat)) warn.push(part + sayLabRowAmount(why, ex.total, sum - disc + vat));
    if (ex) { ops.push(db.prepare('UPDATE lab_inv SET acct=?, lines=?, sum=?, disc=?, vat=?, total=?, note=?, upd=? WHERE id=?').bind(acct, JSON.stringify(pr.lines), sum, disc, vat, sum - disc + vat, pr.note || note, now, ex.id)); first = first || ex.id; }
    else { const id = uuid(); first = first || id; ops.push(db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,part,mat,dpct) VALUES (?,${getNextNumberSql('lab_inv')},?,?,?,?,?,?,0,?,?,'open',?,?,?,?,0,0)`).bind(id, l.id, acct, now, tehranDay(), JSON.stringify(pr.lines), sum, vat, sum + vat, pr.note || '', trimToLength(by, 60) || 'لابراتوار', now, p.p || null)); }
  }
  if (force) { const t = await describeInvoicedLabRows(db, l, d, old, rows.filter(r => r.fac).map(r => Object.assign({ elsewhere: other.includes(r) ? new Set() : billed }, r)), acct0, acct, A); if (t) warn.push(t); }
  const from = force ? rows.filter(r => !r.fac).map(r => r.acct).concat(acct0) : [];
  if (ops.length) await db.batch(ops);
  if (gone.length) { const was = rows.filter(r => !r.fac).reduce((s, r) => s + (Number(r.total) || 0), 0), now1 = (await db.prepare(`SELECT COALESCE(SUM(total),0) s FROM lab_inv WHERE lab=? AND st<>'void' AND fac IS NULL AND COALESCE(kind,'')=''`).bind(l.id).first()).s;
    if (was && now1 !== was) warn.push('سفارش با تقسیم دیگری دوباره شروع شده بود و ردیف آن از نو حساب شد: مبلغ از ' + formatPersianNumber(was) + ' به ' + formatPersianNumber(now1) + ' رسید.'); }
  const moved = force ? await moveOpenManualLabRows(db, l.id, from, acct, A) : ''; /* moved is part of warn, and alone too: it is no doubt about the amount of the order's row */
  return Object.assign({ ok: true, id: first }, warn.length || moved ? { warn: [...new Set(warn), moved].filter(Boolean).join(' ') } : {}, moved ? { moved } : {});
}
/* an order's own row that is in an issued invoice is never changed. After an edit (old = the order before it) the answer says what the edit changed that the invoice does not have: the account,
   the work type, the teeth of the row (one tooth more or less is not billed there) — facts only, the supervisor decides. Nothing is said when the row has the units of the work again, unless
   the order has manual rows too: the difference may be on one of them. Without old the rows were asked to be priced again from the list.
   elsewhere: teeth that another row of the order has in an invoice; acct0: the account before the edit */
async function describeInvoicedLabRows(db, l, d, old, rows, acct0, acct, A) {
  if (!rows.length) return '';
  const n = formatPersianNumber, name = id => '«' + ((A.find(a => a.id === id) || {}).name || '؟') + '»', say = [];
  const m = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM lab_inv WHERE lab=? AND st<>'void' AND kind='manual' AND id<>?`).bind(l.id, String((d.mrj || {}).inv || '')).first();
  /* the teeth a row stands for: of its part, or of the whole order; for a part of an earlier shape its teeth that are still in the order */
  const teethOf = (o, r) => { const own = !r.part ? o : (o.parts || []).find(p => p.p === r.part), was = own || (d.partsOld || []).filter(p => p.p === r.part).pop() || {}; return (was.teeth || []).filter(k => !r.elsewhere.has(k) && (own || (o.teeth || []).includes(k))); };
  for (const r of rows) { const f = await db.prepare('SELECT no FROM lab_fac WHERE id=?').bind(r.fac).first(), facts = [], ln = parseJsonOr(r.lines, []) || [], a = ln[0] || {}, u = a.u === 'jaw' ? 'jaw' : 'tooth', head = 'ردیف این سفارش (' + n(r.total) + ') در فاکتور صادرشده‌ی شماره‌ی ' + n(f ? f.no : 0) + ' است و عوض نشد';
    if (old) { const t0 = teethOf(old, r), t1 = teethOf(d, r), q0 = t0.length ? countLabBillingUnits({ teeth: t0 }, u) : 0, q1 = t1.length ? countLabBillingUnits({ teeth: t1 }, u) : 0;
      if (r.acct !== acct && acct0 !== acct) facts.push('فاکتور به حساب ' + name(r.acct) + ' است و سفارش به حساب ' + name(acct));
      if (Number(old.wtid || 0) !== Number(d.wtid || 0)) facts.push('نوع کار عوض شد');
      if (q0 !== q1 && (ln.length !== 1 || q1 !== Number(a.q) || m.n)) facts.push('این کار ' + n(q0) + ' واحد بود و الان ' + n(q1) + ' واحد است؛ در فاکتور ' + (a.u === 'item' && Number(a.q) === 1 ? 'یک مبلغ برای کل کار است' : n(a.q || 0) + ' واحد است')); }
    if (!old || facts.length) say.push(head + (facts.length ? ': ' + facts.join('؛ ') : '') + '.'); }
  if (!say.length) return '';
  return say.join(' ') + (old && m.n ? ' این سفارش ' + n(m.n) + ' ردیف دستی هم دارد (جمع ' + n(m.s) + ').' : '') + (old ? ' اگر مبلغ باید عوض شود، ردیف را از فاکتور برگردانید و «محاسبه‌ی دوباره از لیست قیمت» را بزنید، یا تفاوت را «ردیف دستی» بنویسید.' : ' برای حساب دوباره، اول ردیف را از فاکتور برگردانید.');
}
/* the open manual rows of an order (extra work, the cost of a return) go with it to its account, with their amounts; says what went and what stayed. A row written to another account
   than the order's (apart = 1) stays there, and so does a row in an issued invoice. from: the accounts the order's money was on before; a row recorded before «apart» was kept goes
   only when it is on one of them */
async function moveOpenManualLabRows(db, lid, from, to, A) {
  from = [...new Set(from)].filter(a => a && a !== to);
  const R = (await db.prepare(`SELECT id, total, fac, acct, apart FROM lab_inv WHERE lab=? AND acct<>? AND st<>'void' AND kind='manual' ORDER BY no`).bind(lid, to).all()).results, now = nowIso();
  const goes = r => !r.fac && (r.apart === 0 || (r.apart === null && from.includes(r.acct))), open = R.filter(goes); if (!from.length && !open.length) return '';
  const kept = R.filter(r => r.fac && from.includes(r.acct)), third = R.filter(r => !r.fac && !goes(r));
  const say = (X, t) => X.length ? formatPersianNumber(X.length) + ' ردیف دستی این سفارش (جمع ' + formatPersianNumber(X.reduce((s, r) => s + (Number(r.total) || 0), 0)) + ') ' + t : '', names = X => [...new Set(X.map(r => (A.find(a => a.id === r.acct) || {}).name || '؟'))].map(n => '«' + n + '»').join('، ');
  if (open.length) await db.batch(open.map(r => db.prepare('UPDATE lab_inv SET acct=?, upd=? WHERE id=?').bind(to, now, r.id)));
  return [say(open, 'هم به طرف حساب تازه رفت.'), say(kept, 'در فاکتور صادرشده‌ی طرف حساب قبلی است و همان‌جا ماند.'), say(third, 'روی حساب ' + names(third) + ' است و همان‌جا ماند.')].filter(Boolean).join(' ');
}
/* the invoice discount is taken before VAT */
async function recalculateLabInvoice(db, fid) {
  const f = await db.prepare('SELECT * FROM lab_fac WHERE id=?').bind(fid).first(); if (!f) return;
  const r = await db.prepare(`SELECT COALESCE(SUM(total),0) s FROM lab_inv WHERE fac=? AND st<>'void' AND COALESCE(kind,'')<>'fdisc'`).bind(fid).first(), S = await getLabSettings(db);
  const disc = Math.min(Number(f.disc) || 0, r.s), dv = Math.round(disc * (Number(S.vat) || 0) / 100), cut = Math.min(r.s, disc + dv);
  await db.batch([db.prepare('UPDATE lab_fac SET sum=?, disc=?, total=? WHERE id=?').bind(r.s, disc, r.s - cut, fid), db.prepare(`UPDATE lab_inv SET sum=?, vat=?, total=?, upd=? WHERE fac=? AND kind='fdisc'`).bind(-disc, -(cut - disc), -cut, nowIso(), fid)]);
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
