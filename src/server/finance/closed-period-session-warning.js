/* a session corrected on a day of a closed accounting period: what could not be posted is told to the person who corrected it */
/* a day inside the closed accounting period (readAccountingSettings.lockDay) */
const isDayInClosedPeriod = async (db, day) => { const l = (await readAccountingSettings(db)).lockDay || ''; return !!l && day <= l; };
/* owner, 2026-12-26: the invoice and the shares of a surgery session are recorded for the day it was done, in a closed period too. Only a day the books hold nothing of: an invoice that is
   recorded there, voided or counted beside it (session-correction-books.js) stays as it is */
const isFirstInvoiceOfDay = async (db, plan, day) => !await db.prepare('SELECT id FROM fin_inv WHERE plan=? AND day=? LIMIT 1').bind(plan, day).first();
/* the works of a patient's day as the automatic invoice would bill them: t = their amount (a recorded unit at its recorded amount), f = {doctor: share} */
async function calculateDayWorkValue(db, plan, day) { await initFinance(db); await initDayWorkTable(db); await initInvoiceLinkColumns(db);
  const sug = await suggestInvoice(db, { id: plan, day }), LG = await loadWorkUnits(db, plan, day), o = await getRow(db, plan), RD = listReimplantsOfDay(parseJsonOr(o && o.surg, {}) || {}, day), r = { t: 0, f: {} };
  const [sv, fe] = await db.batch([db.prepare('SELECT id, price FROM fin_svc'), db.prepare('SELECT svc, payee, amount FROM fin_fee')]), P = {}, F = {}; sv.results.forEach(x => { P[x.id] = Number(x.price) || 0; }); fe.results.forEach(x => { F[x.svc + '|' + x.payee] = Number(x.amount) || 0; });
  for (const l of (sug && sug.lines) || []) { const q = Number(l.qty) || 0, who = String(l.sp || l.payee || ''), rd = (/#pk2:([A-Z]{2}\d)/.exec(String(l.why || '')) || [])[1]; if (!(q > 0)) continue;
    const pr = rd && RD[rd] ? Number(RD[rd].rp) || 0 : l.price !== undefined && l.price !== null && l.price !== '' ? Number(l.price) || 0 : P[l.svc] || 0, typed = /\.o\d+$/.test(String(l.wk || '')) || !!rd;
    const R = Object.values(LG[l.wk] || {}).filter(u => Number(u.n) >= 1 && u.svc === l.svc && sameFixtureKind(u, l));
    for (let i = 0; i < q; i++) { const u = R[i], n = Math.min(1, q - i); if (!l.shOnly) r.t += (u && !typed ? Number(u.amt) || 0 : pr) * n;
      if (!l.fee0 && !rd && who) r.f[who] = (r.f[who] || 0) + (u && String(u.sp || u.payee || '') === who ? Number(u.fee) || 0 : F[l.svc + '|' + who] || 0) * n; } }
  r.t = Math.round(r.t); return r; }
const UNPOSTED_CORRECTION_TITLE = 'در دوره‌ی بسته: صورتحساب و دفتر عوض نشد'; /* findBookedState reads it: the end of the event's title */
/* a surgery session recorded on a day already closed whose work is not in the invoice of that day (one was recorded before the closing, or it could not be written). The person is told, with one event a session (findBookedState reads it) — a correction of the
   session brings its work into the books. n: the number of the session. → the text, '' when the day is open or nothing of it is billed */
/* does the invoice of a day hold all its works now (v: calculateDayWorkValue)? */
async function isDayWorkInvoiced(db, plan, day, v) {
  const L = (await db.prepare("SELECT lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND cr IS NULL").bind(plan, day).all()).results.flatMap(x => parseJsonOr(x.lines, []) || []), sum = k => Math.round(L.reduce((s, l) => s + (Number(l[k]) || 0), 0));
  return L.length > 0 && sum('amt') === v.t && sum('fee') === Math.round(Object.values(v.f).reduce((s, x) => s + x, 0)); }
async function warnUnbilledSession(db, plan, day, n, by, role) {
  try { if (!isDay(day) || !await isDayInClosedPeriod(db, day)) return ''; const v = await calculateDayWorkValue(db, plan, day); if (!v.t && !Object.values(v.f).some(Boolean)) return '';
    if (await isDayWorkInvoiced(db, plan, day, v)) return '';
    const title = 'جلسه‌ی ' + n + ' جراحی ' + UNPOSTED_CORRECTION_TITLE, text = 'جلسه‌ی ' + formatPersianNumber(n) + ' (' + formatJalaliDateOrText(day) + ') در دوره‌ی بسته‌ی حسابداری ثبت شد: برای این جلسه صورتحسابی نوشته نشد و سهم پزشک هم نیامد. به حسابدار خبر بدهید.';
    if (!await db.prepare("SELECT id FROM events WHERE plan=? AND kind='surgFix' AND title=? AND detail=? LIMIT 1").bind(plan, title, text).first()) await db.batch([prepareFinanceEventInsert(db, plan, 'surgFix', title, text, by, role), bumpQueueVersion(db)]);
    return text; } catch (e) { console.error('closed day session', e && e.message); return ''; } }
/* what the books hold of the works of a closed day: the state kept of its automatic invoice (readBookedState) and the linked lines of the persons' forms of that day → {t, f} as
   calculateDayWorkValue, null when no state is kept */
async function readBookedDayWorks(db, plan, day) {
  const s = await readBookedState(db, plan, day), r = { t: 0, f: {} }; if (!s) return null;
  const H = (await db.prepare("SELECT lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND cr IS NULL AND by<>'خودکار'").bind(plan, day).all()).results.flatMap(v => (parseJsonOr(v.lines, []) || []).filter(l => l && l.wk));
  s.lines.concat(H).forEach(l => { const who = String(l.sp || l.payee || ''); r.t += Number(l.amt) || 0; if (who) r.f[who] = (r.f[who] || 0) + (Number(l.fee) || 0); }); return r; }
/* what a correction inside the closed period changed that is in no invoice (a person's invoice holds the work, or the books are closed up to today): the person is told and an
   event is written. was: calculateDayWorkValue before the correction; P: what it changed on the automatic invoice (postCorrectionDifference; null: not posted). Returns the warning, '' when nothing billed changed
   or when the books, the lines of a person's forms linked to these works included, hold exactly the works of now */
async function closedDayWarning(db, plan, day, was, n, by, role, P) {
  const now = await calculateDayWorkValue(db, plan, day), N = {}, held = await readBookedDayWorks(db, plan, day), miss = { t: now.t - (held ? held.t : NaN), f: Object.assign({}, now.f) }; if (held) Object.keys(held.f).forEach(k => { miss.f[k] = (miss.f[k] || 0) - held.f[k]; });
  if (P) { now.t -= P.t; Object.keys(P.f).forEach(k => { now.f[k] = (now.f[k] || 0) - P.f[k]; }); } const d = now.t - was.t; (await db.prepare("SELECT id, name FROM fin_payee WHERE kind<>'clinic'").all()).results.forEach(p => { N[p.id] = p.name; });
  const W = [...new Set(Object.keys(was.f).concat(Object.keys(now.f)))].filter(k => N[k] && Math.round(now.f[k] || 0) !== Math.round(was.f[k] || 0)); if (!d && !W.length || !miss.t && !Object.keys(miss.f).some(k => N[k] && Math.round(miss.f[k]))) return '';
  const say = fig => (P && P.warn ? 'بخشی از این اصلاح در کارهایی است که صورتحساب دستی آن روز دارد و در حسابداری نیامد.' : 'این جلسه (' + formatJalaliDateOrText(day) + ') در دوره‌ی بسته‌ی حسابداری است: صورتحساب و دفتر آن روز عوض نشد.') + (d ? ' این اصلاح ' + formatPersianNumber(Math.abs(d)) + ' تومان ' + (d > 0 ? 'به مبلغ کارهای جلسه اضافه' : 'از مبلغ کارهای جلسه کم') + ' کرد که در حسابداری نیامد.' : '')
    + (W.length ? ' سهم پزشک هم عوض نشد: ' + W.map(k => { const x = Math.round((now.f[k] || 0) - (was.f[k] || 0)); return N[k] + (fig ? ' ' + formatPersianNumber(Math.abs(x)) + ' تومان ' + (x > 0 ? 'کمتر' : 'بیشتر') + ' از کار ثبت‌شده' : ''); }).join('، ') + '.' : '') + ' به حسابدار خبر بدهید.';
  await db.batch([prepareFinanceEventInsert(db, plan, 'surgFix', 'اصلاح جلسه‌ی ' + n + ' ' + UNPOSTED_CORRECTION_TITLE, say(false), by, role), bumpQueueVersion(db)]);
  return say(role === 'manager'); /* the shares themselves only for the manager */ }
