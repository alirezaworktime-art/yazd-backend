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
   - with an earlier session of the same day the removed one may have repeated its work, which is charged once («یک دندان، یک ردیف»). Moves of the earlier session made or
     ended such a repeat, so own can be apart by all of that work: with a repeat (sameDayWork) any amount up to the recorded one is taken, also when the plan or its prices
     changed since (the page sends the recorded amount less what the removed session is worth beside the others).
   Without a discount, a recount, a «لانگ» All on X or an earlier session of the day own is exact and the page is not asked. ---------- */
/* the most the general discount of a plan can be: its toman amount, or the percent of the total before the discounts */
function generalDiscountLimit(d, T) { const p = d.pay || {}, v = Number(toEnglishDigits(String(p.gdv == null ? '' : p.gdv)).replace(/[^\d.]/g, '')) || 0; if (!(v > 0)) return 0;
  if (p.gdm !== 'p') return Math.round(v); const keep = (1 - Math.min(100, v) / 100) * (1 - (isCashDiscountActive(d, T) ? getCashDiscountPercent(p) : 0) / 100), g = readGlobalDiscount(d);
  return Math.max(g ? g.amt : 0, keep > 0 ? Math.ceil(T / keep * Math.min(100, v) / 100) : 0); }
/* {n, cash, recount, long}: each of the n changes moved the general discount by at most all of it, and the cash discount by its rounding (four amounts, half a million each;
   half a toman in a file counted to the toman); a recount is known; the typed prices of a «لانگ» All on X are carried by one session only */
const removalLimit = (d, T, x) => x.n * (generalDiscountLimit(d, T) + (x.cash && !isExactCashDiscount(d.pay) ? 2e6 : 2)) + x.recount + x.long;
function longAllOnXPrice(d, sg) { const has = S => { const i = ((S || {}).aox || {}).isel; return Array.isArray(i) ? i.includes('t:long') : !!(i && i['t:long']); }; if (!has(d.s) && !((sg.sessions || []).some(x => has(x && x.s)))) return 0;
  const p = (((d.s || {}).aox) || {}).ip || {}; return parseWholeNumber(p.lt) + parseWholeNumber(p.lq); }
/* the last session (n) and the earlier ones of its day, in a file that charges a repeated work once: null = none; repeat: they share a work now or did when it was recorded
   (before: the surgery record without it); edited: the last session had other work meanwhile, or a session of
   the day whose repeats were in the moves is already removed (surg.rpd = that day). The same for a last session with a re-implanted base of a jaw and the bases placed before it, on any day and in any file (listBasesPlacedBefore) */
function sameDayWork(cs, before, n) { const last = cs.sessions[n - 1], day = tehranDay(last.at), left = cs.sessions.slice(0, n - 1); const jaw = [left, (before && before.sessions) || []].some(S => listBasesPlacedBefore({ sessions: S.concat([last]) }, last).length > 0);
  if (!jaw && (!fileCountsDiscountByPart(cs) || !left.some(x => x && !x.arc && tehranDay(x.at) === day))) return null;
  return { day, edited: !!last.edited || cs.rpd === day, repeat: jaw || [left, (before && before.sessions) || []].some(S => dropRepeatedWorks({ sessions: S.concat([last]) }, day).M.size > 0) }; }
/* cs: the surgery record now, planned: the plan totals the two amounts were recorded with, own: { actual, prs } by the moves, n, recount: as removalLimit, shared: sameDayWork → { actual, prs } or { error } */
function amountOfSessionsLeft(d, T, cs, planned, own, n, recount, shared, req) {
  const cash = isCashDiscountActive(d, T), long = longAllOnXPrice(d, cs); if (cs.actual == null || !(cash || recount || long || shared || generalDiscountLimit(d, T) > 0)) return own;
  const sent = k => req[k] != null && req[k] !== '', hasP = own.prs !== undefined && cs.prs !== undefined; if (!req.seen || !sent('actual') || !sent('all') || (hasP && !(sent('prs') && sent('prsAll')))) return { error: REFRESH_AND_RETRY_ERROR };
  const e = surgSeenErr(req.seen, cs); if (e) return e;
  const near = (a, b) => Math.abs(Number(a) - Number(b)) <= 1, all = Number(req.all), x = Number(req.actual), upTo = (x, y) => Number.isInteger(x) && x >= 0 && x <= Number(y) + 1;
  if (!near(all, cs.actual) || !planned.every(x => Number(x) === T)) { if (!(shared && shared.repeat)) return own; const p = hasP ? Math.max(0, cs.prs - (Number(req.prsAll) - Number(req.prs))) : own.prs;
    return upTo(x, cs.actual) && (!hasP || upTo(p, cs.prs)) ? { actual: x, prs: p } : { error: REFRESH_AND_RETRY_ERROR }; }
  const lim = removalLimit(d, T, { n, cash, recount, long }), wide = !!shared && (shared.repeat || shared.edited), fits = (x, y, now) => (Number.isInteger(x) && x >= 0 && Math.abs(x - y) <= lim) || (wide && upTo(x, now)); if (!fits(x, own.actual, cs.actual)) return { error: REFRESH_AND_RETRY_ERROR };
  if (!hasP || !near(Math.min(Number(req.prsAll), all), cs.prs)) return { actual: x, prs: own.prs };
  const p = Number(req.prs); return fits(p, own.prs, req.prsAll) ? { actual: x, prs: p } : { error: REFRESH_AND_RETRY_ERROR };
}
/* the treatment type was changed after the removed session: the picture made before it has the cost, the crowns and the plan total of the earlier type. The sessions left as the page prices them with the
   plan of now (its figure of all of them is the recorded one), against the total of now; the difference of a surgery that had ended before the removed session is counted again with them.
   d, T: the plan and its total now, cs: the surgery record now, bs: the one before the removed session, saved at savedAt → { actual, prs, planned, diff?, endPrs? } or null (no such change, or
   figures that do not fit: the amounts of the picture stay) */
function sessionsLeftOfNewType(d, T, cs, bs, savedAt, req) {
  if (!bs || Number(bs.planned) === T || Number(cs.planned) !== T || !(String((d.h || {}).typeAt || '') > String(savedAt))) return null;
  const near = (a, b) => a != null && a !== '' && Math.abs(Number(a) - Number(b)) <= 1, x = Number(req.actual), p = Number(req.prs), end = String(bs.finishedAt || '');
  if (cs.prs == null || !req.seen || surgSeenErr(req.seen, cs) || !near(req.all, cs.actual) || !near(req.prsAll, cs.prs) || req.actual == null || req.prs == null || !Number.isInteger(x) || !Number.isInteger(p) || p < 0 || x < p || x > Number(cs.actual) + 1) return null;
  if (!end || isPaperCourseEnd(d, bs)) return { actual: x, prs: p, planned: T }; /* no surgery of the plan ended before the removed session (the end of the old course of a paper file is none): no difference yet */
  return (bs.sessions || []).every(s => String((s && (s.savedAt || s.at)) || '') <= end) ? { actual: x, prs: p, planned: T, diff: x - T, ...(bs.finished ? {} : { endPrs: p }) } : null; }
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
  const r = await editSameDaySession(db, { id, n, _drop: 1, actual: req.actual, all: req.all, prs: req.prs, prsAll: req.prsAll, exact: req.exact, seen: req.seen, by: trimToLength(req.by, 60) || 'مدیر', _role: req._role, _user: req._user }, role);
  if (r && r.ok) try { await db.batch([prepareFinanceEventInsert(db, id, 'surgDel', 'دلیل حذف جلسه‌ی ' + n, why, trimToLength(req.by, 60) || 'مدیر', role)]); } catch (e) { }
  return r;
}
