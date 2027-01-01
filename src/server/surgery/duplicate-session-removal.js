/* the manager removes the last surgery session when it was recorded twice */
/* ---------- td1 (owner, 2026-12-14): a surgery session recorded twice by mistake — the manager removes the last session («حذف جلسه‌ی تکراری»):
   exactly what that save changed goes back (fixtures and parts to the store, follow-ups, appointments, surgery amount, stage), what others did since
   (payments, settlement, discharge) stays; it needs the picture of that save (kept 7 days) and at least one session before it. ---------- */
/* ---------- the surgery amount of the sessions left, when one of them was corrected (or the cost counted again) after the removed session ----------
   What a correction moved was worked out with the removed session in the cost. The general discount of the crowns (in proportion to the crowns done, capped at the
   planned ones) and the cash discount are not the same without it, so the sum of the moves (own) is not the amount of the sessions left. Only the page prices
   sessions; it sends the amount without the last session (actual, prs) and of all of them (all, prsAll). Its figure is taken when
   - it was worked out from the sessions as they are now (seen) and with the prices and terms they were recorded with: its amount of all of them is the recorded
     one (a toman for the rounding of the general discount) and the plan's total has not changed since; otherwise own stays, as recorded;
   - it differs from own by no more than the discounts can explain (removalLimit); more, or a page that does not send it: refused, nothing is recorded.
   Without a discount, a recount, a «لانگ» All on X or an added EXT IMPLANT tooth repeated on one day own is exact and the page is not asked. ---------- */
/* the most the general discount of a plan can be: its toman amount, or the percent of the total before the discounts */
function generalDiscountLimit(d, T) { const p = d.pay || {}, v = Number(toEnglishDigits(String(p.gdv == null ? '' : p.gdv)).replace(/[^\d.]/g, '')) || 0; if (!(v > 0)) return 0;
  if (p.gdm !== 'p') return Math.round(v); const keep = (1 - Math.min(100, v) / 100) * (1 - (isCashDiscountActive(d, T) ? getCashDiscountPercent(p) : 0) / 100), g = readGlobalDiscount(d);
  return Math.max(g ? g.amt : 0, keep > 0 ? Math.ceil(T / keep * Math.min(100, v) / 100) : 0); }
/* {n, cash, recount, long, rep}: each of the n changes moved the general discount by at most all of it, and the cash discount by its rounding (four amounts, half a million each;
   half a toman in a file counted to the toman); a recount is known; the typed prices of a «لانگ» All on X are carried by one session only,
   and so is the price of an EXT IMPLANT tooth added on the surgery day and recorded again the same day (rep: what the corrections of the sessions left had of it, surg.fixl e) */
const removalLimit = (d, T, x) => x.n * (generalDiscountLimit(d, T) + (x.cash && !isExactCashDiscount(d.pay) ? 2e6 : 2)) + x.recount + x.long + x.rep;
function longAllOnXPrice(d, sg) { const has = S => { const i = ((S || {}).aox || {}).isel; return Array.isArray(i) ? i.includes('t:long') : !!(i && i['t:long']); }; if (!has(d.s) && !((sg.sessions || []).some(x => has(x && x.s)))) return 0;
  const p = (((d.s || {}).aox) || {}).ip || {}; return parseWholeNumber(p.lt) + parseWholeNumber(p.lq); }
/* cs: the surgery record now, planned: the plan totals the two amounts were recorded with, own: { actual, prs } by the moves, n, recount: as removalLimit → { actual, prs } or { error } */
function amountOfSessionsLeft(d, T, cs, planned, own, n, recount, req) {
  const cash = isCashDiscountActive(d, T), long = longAllOnXPrice(d, cs), rep = (cs.fixl || []).reduce((t, f) => t + (f.n < cs.sessions.length ? Number(f.e) || 0 : 0), 0); if (cs.actual == null || !(cash || recount || long || rep || generalDiscountLimit(d, T) > 0)) return own;
  const sent = k => req[k] != null && req[k] !== '', hasP = own.prs !== undefined && cs.prs !== undefined; if (!req.seen || !sent('actual') || !sent('all') || (hasP && !(sent('prs') && sent('prsAll')))) return { error: REFRESH_AND_RETRY_ERROR };
  const e = surgSeenErr(req.seen, cs); if (e) return e;
  const near = (a, b) => Math.abs(Number(a) - Number(b)) <= 1, all = Number(req.all); if (!near(all, cs.actual) || !planned.every(x => Number(x) === T)) return own;
  const lim = removalLimit(d, T, { n, cash, recount, long, rep }), fits = (x, y) => Number.isInteger(x) && x >= 0 && Math.abs(x - y) <= lim, x = Number(req.actual); if (!fits(x, own.actual)) return { error: REFRESH_AND_RETRY_ERROR };
  if (!hasP || !near(Math.min(Number(req.prsAll), all), cs.prs)) return { actual: x, prs: own.prs };
  const p = Number(req.prs); return fits(p, own.prs) ? { actual: x, prs: p } : { error: REFRESH_AND_RETRY_ERROR };
}
async function finishDuplicateSessionRemoval(db, id, n, oldSes, by, role, shut, cdFit, unforgiven) {
  await db.batch([prepareFinanceEventInsert(db, id, 'surgDel', 'جلسه‌ی ' + n + ' جراحی (ثبت تکراری) حذف شد', 'ثبت این جلسه برگشت: فیکسچر و مواد به انبار، پیگیری‌ها و مبلغ جراحی مثل قبل از این جلسه؛ پرداخت‌ها دست نخورد.', by, role),
    db.prepare('DELETE FROM surg_snap WHERE pid=? AND n=?').bind(id, n), bumpQueueVersion(db)]);
  let warn = '', oth = '';
  try { oth = await warnOtherServicesInManualInvoices(db, id, oldSes, null, by, role); } catch (e) { console.error('other services in a manual invoice', e && e.message); }
  try { if (shut) warn = await postBooksAfterCorrection(db, id, shut, n, by, role); else await rebuildAutoInvoice(db, id, tehranDay(oldSes.at), by); } catch (e) { console.error('td1 xl', e && e.message); }
  try { warn = [warn, await dropLostUncoveryShares(db, id, by, role)].filter(Boolean).join(' '); } catch (e) { console.error('uncovery shares of a removed session', e && e.message); }
  if (cdFit || await hasPostedDiscount(db, id)) warn = [warn, await cashDiscountInvoices(db, id, by, role)].filter(Boolean).join(' ');
  warn = [oth, warn, forgivenCutText(unforgiven, role)].filter(Boolean).join(' ');
  try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { }
  return Object.assign({ ok: true, n, dropped: 1 }, warn ? { warn } : {});
}
async function removeDuplicateSession(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'حذف جلسه‌ی تکراری فقط با مدیر است.' };
  const id = String(req.id || ''), n = Math.round(Number(req.n) || 0); if (!id || n < 2) return { ok: false, error: 'فقط جلسه‌ای که پیش از آن جلسه‌ی دیگری ثبت شده حذف می‌شود.' };
  const why = trimToLength(String(req.why || '').trim(), 300); if (!why) return { ok: false, error: 'دلیل حذف را بنویسید.' };
  await initSessionSnapshotTable(db);
  const r = await editSameDaySession(db, { id, n, _drop: 1, actual: req.actual, all: req.all, prs: req.prs, prsAll: req.prsAll, exact: req.exact, seen: req.seen, cnt: req.cnt, by: trimToLength(req.by, 60) || 'مدیر', _role: req._role, _user: req._user }, role);
  if (r && r.ok) try { await db.batch([prepareFinanceEventInsert(db, id, 'surgDel', 'دلیل حذف جلسه‌ی ' + n, why, trimToLength(req.by, 60) || 'مدیر', role)]); } catch (e) { }
  return r;
}
