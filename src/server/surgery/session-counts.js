/* the uncovery and healing counts of a recorded session, changed in the patient file */
/* ---------- the uncovery and healing counts of a recorded surgery session (owner, 2026-12-23) ----------
   «دست دستیار و منشی باز باشد که بتواند تعداد آن را تغییر دهد»: the assistant, reception, the consultant and the manager change either number in the patient file, at any time.
   surgCounts {id, n, uc, hl, seen, delta, prs, prs0, cnt, by, sendId} (prs, prs0: shareInMovedAmount): uc = the uncovery number (null = the cover bases again), hl = the healing number (null = automatic,
   the implants of the session: automaticHealingCount); a number not sent stays. Only the counts change: bases, fixtures, follow-ups, uncovery visits and the doctor's uncovery share
   stay. The surgery amount moves by the difference at the plan's own prices (a re-implanted tooth: healing at half, uncovery free or, recorded before, at half), and the settlement, the automatic invoice and
   the history follow, as after every correction of a session (correctPastSession). ---------- */
const SESSION_COUNT_ROLES = { staff: 'پذیرش', surgery: 'دستیار جراحی', consultant: 'مشاور', manager: 'مدیر' }; /* the consultant too: owner, 2026-12-25 */
/* the uncovery of a session (chargedUncoverySession) in toman, as the page prices it (surgActual less the re-implanted teeth's: all of it, rh 3, or half) */
const sessionUncoveryAmount = (ses, u) => hasFreeReimplantUncovery(ses) ? (sessionUncoveryUnits(ses, ses.s) - freeReimplantUncoveries(ses)) * u : sessionUncoveryUnits(ses, ses.s) * u - Math.round(0.5 * u * reimplantUncoveryUnits(ses));
async function setSessionCounts(db, req, role) {
  if (!SESSION_COUNT_ROLES[role]) return { ok: false, error: 'تغییر تعداد آنکاوری و هیلینگ با دستیار جراحی، پذیرش، مشاور یا مدیر است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const raw = o.surg, sg = parseJsonOr(raw, null) || {}, d = parseJsonOr(o.data, {}) || {}, S = Array.isArray(sg.sessions) ? sg.sessions : [], n = Math.round(Number(req.n) || 0), old = S[n - 1];
  if (!old) return { ok: false, error: 'این جلسه در پرونده پیدا نشد.' };
  if (old.arc) return { ok: false, error: 'جلسه‌های پرونده‌ی کاغذی از «ویرایش پرونده‌ی کاغذی» اصلاح می‌شوند.' };
  if (!usesClinicIncomeRules(old) || !Number(old.ucv)) return { ok: false, error: 'این جلسه پیش از این امکان ثبت شده است؛ تعداد آن فقط از «اصلاح جلسه‌ی جراحی» عوض می‌شود.' };
  { const e = surgSeenErr(req.seen, sg); if (e) return e; if (countedByOlderPage(req.seen, d, sg)) return { ok: false, error: REFRESH_AND_RETRY_ERROR }; }
  if (planChangedSinceRead(req.seen, d)) return { ok: false, error: 'طرح یا شیوه‌ی پرداخت این بیمار در این فاصله عوض شده است؛ پرونده را ببندید و دوباره باز کنید.' }; /* delta was worked out with the plan before */
  if (sg.actual == null || !Number.isFinite(Number(sg.actual))) return { ok: false, error: 'هزینه‌ی ثبت‌شده‌ی جراحی این بیمار نامعتبر است؛ با مدیر هماهنگ کنید.' };
  const neu = Object.assign({}, old), sent = k => req[k] !== undefined, bad = k => sent(k) && req[k] !== null && parseSessionCount(req[k]) === null;
  if (bad('uc') || bad('hl')) return { ok: false, error: COUNT_RANGE_ERROR };
  if (sent('uc')) { delete neu.ucn; const x = chargedUncoverySession({ sessions: S.map(s => s === old ? neu : s) }, neu), a = sessionUncoveryUnits(x, x.s), v = req.uc === null ? a : parseSessionCount(req.uc); if (v !== a) neu.ucn = v; }
  if (sent('hl')) { if (!Number(old.hlr)) return { ok: false, error: 'هیلینگ این جلسه به تعداد فیکسچر حساب نشده است؛ تعداد آن این‌جا عوض نمی‌شود.' };
    neu.hl = req.hl === null ? automaticHealingCount(old) : parseSessionCount(req.hl); if (!healingOfEveryFixture(old)) neu.hla = req.hl === null ? 1 : 0; }
  const after = { sessions: S.map(x => x === old ? neu : x) }, u0 = chargedUncoverySession(sg, old), u1 = chargedUncoverySession(after, neu), uc0 = sessionUncoveryUnits(u0, u0.s), uc1 = sessionUncoveryUnits(u1, u1.s), healed = X => parseHealingCount(sessionsWithChargedHealings(X)[n - 1].hl), hl0 = healed(sg), hl1 = healed(after);
  if (uc0 === uc1 && hl0 === hl1) return { ok: true, same: 1, uc: uc1, hl: hl1 };
  const p = await chargedHealingPrice(db, o, d); { const e = healingBelowReturned(d, sg, old, neu, p, (await healingForgiven(db, o, sg, p)).f); if (e) return e; }
  const sum = X => healingUnitPrices(X, p).reduce((a, b) => a + b, 0), u = parseDecimalOrZero((d.pay || {}).unc);
  const dH = Number(old.hlr) ? sum(after) - sum(sg) : 0, U = sessionUncoveryAmount(u1, u) - sessionUncoveryAmount(u0, u); let dU = U;
  if (U && pricesFreeUncoveryWrong(sg, req)) return { ok: false, error: REFRESH_AND_RETRY_ERROR }; /* an older page works its difference out with the half */
  /* healing is never discounted nor held; the uncovery's part is the one the page worked out as on the surgery day (surgActual, surgeryNetAfterCashDiscount: the
     cash discount rounded by the plan's rule, roundCashDiscount, the rest never below 0) — accepted only between nothing and the whole difference, a toman for its rounding */
  const cash = isCashDiscountActive(d, Number(o.total) || 0); if (U && sentRounded(d, Number(o.total) || 0, req)) return { ok: false, error: REFRESH_AND_RETRY_ERROR };
  if (U && (cash || readGlobalDiscount(d) || req.delta != null)) { const x = Number(req.delta) - dH, slack = cash ? 1e6 : 0;
    if (!Number.isInteger(x) || x < Math.min(0, U) - (U > 0 ? slack : 0) - 1 || x > Math.max(0, U) + (U < 0 ? slack : 0) + 1) return { ok: false, error: 'تغییر هزینه‌ی جراحی درست حساب نشد؛ صفحه را تازه کنید. چیزی ثبت نشد.' }; dU = x; }
  const by = trimToLength(req.by, 60) || trimToLength((req._user && req._user.name) || '', 60) || SESSION_COUNT_ROLES[role], now = nowIso(), was = Number(sg.actual), actual = Math.max(0, was + dH + dU);
  keepCountTime(old, neu, now);
  neu.edited = { at: now, by, c: ((old.edited && Number(old.edited.c)) || 0) + 1, role };
  S[n - 1] = neu; sg.actual = actual; const cut = moveProsthesisShare(sg, was, req, U);
  surgFixMoved(sg, n, actual - was, now, 0, cut);
  let settle = o.settle || '', fgCut = 0;
  const cd = await refitSurgeryDiscount(db, o, sg, sg.finishedAt);
  if (sg.finished) { sg.diff = sg.actual - (Number(sg.planned) || 0); fgCut = await fitForgivenToCost(db, o, parseJsonOr(raw, {}), sg); const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' || Number(sg.settledDiff) ? 'done' : ''); }
  const day = tehranDay(old.at), shut = await readBooksBeforeCorrection(db, o.id, day); /* a closed day before the change */
  const w = await db.prepare('UPDATE plans SET surg=?, settle=?, updatedAt=? WHERE id=? AND surg=?').bind(JSON.stringify(sg), settle, now, o.id, raw).run();
  if (!w.meta.changes) return { ok: false, error: 'پرونده هم‌زمان تغییر کرد؛ دوباره باز کنید و ثبت کنید.' };
  const what = [uc0 !== uc1 ? 'آنکاوری از ' + formatPersianNumber(uc0) + ' به ' + formatPersianNumber(uc1) : '', hl0 !== hl1 ? 'هیلینگ از ' + formatPersianNumber(hl0) + ' به ' + formatPersianNumber(hl1) : ''].filter(Boolean).join(' · '), a = actual - was;
  await db.batch([...await keepHealingPrice(db, o, sg), ...(cd ? [prepareDiscountRefitEvent(db, o.id, cd, by, role, 'تعداد جلسه‌ی ' + n)] : []), ...(fgCut ? [forgivenCutEvent(db, o.id, fgCut, by, role)] : []), prepareFinanceEventInsert(db, o.id, 'surgCounts', 'تعداد آنکاوری و هیلینگ جلسه‌ی ' + n + ' جراحی عوض شد', what + ' · ' + (a ? 'هزینه‌ی جراحی ' + formatPersianNumber(Math.abs(a)) + ' تومان ' + (a > 0 ? 'بیشتر' : 'کمتر') + ' شد' : 'هزینه‌ی جراحی عوض نشد'), by, role), bumpQueueVersion(db)]);
  const out = { ok: true, uc: uc1, hl: hl1, d: a, settle };
  try { if (settle === 'pending') { const x = await netOpenRefunds(db, o.id, by, role); if (x && x.used) out.settle = x.settle; } } catch (e) { console.error('counts net', e && e.message); }
  try { if (shut) { const m = await postBooksAfterCorrection(db, o.id, shut, n, by, role); if (m) out.warn = m; } else await rebuildAutoInvoice(db, o.id, day, by); } catch (e) { console.error('counts invoice', e && e.message); }
  if (sg.m52d || await hasPostedDiscount(db, o.id)) { const m = await cashDiscountInvoices(db, o.id, by, role); if (m) out.warn = [out.warn, m].filter(Boolean).join(' '); }
  try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { }
  if (fgCut) out.warn = [out.warn, forgivenCutText(fgCut, role)].filter(Boolean).join(' ');
  req.note = 'جلسه‌ی ' + n + ': ' + what;
  return out;
}
