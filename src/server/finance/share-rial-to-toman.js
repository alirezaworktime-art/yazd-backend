/* one-time change of the doctor shares and service prices from rial to toman */
/* #13 the doctor shares and the service prices of the clinic's Excel were seeded in rial; the seeds are in toman now.
   convertSharesAndPricesToToman, once per database (kv td2fee, written in the same batch as the change): every fin_fee amount ÷10, except a row the manager typed in the
   share table (fin_share: that doctor or «همه»); the pontic fees go (#5: only the share table gives one); a service price still at its rial seed value
   and not taken from the settings ÷10. A database seeded after this release is already in toman: it is only marked. */
const SEEDED_RIAL_PRICES = { 'GBR 1': 10500000, 'GBR 2': 10500000, 'GBR مجدد': 10500000, 'هزینه جراحی ایتالیایی': 10500000, 'پوینتیک': 10500000, 'نسج سخت 1': 8000000, 'نسج نرم 1': 4000000,
  'سینوس باز 1': 12500000, 'سینوس بسته': 6250000, 'ریج اسپلیت': 6250000, 'آلوئولوپلاستی': 20000000, 'آنکاوری': 1600000, 'FGG': 75000000, 'APF': 25000000,
  'قالبگیری پایه': 4590000, 'تحویل پایه': 10710000, 'قالبگیری پوینتیک': 10710000, 'تحویل پوینتیک': 10710000, 'قالبگیری مجدد پایه': 4590000, 'قالبگیری مجدد پوینتیک': 4590000,
  'تحویل مجدد پایه': 10710000, 'تحویل مجدد پوینتیک': 10710000, 'قالبگیری سایر کلینیک ها': 5000000, 'مابه التفاوت هزینه قالبگیری پایه': 5000000, 'دندان نهفته': 5000000, 'دندان عقل': 5000000,
  'قالبگیری پایه ESSIX- PMMA': 5000000, 'امتحان رزین': 5000000, 'EXT IMPLANT': 5000000, 'هزینه هلینگ': 5000000, 'چسب مجدد': 5000000, 'معاینه': 5000000, 'کاشت مجدد': 5000000,
  'سدیشن 1': 5000000, 'سدیشن 2': 5000000, 'اصلاحیه': 5000000, 'بیس و وکس': 5000000, 'کشیدن بخیه': 5000000, 'خرید ژل': 5000000, 'متفرقه': 5000000, 'نسج سخت 2': 5000000,
  'نسج نرم 2': 5000000, 'سینوس باز 2': 5000000, 'بستن هیلینگ': 5000000, 'هزینه جراحی کره ای': 5000000, 'آلوئولوپلاستی2': 40000000 };
let TOMAN_CONVERSION_RUN = null;
async function convertSharesAndPricesToToman(db) {
  if (await kvGet(db, 'td2fee')) return null;
  const [sh, fe, sv] = await db.batch([db.prepare('SELECT svc, payee FROM fin_share'), db.prepare('SELECT svc, payee, amount FROM fin_fee'), db.prepare('SELECT id, name, price, rule FROM fin_svc')]);
  const SH = new Set(sh.results.map(x => x.svc + '|' + x.payee)), PON = new Set(sv.results.filter(isPonticService).map(x => x.id)), ops = [], L = { fee: 0, keep: 0, pon: 0, svc: [] };
  for (const f of fe.results) { if (SH.has(f.svc + '|' + f.payee) || SH.has(f.svc + '|*')) { L.keep++; continue; }
    if (PON.has(f.svc)) { ops.push(db.prepare('DELETE FROM fin_fee WHERE svc=? AND payee=?').bind(f.svc, f.payee)); L.pon++; continue; }
    const a = Number(f.amount) || 0; if (!a) continue; ops.push(db.prepare('UPDATE fin_fee SET amount=? WHERE svc=? AND payee=? AND amount=?').bind(Math.round(a / 10), f.svc, f.payee, a)); L.fee++; }
  /* the prices the settings give (syncSettingsToAccounting) are toman already */
  const s = await readSettings(db), P = (s && s.prices) || {}, want = new Set();
  Object.entries(SETTINGS_SERVICE_NAMES).forEach(([k, n]) => { if (parseSettingsPrice((P[k] || {}).price)) [].concat(n).forEach(x => want.add(normalizeName(x))); }); Object.entries(BRAND_SURGERY_SERVICES).forEach(([b, n]) => { if (parseSettingsPrice(((P.imp || {}).bp || {})[b])) want.add(normalizeName(n)); });
  for (const x of sv.results) { const r = SEEDED_RIAL_PRICES[x.name], p = Number(x.price) || 0; if (!r || p !== r || want.has(normalizeName(x.name))) continue;
    ops.push(db.prepare('UPDATE fin_svc SET price=? WHERE id=? AND price=?').bind(Math.round(p / 10), x.id, p)); L.svc.push([x.name, p, Math.round(p / 10)]); }
  /* the pontic line is billed to the doctor who did it, so the share table, the invoice and «گزارش پزشکان» all give him the share the manager sets (0 until
     then) and the rest is the clinic's: a pontic row kept as «کلینیک» would never take a share */
  for (const x of sv.results) if (isPonticService(x) && x.rule === 'clinic') { ops.push(db.prepare("UPDATE fin_svc SET rule='doctor' WHERE id=?").bind(x.id)); L.ponRule = 1; }
  ops.push(kvSet(db, 'td2fee', JSON.stringify(Object.assign({ at: nowIso(), st: 'done' }, L))));
  await db.batch(ops); /* one batch: the mark and the change go together */
  try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { }
  console.log('td2 fee: shares ÷10', L.fee, '· manager rows kept', L.keep, '· pontic fees removed', L.pon, '· prices ÷10', L.svc.length);
  return L; }
