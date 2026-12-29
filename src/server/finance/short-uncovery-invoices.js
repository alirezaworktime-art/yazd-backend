/* automatic invoices that hold fewer uncoveries than the patient's file charges, raised once at the first opening of accounting (owner, 2026-12-29) */
/* Until the evening of 2026-12-20 the automatic invoice of a surgery billed one uncovery for a whole session (or none), while the file charged one for every implant unit from the start.
   correctShortUncoveries, once per database (kv fixUnc2812: st 'done' at the end, 'open' while an invoice could not be written: tried again at a later opening), builds such an invoice again
   exactly as saving the session again does (rebuildAutoInvoice: every recorded line keeps its tariff and share). Only when the uncoveries are the one thing that would change: an invoice whose
   other works differ from the file too is left as it is and named in the mark. The patient's file, his payments and the doctors' shares do not change. An invoice that was raised is not short any
   more, so a run that was stopped goes on where it was. In a closed period the invoice stays and the difference is an invoice of today, as after every correction of a session. */
const SHORT_UNCOVERY_KEY = 'fixUnc2812', SHORT_UNCOVERY_LAST_DAY = '2026-12-20', UNCOVERY_SERVICE = normalizeName('آنکاوری');
/* quantities per service of invoice lines: { unc: uncoveries that are billed, rest: { service: quantity } } */
function countUncoveriesAndRest(L, S) { const o = { unc: 0, rest: {} }; L.forEach(l => { const q = l && l.svc && !l.shOnly ? Number(l.qty) || 0 : 0; if (!q) return; if (normalizeName((S[l.svc] || {}).name || l.name) === UNCOVERY_SERVICE) o.unc += q; else o.rest[l.svc] = (o.rest[l.svc] || 0) + q; }); return o; }
const sameQuantities = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => (a[k] || 0) === (b[k] || 0));

async function correctShortUncoveries(db) {
  const ST = Object.assign({ st: 'run', inv: [], left: [] }, parseJsonOr(await kvGet(db, SHORT_UNCOVERY_KEY), {})); if (ST.st === 'done') return 'done';
  const S = Object.fromEntries((await db.prepare('SELECT * FROM fin_svc').all()).results.map(s => [s.id, s])), left = [];
  const DAYS = (await db.prepare("SELECT DISTINCT plan, day FROM fin_inv WHERE st='ok' AND by='خودکار' AND cr IS NULL AND day<=? AND plan<>'' AND plan NOT LIKE 'x:%' ORDER BY day, plan").bind(SHORT_UNCOVERY_LAST_DAY).all()).results;
  for (const { plan, day } of DAYS) try { const x = await correctShortUncoveriesOfDay(db, plan, day, S); if (x && x.left) left.push(x); else if (x) { ST.inv.push(x); await kvSet(db, SHORT_UNCOVERY_KEY, JSON.stringify(ST)).run(); } } catch (e) { left.push({ day, left: String((e && e.message) || e).slice(0, 120), retry: 1 }); console.error('short uncoveries', e && e.message); }
  Object.assign(ST, { at: nowIso(), st: left.some(x => x.retry) ? 'open' : 'done', left }); await kvSet(db, SHORT_UNCOVERY_KEY, JSON.stringify(ST)).run();
  if (ST.inv.length) { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; OUTSIDE_PLAN_TOTALS = null; } console.log('short uncoveries corrected:', ST.inv.length, 'left:', left.length); return ST.st; }

/* the invoices of one surgery day of a file → null when they hold every uncovery; { no, day, unc, net: [before, after], today: 1 when the difference is dated today }; { no, left } when not written */
async function correctShortUncoveriesOfDay(db, plan, day, S) {
  const read = () => db.prepare("SELECT * FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND cr IS NULL ORDER BY no").bind(plan, day).all().then(r => r.results), V = await read(), v = V.find(x => x.by === 'خودکار'); if (!v) return null;
  const shut = await isDayInClosedPeriod(db, day), kept = shut ? await readBookedDay(db, plan, day) : null, was = kept ? kept.base || (await readLastDifference(db, plan, day) || {}).now || readInvoiceState(v) : readInvoiceState(v);
  const sug = await suggestInvoice(db, { id: plan, day }); if (!sug || !sug.ok) return { no: v.no, day, left: 'suggest', retry: 1 };
  /* a file that charges no uncovery, or whose uncovery a person billed on another day, is not short here */
  if (!(parseDecimalOrZero(((parseJsonOr((await getRow(db, plan) || {}).data, {}) || {}).pay || {}).unc) > 0)) return null;
  const HAND = (await db.prepare("SELECT lines FROM fin_inv WHERE plan=? AND day<>? AND st='ok' AND cr IS NULL AND by<>'خودکار'").bind(plan, day).all()).results; if (countUncoveriesAndRest(HAND.flatMap(x => parseJsonOr(x.lines, []) || []), S).unc) return { no: v.no, day, left: 'hand' };
  const have = countUncoveriesAndRest([...was.lines, ...V.filter(x => x !== v).flatMap(x => parseJsonOr(x.lines, []) || [])], S), done = countUncoveriesAndRest(sug.lines || [], S); if (done.unc <= have.unc) return null;
  if (!sameQuantities(have.rest, done.rest)) return { no: v.no, day, left: 'works' };
  let now;
  if (shut) { now = await countClosedDayInvoice(db, plan, day); if (!now) return { no: v.no, day, left: 'closed', retry: 1 }; if (await isDiscountOfFile(db, plan)) now = withCashDiscount(now, parseJsonOr(was.cd, null)); /* the discount of the added uncoveries follows below (cashDiscountInvoices) */
    const [a, b] = [now, was].map(s => parseJsonOr(s.cd, null) || {}), cd = now.cd || was.cd ? JSON.stringify(Object.assign({ a: (Number(a.a) || 0) - (Number(b.a) || 0), b: (Number(a.b) || 0) - (Number(b.b) || 0), p: a.p || b.p }, a.f || b.f ? { f: 1 } : {})) : null;
    const D = prepareDifferenceInvoice(db, { id: 'unc:' + v.id, plan, party: v.party || partyOfPlan(plan), pname: v.pname, nid: v.nid, phone: v.phone, pfile: v.pfile, was, now, title: 'اصلاح تعداد آنکاوری صورتحساب شماره‌ی ' + formatPersianNumber(v.no) + ' روز ' + formatJalaliDateOrText(day) + ' (دوره‌ی بسته)', note: 'تفاوت اصلاح صورتحساب', cd, cr: { day, n: 0, was, now } }, await readAccountingSettings(db));
    if (D.error) return { no: v.no, day, left: D.error, retry: 1 }; await db.batch([...D.ops, prepareBookedStateSave(db, plan, day, now, kept.svc)]); }
  else { await rebuildAutoInvoice(db, plan, day, 'خودکار'); const w = (await read()).find(x => x.by === 'خودکار'); now = w ? readInvoiceState(w) : was; if (countUncoveriesAndRest(now.lines, S).unc <= countUncoveriesAndRest(was.lines, S).unc) return { no: v.no, day, left: 'rebuild', retry: 1 }; }
  if (shut) await cashDiscountInvoices(db, plan, 'خودکار', ''); else await settlePostedDiscount(db, plan, 'خودکار', ''); const file = x => formatPersianNumber(x) + ' تومان';
  await db.batch([prepareFinanceEventInsert(db, plan, 'finFix', 'صورتحساب شماره‌ی ' + formatPersianNumber(v.no) + ' اصلاح شد', 'آنکاوری به تعداد پایه‌ها، همان‌طور که در هزینه‌ی پرونده حساب شده بود: مبلغ صورتحساب از ' + file(was.net) + ' به ' + file(now.net) + '؛ هزینه‌ی پرونده و پرداخت‌ها عوض نشد' + (shut ? '؛ دوره‌ی حسابداری این روز بسته است: صورتحساب آن روز عوض نشد و تفاوت با تاریخ امروز ثبت شد' : '') + '.', 'خودکار', ''), bumpQueueVersion(db)]);
  return Object.assign({ no: v.no, day, unc: [have.unc, done.unc], net: [was.net, now.net] }, shut ? { today: 1 } : {}); }
