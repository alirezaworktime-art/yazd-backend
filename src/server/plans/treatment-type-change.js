/* ---- treatment type after the waiting stage (owner, 2026-12-20): reception, the consultant or the manager may change «فقط پروتز / فقط پایه
   ایمپلنت / فقط اوردنچر» at any stage. Only «فقط پایه» changes money: the prosthesis part leaves the plan (total less the stored prosthesis part)
   or comes back (the page prices the prosthesis part; it is added to the stored total). The history keeps who, when, before and after; version and accepted amount
   follow the new total (j1Step), so balance, settlement, invoice and reports all read the new total. ---- */
const TYPE_KEYS = ['pOnly', 'iOnly', 'oOnly'];
const treatmentTypeLabel = h => h && h.iOnly ? 'فقط پایه ایمپلنت' : h && h.pOnly ? 'فقط پروتز' : h && h.oOnly ? 'فقط اوردنچر' : 'کامل';
/* the prosthesis part of the stored total: the stored parts (scaled when they no longer add up), else the page's split of the old plan */
function storedProsthesisPart(d, old, was) {
  const pt = d && d.parts, S = pt && Number(pt.S), P = pt && Number(pt.P), N = v => Math.round(Number(v));
  if (Number.isFinite(S) && Number.isFinite(P) && S >= 0 && P >= 0 && S + P > 0) return Math.abs(S + P - old) <= 1 ? P : old - Math.round(old * S / (S + P));
  const ws = was && N(was.S), wp = was && N(was.P);
  if (Number.isFinite(ws) && Number.isFinite(wp) && ws >= 0 && wp >= 0 && Math.abs(ws + wp - old) <= 1) return wp;
  return null;
}
/* td4 #4 (owner, 2026-12-21): the healing a ticked plan (imp.ip.hlc '1') has in its total, for a type: «فقط پایه» charges it on every implant unit,
   any other type only on overdenture bases (the page's cl15Heal); a typed count (imp.ip.iohn) wins. hp = the plan's healing tariff. */
function planHealingForType(d, iOnly, hp) { const S = (d && d.s) || {}, ip = (S.imp && S.imp.ip) || {}; if (String(ip.hlc) !== '1' || !(hp > 0)) return 0;
  const ovd = uncoveryUnits({ ovd: S.ovd }); if (!iOnly && !ovd) return 0;
  const n = String(ip.iohn == null ? '' : ip.iohn).trim() !== '' ? uncNum(String(ip.iohn)) : iOnly ? uncoveryUnits(S) : ovd; return Math.round(n * hp); }
/* null = same type; { error } = refused; else the new flags, total, parts and the history line. hp: the plan's healing tariff (td4 #4) */
function treatmentTypeChange(o, d, p, amt, hp) {
  const h0 = d.h || {}, nx = {}; TYPE_KEYS.forEach(k => { nx[k] = p[k] ? 1 : 0; });
  if (nx.pOnly + nx.iOnly + nx.oOnly > 1) return { error: 'فقط یکی از «فقط پروتز»، «فقط پایه ایمپلنت» و «فقط اوردنچر» را بزنید.' };
  if (TYPE_KEYS.every(k => (h0[k] ? 1 : 0) === nx[k])) return null;
  const old = Number(o.total) || 0, agreed = ['confirmed', 'modified'].includes(o.status || ''), N = v => Math.round(Number(v));
  let total = old, parts = d.parts && typeof d.parts === 'object' ? Object.assign({}, d.parts) : null;
  if ((h0.iOnly ? 1 : 0) !== nx.iOnly) {
    const pr = parse(o.pros, null);
    if (nx.iOnly && pr && Array.isArray(pr.sess) && pr.sess.length) return { error: 'برای این بیمار جلسه‌ی پروتز ثبت شده است؛ «فقط پایه ایمپلنت» با پروتز انجام‌شده جور نیست.' };
    if (agreed && nx.iOnly) { /* the prosthesis part leaves the plan */
      const P = storedProsthesisPart(d, old, amt && amt.was);
      if (P == null) return { error: J1_NOQ };
      total = Math.max(0, old - Math.max(0, P) + planHealingForType(d, 1, hp) - planHealingForType(d, 0, hp)); parts = { S: total, P: 0 }; /* td4 #4: the healing follows the type */
    } else if (agreed) { /* the prosthesis part comes back, priced by the page from the stored plan */
      const P = N(amt && amt.parts && amt.parts.P); /* the prosthesis part is never discounted: it adds to the stored total as it is */
      if (!Number.isFinite(P) || P < 0 || old + P >= 1e13) return { error: J1_BAD };
      const dH = planHealingForType(d, 0, hp) - planHealingForType(d, 1, hp); /* td4 #4: a ticked healing «کامل» no longer charges leaves the surgery part */
      total = Math.max(0, old + P + dH); parts = { S: Math.max(0, old + dH), P };
    } else if (amt && Number.isFinite(N(amt.total)) && N(amt.total) >= 0 && N(amt.total) < 1e13) total = N(amt.total); /* a plan not agreed yet: the page's amount (not owed) */
  }
  const detail = 'نوع درمان از «' + treatmentTypeLabel(h0) + '» به «' + treatmentTypeLabel(nx) + '»' + (total !== old ? ' · جمع طرح از ' + old + ' به ' + total : '');
  return { nx, total, parts, old, detail, toIOnly: !!nx.iOnly && !h0.iOnly };
}
