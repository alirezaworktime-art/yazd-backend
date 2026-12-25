/* typed «سایر خدمات» of a corrected session that an invoice written by the accountant holds: the invoice stays as it is and carries a lasting warning (owner, 2026-12-24) */
const OTHER_SERVICE_WARNING = 'سایر خدمات جلسه‌ی جراحی: ';
const otherServiceRowOf = (ses, i) => { const x = ses && Array.isArray(ses.oth) ? ses.oth[i] : null, xx = (ses && Array.isArray(ses.othx) && ses.othx[i]) || {}, t = String((x && x.t) || '').trim(), n = otherServiceCount(xx), a = otherServiceRowTotal(x, xx);
  return t && a > 0 ? { t: trimToLength(t, 60), n, a, d: trimToLength(xx.doc || ses.by, 60) || '' } : null; };
const sayOtherServiceRow = (r, z) => '«' + r.t + '» ' + (r.n > 1 ? formatPersianNumber(r.n) + ' عدد، جمع ' : '') + formatPersianNumber(r.a) + ' تومان' + (z && normalizeName(z.d) !== normalizeName(r.d) && r.d ? ' (' + r.d + ')' : '');
/* the warnings of an invoice from the marks on its lines (os = {w: the row as it was when the invoice was last saved, n: the row now}); a save by the accountant writes new lines, so the marks go */
function listOtherServiceWarnings(v) { const T = []; [].concat(parseJsonOr(v && v.lines, []) || [], parseJsonOr(v && v.fr, []) || []).forEach(l => { if (l && l.os && l.os.w && l.os.n) T.push(OTHER_SERVICE_WARNING + sayOtherServiceRow(l.os.w, l.os.n) + ' در جلسه اصلاح شد و حالا ' + sayOtherServiceRow(l.os.n, l.os.w) + ' است؛ این صورتحساب عوض نشد — بررسی و اصلاح شود'); }); return [...new Set(T)]; }
/* the sessions whose corrected rows the invoice still held as they were */
const listCorrectedOtherServiceSessions = v => [...new Set([].concat(parseJsonOr(v.lines, []) || [], parseJsonOr(v.fr, []) || []).filter(l => l && l.os).map(l => (/@(S[0-9a-z]+)\.o\d+/.exec(String(l.wk || '')) || [])[1]).filter(Boolean))];
/* after a session was corrected (now = null: removed) and before the automatic invoice is rebuilt. Returns the text for the person who corrected it, '' when no invoice of the accountant is concerned */
async function warnOtherServicesInManualInvoices(db, plan, was, now, by, role) {
  const key = getSurgerySessionKey(was), max = Math.max(((was || {}).oth || []).length, ((now || {}).oth || []).length), CH = {}; for (let i = 0; i < Math.min(max, 20); i++) { const a = otherServiceRowOf(was, i), b = otherServiceRowOf(now, i); if (JSON.stringify(a) !== JSON.stringify(b)) CH[i] = { w: a, n: b }; }
  if (!Object.keys(CH).length) return ''; await initFinance(db); await initInvoiceLinkColumns(db);
  const day = tehranDay(was.at), lock = await isDayInClosedPeriod(db, day), V = (await db.prepare("SELECT id, no, lines, fr, wkw FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no").bind(plan, day).all()).results, ops = [], S = [];
  for (const v of V) { const L = parseJsonOr(v.lines, []) || [], F = parseJsonOr(v.fr, []) || [], hit = {};
    L.concat(F).forEach(l => { const m = /@(S[0-9a-z]+)\.o(\d+)(#\d+)?$/.exec(String((l && l.wk) || '')); if (!m || m[1] !== key || !CH[m[2]]) return; const c = CH[m[2]], w = (l.os && l.os.w) || c.w; if (!w) return; hit[m[2]] = c;
      if (c.n && JSON.stringify(w) !== JSON.stringify(c.n)) l.os = { w, n: c.n }; else delete l.os; /* corrected back; a removed row has the warning of a work that is gone */ });
    if (!Object.keys(hit).length) continue;
    const x = { lines: JSON.stringify(L), fr: v.fr ? JSON.stringify(F) : null }, T = (parseJsonOr(v.wkw, []) || []).filter(t => !String(t).startsWith(OTHER_SERVICE_WARNING)).concat(listOtherServiceWarnings(x));
    /* at: a form the accountant opened before this correction is refused on save (it would erase the warning unseen); not in a closed period, where no form is saved */
    ops.push(lock ? db.prepare('UPDATE fin_inv SET lines=?, fr=?, wkw=? WHERE id=?').bind(x.lines, x.fr, T.length ? JSON.stringify(T) : null, v.id) : db.prepare('UPDATE fin_inv SET lines=?, fr=?, wkw=?, at=? WHERE id=?').bind(x.lines, x.fr, T.length ? JSON.stringify(T) : null, nowIso(), v.id));
    S.push('صورتحساب دستی شماره‌ی ' + formatPersianNumber(v.no) + ' (' + formatJalaliDateOrText(day) + '): ' + Object.values(hit).map(c => (c.w ? sayOtherServiceRow(c.w, c.n) : 'ردیف قبلی') + (c.n ? ' حالا ' + sayOtherServiceRow(c.n, c.w) + ' است' : ' از جلسه برداشته شد')).join('؛ ')); }
  if (!ops.length) return ''; const warn = '«سایر خدمات» این جلسه در صورتحساب دستی حسابدار هم آمده و آن صورتحساب عوض نشد. ' + S.join('. ') + '. به حسابدار خبر بدهید تا صورتحساب را بررسی کند.';
  await db.batch([...ops, prepareFinanceEventInsert(db, plan, 'surgFix', '«سایر خدمات» اصلاح‌شده در صورتحساب دستی هست', warn, by, role), bumpQueueVersion(db)]); return warn;
}
