/* the amounts of an invoice: lines, discounts, doctor shares, payments and what is left */
/* the doctors' discount over the lines with a doctor share, by share; the remainder goes to the last of those → the part of each line */
function spreadDoctorDiscount(lines, dd) {
  const off = lines.map(() => 0), L = lines.map((l, i) => i).filter(i => (Number(lines[i].fee) || 0) > 0), sum = L.reduce((s, i) => s + lines[i].fee, 0); if (!(dd > 0 && sum > 0)) return off;
  let left = Math.min(dd, sum); L.forEach((i, n) => { const fee = lines[i].fee, s = Math.max(0, Math.min(n === L.length - 1 ? left : Math.round(dd * fee / sum), fee, left)); off[i] = s; left -= s; });
  for (const i of L.slice().reverse()) { if (left <= 0) break; const s = Math.min(lines[i].fee - off[i], left); off[i] += s; left -= s; } return off; }
/* x.kept: lines whose doctors' discount is known by line already (the general discount by plan part: divideGeneralDiscount; the invoice as it is recorded), taken only when they are these lines
   with these shares and add up to this discount; otherwise the discount is spread over every line with a share */
const keptShares = (kept, lines, dd) => Array.isArray(kept) && kept.length === lines.length && lines.every((l, i) => { const k = kept[i], off = k ? (Number(k.fee) || 0) - Number(k.feeNet) : NaN; return k && k.svc === l.svc && (k.payee || '') === l.payee && (k.sp || '') === (l.sp || '') && (Number(k.fee) || 0) === l.fee && off >= 0 && off <= l.fee; })
  && kept.reduce((a, k) => a + (Number(k.fee) || 0) - Number(k.feeNet), 0) === dd ? kept.map(k => (Number(k.fee) || 0) - Number(k.feeNet)) : null;
async function calculateInvoice(db, x) {
  const [sv, pe, fe] = await db.batch([db.prepare('SELECT * FROM fin_svc'), db.prepare('SELECT * FROM fin_payee'), db.prepare('SELECT * FROM fin_fee')]);
  const S = {}, P = {}, F = {}; sv.results.forEach(s => S[s.id] = s); pe.results.forEach(p => P[p.id] = p); fe.results.forEach(f => F[f.svc + '|' + f.payee] = f.amount);
  const lines = []; let err = '';
  for (const l of (Array.isArray(x.lines) ? x.lines : []).slice(0, 80)) {
    const s = S[l.svc], q = Math.max(0, Math.min(999, Number(String(l.qty).replace(/[^\d.]/g, '')) || 0)); if (!s || !q) continue;
    const p = P[l.payee] || null; if (s.rule !== 'clinic' && !p) { err = 'برای «' + s.name + '» پزشک یا همکار را انتخاب کنید.'; break; }
    if (s.rule === 'clinic' && !l.init) { err = 'برای «' + s.name + '» پزشک اولیه را انتخاب کنید.'; break; }
    const price = l.price !== undefined && l.price !== '' ? parseNonNegativeAmount(l.price) : s.price, amt = l.amtFix !== undefined && l.amtFix !== '' && l.amtFix !== null ? parseNonNegativeAmount(l.amtFix) : Math.round(price * q);
    const fee0 = l.fee0 ? 1 : 0, fx = l.feeFix !== undefined && l.feeFix !== '' && l.feeFix !== null ? parseNonNegativeAmount(l.feeFix) : null, clin = !p || p.kind === 'clinic';
    const sp = clin && l.sp && P[l.sp] && P[l.sp].kind !== 'clinic' ? P[l.sp] : null; /* td4 #8: a clinic-income line still pays the doctor who did the work his share */
    const fee = fee0 || (clin && !sp) ? 0 : fx !== null ? fx : Math.round((F[s.id + '|' + (sp || p).id] || 0) * q);
    const ln = { svc: s.id, name: s.name, cat: isSurgeryPartWorkId(l.wk) ? 's' : s.cat /* the rest of an All on X «لانگ» and a temporary crown of the surgery day are surgery income (and surgery part of the cash discount) */, qty: q, price, amt, payee: p ? p.id : '', pname: p ? p.name : 'کلینیک', fee, fee0, why: trimToLength(l.why, 160), init: trimToLength(l.init, 40), initName: P[l.init] ? P[l.init].name : '' };
    if (sp) { ln.sp = sp.id; ln.spn = sp.name; } if (l.ci && clin) ln.ci = 1; if (l.shOnly) ln.shOnly = 1;
    if (l.ref) ln.ref = trimToLength(l.ref, 60); /* the id of the day work behind this line (only when given) */
    if (l.wk) { ln.wk = trimToLength(l.wk, 120); if (l.wkn) ln.wkn = trimToLength(l.wkn, 200); if (typeof l.wkp === 'string') ln.wkp = trimToLength(l.wkp, 120); if (typeof l.wkc === 'string' && l.wkc) ln.wkc = trimToLength(l.wkc, 120); if (typeof l.wkl === 'string' && l.wkl) ln.wkl = trimToLength(l.wkl, 40); } /* audit2 money W1: the work this line stands for (saveInvoice checks it) */
    if (fx !== null && clin && !sp) ln.xfee = fx; /* the Excel's «مبلغ کل» of a clinic row: report only, no journal */
    lines.push(ln);
  }
  if (err) return { err };
  const total = lines.reduce((a, l) => a + l.amt, 0), discC = parseNonNegativeAmount(x.discC), parts = parseNonNegativeAmount(x.parts), feeSum = lines.reduce((a, l) => a + l.fee, 0);
  let discD = parseNonNegativeAmount(x.discD); if (discD > feeSum) return { err: 'تخفیف سهم پزشک بیشتر از جمع سهم پزشکان در این صورتحساب است.' };
  if (discC + discD > total) return { err: 'جمع تخفیف‌ها بیشتر از هزینه‌ی خدمات است.' };
  const off = keptShares(x.kept, lines, discD) || spreadDoctorDiscount(lines, discD); lines.forEach((l, i) => { l.feeNet = (Number(l.fee) || 0) - off[i]; });
  return { lines, total, discC, discD, parts, net: total - discC - discD + parts, fees: lines.reduce((s, l) => s + l.feeNet, 0) };
}
