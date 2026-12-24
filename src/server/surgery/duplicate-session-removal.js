/* the manager removes the last surgery session when it was recorded twice */
/* ---------- td1 (owner, 2026-12-14): a surgery session recorded twice by mistake — the manager removes the last session («حذف جلسه‌ی تکراری»):
   exactly what that save changed goes back (fixtures and parts to the store, follow-ups, appointments, surgery amount, stage), what others did since
   (payments, settlement, discharge) stays; it needs the picture of that save (kept 7 days) and at least one session before it. ---------- */
async function finishDuplicateSessionRemoval(db, id, n, oldSes, by, role, shut, cdFit) {
  await db.batch([prepareFinanceEventInsert(db, id, 'surgDel', 'جلسه‌ی ' + n + ' جراحی (ثبت تکراری) حذف شد', 'ثبت این جلسه برگشت: فیکسچر و مواد به انبار، پیگیری‌ها و مبلغ جراحی مثل قبل از این جلسه؛ پرداخت‌ها دست نخورد.', by, role),
    db.prepare('DELETE FROM surg_snap WHERE pid=? AND n=?').bind(id, n), bumpQueueVersion(db)]);
  let warn = '', oth = '';
  try { oth = await warnOtherServicesInManualInvoices(db, id, oldSes, null, by, role); } catch (e) { console.error('other services in a manual invoice', e && e.message); }
  try { if (shut) warn = await closedDayWarning(db, id, tehranDay(oldSes.at), shut, n, by, role); else await rebuildAutoInvoice(db, id, tehranDay(oldSes.at), by); } catch (e) { console.error('td1 xl', e && e.message); }
  if (cdFit) warn = [warn, await cashDiscountInvoices(db, id, by, role)].filter(Boolean).join(' ');
  warn = [oth, warn].filter(Boolean).join(' ');
  try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { }
  return Object.assign({ ok: true, n, dropped: 1 }, warn ? { warn } : {});
}
async function removeDuplicateSession(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'حذف جلسه‌ی تکراری فقط با مدیر است.' };
  const id = String(req.id || ''), n = Math.round(Number(req.n) || 0); if (!id || n < 2) return { ok: false, error: 'فقط جلسه‌ای که پیش از آن جلسه‌ی دیگری ثبت شده حذف می‌شود.' };
  const why = trimToLength(String(req.why || '').trim(), 300); if (!why) return { ok: false, error: 'دلیل حذف را بنویسید.' };
  await initSessionSnapshotTable(db);
  const r = await editSameDaySession(db, { id, n, _drop: 1, actual: req.actual, all: req.all, exact: req.exact, seen: req.seen, by: trimToLength(req.by, 60) || 'مدیر', _role: req._role, _user: req._user }, role);
  if (r && r.ok) try { await db.batch([prepareFinanceEventInsert(db, id, 'surgDel', 'دلیل حذف جلسه‌ی ' + n, why, trimToLength(req.by, 60) || 'مدیر', role)]); } catch (e) { }
  return r;
}
