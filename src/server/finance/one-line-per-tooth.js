/* the same work on the same tooth in two sessions of one day is billed once («یک دندان، یک ردیف») */
/* audit2 money (owner decision 2026-12-14, «یک دندان، یک ردیف»): on a day >= m1from a tooth (or sinus side / quadrant / area / impacted tooth) recorded with
   the same work in two sessions of the SAME day is one work: the first session in order bills it, a later session's repeat is left out of the day's works
   (so it is never billed twice) and a lasting warning names it — the manual fix (owner «هشدار + اصلاح دستی»). A new implant of a tooth: the same; a
   re-implant after a failure (rs ≠ new) is a deliberate second fixture and stays. The same work of the tooth on an EARLIER day: billed as recorded, only a
   warning (owner, 2026-12-14: «فقط هشدار»). dropRepeatedWorks(sg, day) → { M: session → its copy without the repeats, W: warnings }; a pure function of the record.
   The plan rows a session is billed for (billsEveryPlanRow: ramus, subperiosteal, temporary crown, CGF, membrane) follow the same rule by their tooth, jaw or
   quadrant (listRepeatablePlanRowWorks); an anesthesia / sedation has none, so a second one of the day is billed like a jaw count: both, with a warning.
   When one copy was charged nothing at its recording, the charged one stays. A CGF or membrane of a quadrant with different counts in the two sessions: the copy that
   stays has the larger count (owner, 2026-12-26).
   A base of a jaw with a re-implanted one, placed on an earlier day or in an earlier session, is left out of the later session on any day (withoutBasesPlacedBefore). */
const REPEATABLE_SECTION_NAMES = { gbr: 'GBR', sin: 'سینوس', alv: 'آلوئولوپلاستی', fgg: 'FGG', surg: 'جراحی نهفته', ext: 'نسج سخت (کشیدن دندان)', pon: 'پوینتیک', exi: 'EXT IMPLANT' };
/* verifier round 1 (F1): the repeat a person's form holds is the one that stays (so the form never holds a work the day left out while the other
   session's copy is billed again); held: the work ids the live forms of the day link (countHeldWorkUnits). Each section's work code as suggestInvoice names it. */
const SECTION_SERVICE_NAMES = { gbr: () => 'GBR 1', sin: k => /^o/.test(k) ? 'سینوس باز 1' : 'سینوس بسته', alv: () => 'آلوئولوپلاستی', fgg: () => 'FGG', surg: () => 'دندان نهفته', ext: () => 'EXT IMPLANT', pon: () => 'پوینتیک', exi: () => 'EXT IMPLANT' };
/* EXT IMPLANT (extraction with immediate implant, owner 2026-12-20) shares the service name of the older extraction code: its work is told apart by the
   key part «.ei» right after the session key (buildExtImplantWorkKey), never stripped by getWorkBaseId */
const EXT_IMPLANT_KEY_PART = '.ei', buildExtImplantWorkKey = (sk, kb) => sk + EXT_IMPLANT_KEY_PART + String(kb || sk).slice(String(sk).length);
const getWorkBaseId = w => String(w || '').replace(/#\d+$/, '').replace(/(\.(x|k)[0-9a-z]*)+$/, ''); /* verifier round 2 (F5): every per-doctor / per-kind part */
/* verifier round 3 (F6): how many units the live forms hold of each work (lines + free marks), by its base id */
async function countHeldWorkUnits(db, plan, day) { const H = new Map(); try { (await db.prepare("SELECT lines, fr FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار'").bind(String(plan), String(day)).all()).results
  .forEach(v => [].concat(parseJsonOr(v.lines, []) || [], parseJsonOr(v.fr, []) || []).forEach(z => { if (z && z.wk) { const b = getWorkBaseId(z.wk); H.set(b, (H.get(b) || 0) + (Number(z.qty) || 0)); } })); } catch (e) { }
  /* what is held under the extraction's service name counts for its older name too */
  try { const nw = 's:c' + hashText(normalizeName(EXTRACTION_SERVICE)) + '@', od = 's:c' + hashText(normalizeName(OLD_EXTRACTION_SERVICE)) + '@';
    [...H.keys()].forEach(k => { if (k.startsWith(nw)) { const o = od + k.slice(nw.length); H.set(o, (H.get(o) || 0) + (H.get(k) || 0)); } }); } catch (e) { }
  return H; }

/* the impacted teeth of a session billed by the plan rows (billsEveryPlanRow), one key per unit: a canine quadrant whose teeth are marked (cn:UR3) stands for
   those teeth, not for itself — another canine of the same quadrant in a second session of the day is another tooth, not a repeat. byQuadrant: the quadrants
   some session of the day recorded without a tooth (or by the earlier rules): which tooth it was is not known, so they are compared as a quadrant */
const canineTeeth = (I, k) => k.startsWith('c:') ? I.filter(t => t.startsWith('cn:' + k.slice(2))) : [];
const impactedUnitKeys = (I, byQuadrant) => I.filter(k => k.startsWith('cn:') ? !byQuadrant.has('c:' + k.slice(3, 5)) : byQuadrant.has(k) || !canineTeeth(I, k).length);
/* one tooth, one record (dropRepeatedWorks): a person's form holding the extraction work under its new code counts for the same work */
function dropRepeatedWorks(sg, day, held) {
  const byPart = fileCountsDiscountByPart(sg) /* its uncovery is without the repeats in every section, a typed number as typed (rpo: sessionUncoveryUnits) */, M = new Map(), W = [], prev = {}, on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [], H = held instanceof Map ? held : new Map();
  const PB = new Map(), placedBefore = new Set(); /* the bases an earlier session placed, recorded again beside a re-implanted one of their jaw */
  ((sg && sg.sessions) || []).forEach(ses => { if (!ses || ses.arc || !ses.at || tehranDay(ses.at) !== day) return; const L = listBasesPlacedBefore(sg, ses); if (L.length) PB.set(ses, L); });
  const fa = s => String(s).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]), lbl = k => fa(String(k).replace(/^(cn|[ocw]):?/, '')), jd = ses => { try { return formatJalaliDateOrText(tehranDay(ses.at)); } catch (e) { return tehranDay(ses.at); } };
  const S = (sg && sg.sessions) || [], impactedOf = ses => on((((ses && ses.s) || {}).surg || {}).isel), BQ = new Set();
  S.forEach(ses => { if (ses && !ses.arc && ses.at && tehranDay(ses.at) === day) { const I = impactedOf(ses); I.forEach(k => { if (k.startsWith('c:') && !(billsEveryPlanRow(ses) && canineTeeth(I, k).length)) BQ.add(k); }); } });
  const keysOf = (ses, today) => { const R = []; Object.entries((ses && ses.imp) || {}).forEach(([k, m]) => { if (!m || !IMPLANT_RESULT_LABELS[m.rs] || m.rs === 'new') R.push(['imp', 'sel', k]); });
    const X = (ses && ses.s) || {}; Object.keys(REPEATABLE_SECTION_NAMES).forEach(id => { const x = X[id]; if (!x) return; ['sel', 'isel'].forEach(f => (today && id === 'surg' && f === 'isel' && billsEveryPlanRow(ses) ? impactedUnitKeys(on(x[f]), BQ) : on(x[f])).forEach(k => R.push([id, f, k]))); }); listRepeatablePlanRowWorks(ses).forEach(w => R.push([w.id, w.f, w.k, w])); return R; };
  const wkOf = (id, k, ses) => id === 'imp' ? ['t:' + k + '@' + getSurgerySessionKey(ses)] : [SECTION_SERVICE_NAMES[id](k)].concat(id === 'gbr' ? [STARRED_GBR_SERVICE] : []).map(n => 's:c' + hashText(normalizeName(n)) + '@' + getSurgerySessionKey(ses) + (id === 'exi' ? EXT_IMPLANT_KEY_PART : '')); /* verifier round 2 (F4): a starred GBR is the same tooth */
  /* owner decision 2026-12-14 («تعداد فک»): a jaw count (jc U / L, no tooth) of the same section in two sessions of the same day may be a repeat — both are
     billed (nothing is lost) and a lasting warning asks the accountant to check */
  const JC = {}; S.forEach((ses, i) => { if (!ses || ses.arc || !ses.at || tehranDay(ses.at) !== day) return; const X = ses.s || {};
    Object.keys(REPEATABLE_SECTION_NAMES).forEach(id => { const jc = (X[id] || {}).jc || {}; ['U', 'L'].forEach(j => { if (!(parseInt(toEnglishDigits(String(jc[j] == null ? '' : jc[j])), 10) > 0)) return; const q = id + '|' + j;
      if (JC[q]) W.push('«' + REPEATABLE_SECTION_NAMES[id] + '» با تعداد فک ' + (j === 'U' ? 'بالا' : 'پایین') + ' در جلسه‌ی ' + fa(ses.n || i + 1) + ' و جلسه‌ی ' + fa(JC[q]) + ' همان روز ثبت شده؛ هر دو حساب شد — اگر تکراری است، دستی اصلاح کنید'); else JC[q] = ses.n || i + 1; }); }); });
  /* td2: GBR / GBR* recorded as totals (no teeth) in two sessions of the same day — both billed, a lasting warning asks the accountant to check */
  { const GT = []; S.forEach((ses, i) => { if (!ses || ses.arc || !ses.at || tehranDay(ses.at) !== day) return; const g = getGbrTotalsByDoctor(ses); if (g && g.n + g.s > 0) GT.push(ses.n || i + 1); });
    if (GT.length > 1) W.push('«GBR» با تعداد کل در جلسه‌های ' + GT.map(fa).join(' و ') + ' همان روز ثبت شده؛ همه حساب شد — اگر تکراری است، دستی اصلاح کنید'); }
  /* the plan rows without a tooth to tell a repeat by: billed as recorded, with the warning */
  { const PC = {}; S.forEach((ses, i) => { if (!ses || ses.arc || !ses.at || tehranDay(ses.at) !== day) return; listCountedPlanRowWorks(ses).forEach(x => { const p = PC[x.key]; if (p && (p.typed || x.typed)) W.push('«' + x.svc + '»' + x.where + ' در جلسه‌ی ' + fa(ses.n || i + 1) + ' و جلسه‌ی ' + fa(p.n) + ' همان روز ثبت شده؛ هر دو حساب شد — اگر تکراری است، دستی اصلاح کنید'); if (!p) PC[x.key] = { n: ses.n || i + 1, typed: x.typed }; }); }); }
  const drop = new Map(), OC = {}, ord = []; S.forEach((ses, i) => { if (!ses || ses.arc || !ses.at) return; const d = tehranDay(ses.at); if (d > day) return; const R = keysOf(ses, d === day);
    if (d < day) { R.forEach(([id, , k]) => { const q = id + '|' + k; if (!prev[q]) prev[q] = jd(ses); }); return; }
    R.forEach(([id, f, k, pw]) => { const q = id + '|' + k; if (id === 'imp') { const own = (PB.get(ses) || []).includes(k), again = !own && placedBefore.has(k);
        if (own) placedBefore.add(k); if (own || again) W.push('«ایمپلنت» دندان/ناحیه‌ی ' + lbl(k) + ' در جلسه‌ی ' + fa(ses.n || i + 1) + (own ? ' کنار کاشت مجدد همین فک دوباره ثبت شده؛ قبلاً کاشته شده و دوباره حساب نشد' : ' دوباره ثبت شده (همان روز هم هست)؛ دوباره حساب نشد')); if (own) return; if (again) { drop.set(ses, (drop.get(ses) || []).concat({ ses, i, id, f, k })); return; } }
      if (!OC[q]) { OC[q] = []; ord.push(q); } OC[q].push({ ses, i, id, f, k, pw }); }); });
  /* verifier round 3 (F6): units of a work now (its session's section: teeth / sides / areas + jaw counts + extra GBR units); a held count above what stays
     done means the form bills that occurrence — it is the one kept (then a held one, then the first) */
  const nOf = (id, ses) => { if (id === 'imp') return 1; const x = ((ses && ses.s) || {})[id] || {}, jc = x.jc || {}, n = v => parseInt(toEnglishDigits(String(v == null ? '' : v)), 10) || 0;
    return on(x.sel).length + (id === 'surg' && billsEveryPlanRow(ses) ? impactedUnitKeys(on(x.isel), new Set()) : on(x.isel)).length + n(jc.U) + n(jc.L) + n(x.cnt) + (id === 'gbr' ? countExtraGbrUnits(x) : 0); };
  const NC = new Map(), nKey = o => (o.id === 'imp' ? o.k : o.id) + '@' + getSurgerySessionKey(o.ses), nCur = o => NC.has(nKey(o)) ? NC.get(nKey(o)) : (NC.set(nKey(o), nOf(o.id, o.ses)), NC.get(nKey(o)));
  const more = new Map() /* session → { CGF / membrane key: the larger count of its repeats } */, unitsOf = o => o.id === 'vip' ? parseTariffAmount(((((o.ses.s || {}).vip || {}).icnt) || {})[o.k]) || 1 : 1, hq = o => (o.pw ? [o.pw.base] : wkOf(o.id, o.k, o.ses)).reduce((a, w) => a + (H.get(w) || 0), 0), left = o => o.pw ? countPlanRowUnitsWithout(o.ses, o.pw.row, (drop.get(o.ses) || []).concat(o)) : nCur(o) - 1;
  const free = o => o.pw ? isRowUncharged(o.ses, o.pw.row) : o.id === 'surg' && isImpactedUncharged(o.ses, o.k);
  ord.forEach(q => { const L = OC[q], x0 = L[0], nm = x0.id === 'imp' ? 'ایمپلنت' : x0.pw ? x0.pw.svc : REPEATABLE_SECTION_NAMES[x0.id], where = x0.pw ? fa(x0.k.replace(/^[^:]*:/, '')) : lbl(x0.k), none = L.every(o => o.pw && free(o)); /* a plan row charged nothing in every session: no line, nothing to warn of */
    if (prev[q] && !none && !L.every(o => o.pw && o.pw.idle)) W.push('«' + nm + '» دندان/ناحیه‌ی ' + where + ' در روز ' + prev[q] + ' هم ثبت شده؛ احتمالاً تکراری است — حساب شد، بررسی کنید');
    if (L.length < 2) return; const keep = L.find(o => hq(o) > left(o)) || L.find(o => hq(o) > 0) || L.find(o => !free(o)) || L[0], nk = keep.ses.n || keep.i + 1, most = Math.max(...L.filter(o => o === keep || !free(o)).map(unitsOf));
    if (most > unitsOf(keep)) more.set(keep.ses, Object.assign(more.get(keep.ses) || {}, { [keep.k]: String(most) }));
    L.forEach(o => { if (o === keep) return; if (!o.pw) NC.set(nKey(o), nCur(o) - 1); (drop.get(o.ses) || drop.set(o.ses, []).get(o.ses)).push(o);
      if (!none && !(o.pw && o.pw.idle)) W.push('«' + nm + '» دندان/ناحیه‌ی ' + where + ' در جلسه‌ی ' + fa(o.ses.n || o.i + 1) + ' دوباره ثبت شده (همان روز در جلسه‌ی ' + fa(nk) + ' هم هست)؛ یک بار حساب شد' + (most > Math.min(...L.map(unitsOf)) ? '، با تعداد بیشتر (' + fa(most) + ')' : '') + ' — اگر واقعاً دو بار انجام شده، دستی اضافه کنید'); }); });
  PB.forEach((L, ses) => M.set(ses, withoutBasesPlacedBefore(sg, ses)));
  const withMore = (ses, x = ses) => { const vip = (x.s || {}).vip || {}; return more.has(ses) ? Object.assign({}, x, { s: Object.assign({}, x.s, { vip: Object.assign({}, vip, { icnt: Object.assign({}, vip.icnt, more.get(ses)) }) }) }) : x; };
  new Set([...drop.keys(), ...more.keys()]).forEach(ses => { const L = drop.get(ses) || [], x0 = withMore(ses, M.get(ses)), c = Object.assign({}, x0, { imp: Object.assign({}, x0.imp || {}), s: Object.assign({}, x0.s || {}) }, billsEveryPlanRow(ses) ? { whole: withMore(ses) } : {});
    L.forEach(({ id, f, k }) => { if (id === 'imp') { if (byPart || chargesReimplantedJaws(ses) || Number(c.hlr) || (c.ucn != null && c.ucn !== '')) c.drp = Object.assign({}, c.drp, { [k]: c.imp[k] }); /* what its base was closed with: coverBaseUnits */ delete c.imp[k]; return; } const x = c.s[id] = Object.assign({}, c.s[id]);
      x[f] = Array.isArray(x[f]) ? x[f].filter(z => String(z) !== k) : Object.assign({}, x[f], { [k]: false });
      if (/^cn:/.test(k) && !on(x[f]).some(z => z.startsWith(k.slice(0, 5)))) { const q = 'c:' + k.slice(3, 5); x[f] = Array.isArray(x[f]) ? x[f].filter(z => String(z) !== q) : Object.assign({}, x[f], { [q]: false }); } /* no tooth of that quadrant left: the quadrant goes too */
      if (x.st && typeof x.st === 'object' && x.st[k] !== undefined) { x.st = Object.assign({}, x.st); delete x.st[k]; } });
    if (byPart && c.drp) c.rpo = 1; M.set(ses, c); });
  /* the healings of the day's sessions as they are charged, by the first session in order whatever a person's form holds (they are a number, not a tooth's line) */
  sessionsWithChargedHealings(sg).forEach((x, i) => { const ses = S[i]; if (x === ses || tehranDay(ses.at) !== day) return; M.set(ses, Object.assign(M.get(ses) || Object.assign({}, ses), { hl: x.hl }, x.hlk ? { hlk: x.hlk } : {})); });
  return { M, W: [...new Set(W)] }; }
