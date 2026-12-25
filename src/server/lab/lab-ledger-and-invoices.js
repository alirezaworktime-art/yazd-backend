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
  const other = rows.filter(r => isP ? !r.part : !!r.part), allP = (d.partsOld || []).concat(d.parts || []), billed = new Set();
  /* the accounts the order's money was on before this pricing: those of its open rows (a row returned from an issued invoice is still on the account of that invoice), and the account of the order before the edit */
  const before = old ? await findPreviousLabOrderAccount(db, l, old, S, A) || (rows[0] || {}).acct || '' : '', was = !force ? [] : rows.filter(r => !r.fac).map(r => r.acct).concat(before);
  for (const r of other) { if (!r.fac) { const ln = parseJsonOr(r.lines, []) || [], amts = ln.reduce((s, x) => s + (Number(x.amt) || 0), 0) + (Number(r.mat) || 0);
      if (ln.length > 1 || Number(r.disc) || Number(r.mat) || (Number(r.sum) || 0) !== amts) warn.push('ردیف قبلی این سفارش (' + formatPersianNumber(r.total) + ') باطل شد چون تقسیم بخش‌های آن عوض شده؛ ردیف اضافه، تخفیف یا مبلغ دستی آن را در ردیف تازه بنویسید.');
      ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, r.id)); continue; }
    (r.part ? ((allP.filter(p => p.p === r.part).pop() || {}).teeth || []) : (d.teeth || [])).forEach(k => billed.add(k)); }
  for (const p of parts) {
    const ex = rows.find(r => !other.includes(r) && (r.part || '') === (p.p || '')); if (ex && (!force || ex.fac)) { if (ex.fac && force) { const gap = await describeIssuedLabRowGap(db, l, d, old, p, ex, acct, A, billed, force === 'keep'); if (gap) warn.push(gap); } first = first || ex.id; continue; }
    const tt = (p.teeth || []).filter(k => !billed.has(k)); if (!ex && billed.size && !tt.length) continue;
    const pr = await priceLabOrder(db, l, Object.assign({}, d, { teeth: tt, wtid: p.wtid || d.wtid }), acct, A); if (p.label) pr.lines.forEach(x => { x.t += ' — ' + p.label; });
    /* owner, 2026-12-24: moved to an account that has no price for this work — the row keeps its amount (lines, discount, tax), with a warning, also when it is moved by pricing it
       again from the list (a row returned from an issued invoice of the first account); also at every later change of the
       order while the account has no price for it. The note goes when there is a price */
    const priced = pr.lines.some(x => Number(x.p) > 0 || Number(x.b) > 0), old0 = String((ex && ex.note) || ''), kept = old0.includes(KEPT_LAB_AMOUNT_NOTE), note = priced ? old0.split(' — ').filter(t => t !== KEPT_LAB_AMOUNT_NOTE).join(' — ') : old0;
    if (ex && !priced && (kept || ex.acct !== acct)) {
      ops.push(db.prepare('UPDATE lab_inv SET acct=?, note=?, upd=? WHERE id=?').bind(acct, kept ? old0 : (old0 ? old0 + ' — ' : '') + KEPT_LAB_AMOUNT_NOTE, now, ex.id)); first = first || ex.id;
      warn.push('«' + ((A.find(x => x.id === acct) || {}).name || '') + '» برای ' + (p.wt || d.wt ? '«' + (p.wt || d.wt) + '»' : 'این کار') + ' قیمت ندارد؛ مبلغ قبلی (' + formatPersianNumber(ex.total) + ') عوض نشد. اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.'); continue; }
    const mat = ex ? Number(ex.mat) || 0 : 0, dpct = ex ? Number(ex.dpct) || 0 : 0, keep = force === 'keep'; let typed = null;
    if (ex && force !== true) {
      const ln = parseJsonOr(ex.lines, []) || [], a = ln[0] || {}, rest = ln.slice(1), pq = (Number(a.p) || 0) * (Number(a.q) || 0), own = (Number(ex.sum) || 0) - mat - rest.reduce((s, x) => s + (Number(x.amt) || 0), 0);
      if (own !== (Number(a.amt) || 0) && own !== pq + (Number(a.b) || 0)) typed = Number(ex.sum) || 0; /* mset sum: not the total of the lines */
      const po = old ? (old.parts || []).find(x => x.p === p.p) || old : null, sameWt = !!po && Number(po.wtid || old.wtid || 0) === Number(p.wtid || d.wtid || 0), u = a.u || (pr.lines[0] || {}).u, n = t => countLabBillingUnits({ teeth: (t || []).filter(k => !billed.has(k)) }, u);
      if (keep && sameWt && (ln.length || typed !== null) && n(po.teeth) === n(p.teeth)) { if (ex.acct !== acct || note !== old0) ops.push(db.prepare('UPDATE lab_inv SET acct=?, note=?, upd=? WHERE id=?').bind(acct, note, now, ex.id)); first = first || ex.id; continue; }
      const x = pr.lines[0];
      if (x && rest.length && po && x.u === u) { x.q = Math.max(0, (Number(a.q) || 0) + n(p.teeth) - n(po.teeth)); x.amt = Math.round(x.p * x.q + x.b); } /* the units may be split over several lines: the own line takes only the difference */
      if (keep && a.t !== undefined && x) { x.p = Number(a.p) || 0; if (sameWt) x.b = Math.round((Number(a.amt) || 0) - pq); x.amt = Math.round(x.p * x.q + Number(x.b || 0)); }
      else if (keep && !x) pr.lines = ln.slice(0, 1);
      else if (!x && rest.length) pr.lines = [{ t: trimToLength(p.wt || d.wt, 120) || 'ردیف', q: 1, u: 'item', p: 0, b: 0, amt: 0 }]; /* no price in the list: the first line stays the order's own */
      pr.lines = pr.lines.concat(rest);
      if (typed !== null) warn.push(keep ? 'مبلغ این کار دستی نوشته شده بود و عوض نشد؛ اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.' : 'مبلغ دستی قبلی این کار (' + formatPersianNumber(typed) + ') کنار رفت و از لیست قیمت حساب شد.');
    }
    const sum = keep && typed !== null ? typed : pr.lines.reduce((s, x) => s + x.amt, 0) + mat, disc = dpct ? Math.round(sum * dpct / 100) : ex && force !== true ? Math.min(sum, Number(ex.disc) || 0) : 0, vat = Math.round((sum - disc) * (Number(S.vat) || 0) / 100);
    /* the same account, no price for the work: the amount could not follow the order, so the answer says what the row is now */
    if (ex && !priced) warn.push('«' + ((A.find(x => x.id === acct) || {}).name || '') + '» برای ' + (p.wt || d.wt ? '«' + (p.wt || d.wt) + '»' : 'این کار') + ' قیمت ندارد؛ مبلغ ردیف ' + (sum - disc + vat === (Number(ex.total) || 0) ? '(' + formatPersianNumber(ex.total) + ') عوض نشد' : 'از ' + formatPersianNumber(ex.total) + ' به ' + formatPersianNumber(sum - disc + vat) + ' رسید') + '. مبلغ درست را در «دفتر معین فاکتورها» بنویسید.');
    if (ex) { ops.push(db.prepare('UPDATE lab_inv SET acct=?, lines=?, sum=?, disc=?, vat=?, total=?, note=?, upd=? WHERE id=?').bind(acct, JSON.stringify(pr.lines), sum, disc, vat, sum - disc + vat, pr.note || note, now, ex.id)); first = first || ex.id; }
    else { const id = uuid(); first = first || id; ops.push(db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,part,mat,dpct) VALUES (?,${getNextNumberSql('lab_inv')},?,?,?,?,?,?,0,?,?,'open',?,?,?,?,0,0)`).bind(id, l.id, acct, now, tehranDay(), JSON.stringify(pr.lines), sum, vat, sum + vat, pr.note || '', trimToLength(by, 60) || 'لابراتوار', now, p.p || null)); }
  }
  if (ops.length) await db.batch(ops);
  const moved = force ? await moveOpenManualLabRows(db, l.id, was, acct, A) : ''; /* moved is part of warn, and alone too: it is no doubt about the amount of the order's row */
  return Object.assign({ ok: true, id: first }, warn.length || moved ? { warn: [...new Set(warn), moved].filter(Boolean).join(' ') } : {}, moved ? { moved } : {});
}
/* the invoice discount is taken before VAT */
async function recalculateLabInvoice(db, fid) {
  const f = await db.prepare('SELECT * FROM lab_fac WHERE id=?').bind(fid).first(); if (!f) return;
  const r = await db.prepare(`SELECT COALESCE(SUM(total),0) s FROM lab_inv WHERE fac=? AND st<>'void' AND COALESCE(kind,'')<>'fdisc'`).bind(fid).first(), S = await getLabSettings(db);
  const disc = Math.min(Number(f.disc) || 0, r.s), dv = Math.round(disc * (Number(S.vat) || 0) / 100), cut = Math.min(r.s, disc + dv);
  await db.batch([db.prepare('UPDATE lab_fac SET sum=?, disc=?, total=? WHERE id=?').bind(r.s, disc, r.s - cut, fid), db.prepare(`UPDATE lab_inv SET sum=?, vat=?, total=?, upd=? WHERE fac=? AND kind='fdisc'`).bind(-disc, -(cut - disc), -cut, nowIso(), fid)]);
}
/* a row in an issued invoice is never changed. When an edit of the order changes what that row would cost (its units, the work type or the account), or the
   row is asked to be priced again from the list (no old), the answer says so and how far the order now is from the invoice, so the difference is not lost in
   silence (owner, 2026-12-13: the amount follows the teeth). The amounts named are of the row's own line, before the discount and value-added tax of the row,
   and they are what the same edit would make of an open row: with keep the unit price of the row stays (and its base fee, for the same work), else the list price */
async function describeIssuedLabRowGap(db, l, d, old, p, ex, acct, A, billed, keep) {
  const ln = parseJsonOr(ex.lines, []) || [], a = ln[0] || {}, one = ln.length === 1, num = formatPersianNumber, teeth = t => (t || []).filter(k => !billed.has(k)), n = t => countLabBillingUnits({ teeth: teeth(t) }, a.u || 'tooth');
  const po = old ? (old.parts || []).find(x => x.p === p.p) || old : null, q1 = n(p.teeth), q0 = !po ? q1 : one ? Number(a.q) || 0 : n(po.teeth); /* several lines may share the units: then the units before this edit count */
  const wtCh = !!po && Number(po.wtid || old.wtid || 0) !== Number(p.wtid || d.wtid || 0), acCh = !!po && String(old.acct || '') !== String(d.acct || '') && ex.acct !== acct;
  if (po && !wtCh && !acCh && (n(po.teeth) === q1 || q0 === q1)) return '';
  const fac = await db.prepare('SELECT no FROM lab_fac WHERE id=?').bind(ex.fac).first(), head = 'ردیف ' + (p.label ? '«' + p.label + '» ' : '') + 'این سفارش در فاکتور صادرشده‌ی شماره‌ی ' + num(fac ? fac.no : 0) + ' است و عوض نشد (' + num(ex.total) + ').';
  if (!po) return head + ' برای حساب دوباره از لیست قیمت، اول ردیف را از فاکتور برگردانید.';
  const own = Number(a.amt) || 0, net = Number(ex.disc) || Number(ex.vat) ? ' (پیش از تخفیف و ارزش افزوده‌ی ردیف)' : '', pa = Number(a.p) || 0; let now = null, list = null;
  if (wtCh || acCh) { const x = (await priceLabOrder(db, l, Object.assign({}, d, { teeth: teeth(p.teeth), wtid: p.wtid || d.wtid }), acct, A)).lines[0];
    if (x && !one && x.u === (a.u || 'tooth')) { x.q = Math.max(0, (Number(a.q) || 0) + q1 - n(po.teeth)); x.amt = Math.round(x.p * x.q + x.b); } /* units split over several lines: the own line takes only the difference */
    if (x && (x.p > 0 || x.b > 0)) now = list = x.amt; /* no price for this work in the list: no amount from the list is named */
    if (keep && a.t !== undefined) now = !wtCh && n(po.teeth) === q1 ? own : x ? Math.round(pa * x.q + (wtCh ? x.b : own - pa * (Number(a.q) || 0))) : null; }
  else if (a.t !== undefined) now = own + Math.round(pa * (q1 - q0)); /* the unit price of the invoice */
  const units = q0 === q1 ? '' : one ? 'فاکتور ' + num(q0) + ' واحد دارد و کار الان ' + num(q1) + ' واحد است' : 'کار پیش از این ویرایش ' + num(q0) + ' واحد بود و الان ' + num(q1) + ' واحد است';
  /* another account: the whole row is on the invoice of the first account, so the difference is not written as a manual row */
  if (acCh) return head + ' ' + ['طرف حساب سفارش عوض شد و این ردیف در فاکتور طرف حساب قبلی ماند', wtCh ? 'نوع کار عوض شد' : '', units, now !== null && now !== list ? 'با قیمت واحد همین ردیف ' + num(now) + net + ' می‌شود' : '', list === null ? 'طرف حساب تازه برای این کار قیمت ندارد' : 'با لیست قیمت طرف حساب تازه ' + num(list) + net + ' می‌شود'].filter(Boolean).join('؛ ')
    + '. برای اصلاح، ردیف را از فاکتور برگردانید' + ' و در برگه‌ی فاکتور آن «محاسبه‌ی دوباره از لیست قیمت» را بزنید' + (list === null ? '؛ به طرف حساب تازه می‌رود و مبلغش می‌ماند.' : '.');
  const diff = now === null ? 0 : now - own, why = [wtCh ? 'نوع کار عوض شد' : '', units].filter(Boolean).join('؛ ');
  return head + (why ? ' ' + why : '') + (diff ? '؛ ' + num(Math.abs(diff)) + net + (diff > 0 ? ' هنوز حساب نشده است' : ' بیشتر حساب شده است') : '') + '. برای اصلاح، ردیف را از فاکتور برگردانید و در «دفتر معین» درست کنید' + (diff > 0 ? '، یا اختلاف را با «ردیف دستی» بنویسید.' : '.');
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
