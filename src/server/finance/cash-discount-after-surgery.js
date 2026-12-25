/* the cash discount given after the surgery day: only on the surgery part */
/* ---------- owner, 2026-11-18: after the surgery day the cash discount is only on the surgery part.
   runSurgeryCashDiscountOp {id, op: info|on|off} (reception, consultant): «on» takes pct% (the plan's own discount percent, else 5) of the surgery part (surgeryDiscountBase) off the
   patient's account (surg.waived, like «رایگان»), remembered in surg.m52d so that «off» gives it back. The plan, its total and the prosthesis part
   are not changed. Refused before surgery, when the plan has its own cash discount, or when a cheque of the surgery part is registered. ---------- */
const SURGERY_CASH_DISCOUNT_PATTERN = /( · )?تخفیف [\d.]+٪ پرداخت نقدی پارت جراحی/;
/* the surgery part S and what of it the discount is taken of (base: S without the healing deposit, never discounted): while the surgery goes on, the plan's surgery part; once it is
   finished or stopped, the surgery work done and charged (surg.actual less its prosthesis share prs; amounts saved without prs: at most the plan's). plan = the base of the plan */
async function surgeryDiscountBase(db, o, d, sg) {
  const pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0), s0 = pt ? Math.max(0, Number(pt.S) || 0) : 0, p0 = pt ? Math.max(0, Number(pt.P) || 0) : 0;
  const S = s0 + p0 > 0 && T ? Math.round(s0 * T / (s0 + p0)) : s0, plan = Math.max(0, S - getPlanHealingAmount(d, null, await getHealingTariff(db, null))); /* td4: the ticked healing is not discounted */
  const a = Number(sg && sg.actual); if (!sg || !sg.finished || sg.arc || sg.actual == null || !Number.isFinite(a)) return { S, base: plan, plan };
  const work = Math.max(0, a - healingUnitPrices(sg, await getHealingTariff(db, d)).reduce((t, x) => t + x, 0)), prs = Number(sg.prs);
  if (sg.prs != null && Number.isFinite(prs)) return { S: Math.max(0, a - Math.max(0, prs)), base: Math.max(0, work - Math.max(0, prs)), plan };
  return work < plan ? { S: Math.min(S, a), base: work, plan } : { S, base: plan, plan };
}
/* surgStop: a discount given before the stop was of the whole planned surgery part — it comes down to the work done (never up);
   m52d.was keeps the amount given (the first one, when stopped again), for unfitSurgeryDiscount. Changes sg only → { was, amt } or null */
async function fitSurgeryDiscountToWorkDone(db, o, sg) {
  const c = sg && sg.m52d && typeof sg.m52d === 'object' ? sg.m52d : null, was = c ? Number(c.amt) || 0 : 0; if (!(was > 0)) return null;
  const d = parseJsonOr(o.data, {}) || {}, amt = roundPlanAmount(d.pay, (await surgeryDiscountBase(db, o, d, sg)).base * (Number(c.pct) > 0 ? Number(c.pct) : 5) / 100); if (amt >= was) return null;
  sg.waived = Math.max(0, (Number(sg.waived) || 0) - (was - amt)); sg.m52d = Object.assign({}, c, { amt, was: Math.max(was, Number(c.was) || 0) }); return { was, amt };
}
/* surgSave: the patient goes on with the surgery after a stop — the amount given (given after the stop: the plan's) is back → true */
function unfitSurgeryDiscount(sg) {
  const c = sg && sg.m52d && typeof sg.m52d === 'object' ? sg.m52d : null, was = c ? Number(c.was) || 0 : 0; if (!(was > 0)) return false;
  sg.waived = Math.max(0, (Number(sg.waived) || 0) + was - (Number(c.amt) || 0)); sg.m52d = Object.assign({}, c, { amt: was }); delete sg.m52d.was; return true;
}
/* the discount was given, taken off or changed: the automatic invoices of the surgery days get their part of it (a negative row; every line, price, share
   and other discount stays as recorded), in the order of the days. An invoice of the closed period or one made by hand is not changed: → the warning, with an event */
async function cashDiscountInvoice(db, id) {
  const cl = new Set((await db.prepare("SELECT id FROM fin_payee WHERE kind='clinic'").all()).results.map(p => p.id)), bare = l => l.xfee === undefined && !l.sp && (!l.payee || cl.has(l.payee)); /* a clinic row without a share */
  for (let i = 0; i < 3; i++) { const v = await db.prepare("SELECT * FROM fin_inv WHERE id=? AND by='خودکار' AND st='ok'").bind(id).first(); if (!v) return;
    const lines = (parseJsonOr(v.lines, []) || []).map(l => Object.assign({}, l, { amtFix: l.amt, feeFix: bare(l) ? undefined : l.xfee !== undefined ? l.xfee : l.fee }));
    const r = await saveInvoice(db, { by: 'خودکار', _cdOnly: 1, inv: { id: v.id, at: v.at, day: v.day, plan: v.plan, lines, discC: Math.max(0, (Number(v.discC) || 0) - getInvoiceCashDiscount(v)), discD: v.discD, parts: v.parts, pays: [], note: v.note, pfile: v.pfile, nid: v.nid, phone: v.phone } }, 'accountant');
    if (r.again) continue; if (!r.ok) console.error('cash discount invoice', v.plan, v.day, r.error); else if (v.wkw) await db.prepare('UPDATE fin_inv SET wkw=? WHERE id=?').bind(v.wkw, v.id).run(); /* its lasting warnings stay */ return; } }
async function cashDiscountInvoices(db, id, by, role) { let warn = '';
  try { await initFinance(db); await initDayWorkTable(db); await initInvoiceLinkColumns(db); const CK = await clinicIncomeKeys(db, id);
    const base = v => (parseJsonOr(v.lines, []) || []).filter(l => l && l.cat === 's' && !isHealingDepositLine(l, CK)).reduce((a, l) => a + (Number(l.amt) || 0), 0);
    const rows = async () => (await db.prepare("SELECT id, day, by, lines, cd FROM fin_inv WHERE plan=? AND st='ok' ORDER BY day, no").bind(id).all()).results.filter(v => getInvoiceCashDiscount(v) > 0 || base(v) > 0);
    const lock = (await readAccountingSettings(db)).lockDay || '', shut = v => !!lock && v.day <= lock;
    for (const v of await rows()) if (v.by === 'خودکار' && !shut(v)) await cashDiscountInvoice(db, v.id);
    VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
    const V = await rows(), P = await getPlanCashDiscountTerms(db, id), K = V.filter(v => shut(v) || v.by !== 'خودکار'), held = V.reduce((a, v) => a + getInvoiceCashDiscount(v), 0);
    const gap = P && P.cap !== null ? Math.max(0, Math.min(P.cap - held, roundPlanAmount(P.pay, K.filter(v => !v.cd).reduce((a, v) => a + base(v), 0) * P.pct / 100))) : 0, over = Math.max(0, held - (P ? P.cap === null ? held : P.cap : 0));
    if (K.length && (gap || over)) { const why = [K.some(shut) ? 'دوره‌ی بسته‌ی حسابداری' : '', K.some(v => !shut(v)) ? 'صورتحساب دستی' : ''].filter(Boolean).join(' و ');
      warn = formatPersianNumber(gap || over) + ' تومان تخفیف نقدی ' + (gap ? 'در صورتحساب و دفتر نیامد' : 'در صورتحساب و دفتر ماند') + ' (' + why + ')؛ به حسابدار خبر بدهید.';
      await db.batch([prepareFinanceEventInsert(db, id, 'm52SurgDisc', 'تخفیف نقدی پارت جراحی با صورتحساب یکی نیست', warn, by, role), bumpQueueVersion(db)]); }
  } catch (e) { console.error('cash discount invoices', e && e.message); }
  return warn; }
/* what was forgiven before (sg.waived) already covers that much of the cost: the discount comes off what is still owed and off money really paid, never
   off a forgiven amount, which would make the patient a creditor for money nobody paid */
async function discountAfterForgiven(db, o, sg, amt) { const forgiven = Math.max(0, Number(sg && sg.waived) || 0); if (!forgiven) return amt;
  const rest = Math.max(0, Number((await loadPatientBalance(db, o)).rest) || 0); return amt - Math.min(forgiven, Math.max(0, amt - rest)); }
async function runSurgeryCashDiscountOp(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, null) || null, op = String(req.op || 'info'), pay = d.pay && typeof d.pay === 'object' ? d.pay : {};
  const cur = sg && sg.m52d && typeof sg.m52d === 'object' ? sg.m52d : null, N = v => Number(toEnglishDigits(String(v == null ? '' : v)).replace(/[^\d.]/g, ''));
  let why = '';
  if (!['confirmed', 'modified'].includes(o.status)) why = 'طرح این بیمار تأیید نشده است.';
  else if (!sg || !(sg.sessions || []).length) why = 'این تخفیف برای بعد از روز جراحی است.';
  else if (pay.m50o || String(pay.mode) === 'cash' || (N(pay.cs) >= 100 && N(pay.cp) >= 100)) why = 'طرح این بیمار خودش تخفیف پرداخت نقدی دارد.';
  const { S, base, plan } = await surgeryDiscountBase(db, o, d, sg), pv = N(pay.disc), pct = pv > 0 && pv <= 100 ? pv : 5; let amt = roundPlanAmount(pay, base * pct / 100);
  if (!why && !cur && amt > 0) { amt = await discountAfterForgiven(db, o, sg, amt); if (!(amt > 0)) why = 'مانده‌ی حساب این بیمار بخشیده شده است؛ بدهی‌ای برای تخفیف نمانده است.'; }
  if (!why && !(amt > 0)) why = 'پارت جراحی این طرح مبلغی ندارد.';
  if (op === 'info') return { ok: true, on: cur ? 1 : 0, amt: cur ? Number(cur.amt) || 0 : amt, pct: cur ? Number(cur.pct) || pct : pct, S, can: why ? 0 : 1, why };
  if (op !== 'on' && op !== 'off') return { ok: false, error: 'درخواست درست نیست.' };
  if ((op === 'on') === !!cur) return { ok: true, same: 1, on: cur ? 1 : 0 };
  const now = nowIso(), who = trimToLength((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60);
  let a;
  if (op === 'on') { if (why) return { ok: false, error: why };
    const cq = await db.prepare("SELECT COUNT(*) c FROM pays WHERE plan=? AND kind='chq' AND st IN ('wait','ok') AND COALESCE(part,'s')<>'p'").bind(o.id).first();
    if (cq && Number(cq.c) > 0) return { ok: false, error: 'برای پارت جراحی این بیمار چک ثبت شده است؛ تخفیف نقدی فقط وقتی است که پارت جراحی نقد پرداخت شود.' };
    a = amt; sg.waived = (Number(sg.waived) || 0) + a; sg.m52d = { amt: a, pct, at: now, by: who };
    if (sg.finished && sg.stopped && sg.stopped.at === sg.finishedAt) { const was = roundPlanAmount(pay, plan * pct / 100); if (was > a) sg.m52d.was = was; } /* given after a stop: of the plan again if the patient goes on */
    sg.waiveNote = trimToLength((sg.waiveNote ? sg.waiveNote + ' · ' : '') + 'تخفیف ' + pct + '٪ پرداخت نقدی پارت جراحی', 300);
  } else { a = Number(cur.amt) || 0; sg.waived = Math.max(0, (Number(sg.waived) || 0) - a); delete sg.m52d; sg.waiveNote = String(sg.waiveNote || '').replace(SURGERY_CASH_DISCOUNT_PATTERN, '').replace(/^ · /, ''); }
  await db.batch([db.prepare('UPDATE plans SET surg=?, updatedAt=? WHERE id=?').bind(JSON.stringify(sg), now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'm52SurgDisc', 'fin', op === 'on' ? 'تخفیف نقدی پارت جراحی' : 'برداشتن تخفیف نقدی پارت جراحی', trimToLength((op === 'on' ? pct + '٪ از پارت جراحی ' + S + ' = ' : 'برگشت ') + a + ' تومان', 300)), bumpQueueVersion(db)]);
  const warn = await cashDiscountInvoices(db, o.id, who, role);
  return Object.assign({ ok: true, on: op === 'on' ? 1 : 0, amt: a }, warn ? { warn } : {});
}
