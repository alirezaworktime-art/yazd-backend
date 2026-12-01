/* ---- q7 (owner, 2026-11-10): plan chosen by reception on the surgery day («ارجاع به پذیرش جهت نوبت‌دهی»); the other plans are archived in data.alts, never deleted ---- */
async function q7Plan(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const d = parse(o.data, {}) || {}; if (!(d.pay && d.pay.plater && d.alt && d.alt.mode !== 'none')) return { ok: false, error: 'طرح این بیمار قبلاً انتخاب شده است.' };
  const all = [d.s].concat((Array.isArray(d.sx) && d.sx.length) ? d.sx : (d.s2 ? [d.s2] : [])); const n = Math.round(Number(req.pick));
  if (!(n >= 1 && n <= all.length) || !all[n - 1] || typeof all[n - 1] !== 'object') return { ok: false, error: 'طرح را انتخاب کنید.' };
  if (n >= 2 && d.alt.mode !== 'full') return { ok: false, error: 'طرح دوم فقط توضیحی است؛ پزشک باید آن را به‌صورت طرح کامل بنویسد.' };
  /* fa1 J: plan 1 keeps the confirmed total; another plan takes the amount the consultant's confirmation stored for it (data.q7t). A file that reception
     put on «نقدی کامل» before the plan was chosen (pay.m50o): the stored amount less the same cash discount unless the consultant's terms gave it to
     this plan already (j1CashOf, plans/100, decided for the chosen plan), and pay.m50o.t keeps
     the consultant's amount of the chosen plan for «طبق طرح مشاور» */
  const N = v => Math.round(Number(v)), old = Number(o.total) || 0, hasB = !!(d.brand && d.brand !== 'ref'), sh = hasB ? j1Sheet(d, n - 1, d.brand) : 0; let total = old, pt = null, cash = null;
  const cashOn = !!(d.pay.m50o && typeof d.pay.m50o === 'object');
  const ev = await j1EvOf(db, o.id, d);
  if (n >= 2 && !(hasB ? sh : (Array.isArray(d.q7t) && d.q7t[n - 1]))) return { ok: false, error: J1_NOQ };
  if (hasB) { const want = sh ? (cashOn ? j1CashOf(d, sh, n - 1, req.parts) : sh) : old;
    if (req.total != null) { const t = N(req.total), S0 = N(req.parts && req.parts.S), P0 = N(req.parts && req.parts.P);
      if (![t, S0, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13) || t !== want) return { ok: false, error: J1_BAD };
      total = t; if (S0 + P0 > 0) { const s2 = Math.round(S0 * t / (S0 + P0)); pt = { S: s2, P: t - s2 }; }
      if (pl10Opt3(d) && req.cash != null) { const c = N(req.cash); if (Number.isFinite(c) && c >= 0 && c <= t) cash = String(c); } }
    else if (want !== old) return { ok: false, error: J1_BAD };
    if (await j1Under(db, o, total, d, ev)) return { ok: false, error: J1_PAID }; }
  const now = nowIso(), who = (req._user && req._user.name) || ({ staff: 'منشی', consultant: 'مشاور' })[role];
  j1Step(d, old, total, now, ev); if (cashOn && sh) d.pay.m50o.t = sh; if (Array.isArray(d.q7t)) { if (d.q7t[n - 1]) d.q7t = [d.q7t[n - 1]]; else delete d.q7t; } /* the stored amounts follow the chosen plan */
  d.alts = { at: now, pick: n, by: tcut(who, 60), mode: d.alt.mode, text: d.alt.text || '', plans: all.map((s, i) => ({ no: i + 1, s })) };
  d.s = all[n - 1]; d.sx = []; d.s2 = null; d.alt = { mode: 'none', text: '' }; d.pay.plater = 0; d.pay.plBy = tcut(who, 60); d.pay.plAt = now;
  if (pt) d.parts = pt; if (cash != null) d.pay.cash = cash;
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, tcut(who, 60), role, 'q7Plan', 'plan', 'طرح درمان بیمار انتخاب شد', tcut('طرح ' + n + ' از ' + all.length + ' (توسط ' + who + ') · ' + (total === old ? 'جمع طرح ' + total + ' (بدون تغییر)' : 'جمع طرح از ' + old + ' به ' + total), 300)), bump(db)]);
  return { ok: true, pick: n, total, was: old };
}
STAFF_ACTIONS.q7Plan = 1;
/* reception cannot refer to the surgeon while the plan is not chosen: the q7 part of the single fx4Gate definition (finance/053) */


