/* the amounts of an invoice: lines, discounts, doctor shares, payments and what is left */
async function calculateInvoice(db, x) {
  const [sv, pe, fe] = await db.batch([db.prepare('SELECT * FROM fin_svc'), preparePayeeList(db), db.prepare('SELECT * FROM fin_fee')]);
  const S = {}, P = {}, F = {}; sv.results.forEach(s => S[s.id] = s); pe.results.forEach(p => P[p.id] = p); fe.results.forEach(f => F[f.svc + '|' + f.payee] = f.amount); fillSamePersonShares(F, pe.results);
  const lines = []; let err = '';
  for (const l of (Array.isArray(x.lines) ? x.lines : []).slice(0, 80)) {
    const s = S[l.svc], q = Math.max(0, Math.min(999, Number(String(l.qty).replace(/[^\d.]/g, '')) || 0)); if (!s || !q) continue;
    const p = P[l.payee] || null; if (s.rule !== 'clinic' && !p) { err = 'برای «' + s.name + '» پزشک یا همکار را انتخاب کنید.'; break; }
    if (s.rule === 'clinic' && !l.init) { err = 'برای «' + s.name + '» پزشک اولیه را انتخاب کنید.'; break; }
    const price = l.price !== undefined && l.price !== '' ? parseNonNegativeAmount(l.price) : s.price, amt = l.amtFix !== undefined && l.amtFix !== '' && l.amtFix !== null ? parseNonNegativeAmount(l.amtFix) : Math.round(price * q);
    const fee0 = l.fee0 ? 1 : 0, fx = l.feeFix !== undefined && l.feeFix !== '' && l.feeFix !== null ? parseNonNegativeAmount(l.feeFix) : null, clin = !p || p.kind === 'clinic';
    const sp = clin && l.sp && P[l.sp] && P[l.sp].kind !== 'clinic' ? P[l.sp] : null; /* td4 #8: a clinic-income line still pays the doctor who did the work his share */
    const fee = fee0 || (clin && !sp) ? 0 : fx !== null ? fx : Math.round((F[s.id + '|' + (sp || p).id] || 0) * q);
    const ln = { svc: s.id, name: s.name, cat: /\.lg$/.test(String(l.wk || '')) ? 's' : s.cat /* the rest of an All on X «لانگ» is surgery income (and surgery part of the cash discount) */, qty: q, price, amt, payee: p ? p.id : '', pname: p ? p.name : 'کلینیک', fee, fee0, why: trimToLength(l.why, 160), init: trimToLength(l.init, 40), initName: P[l.init] ? P[l.init].name : '' };
    if (sp) { ln.sp = sp.id; ln.spn = sp.name; } if (l.ci && clin) ln.ci = 1; if (l.shOnly) ln.shOnly = 1;
    if (l.ref) ln.ref = trimToLength(l.ref, 60); /* the id of the day work behind this line (only when given) */
    if (l.wk) { ln.wk = trimToLength(l.wk, 120); if (l.wkn) ln.wkn = trimToLength(l.wkn, 200); if (typeof l.wkp === 'string') ln.wkp = trimToLength(l.wkp, 120); if (typeof l.wkc === 'string' && l.wkc) ln.wkc = trimToLength(l.wkc, 120); if (typeof l.wkl === 'string' && l.wkl) ln.wkl = trimToLength(l.wkl, 40); } /* audit2 money W1: the work this line stands for (saveInvoice checks it) */
    if (fx !== null && clin && !sp) ln.xfee = fx; /* the Excel's «مبلغ کل» of a clinic row: report only, no journal */
    if (x.surgOnly ? !(surgeryDiscountLines([ln], x.surgOnly) > 0) : l.nd) ln.nd = 1; /* a discount of the surgery part (x.surgOnly: the clinic-income keys) is not taken off this line's share */
    lines.push(ln);
  }
  if (err) return { err };
  const total = lines.reduce((a, l) => a + l.amt, 0), discC = parseNonNegativeAmount(x.discC), parts = parseNonNegativeAmount(x.parts), feeSum = lines.reduce((a, l) => a + l.fee, 0);
  let discD = parseNonNegativeAmount(x.discD); if (discD > feeSum) return { err: 'تخفیف سهم پزشک بیشتر از جمع سهم پزشکان در این صورتحساب است.' };
  if (discC + discD > total) return { err: 'جمع تخفیف‌ها بیشتر از هزینه‌ی خدمات است.' };
  /* the doctors' discount is shared only over lines with a doctor share; the remainder goes to the last of those */
  let dd = Number(discD) || 0;
  lines.forEach(l => { l.feeNet = Number(l.fee) || 0; });
  for (const nd of [0, 1]) { /* first the lines it is of, only what is more than their shares off the others */ const L = lines.filter(l => (Number(l.fee) || 0) > 0 && (l.nd || 0) === nd), feeSumD = L.reduce((s, l) => s + l.fee, 0);
  if (dd > 0 && feeSumD > 0) { let left = Math.min(dd, feeSumD);
    L.forEach((l, i) => { let s = i === L.length - 1 ? left : Math.round(dd * l.fee / feeSumD); s = Math.max(0, Math.min(s, l.fee, left)); l.feeNet = l.fee - s; left -= s; });
    for (const l of L.slice().reverse()) { if (left <= 0) break; const s = Math.min(l.feeNet, left); l.feeNet -= s; left -= s; } dd -= Math.min(dd, feeSumD); } }
  return { lines, total, discC, discD, parts, net: total - discC - discD + parts, fees: lines.reduce((s, l) => s + l.feeNet, 0) };
}
/* the lines whose doctor share does not fit (owner, 2026-12-28): ten times the share table or more, a tenth of it or less, or above the line's own amount. A line the stored invoice L0 already
   had with this amount and share was answered when it was saved. F: the share table → [{ name, payee, share, table, amt, over: 1 when it is above the amount }] */
function listUnusualShares(lines, L0, F) {
  const key = l => [l.svc, l.sp || l.payee, l.qty, l.amt, l.fee].join('|'), had = new Set(L0.filter(Boolean).map(key));
  return lines.filter(l => l.fee > 0 && !had.has(key(l))).map(l => ({ name: l.name, payee: l.sp ? l.spn : l.pname, share: l.fee, table: Math.round((F[l.svc + '|' + (l.sp || l.payee)] || 0) * l.qty), amt: l.amt, over: l.amt > 0 && l.fee > l.amt ? 1 : 0 }))
    .filter(u => u.over || (u.table > 0 && (u.share >= 10 * u.table || u.share * 10 <= u.table))); }
