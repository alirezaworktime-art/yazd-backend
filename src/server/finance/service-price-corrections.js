/* owner, 2026-12-28: one-time correction of the accounting service prices that were left in rial or at the seed value */
/* correctServicePrices: each list once per database (kv svcPrice2812, svcPrice2912, written in the same batch as the change). A price is changed only while it is still the wrong one (from), so a price
   the manager has typed since stays. Recorded invoices keep their amounts. The sedation price is of one hour: the number in the invoice is the hours. */
const SERVICE_PRICE_CORRECTIONS = { 'هزینه هلینگ': [7000000, 700000], 'خرید ژل': [4500000, 450000], 'نسج سخت 2': [8000000, 800000], 'نسج نرم 2': [4000000, 400000], 'سینوس باز 2': [12500000, 5000000],
  'سدیشن 1': [500000, 600000], 'سدیشن 2': [500000, 600000], 'متفرقه': [500000, 0], 'معاینه': [500000, 0], 'کشیدن بخیه': [500000, 0], 'کاشت مجدد': [500000, 0] };
/* owner, 2026-12-29: cementing a crown again is free, so is the uncovery of a re-implant (its share row stays; reimplantHalfServices keeps the price at 0) */
const FREE_SERVICE_CORRECTIONS = { 'چسب مجدد': [500000, 0], 'آنکاوری · کاشت مجدد': [250000, 0] };
let SERVICE_PRICE_CORRECTION_RUN = null;
async function correctServicePrices(db) { await correctPricesOnce(db, 'svcPrice2812', SERVICE_PRICE_CORRECTIONS); return correctPricesOnce(db, 'svcPrice2912', FREE_SERVICE_CORRECTIONS); }
async function correctPricesOnce(db, key, corrections) {
  if (await kvGet(db, key)) return null;
  const done = [], ops = []; for (const x of (await db.prepare('SELECT id, name, price FROM fin_svc').all()).results) { const c = corrections[x.name]; if (!c || Number(x.price) !== c[0]) continue;
    ops.push(db.prepare('UPDATE fin_svc SET price=? WHERE id=? AND price=?').bind(c[1], x.id, x.price)); done.push([x.name, ...c]); }
  ops.push(kvSet(db, key, JSON.stringify({ at: nowIso(), st: 'done', svc: done }))); await db.batch(ops); console.log('service prices corrected:', done.length); return done; }
