/* the typed tariff of a re-implant: its accounting service, and its change by reception */
/* ---- owner, 2026-11-09: accounting line of a re-implant = service «کاشت مجدد» at the tariff typed on the surgery day (first / second), doctor fee 0 ---- */
const REIMPLANT_SERVICE = 'کاشت مجدد', REIMPLANT_ROUND_LABELS = { 1: 'کاشت مجدد اول', 2: 'کاشت مجدد دوم' };
const parseReimplantTariff = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 && n <= 1e13 ? n : 0; };
async function findOrCreateReimplantService(db) { let s = await db.prepare('SELECT id FROM fin_svc WHERE name=?').bind(REIMPLANT_SERVICE).first(); if (!s) { await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svpk2redo', REIMPLANT_SERVICE, 's', 0, 'doctor', 991).run(); s = { id: 'svpk2redo' }; } return s.id; }
const listReimplantsOfDay = (sg, day) => { const out = {}; (sg.sessions || []).forEach(ses => { if (!ses || ses.arc || tehranDay(ses.at) !== day) return; /* fa1 N: not a paper-course session */ Object.entries(ses.imp || {}).forEach(([k, m]) => { if (m && m.rs === 'redo') out[k] = { ri: Number(m.ri) === 2 ? 2 : 1, rp: parseReimplantTariff(m.rp), m, sk: getSurgerySessionKey(ses) /* audit2 money W3: its session (work id) */ }; }); }); return out; };

/* (3) re-implant tariff by reception */
const isImplantToothSelected = (S, k) => { const sel = S && S.imp && S.imp.sel; return Array.isArray(sel) ? sel.includes(k) : !!(sel && sel[k]); };
async function changeReimplantTariff(db, req, role) {
  if (!RCM_ROLES[role]) return { ok: false, error: 'این تغییر با پذیرش، مشاور یا مدیر است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const raw = o.surg, sg = parseJsonOr(raw, null); if (!sg || !Array.isArray(sg.sessions)) return { ok: false, error: 'برای این بیمار جلسه‌ی جراحی ثبت نشده است.' };
  const n = Number(req.n), k = trimToLength(req.k, 8), ses = sg.sessions.find(s => s && Number(s.n) === n), m = ses && ses.imp && ses.imp[k];
  if (!ses || !m || m.rs !== 'redo' || !isImplantToothSelected(ses.s, k)) return { ok: false, error: 'این دندان در این جلسه کاشت مجدد ثبت نشده است.' };
  if (sg.arc || ses.arc) return { ok: false, error: 'مبلغ پرونده‌ی کاغذی از ویرایش پرونده‌ی کاغذی عوض می‌شود.' };
  const sday = tehranDay(Date.parse(ses.savedAt || ses.at || '')); if (sday !== tehranDay()) return { ok: false, error: 'مبلغ کاشت مجدد فقط در همان روز جراحی در پذیرش عوض می‌شود؛ بعد از آن با مدیر (اصلاح جلسه‌ی جراحی).' };
  { const e = getAmountError(req.rp, 'کاشت مجدد'); if (e) return { ok: false, error: e }; } /* digits only, as every typed amount */
  const nw = parseReceptionAmount(req.rp); if (!Number.isFinite(nw) || nw > 1e11) return { ok: false, error: 'مبلغ نامعتبر است.' };
  const old = Math.max(0, Math.round(Number(toEnglishDigits(String(m.rp == null ? '' : m.rp)).replace(/[^\d.]/g, '')) || 0));
  if (old === nw) return { ok: true, same: 1, rp: nw };
  if (!Number.isFinite(Number(sg.actual))) return { ok: false, error: 'هزینه‌ی ثبت‌شده‌ی جراحی این بیمار نامعتبر است؛ با مدیر هماهنگ کنید.' };
  if (o.queue === 'surgery') return { ok: false, error: 'این بیمار الان در کارتابل جراحی است؛ مبلغ کاشت مجدد را بعد از ثبت جلسه عوض کنید.' };
  if (sentRounded(parseJsonOr(o.data, {}) || {}, Number(o.total) || 0, req)) return { ok: false, error: REFRESH_AND_RETRY_ERROR };
  const ch = nw - old, dd = Number(req.delta); /* the change of the surgery-day cost, computed by the page like the surgery day (5% cash discount included) */
  if (!Number.isInteger(dd) || Math.sign(dd) !== Math.sign(ch) || Math.abs(dd) > Math.abs(ch) || Math.abs(dd) * 2 < Math.abs(ch)) return { ok: false, error: 'تغییر هزینه‌ی جراحی درست حساب نشد؛ صفحه را دوباره باز کنید. چیزی ثبت نشد.' };
  const by = trimToLength(req.by, 60) || ((req._user && req._user.name) || '');
  const at = nowIso(); m.rp = nw; (m.rpLog = Array.isArray(m.rpLog) ? m.rpLog.slice(-9) : []).push({ at, by, old, nw, dd, role });
  const was = Number(sg.actual); sg.actual = was + dd; if (sg.prs !== undefined) sg.prs = shareInMovedAmount(sg, was, req.prs); surgFixMoved(sg, n, dd, at); /* no share, as in changeSessionCounts */
  let settle = o.settle || '', cd = null, fgCut = 0;
  cd = await refitSurgeryDiscount(db, o, sg, sg.finishedAt);
  if (sg.finished) { sg.diff = sg.actual - (Number(sg.planned) || 0); fgCut = await fitForgivenToCost(db, o, parseJsonOr(raw, {}), sg); const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' || fgCut ? 'done' : ''); }
  const day = tehranDay(ses.at), shut = await readBooksBeforeCorrection(db, o.id, day); /* the books closed up to today */
  const u = await db.prepare('UPDATE plans SET surg=?, settle=? WHERE id=? AND surg=?').bind(JSON.stringify(sg), settle, o.id, raw).run();
  if (!u.meta.changes) return { ok: false, error: 'پرونده هم‌زمان تغییر کرد؛ دوباره باز کنید و ثبت کنید.' };
  await db.batch([...(fgCut ? [forgivenCutEvent(db, o.id, fgCut, by, role)] : []), prepareReceptionMoneyEventInsert(db, o.id, by, role, 'مبلغ کاشت مجدد دندان ' + k + ' (جلسه‌ی ' + n + ')', 'از ' + (old ? formatPersianNumber(old) + ' تومان' : 'رایگان') + ' به ' + (nw ? formatPersianNumber(nw) + ' تومان' : 'رایگان') + (dd !== ch ? ' (هزینه‌ی پرونده ' + formatPersianNumber(dd) + ' تومان با تخفیف نقدی)' : '')), ...(cd ? [prepareDiscountRefitEvent(db, o.id, cd, by, role, 'مبلغ کاشت مجدد')] : []), bumpQueueVersion(db)]);
  let told = ''; try { if (shut) told = await postBooksAfterCorrection(db, o.id, shut, n, by, role); else await rebuildAutoInvoice(db, o.id, day, by); } catch (e) { console.error('rcmRedo xl', e && e.message); } /* the automatic invoice of the surgery day, as every correction of a session */
  const warn = [told, forgivenCutText(fgCut, role), sg.m52d || await hasPostedDiscount(db, o.id) ? await cashDiscountInvoices(db, o.id, by, role) : ''].filter(Boolean).join(' ');
  try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { }
  return Object.assign({ ok: true, rp: nw, old, actual: sg.actual, diff: sg.finished ? sg.diff : null, settle }, warn ? { warn } : {});
}
