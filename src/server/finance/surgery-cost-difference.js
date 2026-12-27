/* the difference between planned and actual surgery cost: its settlement, open refunds netted against it */
/* one-time repair: settlements that only reflect the cash discount */
async function repairDiscountOnlySettlements(db) {
  if (await kvGet(db, 'fix5a')) return;
  const rnd = v => v >= 1e6 ? Math.round(v / 1e6) * 1e6 : Math.round(v);
  const { results } = await db.prepare(`SELECT id, name, data, surg, settle FROM plans WHERE settle='pending' AND surg IS NOT NULL AND json_valid(surg)`).all();
  for (const o of results) {
    const sg = parseJsonOr(o.surg, null), pay = (parseJsonOr(o.data, {}) || {}).pay || {}; if (!sg || !sg.finished) continue;
    const disc = Number(toEnglishDigits(pay.disc)) || 0, cs = Number(toEnglishDigits(pay.cs)); if (!(disc > 0) || !(cs >= 100 || pay.cash)) continue;
    const a = Number(sg.actual) || 0, d = Number(sg.diff) || 0, cut = rnd(a * disc / 100); if (!cut || d !== cut) continue;
    const settled = Number(sg.settledDiff) || 0;
    sg.fix5 = { at: nowIso(), oldActual: a, oldDiff: d }; sg.actual = a - cut; sg.diff = 0;
    await db.batch([db.prepare(`UPDATE plans SET surg=?, settle=? WHERE id=? AND settle='pending'`).bind(JSON.stringify(sg), settled ? 'done' : '', o.id), bumpQueueVersion(db)]);
    await db.prepare('INSERT INTO audit (at,user,role,action,target,info,ip) VALUES (?,?,?,?,?,?,?)').bind(nowIso(), 'سیستم', 'system', 'fix5', o.id, JSON.stringify({ patient: trimToLength(o.name, 60), note: 'اختلاف هزینه برابر تخفیف نقدی بود؛ تسویه برداشته شد', oldDiff: d }), '').run();
  }
  await kvSet(db, 'fix5a', nowIso()).run();
}

/* audit2 M1 review: how far reception's recount at settlement may move an estimated surgery cost — only what the surgery login could not see: the uncover
   fee of the plan's units (= minus getUncoverCostAdjustment with no session), the general discount and the guide, plus 1,000,000 for the page's rounding of the cash
   discount to the million (a file counted to the toman: the same limit; the recount of a page that rounds is refused, sentRounded) */
function getSurgeryRecountTolerance(d) { const g = readGlobalDiscount(d), s = readSurgicalGuide(d); return Math.abs(getUncoverCostAdjustment(d, [], 0)) + (g ? g.amt : 0) + (s ? s.amt : 0) + 1e6; }

/* the open part of a surgery difference: diff = what is of the surgery work (a difference that is all prosthesis stays whole), pros = the more the prosthesis costs, which is
   paid with the prosthesis part (a crown that was settled, or refunded, before and is in the cost again too). A crown that was missing when a difference with more surgery work in it was
   settled is of the prosthesis as far as the prosthesis part is not paid: the prosthesis money above its cost had paid the surgery work. b = the balance */
function splitOpenSurgeryDifference(o, open, b) {
  const sg = parseJsonOr(o.surg, {}) || {}, C = calculatePartCosts(o, { diff: sg.diff, waived: sg.waived, hlBack: sg.hlBack }), settled = Number(sg.settledDiff) || 0, share = settledProsthesisShare(sg, C.dP);
  const more = C.dP - Math.max(Math.min(0, settled), Math.min(Math.max(0, settled), share)), unpaid = b ? Math.min((Number(b.rest) || 0) - unpaidSecondDeliveries(b), C.P + (Number(b.sesPaid) || 0) - splitReceivedByPart(o, b).p) : 0, p = open > 0 ? Math.min(open, Math.max(0, more, Math.min(C.dP - share, unpaid))) : 0;
  return !(p > 0) ? { diff: open } : p < open ? { diff: open - p, pros: p } : { diff: open, pros: p, allPros: 1 };
}
/* the prosthesis share of the difference settled before (sg.settledDiff): dP (calculatePartCosts, of the whole difference) without what the crowns in the cost changed by since that settlement — by the crowns kept
   with it (sg.settledPrs), of an earlier settlement by the corrections since (sg.fixl), then never more than was settled; 0 when a session was recorded after such a one, or when nothing was settled but a
   refund netted. With the crowns kept it can be against the difference: 15,000,000 more surgery work and a crown of 10,500,000 missing were settled as 4,500,000 */
function settledProsthesisShare(sg, dP) {
  const settled = Number(sg.settledDiff) || 0, at = String(sg.settledAt || ''); if (!settled || sg.prs == null) return 0;
  if (sg.settledPrs == null && (!at || (sg.sessions || []).some(s => s && String(s.savedAt || s.at || '') > at))) return 0;
  const since = sg.settledPrs != null ? Number(crownsInDifference(sg)) - Number(sg.settledPrs) : (Array.isArray(sg.fixl) ? sg.fixl : []).reduce((t, f) => t + (f && String(f.at) > at ? shareMovedByFix(f) : 0), 0);
  return sg.settledPrs != null ? dP - since : Math.max(Math.min(0, settled), Math.min(Math.max(0, settled), dP - since));
}
/* the whole difference is settled now, with the crowns that are in it */
function settleWholeDifference(sg) { sg.settledDiff = Number(sg.diff) || 0; if (sg.prs != null) sg.settledPrs = Number(crownsInDifference(sg)) || 0; else delete sg.settledPrs; }
/* of the open refunds netted now (rfs before, left after it), what was prosthesis money: a crown that is in the cost again */
async function nettedProsthesisMoney(db, o, rfs, left) {
  const { results: pays } = await db.prepare("SELECT id, kind, amount, st, part, at, upd, note, pc FROM pays WHERE plan=? AND st<>'del'").bind(o.id).all(), { results: all } = await db.prepare('SELECT id, amount, st, at, paidAt, pc FROM refunds WHERE plan=?').bind(o.id).all();
  const prosthesisMoney = async open => { const L = all.filter(r => r.st === 'paid').concat(open.map(r => Object.assign({}, r, { st: 'paid' }))), row = Object.assign({}, o, { _money: [{ results: pays }, { results: L }] }); const b = await loadPatientBalance(db, row); return splitReceivedByPart(row, b).p - (Number(b.sesPaid) || 0); };
  return Math.max(0, await prosthesisMoney(left) - await prosthesisMoney(rfs));
}
/* what is missing of the surgery part for its difference to count as paid (0 or less: it is paid). A plan with 70% or more agreed in cash: the agreed cash and the difference; the
   rest of its part is asked at the first prosthesis visit and does not keep the difference open. all = what is missing of the whole surgery part; plan (only for these plans) = what of it is
   that rest of the plan, its cheque not recorded yet */
function surgeryDifferenceMissing(o, b) {
  const d = parseJsonOr(o.data, {}) || {}, C = calculatePartCosts(o, b), agreed = getSurgeryCashAgreed(d, C.S0, Math.max(0, Number(o.total) || 0), b), got = agreed === null && b.treated ? receivedForSurgeryCost(o, b, b.paid + b.wait - paperCourseMoney(d, b)) : receivedForSurgeryPart(o, b);
  const all = C.S - got;
  return { own: (agreed === null ? C.S : Math.min(C.S, agreed) + Math.max(0, C.S - C.S0)) - got, all, ...(agreed === null ? {} : { plan: Math.max(0, Math.min(all, Math.min(C.S, C.S0) - agreed)) }) };
}
/* the most that is still to be received for an open difference (a file paid before the surgery: prosthesisPaidAsSurgery). Money given back is not money of the difference: when the surgery
   costs more afterwards it is asked for again, not called paid (moneyHeldAfterGivingBack). A second delivery not paid yet is in the balance too, but it is no surgery money: it is never asked for as the difference */
function surgeryDifferenceToCollect(o, b) { return Math.max(0, Math.min((Number(b.rest) || 0) - unpaidSecondDeliveries(b), surgeryDifferenceMissing(o, b).own)); }
/* the surgery part, with its difference, was paid as a payment of the file (the sheet «تعیین تکلیف مالی»): the difference is settled, nobody collects it a second time. The cheques of a sheet arrive one by one: when the
   whole of that day turns out to be the plan's own rest (calculateAgreedCashAfterSurgery), the difference its first cheques closed is open again */
async function settlePaidSurgeryDifference(db, id, by, role) {
  const o = await getRow(db, id); if (!o) return false;
  const sg = parseJsonOr(o.surg, null) || {}, early = sg.settlePaid; if (o.settle === 'done' && sg.finished && early && early.n === sg.settleN && early.day === tehranDay()) return reopenEarlySettlement(db, o, sg, by, role);
  if (o.settle !== 'pending' || !sg.finished || !(await healingOffDiff(db, o.id, sg) > 0)) return false;
  const b = await loadPatientBalance(db, o); if (b.rfOpen > 0) return false; /* money to be given back is netted by the settlement (netOpenRefunds) */
  if (surgeryDifferenceToCollect(o, b) > 0) return false;
  const was = Number(sg.settledDiff) || 0, wasPrs = sg.settledPrs; sg.settledAt = nowIso(); settleWholeDifference(sg); sg.settleNote = 'از «تعیین تکلیف مالی» دریافت شد'; sg.settleBy = trimToLength(by, 60); sg.settleN = (Number(sg.settleN) || 0) + 1; sg.settlePaid = { n: sg.settleN, was, ...(wasPrs != null ? { prs: wasPrs } : {}), to: sg.settledDiff, day: tehranDay(), had: sg.diffPays || [] }; keepDifferencePayments(sg, b);
  await db.batch([db.prepare("UPDATE plans SET settle='done', surg=? WHERE id=? AND settle='pending' AND surg=?").bind(JSON.stringify(sg), o.id, o.surg),
    prepareFinanceEventInsert(db, o.id, 'settlePaid', 'اختلاف هزینه‌ی جراحی تسویه شد', 'با دریافت پارت جراحی در «تعیین تکلیف مالی»', by, role), bumpQueueVersion(db)]);
  return true;
}

/* the payments of the sheet that closed a surgery difference stay for it: a later correction of the sessions does not read them as the rest of the plan */
function keepDifferencePayments(sg, b) { if (b.diffPays && b.diffPays.length) sg.diffPays = b.diffPays; else delete sg.diffPays; }
/* a payment that closed the difference was voided, or corrected to less: when the money that is left does not pay the difference it is open again and stands in the settlement list, as the header asks for it.
   Only while that settlement is the last thing that changed what is settled (settlePaid.to; not kept with an earlier one: it stays as it is) */
async function reopenSettlementLeftUnpaid(db, id, by, role) {
  const o = await getRow(db, String(id || '')), sg = o ? parseJsonOr(o.surg, null) || {} : {}, sp = sg.settlePaid; if (!sg.finished || !['done', 'pending'].includes(o.settle) || !sp || sp.n !== sg.settleN || sp.to === undefined || sp.to !== (Number(sg.settledDiff) || 0)) return;
  await reopenEarlySettlement(db, o, sg, by, role, 'پرداختی که آن را بسته بود باطل یا اصلاح شد');
}
async function reopenEarlySettlement(db, o, sg, by, role, why) {
  const was = Number(sg.settlePaid.was) || 0, wasPrs = sg.settlePaid.prs; if (!((Number(sg.diff) || 0) > was)) return false;
  sg.diffPays = sg.settlePaid.had || []; const o1 = Object.assign({}, o, { surg: JSON.stringify(sg) }); if (!(surgeryDifferenceToCollect(o1, await loadPatientBalance(db, o1)) > 0)) return false;
  if (!sg.diffPays.length) delete sg.diffPays;
  sg.settledDiff = was; ['settledAt', 'settledPrs', 'settleNote', 'settleBy', 'settlePaid'].forEach(k => { delete sg[k]; }); if (wasPrs != null) sg.settledPrs = wasPrs;
  await db.batch([db.prepare("UPDATE plans SET settle='pending', surg=? WHERE id=? AND settle IN ('done','pending') AND surg=?").bind(JSON.stringify(sg), o.id, o.surg),
    prepareFinanceEventInsert(db, o.id, 'settlePaid', 'اختلاف هزینه‌ی جراحی هنوز باز است', why || 'چک‌های امروز بابت بقیه‌ی پارت جراحی طرح است', by, role), bumpQueueVersion(db)]);
  return false;
}

/* records the settlement of the surgery difference: payments, waived part, refund, «collect» task for the rest */
async function recordSettlement(db, req) {
  req._wv = 0;
  const o = await getRow(db, req.id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.settle !== 'pending') return { ok: false, error: 'تسویه‌ی این بیمار قبلاً ثبت شده است.' };
  const sg = parseJsonOr(o.surg, null) || {}; let fgCut = 0, recountEvent = null; /* the history line of a recount: written with the settlement (the batch below), so a refused settlement leaves none */
  /* audit2 #1 + review: reception's recount is taken only for an amount the server estimated for the surgery login (est), and only within what that
     login could not see (getSurgeryRecountTolerance: uncover fee, general discount, guide, rounding); otherwise the stored amount stays */
  const stOk = ac => sg.est === 1 && Math.abs(ac - (Number(sg.actual) || 0)) <= getSurgeryRecountTolerance(parseJsonOr(o.data, {}) || {});
  if (req.actual !== undefined && (req._role === 'consultant' || req._role === 'manager' || req._role === 'staff') && !isPaperCourseSurgery(parseJsonOr(o.data, {}) || {}, sg)) { const ac = Math.round(Number(req.actual)); if (Number.isFinite(ac) && ac >= 0 && ac < 1e13 && ac !== Number(sg.actual) && (req._role !== 'staff' || stOk(ac))) {
    /* a page that does not know the counts (no cnt) prices such sessions by the older formula: its recount never replaces the recorded cost */
    if (pricesFreeUncoveryWrong(sg, req) || (!req.cnt && !(sg.sessions || []).every(x => pricedWithoutCounts(x)))) return { ok: false, error: REFRESH_AND_RETRY_ERROR };
    if (sentRounded(parseJsonOr(o.data, {}) || {}, Number(o.total) || 0, req)) return { ok: false, error: REFRESH_AND_RETRY_ERROR };
    /* the same for a page from before the discounts were counted by plan part (no byPart) and a file recorded on that count, or with a re-implanted All on X or overdenture base */
    if ((fileCountsDiscountByPart(sg) || hasReimplantedJaws(sg)) && !Number(req.byPart)) return { ok: false, error: REFRESH_AND_RETRY_ERROR };
    recountEvent = db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, nowIso(), trimToLength(req.by, 60), req._role, 'fx5ac', 'fin', 'هزینه‌ی جراحی هنگام تسویه دوباره حساب شد', 'از ' + (Number(sg.actual) || 0) + ' به ' + ac); sg.fx4ac = { from: Number(sg.actual) || 0, to: ac, at: nowIso() }; sg.actual = ac; delete sg.est; sg.diff = ac - (Number(sg.planned) || 0); req._cdFit = !!sg.m52d; req._cdNew = await refitSurgeryDiscount(db, o, sg, sg.finishedAt); fgCut = await fitForgivenToCost(db, o, parseJsonOr(o.surg, null) || {}, sg); } } /* fx4: counted again by the person who settles */
  const P = (Array.isArray(req.pays) ? req.pays : []).slice(0, 24).map(cleanPay), open = await healingOffDiff(db, o.id, sg);
  for (const p of P) {
    if (!p.kind || !p.amount) return { ok: false, error: 'نوع و مبلغ پرداخت را درست وارد کنید.' };
    if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; { const e1 = checkChequeDetails(p); if (e1) return { ok: false, error: e1 }; }
  }
  if (P.length && !(open > 0)) return { ok: false, error: 'برای این بیمار مبلغی برای دریافت نمانده است.' };
  const rfq = req.refund && typeof req.refund === 'object' ? req.refund : null, rfa = rfq ? Math.max(0, Math.min(1e13, parseInt(String(rfq.amount || '').replace(/[^\d]/g, ''), 10) || 0)) : 0;
  if (rfq && !(open < 0)) return { ok: false, error: 'این بیمار بستانکار نیست.' };
  if (rfq && (!rfa || rfa > -open)) return { ok: false, error: 'مبلغ استرداد درست نیست.' };
  /* nine1: the more the prosthesis costs is no surgery debt; it stays in the file and is paid with the prosthesis part */
  const o0 = Object.assign({}, o, { surg: JSON.stringify(sg) }), pros = splitOpenSurgeryDifference(o0, open, await loadPatientBalance(db, o0)).pros || 0, lim = Math.max(0, open - pros);
  if (P.length && P.reduce((a, p) => a + p.amount, 0) > lim) return { ok: false, error: lim > 0 ? 'جمع مبلغ‌ها از اختلاف بیشتر است؛ فقط ' + lim + ' تومان مانده است' + (pros ? ' (' + pros + ' تومانِ دیگر بابت پروتز است و همراه پارت پروتز دریافت می‌شود)' : '') + '.' : 'این مبلغ اضافه همه بابت پروتز است و همراه پارت پروتز دریافت می‌شود؛ این‌جا دریافتی لازم نیست.' };
  /* what was already paid for the surgery part in «تعیین تکلیف مالی» is not received a second time */
  if (P.length) { const o1 = Object.assign({}, o, { surg: JSON.stringify(sg) }), b = await loadPatientBalance(db, o1), left = b.rfOpen > 0 ? Infinity : surgeryDifferenceToCollect(o1, b);
    if (P.reduce((a, p) => a + p.amount, 0) > left) return { ok: false, error: left > 0 ? 'بیمار بخشی از این هزینه را قبلاً پرداخت کرده است؛ فقط ' + left + ' تومان دریافت کنید.' : 'این هزینه قبلاً پرداخت شده است؛ دریافتی لازم نیست.' }; }
  { const wq = req.waive && typeof req.waive === 'object' ? req.waive : null, wv = wq ? Math.max(0, Math.min(1e13, parseInt(String(wq.amount || '').replace(/[^\d]/g, ''), 10) || 0)) : 0; /* fx4: free (waived) part of a higher surgery cost */
    if (wq) { if (!(open > 0)) return { ok: false, error: 'برای این بیمار مبلغی برای بخشودن نمانده است.' }; if (!wv) return { ok: false, error: 'مبلغ رایگان را وارد کنید.' }; if (trimToLength(wq.note, 300).length < 3) return { ok: false, error: 'دلیل رایگان بودن را بنویسید.' }; if (wv + P.reduce((a, p) => a + p.amount, 0) > open) return { ok: false, error: 'مبلغ رایگان و دریافتی از اختلاف بیشتر است.' };
      const hl = await healingPartOfForgiven(db, o, sg, open, wv, wq.hl); if (hl.error) return { ok: false, error: hl.error };
      const F = await measureSurgeryDifference(db, o, sg); addForgivenAmount(sg, { a: wv, hl: hl.hl, k: 's', note: wq.note, by: req.by, hb: Math.max(0, F.h - healingReturnedBefore(sg, '~')), ob: F.o }); sg.waiveNote = trimToLength(wq.note, 300); req._wv = wv; } }
  /* an open refund is his money: with it given back, no more is taken or waived than his payments do not cover (the page sends «actual», so the netting check of settleDone does not see it) */
  { const got = P.reduce((a, p) => a + p.amount, 0) + (req._wv || 0), b = got ? await loadPatientBalance(db, Object.assign({}, o, { surg: JSON.stringify(sg) })) : null, owe = b && b.rfOpen > 0 ? Math.max(0, b.rfOpen + b.rest + (req._wv || 0)) : got;
    if (got > owe) return { ok: false, error: owe > 0 ? 'بیمار بخشی از این هزینه را قبلاً پرداخت کرده است؛ فقط ' + owe + ' تومان دریافت کنید.' : 'این هزینه قبلاً پرداخت شده است؛ دریافتی لازم نیست.' }; }
  let refundCosts = null; if (rfa) { const o1 = Object.assign({}, o, { surg: JSON.stringify(sg) }), pb = await loadPatientBalance(db, o1); refundCosts = partCostsForRefund(o1, pb); if (rfa > pb.credit) return { ok: false, error: pb.credit > 0 ? 'حداکثر استرداد ' + pb.credit + ' تومان است (پرداختی بیمار منهای هزینه‌ی تازه‌ی درمان). باقی را «از مانده کم شود» ثبت کنید.' : (pb.rest > 0 ? 'بیمار با هزینه‌ی تازه‌ی درمان هنوز ' + pb.rest + ' تومان بدهکار است (یا چک در راه دارد)' : 'پرداختی بیمار از هزینه‌ی تازه‌ی درمان بیشتر نیست' + (pb.rfOpen ? ' (استرداد باز ' + pb.rfOpen + ' تومان قبلاً ثبت شده)' : '')) + '؛ «از مانده کم شود» را انتخاب کنید.' }; }
  if (rfa) { const pr0 = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'").bind(o.id).first(), rf0 = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st<>'cancel'").bind(o.id).first(), cr = (Number(pr0.s) || 0) - (Number(rf0.s) || 0);
    if (rfa > cr) return { ok: false, error: 'مبلغ استرداد از پولی که بیمار واقعاً پرداخته بیشتر است' + (cr > 0 ? ' (حداکثر ' + cr + ' تومان)' : '؛ بیمار پرداختی ندارد') + '. باقی را «کم از بدهی» ثبت کنید.' }; }
  const now = nowIso(), by = trimToLength(req.by, 60), sn = (Number(sg.settleN) || 0) + 1;
  sg.settledAt = now; sg.settleNote = trimToLength(req.note, 500); sg.settleBy = by; sg.settledWas = { n: sn, was: Number(sg.settledDiff) || 0, ...(sg.settledPrs != null ? { prs: sg.settledPrs } : {}) }; settleWholeDifference(sg); sg.settleN = sn;
  if (rfa) sg.refund = { amount: rfa, at: now, by };
  if (open > 0) keepDifferencePayments(sg, await loadPatientBalance(db, Object.assign({}, o, { surg: JSON.stringify(sg) })));
  const ops = [...(recountEvent ? [recountEvent] : []), ...(fgCut ? [forgivenCutEvent(db, o.id, fgCut, by, req._role || '')] : []), db.prepare(`UPDATE plans SET settle='done', surg=? WHERE id=? AND settle='pending'`).bind(JSON.stringify(sg), o.id), ...(req._cdNew ? [prepareDiscountRefitEvent(db, o.id, req._cdNew, by, req._role || '', 'هزینه هنگام تسویه دوباره حساب شد')] : []), bumpQueueVersion(db)];
  P.forEach((p, i) => ops.push(db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,payee,ctype) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind('st-' + o.id + '-' + sn + '-' + i, o.id, o.name || '', p.kind, 's', p.amount, p.due, p.no, p.bank, p.kind === 'chq' ? 'wait' : 'ok', now, by, p.note || 'تسویه‌ی اختلاف جراحی', now, p.pos,
      p.kind === 'chq' && CHEQUE_PAYEES.includes(req.pays[i].payee) ? req.pays[i].payee : '', p.kind === 'chq' && CHEQUE_TYPE_LABELS[req.pays[i].ctype] ? req.pays[i].ctype : ''))); /* a collected cheque is booked on its payee's bank account */
  { const got = P.reduce((a, p) => a + p.amount, 0) + (req._wv || 0); let left = open > 0 ? Math.max(0, lim - got) : 0; if (left > 0) { const o1 = Object.assign({}, o, { surg: JSON.stringify(sg) }), b = await loadPatientBalance(db, o1); left = Math.min(left, (b.rfOpen > 0 ? b.rest : surgeryDifferenceToCollect(o1, b)) - P.reduce((a, p) => a + p.amount, 0)); } /* only what his payments do not cover yet (money still to be given back to him too) */
    if (left > 0) ops.push(taskIns(db, o, 'collect', tehranDay(), trimToLength('تسویه‌ی اختلاف جراحی: ' + left + ' تومان مانده' + (req.note ? ' — ' + req.note : ''), 300))); }
  if (rfa) ops.push(db.prepare('INSERT OR IGNORE INTO refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd,pc) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind('rf-' + o.id + '-' + sn, o.id, o.name || '', rfa, trimToLength(rfq.note, 300), 'open', by, now, '', '', '', now, refundCosts));
  await db.batch(ops); if (req._wv || fgCut) { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; }
  return { ok: true };
}
/* settleDone: amounts, closed cash day, card terminal or card-to-card account and cheque dates are checked, an earlier open refund is netted, then the
   settlement is recorded */
async function settleDone(db, req) {
  await ensurePaymentMigrations(db);
  const role = req._role || req._r5 || '';
  const e = findAmountError(req.pays, 'دریافت') || getAmountError(req.refund && req.refund.amount, 'استرداد') || getAmountError(req.waive && req.waive.amount, 'رایگان'); if (e) return { ok: false, error: e };
  const P = Array.isArray(req.pays) ? req.pays.slice(0, 24) : [];
  if (P.length && role !== 'accountant' && await isCashDayClosed(db, tehranDay())) return { ok: false, error: getClosedCashDayMessage(tehranDay()) + ' «بعداً» را بزنید تا حسابدار دریافت را ثبت کند.' };
  for (const p of P) if (p && p.kind === 'card') { if (p.pos ? !(await hasCardReader(db, p.pos)) : !CLINIC_CARD_ACCOUNTS.includes(p.acct)) return { ok: false, error: p.pos ? 'کارتخوان انتخاب‌شده پیدا نشد.' : 'کارتخوان (یا حساب کارت‌به‌کارت) را انتخاب کنید.' }; }
  for (const p of P) { { const e1 = checkAndRememberChequePayee({ pay: p }); if (e1) return { ok: false, error: e1 }; } const c = cleanPay(p); if (!c.kind || !c.amount) return { ok: false, error: 'نوع و مبلغ پرداخت را درست وارد کنید.' }; if (c.kind === 'chq' && !c.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; }
  const pays = []; for (const p of P) pays.push(await mapCardTransferAccount(db, dropCardTransferMark(p)));
  const o = await getRow(db, String(req.id || ''));
  if (o && o.settle === 'pending' && req.actual === undefined) { /* R2 for a difference that became pending before this version */
    const dry = await netOpenRefunds(db, o.id, req.by, role, true);
    if (dry.owe !== undefined) { const sum = pays.reduce((s, p) => s + (cleanPay(p).amount || 0), 0), wv = req.waive && typeof req.waive === 'object' ? (parseInt(toEnglishDigits(req.waive.amount).replace(/[^\d]/g, ''), 10) || 0) : 0;
      const lim = Math.min(dry.rest, dry.owe - dry.used), net = dry.used ? 'استرداد باز ' + dry.used + ' تومانی بیمار با این مبلغ تهاتر می‌شود؛ ' : '';
      if (sum + wv > lim) return { ok: false, error: lim > 0 ? net + 'فقط ' + lim + ' تومان دریافت کنید.' : net + (net ? '' : 'این هزینه قبلاً پرداخت شده است؛ ') + 'دریافتی لازم نیست.' };
      const n = await netOpenRefunds(db, o.id, req.by, role);
      if (n.settle === 'done') return { ok: true, fx7net: n.used, msg: 'با استرداد باز تهاتر شد؛ دریافتی لازم نیست.' }; } }
  const q = Object.assign({}, req, { pays }), out = await recordSettlement(db, q);
  if (out && out.ok && q._cdFit) { const w = await cashDiscountInvoices(db, o.id, trimToLength(req.by, 60), role); if (w) out.warn = w; }
  if (out && out.ok && o) { try { await fixCardTransferRows(db, o.id); } catch (x) { } }
  return out;
}

/* ---- R2 (rv2 A2): an open refund is netted against a new extra surgery cost; only the remainder is collected ---- */
/* owe: what the patient's payments do not cover when the open refunds stay his; only that is netted. A refund registered while the difference below the plan was not settled is of that difference: when the surgery then costs
   more than the plan, nothing of it is his money any more and it pays none of the difference, so what the header asks for the surgery (due) stays open. rest: what is still open after the netting */
async function netOpenRefunds(db, id, by, role, dry) {
  const o = await getRow(db, String(id || '')); if (!o || o.settle !== 'pending') return { used: 0 };
  const sg = parseJsonOr(o.surg, null) || {}, open = await healingOffDiff(db, o.id, sg); if (!(open > 0)) return { used: 0, open };
  const rfs = (await db.prepare(`SELECT id, amount, note, at, pc FROM refunds WHERE plan=? AND st='open' ORDER BY at DESC, id DESC`).bind(o.id).all()).results;
  const have = rfs.reduce((s, r) => s + (Number(r.amount) || 0), 0); if (!have) return { used: 0, open };
  const b = await loadPatientBalance(db, o), owe = Math.max(0, have + b.rest), covered = Math.min(open, have, owe), ask = surgeryDifferenceToCollect(o, b), due = ask <= 1e6 && !(parseJsonOr(o.data, {}) || {}).fx6b ? 0 /* a rounding gap of an earlier plan is not owed (owedNowAndLater) */ : Math.min(open, ask);
  const rest = Math.max(open - covered, due), used = rest > open - covered ? have : covered; if (dry || !(used > 0)) return { used, open, owe, rest };
  let left = used; const now = nowIso(), ops = [], kept = [], pc = partCostsForRefund(o, b); /* what stays open is money above what the parts cost now, with the difference it was netted with */
  for (const r of rfs) { const a = Number(r.amount) || 0, x = Math.min(a, Math.max(0, left)); left -= x; if (a > x) { kept.push(Object.assign({}, r, { amount: a - x, pc })); ops.push(db.prepare(`UPDATE refunds SET pc=? WHERE id=? AND st='open'`).bind(pc, r.id)); } if (!x) continue;
    if (x === a) ops.push(db.prepare(`UPDATE refunds SET st='cancel', note=COALESCE(note,'')||?, upd=? WHERE id=? AND st='open'`).bind(' — تهاتر با هزینه‌ی اضافه‌ی جراحی', now, r.id));
    else ops.push(db.prepare(`UPDATE refunds SET amount=amount-?, note=COALESCE(note,'')||?, upd=? WHERE id=? AND st='open'`).bind(x, ' — ' + x + ' تومان تهاتر با هزینه‌ی اضافه‌ی جراحی', now, r.id)); }
  const dP = calculatePartCosts(o, sg).dP, crowns = settledProsthesisShare(sg, dP) + Math.min(open - rest, await nettedProsthesisMoney(db, o, rfs, kept)); /* of the difference settled with this netting, what is of the prosthesis */
  sg.settledDiff = (Number(sg.settledDiff) || 0) + open - rest; if (sg.prs != null) sg.settledPrs = Number(crownsInDifference(sg)) - dP + crowns; sg.fx7net = (Array.isArray(sg.fx7net) ? sg.fx7net : []).concat([{ at: now, amount: used }]);
  const st = rest > 0 ? 'pending' : 'done'; if (st === 'done') { settleWholeDifference(sg); sg.settledAt = now; sg.settleNote = 'تهاتر با استرداد باز'; sg.settleBy = trimToLength(by, 60); }
  ops.unshift(db.prepare(`UPDATE plans SET surg=?, settle=? WHERE id=? AND settle='pending'`).bind(JSON.stringify(sg), st, o.id));
  ops.push(prepareFinanceEventInsert(db, o.id, 'fx7net', 'تهاتر استرداد باز با هزینه‌ی اضافه‌ی جراحی', used + ' تومان از استرداد باز کم شد' + (rest > 0 ? '؛ ' + rest + ' تومان برای دریافت مانده است.' : '؛ چیزی برای دریافت نمانده است.'), by, role), bumpQueueVersion(db));
  await db.batch(ops); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
  return { used, open, rest, settle: st };
}
