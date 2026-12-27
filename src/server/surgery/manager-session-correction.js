/* the correction of a recorded surgery session on a later day, and what it moved of the surgery amount */
/* ---------- owner, 2026-11-17: the manager corrects a recorded surgery session on any later day (the assistant only on the same day).
   A later-day correction changes what was recorded — implants, fixtures, parts, doctors, materials — and its consequences in numbers: the store gets
   the difference of fixtures/parts, the surgery amount is replaced, and a changed amount of a finished surgery goes to «منتظر تسویه». It does NOT
   redo the follow-ups, appointments, the «last session» mark or the prosthesis stage: those already happened in the days since. ---------- */
const listSessionStockItems = ses => { const B = []; for (const k of Object.keys((ses && ses.imp) || {}).slice(0, 40)) { const m = ses.imp[k] || {};
  if (m.b && m.d && m.l && m.src !== 'loan') { const s2 = (m.rs === 'fail' && Number(m.rep)) ? getReplacementFixtureItem(m) : null; if (s2) { B.push([{ kind: 'fix', b: m.b, sys: m.sys, d: m.d, l: m.l }, 1, k]); B.push([s2, 1, k]); } else B.push([{ kind: 'fix', b: m.b, sys: m.sys, d: m.d, l: m.l }, (m.rs === 'fail' && Number(m.rep)) ? 2 : 1, k]); }
  if ((m.ht === 'heal' || m.ht === 'cover') && m.b) B.push([{ kind: m.ht, b: m.b, sys: m.sys, d: m.hs || '-' }, 1, k]); } return B; }; /* fa1 F: each entry names its tooth (third element), for the reports that net give-backs (matchReturnsToUses) */
const teethOnlyIn = (A, B) => { const R = B.slice(); return A.filter(t => { const i = R.indexOf(t); if (i < 0) return true; R.splice(i, 1); return false; }); }; /* one entry per unit */
/* the number of the session a unit of the store left with (listHeldUnits): the one its correction names, otherwise the last one saved before it that holds the item (k) on its tooth; a unit of a paper file: none */
function getSessionOfUnit(S, u, k) {
  const f = /اصلاح جلسه‌ی (\d+) جراحی/.exec(u.note); if (f) return Number(f[1]); if (/^پرونده‌ی کاغذی/.test(u.note)) return 0;
  let last = 0, same = 0; S.forEach((s, i) => { if (!s || s.arc || String(s.savedAt || '') > u.at) return; last = i + 1; if (listSessionStockItems(s).some(([sp, , t]) => trimToLength(t, 4) === u.tooth && buildStockItemSpec(sp).k === k)) same = i + 1; });
  return same || last;
}
/* the sheet of a recorded session replaces it and the surgery amount: refused when the surgery record is not the one the sheet was opened from
   (seen: { a: the recorded amount, where the login sees it; s: the mark of every session: its save, its last correction and reception's last change of a
   re-implant amount (changeReimplantTariff) }; an older page sends none) */
const sessionMarks = S => (Array.isArray(S) ? S : []).map(x => { const r = Object.values((x && x.imp) || {}).map(m => (((m && m.rpLog) || []).slice(-1)[0] || {}).at || '').filter(Boolean).join(); return ((x && x.savedAt) || '') + '|' + ((x && x.edited && x.edited.at) || '') + (r ? '|' + r : ''); });
const surgSeenErr = (seen, sg) => !seen || typeof seen !== 'object' || (JSON.stringify(seen.s) === JSON.stringify(sessionMarks(sg.sessions)) && (seen.a == null || Number(seen.a) === (Number(sg.actual) || 0))) ? null
  : { ok: false, error: 'پرونده‌ی جراحی این بیمار هم‌زمان تغییر کرد؛ برگه را ببندید و دوباره باز کنید.' };
/* the plan the page priced its amount with (seen.v, the version _v it was given) is not the plan of now: reception moved the payment to full cash or back, the
   plan was agreed again, its brand was chosen. The amount would stand on terms the file no longer has, beside the plan total of now. An older page sends none */
const planChangedSinceRead = (seen, d) => !!seen && typeof seen === 'object' && typeof seen.v === 'string' && !!seen.v && seen.v !== String((d || {}).updatedAt || '');
/* a page still open from before the discounts were counted by plan part (it says what it saw, but not the plan) works out another amount for a file recorded on that count */
const countedByOlderPage = (seen, d, sg) => !!seen && typeof seen === 'object' && typeof seen.v !== 'string' && !!(d && d.updatedAt) && (fileCountsDiscountByPart(sg) || hasReimplantedJaws(sg));
/* surg.fixd: what the corrections of each recorded session moved of the surgery amount since its save (editSameDaySession)
   surg.fixl: the same and the same-day edits (editSameDaySession), one by one: at = the time in the mark of the session, x = the amount, p = the prosthesis share inside it, c = what a change of the surgery work alone moved the cut of that share (moveProsthesisShare) */
const surgFixLog = (sg, n, x, at, p, c) => { sg.fixl = (Array.isArray(sg.fixl) ? sg.fixl : []).slice(-59).concat([Object.assign({ at, n, x }, p ? { p } : {}, c ? { c } : {})]); };
/* what an entry of that log moved of the prosthesis share in the surgery record (sg.prs) */
const shareMovedByFix = f => (Number(f.p) || 0) + (Number(f.c) || 0);
const surgFixMoved = (sg, n, x, at, p, c) => { sg.fixd = Object.assign({}, sg.fixd, { [n]: (Number((sg.fixd || {})[n]) || 0) + x }); surgFixLog(sg, n, x, at, p, c); };
/* the prosthesis share after a change that moves the surgery work only (a count, a re-implant tariff). It is cut when a general discount is above the surgery work done, so it can move with that
   work, by no more than the work itself (most). The page sends it as it is after the change (prs) and before it (prs0): taken when prs0 is the recorded share, else the recorded one stays.
   In a file on the earlier count it is kept cut to the whole amount (was: before the change) and the page sends it uncut */
const shareInMovedAmount = (sg, was, req, most) => { const p0 = Number(sg.prs) || 0, sent = v => v == null || v === '' ? NaN : Number(v), p = sent(req.prs);
  const fits = Number.isInteger(p) && (fileCountsDiscountByPart(sg) ? Math.abs(sent(req.prs0) - p0) <= 1 && p >= 0 && Math.abs(p - p0) <= Math.abs(most) + 1 : Math.min(p, was) === p0); return Math.min(fits ? p : p0, sg.actual); };
/* … put into the surgery record; what it moved, for the log of the corrections (a file on the earlier count: none, a sheet opened earlier sends the share uncut) */
function moveProsthesisShare(sg, was, req, most) { if (sg.prs === undefined) return 0; const p0 = Number(sg.prs) || 0; sg.prs = shareInMovedAmount(sg, was, req, most); return fileCountsDiscountByPart(sg) ? sg.prs - p0 : 0; }
/* a new session priced from a sheet opened earlier (seen, S = the sessions already recorded): what the corrections made since moved */
const surgMovedSince = (seen, sg, S) => { const L = seen && Array.isArray(seen.s) ? seen.s : [], r = { x: 0, p: 0, c: 0 }; (Array.isArray(sg.fixl) ? sg.fixl : []).forEach(f => { const m = String(L[f.n - 1] || '').split(/[|,]/), s = S[f.n - 1];
  if (s && m[0] && m[0] === s.savedAt && !m.some(t => t >= f.at)) { r.x += Number(f.x) || 0; r.p += Number(f.p) || 0; r.c += Number(f.c) || 0; } }); return r; };
async function correctPastSession(db, req, role) {
  /* owner, 2026-12-17: each role edits its own section with no date limit, the manager edits all — the surgery session is the surgery login's own */
  if (role !== 'manager' && role !== 'surgery') return { ok: false, error: 'اصلاح جلسه‌ی جراحی با ورود پزشک (روز جراحی) یا مدیر است.' };
  const MG = role === 'manager', WHO = MG ? 'مدیر' : 'پزشک';
  const id = String(req.id || ''), n = Math.round(Number(req.n) || 0), o = await getRow(db, id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const sg = parseJsonOr(o.surg, null) || {}, S = Array.isArray(sg.sessions) ? sg.sessions : [], old = S[n - 1];
  if (!old) return { ok: false, error: 'این جلسه در پرونده پیدا نشد.' };
  if (old.arc) return { ok: false, error: 'جلسه‌های پرونده‌ی کاغذی از «ویرایش پرونده‌ی کاغذی» اصلاح می‌شوند.' };
  { const e = surgSeenErr(req.seen, sg); if (e) return e; if (countedByOlderPage(req.seen, parseJsonOr(o.data, {}), sg)) return { ok: false, error: REFRESH_AND_RETRY_ERROR }; }
  if (req.rc && planChangedSinceRead(req.seen, parseJsonOr(o.data, {}))) return { ok: false, error: EARLIER_SESSION_CHANGED_ERROR };
  const ses = req.session && typeof req.session === 'object' ? req.session : null; if (!ses) return { ok: false, error: 'اطلاعات جلسه نرسید.' };
  if (JSON.stringify(ses).length > 200000) return { ok: false, error: 'اطلاعات جلسه بیش از حد بزرگ است.' };
  { const imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {}; const bad = Object.keys(imp).filter(k => { const m = imp[k] || {}; return !String(m.b == null ? '' : m.b).trim() || !String(m.d == null ? '' : m.d).trim() || !String(m.l == null ? '' : m.l).trim(); });
    if (bad.length) return { ok: false, error: 'برند، قطر و طول فیکسچر این دندان‌ها ثبت نشده: ' + bad.slice(0, 12).map(k => trimToLength(k, 4)).join('، ') }; }
  normalizeReimplantedJaws(ses);
  { const e = sessionCountsGuard(parseJsonOr(o.data, {}) || {}, sg, req, old); if (e) return e; if (Number(ses.hlr) || ses.ucn != null) cleanSessionHealing(ses); }
  { let e = null; try { const d = parseJsonOr(o.data, {}) || {}; e = healingBelowReturned(d, sg, old, ses, await chargedHealingPrice(db, o, d), (await healingForgiven(db, o, sg)).f) || await healingPriceGuard(db, o, req, old) || await dropUnchargedHealing(db, o, req); } catch (x) { delete req.hp; console.error('td4 hl fix', x && x.message); } if (e) return e; } /* td4 #4: a plan not charging healing */
  let actual = Math.round(Number(toEnglishDigits(req.actual))); if (!Number.isFinite(actual) || actual < 0 || actual > 1e13) return { ok: false, error: 'مبلغ جلسه نامعتبر است.' };
  /* the surgery login is not given the recorded amount: its page sends the sessions priced before (was) and after (actual), and the recorded amount moves by the
     difference only (what is in it besides the sessions — the work of a paper file, a reception price change — stays) */
  { const was = req.was == null || req.was === '' ? NaN : Math.round(Number(toEnglishDigits(String(req.was)))); if (role === 'surgery' && Number.isFinite(was) && was >= 0 && sg.actual != null && Number.isFinite(Number(sg.actual))) actual = Math.max(0, Number(sg.actual) + actual - was); }
  const by = trimToLength(req.by, 60) || WHO, now = nowIso(), ops = [];
  const neu = Object.assign({}, ses, { n, at: old.at, jalali: old.jalali, savedAt: old.savedAt, fu: old.fu, unc: old.unc, tmp: old.tmp }); neu.rowTariffs = buildRowTariffs(parseJsonOr(o.data, {}) || {}, neu, old); keepSessionRules(neu, old);
  if (old.sid) neu.sid = old.sid; else delete neu.sid;
  if (Number(old.ucv)) neu.ucv = 1; else delete neu.ucv; /* td4 #11: the uncovery rule stays the stored session's own */
  neu.st = cleanUnitAssistants(neu.st); if (!Object.keys(neu.st).length) delete neu.st; cleanSessionGbr(neu);
  if (neu.oth !== undefined) { const L = (Array.isArray(neu.oth) ? neu.oth : []).slice(0, 200).map(x => { const t = trimToLength(String((x && x.t) || '').trim(), 80), raw = toEnglishDigits(String(x && x.amt != null ? x.amt : '')).trim(), v = /^-/.test(raw) ? 0 : Math.round(Number(raw.replace(/[^\d.]/g, ''))); return t ? Object.assign({ t, amt: Number.isFinite(v) && v > 0 && v <= 1e10 ? v : 0 }, x.u ? { u: 1 } : {}) : null; }).filter(Boolean).slice(0, 20); if (L.length) neu.oth = L; else delete neu.oth; } /* td4 #5: u kept */
  if (old.clk) neu.clk = old.clk;
  keepCountTime(old, neu, now);
  neu.edited = Object.assign({ at: now, by, c: ((old.edited && Number(old.edited.c)) || 0) + 1 }, MG ? { mgr: 1 } : { role });
  /* store: the difference between what was recorded and what is recorded now */
  const net = {}, held = {}; for (const [bag, sign] of [[listSessionStockItems(old), 1], [listSessionStockItems(neu), -1]]) for (const [spec, q, t] of bag) { const it = await findOrCreateStockItem(db, spec), h = held[it.id] || (held[it.id] = { k: buildStockItemSpec(spec).k, 1: [], '-1': [] }); net[it.id] = (net[it.id] || 0) + sign * q; for (let i = 0; i < q; i++) h[sign].push(trimToLength(t, 4)); }
  let moved = 0; for (const item of Object.keys(net)) { const d = net[item], h = held[item], nt = 'اصلاح جلسه‌ی ' + n + ' جراحی توسط ' + WHO + ' — ' + (d > 0 ? 'برگشت به انبار' : 'مصرف اضافه'); if (!d) continue;
    /* one row per unit taken, with its tooth, so that very unit comes back when the tooth is corrected again; a tooth that took over the unit of one that left (the first ones) takes nothing */
    ops.push(...(d < 0 ? teethOnlyIn(h[-1], h[1]).slice(d).flatMap(t => buildStockMoveOps(db, item, -1, 'use', by, nt + ' — دندان ' + t, o.id, o.name))
    : buildGiveBackOps(db, item, pickUnitsToReturn(pickSessionUnits(await listHeldUnits(db, item, o.id), d, u => getSessionOfUnit(S, u, h.k) === n, h[1], teethOnlyIn(h[1], h[-1])), d), 'use', by, nt, o.id, o.name))); moved += Math.abs(d); }
  if (moved) ops.push(bumpInventoryVersion(db));
  const before = { sessions: S.slice() }; S[n - 1] = neu; const was = Number(sg.actual) || 0, prs0 = sg.prs; sg.actual = actual;
  let settle = o.settle || '', fgCut = 0;
  /* td3 #12: the prosthesis part inside the amount, sent by the page with the corrected sessions (kept as it was when not sent) */
  { const p = Math.round(Number(toEnglishDigits(String(req.prs == null ? '' : req.prs)))); if (req.prs != null && req.prs !== '' && Number.isFinite(p) && p >= 0) { sg.prs = Math.min(p, actual); recountCountedPlan(sg, parseJsonOr(o.data, {}) || {}); } else if (sg.prs !== undefined) sg.prs = Math.min(Number(sg.prs) || 0, actual); }
  { const p = prs0 === undefined ? 0 : sg.prs - prs0; if (actual !== was || p) surgFixMoved(sg, n, actual - was, now, p); }
  const cd = await refitSurgeryDiscount(db, o, sg, sg.finishedAt);
  if (sg.finished) { sg.diff = sg.actual - (Number(sg.planned) || 0); fgCut = await fitForgivenToCost(db, o, parseJsonOr(o.surg, {}), sg); const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' || Number(sg.settledDiff) ? 'done' : ''); }
  if (JSON.stringify(sg).length > 1500000) return { ok: false, error: 'اطلاعات جراحی این بیمار بیش از حد بزرگ است.' };
  ops.push(db.prepare('UPDATE plans SET surg=?, settle=?, updatedAt=? WHERE id=?').bind(JSON.stringify(sg), settle, now, o.id), ...await keepHealingPrice(db, o, sg, req.hp), ...(cd ? [prepareDiscountRefitEvent(db, o.id, cd, by, role, 'اصلاح جلسه‌ی ' + n)] : []), ...(fgCut ? [forgivenCutEvent(db, o.id, fgCut, by, role)] : []),
    prepareFinanceEventInsert(db, o.id, 'surgFix', 'جلسه‌ی ' + n + ' جراحی توسط ' + WHO + ' (' + by + ') اصلاح شد', [moved ? 'انبار: ' + moved + ' قلم جابه‌جا شد' : 'انبار بدون تغییر', was !== actual ? 'هزینه‌ی جراحی از ' + was + ' به ' + actual + ' تومان' : ''].filter(Boolean).join(' · '), by, role), bumpQueueVersion(db));
  const day = tehranDay(old.at), shut = await readBooksBeforeCorrection(db, o.id, day, getSurgerySessionKey(old)); /* a closed day before the correction */
  const linked = listDaysOfChangedJaws(before, sg, day); for (const x of linked) x.shut = await readBooksBeforeCorrection(db, o.id, x.day, x.sk);
  await db.batch(ops);
  let out = { ok: true, n, settle, moved };
  try { if (settle === 'pending') { const x = await netOpenRefunds(db, o.id, by, MG ? 'manager' : role); if (x && x.used) { out.settle = x.settle; out.fx7net = x.used; } } } catch (e) { console.error('m43b net', e && e.message); }
  try { out.warn = await warnOtherServicesInManualInvoices(db, o.id, old, neu, by, role); } catch (e) { console.error('other services in a manual invoice', e && e.message); }
  try { if (shut) { const w = await postBooksAfterCorrection(db, o.id, shut, n, by, role); if (w) out.warn = [out.warn, w].filter(Boolean).join(' '); } else await rebuildAutoInvoice(db, o.id, day, by, false, null, false, { oth: getSurgerySessionKey(old) }); } catch (e) { console.error('m43b xl', e && e.message); }
  for (const x of linked) try { const w = x.shut ? await postBooksAfterCorrection(db, o.id, x.shut, x.n, by, role) : (await rebuildAutoInvoice(db, o.id, x.day, by), ''); if (w) out.warn = [out.warn, w].filter(Boolean).join(' '); } catch (e) { console.error('invoice of a later session', e && e.message); }
  try { const w = await dropLostUncoveryShares(db, o.id, by, role); if (w) out.warn = [out.warn, w].filter(Boolean).join(' '); } catch (e) { console.error('uncovery shares of a corrected session', e && e.message); }
  if (sg.m52d || await hasPostedDiscount(db, o.id)) { const w = await cashDiscountInvoices(db, o.id, by, role); if (w) out.warn = [out.warn, w].filter(Boolean).join(' '); }
  try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { }
  out.warn = [out.warn, forgivenCutText(fgCut, role)].filter(Boolean).join(' '); if (!out.warn) delete out.warn; req.note = 'اصلاح جلسه‌ی ' + n + ' توسط ' + WHO;
  return out;
}
