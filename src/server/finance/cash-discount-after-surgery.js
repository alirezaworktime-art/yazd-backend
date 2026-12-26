/* the cash discount given after the surgery day: only on the surgery part */
/* ---------- owner, 2026-11-18: after the surgery day the cash discount is only on the surgery part.
   runSurgeryCashDiscountOp {id, op: info|on|off} (reception, consultant): «on» takes pct% (the plan's own discount percent, else 5) of the surgery part (surgeryDiscountBase) off the
   patient's account (surg.waived, like «رایگان»), remembered in surg.m52d so that «off» gives it back. The plan, its total and the prosthesis part
   are not changed. Refused before surgery, when the plan has its own cash discount (isCashDiscountActive: the surgery part 100% cash with a discount percent,
   whatever the prosthesis terms are; one already given is still shown and can be taken off), or when a cheque of the surgery part is registered. ---------- */
const SURGERY_CASH_DISCOUNT_PATTERN = /( · )?تخفیف [\d.]+٪ پرداخت نقدی پارت جراحی/;
/* the end (at) of a surgery done on the site: the end of a paper file's own course is not one ('') */
const siteSurgeryEnd = (sg, at) => at && (!sg.arc || (sg.sessions || []).some(x => x && !x.arc && String(x.savedAt || '') <= String(at))) ? at : '';
/* is the discount of the plan still the one that counts? — no end of the surgery yet, or the patient goes on after a stop */
const surgeryGoesOn = sg => (sg.arc && !siteSurgeryEnd(sg, sg.finishedAt)) || !sg.finished && (!sg.finishedAt || !!(sg.stopped && sg.stopped.at === sg.finishedAt && (sg.sessions || []).some(x => x && String(x.savedAt || '') > sg.stopped.at)));
/* the surgery part S and what of it the discount is taken of (base: S without the healing deposit, never discounted): while the surgery goes on, the plan's surgery part; once it is
   finished or stopped, the surgery work done and charged, «سایر خدمات» included (surg.actual less its prosthesis share prs; amounts saved without prs: at most the plan's). plan = the
   base of the plan. A paper file: only with a new plan confirmed on it (fx4c), its cost is then of the sessions done on the site */
async function surgeryDiscountBase(db, o, d, sg) {
  const pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0), s0 = pt ? Math.max(0, Number(pt.S) || 0) : 0, p0 = pt ? Math.max(0, Number(pt.P) || 0) : 0;
  const S = s0 + p0 > 0 && T ? Math.round(s0 * T / (s0 + p0)) : s0, plan = Math.max(0, S - getPlanHealingAmount(d, null, await getHealingTariff(db, null))); /* td4: the ticked healing is not discounted */
  const a = Number(sg && sg.actual); if (!sg || surgeryGoesOn(sg) || (sg.arc && !d.fx4c) || sg.actual == null || !Number.isFinite(a)) return { S, base: plan, plan };
  const work = Math.max(0, a - healingUnitPrices(sg, await getHealingTariff(db, d)).reduce((t, x) => t + x, 0)), prs = Number(sg.prs);
  if (sg.prs != null && Number.isFinite(prs)) return { S: Math.max(0, a - Math.max(0, prs)), base: Math.max(0, work - Math.max(0, prs)), plan };
  return work < plan ? { S: Math.min(S, a), base: work, plan } : { S, base: plan, plan };
}
/* owner, 2026-12-24: the discount is the percent of the surgery work done and charged. Given before the surgery is finished, it is the percent of the plan until the end and
   then comes down to the work done; given afterwards, it is counted again whenever a session of the file changes (more or less).
   m52d.top: the amount given before the end of the surgery, never exceeded (0 = given afterwards; a discount recorded without it: told by its time and the end before, fin0);
   m52d.was: the amount before a stop, for unfitSurgeryDiscount. The part is of surg.waived, so only the change goes into it and forgiven money stays. */
const surgeryDiscountTop = (c, fin0) => c.top !== undefined ? Number(c.top) || 0 : !fin0 || String(c.at || '') < String(fin0) ? Math.max(Number(c.amt) || 0, Number(c.was) || 0) : 0;
function setSurgeryDiscount(sg, amt, more) { const c = sg.m52d; sg.waived = Math.max(0, (Number(sg.waived) || 0) + amt - (Number(c.amt) || 0)); sg.m52d = Object.assign({}, c, more, { amt }); }
/* counts the discount again for the sessions and the cost in sg (changes sg only) → { was, amt } or null when it stays. While the discount of
   the plan still counts (surgeryGoesOn): only with open (a session was taken back, or a referral cancelled) */
async function refitSurgeryDiscount(db, o, sg, fin0, open) {
  const c = sg && sg.m52d && typeof sg.m52d === 'object' ? sg.m52d : null; if (!c || (surgeryGoesOn(sg) && !open)) return null;
  const d = parseJsonOr(o.data, {}) || {}; if (sg.arc && !d.fx4c) return null; const was = Number(c.amt) || 0, top = surgeryDiscountTop(c, siteSurgeryEnd(sg, fin0)), on = surgeryGoesOn(sg); if (!on && sg.actual == null) return null;
  const B = await surgeryDiscountBase(db, o, d, sg), x = roundCashDiscount(d.pay, B.base * (Number(c.pct) > 0 ? Number(c.pct) : 5) / 100), amt = top > 0 ? (on ? top : Math.min(top, x)) : x;
  setSurgeryDiscount(sg, amt, { top });
  /* a stopped surgery: the amount that comes back when the patient goes on */
  if (!on && sg.stopped && sg.stopped.at === sg.finishedAt) { const back = top || roundCashDiscount(d.pay, B.plan * (Number(c.pct) > 0 ? Number(c.pct) : 5) / 100); if (back > amt) sg.m52d.was = back; else delete sg.m52d.was; }
  return amt === was ? null : { was, amt };
}
/* surgSave: the patient goes on with the surgery after a stop — the amount before the stop (given after it: the plan's) is back */
function unfitSurgeryDiscount(sg) {
  const c = sg && sg.m52d && typeof sg.m52d === 'object' ? sg.m52d : null, was = c ? Number(c.was) || 0 : 0; if (!(was > 0)) return;
  setSurgeryDiscount(sg, was); delete sg.m52d.was;
}
const prepareDiscountRefitEvent = (db, id, x, by, role, why) => prepareFinanceEventInsert(db, id, 'm52SurgDisc', 'تخفیف نقدی پارت جراحی به اندازه‌ی کار انجام‌شده شد', 'از ' + x.was + ' به ' + x.amt + ' تومان (' + why + ')', by, role);
/* recorded lines of an invoice for a save that keeps every amount and share */
async function keepRecordedAmounts(db, lines) {
  const cl = new Set((await db.prepare("SELECT id FROM fin_payee WHERE kind='clinic'").all()).results.map(p => p.id)), bare = l => l.xfee === undefined && !l.sp && (!l.payee || cl.has(l.payee)); /* a clinic row without a share */
  return lines.map(l => Object.assign({}, l, { amtFix: l.amt, feeFix: bare(l) ? undefined : l.xfee !== undefined ? l.xfee : l.fee })); }
/* the discount was given, taken off or changed: the automatic invoices of the surgery days get their part of it (a negative row; every line, price, share
   and other discount stays as recorded), in the order of the days. An invoice of the closed period or one made by hand is not changed: → the warning, with an event */
async function cashDiscountInvoice(db, id) {
  for (let i = 0; i < 3; i++) { const v = await db.prepare("SELECT * FROM fin_inv WHERE id=? AND by='خودکار' AND st='ok' AND cr IS NULL").bind(id).first(); if (!v) return;
    const lines = await keepRecordedAmounts(db, parseJsonOr(v.lines, []) || []);
    const r = await saveInvoice(db, { by: 'خودکار', _cdOnly: 1, inv: { id: v.id, at: v.at, day: v.day, plan: v.plan, lines, discC: Math.max(0, (Number(v.discC) || 0) - getInvoiceCashDiscount(v)), discD: v.discD, parts: v.parts, pays: [], note: v.note, pfile: v.pfile, nid: v.nid, phone: v.phone } }, 'accountant');
    if (r.again) continue; if (!r.ok) console.error('cash discount invoice', v.plan, v.day, r.error); else if (v.wkw) await db.prepare('UPDATE fin_inv SET wkw=? WHERE id=?').bind(v.wkw, v.id).run(); /* its lasting warnings stay */ return; } }
/* ---- one discount in the books. The amount of the file (surg.m52d) is held by: the invoices (cd), the correction invoices of closed days (cr, their cd is + or -) and the vouchers
   'cdd'. countUnbookedDiscount is the only place that says what is still to be posted (rest); both that post it count what the other holds:
   - a session corrected in a closed period (session-correction-books.js): the discount of the corrected work goes with it into the correction invoice (rest with its rows, not below 0 on
     its day). The count of that day never works out this discount again (saveInvoice, CLOSED_DAY_INVOICE_MARK), so a voucher posted here is not booked there a second time;
   - then, and after every other change, cashDiscountInvoices posts what is left as a voucher 'cdd' — nothing when the correction invoice took it all.
   The forgiven money is apart: the discount is counted again first (refitSurgeryDiscount), then fitForgivenToCost lowers what was forgiven by the rest of the fall only. ---- */
/* the live invoices of a file that count for the discount */
async function listDiscountInvoices(db, id) { const CK = await clinicIncomeKeys(db, id);
  return (await db.prepare("SELECT id, day, by, lines, cd, cr FROM fin_inv WHERE plan=? AND st='ok' ORDER BY day, no").bind(id).all()).results.map(v => Object.assign(v, { base: surgeryDiscountLines(parseJsonOr(v.lines, []) || [], CK) })).filter(v => getInvoiceCashDiscount(v) !== 0 || v.base !== 0); }
/* rows: the rows of a correction invoice about to be written → rest: what the books still lack of the discount (+) or have too much (-); gap: of invoices made by hand, told and never posted */
async function countUnbookedDiscount(db, id, rows) {
  const o = await getRow(db, id), sg = parseJsonOr(o && o.surg, {}) || {}, lock = (await readAccountingSettings(db)).lockDay || '', V = await listDiscountInvoices(db, id), P = await getPlanCashDiscountTerms(db, id), posted = await readPostedDiscount(db, id);
  if (rows) V.push({ by: 'خودکار', cr: 1, cd: null, base: surgeryDiscountLines(rows, await clinicIncomeKeys(db, id)) });
  const held = V.reduce((a, v) => a + getInvoiceCashDiscount(v), 0), auto = V.filter(v => v.by === 'خودکار'), closed = auto.filter(v => v.cr || (lock && v.day <= lock)), hand = V.filter(v => v.by !== 'خودکار'), cap = !P ? 0 : P.cap === null ? held : P.cap, room = Math.max(0, cap - held);
  const part = L => { const b = P && P.cap !== null ? L.filter(v => !v.cd).reduce((a, v) => a + v.base, 0) * P.pct / 100 : 0; return b < 0 ? -roundCashDiscount(P.pay, -b) : b ? roundCashDiscount(P.pay, b) : 0; }, gap = Math.max(0, Math.min(room, part(hand)));
  const want = held > cap && !(surgeryGoesOn(sg) && part(closed) < 0) || !surgeryGoesOn(sg) ? cap : Math.max(0, Math.min(cap, held + gap + part(closed)));
  return { o, P, held, posted, gap, closed, hand, rest: want - held - gap - posted }; }
/* the invoices and the ledger after the discount or a session of its file changed. What an automatic invoice of a closed period cannot take is posted today
   (postClosedPeriodDiscount): that invoice and its entries stay. Counted from what the books hold now, so doing it again posts nothing. After an invoice was built again or voided:
   when a difference was posted for the file (hasPostedDiscount), an opened period has both and the books are settled again */
async function cashDiscountInvoices(db, id, by, role) { let warn = '';
  try { await initFinance(db); await initDayWorkTable(db); await initInvoiceLinkColumns(db);
    const lock = (await readAccountingSettings(db)).lockDay || '', isShut = v => !!lock && v.day <= lock;
    if (!(parseJsonOr(((await getRow(db, id)) || {}).surg, {}) || {}).m52d) await buildDaysOfPostedCashTerms(db, id);
    const open = (await listDiscountInvoices(db, id)).filter(v => v.by === 'خودکار' && !v.cr && !isShut(v)); for (const v of open) await cashDiscountInvoice(db, v.id);
    if (open.length > 1 && (await countUnbookedDiscount(db, id)).rest > 0) for (const v of open) await cashDiscountInvoice(db, v.id); /* an invoice without room left its part: an earlier one takes it */
    VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
    const { o, rest, gap, posted, closed, hand } = await countUnbookedDiscount(db, id), shut = closed.some(isShut), tell = [];
    if (rest && (closed.length || posted)) { if (await postClosedPeriodDiscount(db, o, rest, by)) tell.push(formatPersianNumber(Math.abs(rest)) + ' تومان ' + (rest > 0 ? 'تخفیف نقدی' : 'برگشت تخفیف نقدی') + ' با تاریخ امروز در دفتر ثبت شد، ' + (shut ? 'چون دوره‌ی حسابداری روز جراحی بسته است؛ صورتحساب آن روز عوض نشد.' : 'چون تفاوت این تخفیف پیش‌تر جدا در دفتر آمده بود و صورتحساب حالا دوباره حساب شد.'));
      else tell.push(formatPersianNumber(Math.abs(rest)) + ' تومان تخفیف نقدی ' + (rest > 0 ? 'در صورتحساب و دفتر نیامد' : 'در صورتحساب و دفتر ماند') + ' (دوره‌ی بسته‌ی حسابداری)؛ به حسابدار خبر بدهید.'); }
    const left = gap || (rest < 0 && hand.length && !closed.length && !posted ? -rest : 0); if (left) tell.push(formatPersianNumber(left) + ' تومان تخفیف نقدی ' + (gap ? 'در صورتحساب و دفتر نیامد' : 'در صورتحساب و دفتر ماند') + ' (صورتحساب دستی)؛ به حسابدار خبر بدهید.');
    if (tell.length) { warn = tell.join(' '); await db.batch([prepareFinanceEventInsert(db, id, 'm52SurgDisc', left ? 'تخفیف نقدی پارت جراحی با صورتحساب یکی نیست' : shut ? 'تخفیف نقدی پارت جراحی در دوره‌ی بسته' : 'تفاوت تخفیف نقدی پارت جراحی در دفتر', warn, by, role), bumpQueueVersion(db)]); }
  } catch (e) { console.error('cash discount invoices', e && e.message); }
  return warn; }
/* the discount differences posted for a file (src 'cdd', ref «plan:n»), + = more discount */
const readPostedDiscount = async (db, id) => Number((await db.prepare("SELECT COALESCE(SUM(l.dr-l.cr),0) b FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE d.src='cdd' AND substr(d.ref,1,?)=? AND l.live=1 AND l.acc='4201'").bind(id.length + 1, id + ':').first()).b) || 0;
/* was a difference of the discount ever posted for the file: such a voucher, or a correction invoice with a part of it (voided too: its day was built again) */
const hasPostedDiscount = async (db, id) => { await initFinance(db); await initInvoiceLinkColumns(db); return !!(await db.prepare("SELECT id FROM fin_doc WHERE src='cdd' AND substr(ref,1,?)=? UNION ALL SELECT id FROM fin_inv WHERE plan=? AND cr IS NOT NULL AND cd IS NOT NULL AND st<>'now' LIMIT 1").bind(id.length + 1, id + ':', id).first()); };
/* an invoice of the file was built again, saved or voided outside a change of the discount or a session → the warning or '' */
async function settlePostedDiscount(db, id, by, role) { try { return id && !String(id).startsWith('x:') && await hasPostedDiscount(db, id) ? await cashDiscountInvoices(db, id, trimToLength(by, 60), role) : ''; } catch (e) { console.error('posted discount', e && e.message); return ''; } }
/* one voucher of today: the clinic's discount against the patient's account. false: today is closed too */
async function postClosedPeriodDiscount(db, o, a, by) {
  const n = Number((await db.prepare("SELECT COUNT(*) c FROM fin_doc WHERE src='cdd' AND substr(ref,1,?)=?").bind(o.id.length + 1, o.id + ':').first()).c) + 1, x = Math.abs(a), acc = { acc: '4201', note: 'تفاوت تخفیف نقدی پارت جراحی' }, pat = { acc: '1106', party: partyOfPlan(o.id), pname: o.name || '' };
  const v = buildVoucherStatements(db, { id: 'cdd-' + o.id + '-' + n, day: tehranDay(), desc: 'تفاوت تخفیف نقدی پارت جراحی (دوره‌ی بسته) — ' + (o.name || ''), src: 'cdd', ref: o.id + ':' + n, by: by || 'خودکار',
    lines: a > 0 ? [Object.assign(acc, { dr: x }), Object.assign(pat, { cr: x })] : [Object.assign(pat, { dr: x }), Object.assign(acc, { cr: x })] }, await readAccountingSettings(db));
  if (v.error) return false; await db.batch(v.ops); return true; }
/* a balance forgiven when the patient stopped left nothing to pay: the discount given after it comes off what is owed now and off money received since, never off the forgiven amount, which
   would make the patient a creditor for money nobody paid. The same as a discount given before it: less would have been forgiven. A difference forgiven in a settlement is other
   work than the discount: it takes nothing off it, whether the patient has paid the rest or not */
async function discountAfterForgiven(db, o, sg, amt) { const L = listForgiven(sg), stops = L.filter(x => x.k === 'stop'), atStop = /بخشش مانده هنگام/.test(String((sg && sg.waiveNote) || ''));
  const old = atStop && !stops.length ? Math.max(0, (Number(sg.waived) || 0) - L.reduce((t, x) => t + Number(x.a), 0)) : 0 /* before the log */, forgiven = stops.reduce((t, x) => t + Number(x.a), 0) + old; if (!(forgiven > 0)) return amt;
  const at = stops.length ? String(stops[stops.length - 1].at || '') : String(sg.settledAt || sg.finishedAt || '~'), b = await loadPatientBalance(db, o);
  const got = await db.prepare("SELECT (SELECT COALESCE(SUM(amount),0) FROM pays WHERE plan=? AND at>? AND (st='ok' OR (st='wait' AND kind IN ('chq','tr')))) - (SELECT COALESCE(SUM(amount),0) FROM refunds WHERE plan=? AND at>? AND st IN ('open','paid')) a").bind(o.id, at, o.id, at).first();
  return amt - Math.min(forgiven, Math.max(0, amt - Math.max(0, (Number(b.rest) || 0) - unpaidSecondDeliveries(b) /* no surgery money */) - Math.max(0, Number((got || {}).a) || 0))); }
async function runSurgeryCashDiscountOp(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, null) || null, op = String(req.op || 'info');
  const cur = sg && sg.m52d && typeof sg.m52d === 'object' ? sg.m52d : null, N = v => Number(toEnglishDigits(String(v == null ? '' : v)).replace(/[^\d.]/g, ''));
  const pay = Object.assign({}, d.pay, cur || isExactCashDiscount(d.pay) ? {} : { discExact: 1 }); /* a discount given now is to the toman, in an earlier plan too; one given before keeps its rounding */
  let why = '';
  if (!['confirmed', 'modified'].includes(o.status)) why = 'طرح این بیمار تأیید نشده است.';
  else if (!sg || !(sg.sessions || []).length) why = 'این تخفیف برای بعد از روز جراحی است.';
  else if (pay.m50o || String(pay.mode) === 'cash' || (N(pay.cs) >= 100 && N(pay.cp) >= 100) || isCashDiscountActive(d, Number(o.total) || 0)) why = 'طرح این بیمار خودش تخفیف پرداخت نقدی پارت جراحی را دارد؛ این تخفیف دو بار داده نمی‌شود.';
  const { S, base, plan } = await surgeryDiscountBase(db, o, d, sg), pv = N(pay.disc), pct = pv > 0 && pv <= 100 ? pv : 5, whole = roundCashDiscount(pay, base * pct / 100), amt = cur || why || !(whole > 0) ? whole : await discountAfterForgiven(db, o, sg, whole);
  if (!why && !(amt > 0) && whole > 0) why = 'مانده‌ی حساب این بیمار بخشیده شده است؛ بدهی‌ای برای تخفیف نمانده است.';
  if (!why && !(amt > 0)) why = 'پارت جراحی این طرح مبلغی ندارد.';
  if (op === 'info') return { ok: true, on: cur ? 1 : 0, amt: cur ? Number(cur.amt) || 0 : amt, pct: cur ? Number(cur.pct) || pct : pct, S, can: why ? 0 : 1, why };
  if (op !== 'on' && op !== 'off') return { ok: false, error: 'درخواست درست نیست.' };
  if ((op === 'on') === !!cur) return { ok: true, same: 1, on: cur ? 1 : 0 };
  const now = nowIso(), who = trimToLength((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60);
  let a;
  if (op === 'on') { if (why) return { ok: false, error: why };
    const cq = await db.prepare("SELECT COUNT(*) c FROM pays WHERE plan=? AND kind='chq' AND st IN ('wait','ok') AND COALESCE(part,'s')<>'p'").bind(o.id).first();
    if (cq && Number(cq.c) > 0) return { ok: false, error: 'برای پارت جراحی این بیمار چک ثبت شده است؛ تخفیف نقدی فقط وقتی است که پارت جراحی نقد پرداخت شود.' };
    a = amt; sg.waived = (Number(sg.waived) || 0) + a; sg.m52d = { amt: a, pct, at: now, by: who, top: surgeryGoesOn(sg) || a < whole /* made smaller by a forgiven amount: a later count of the sessions never exceeds it */ ? a : 0 };
    if (a === whole && sg.finished && sg.stopped && sg.stopped.at === sg.finishedAt) { const was = roundCashDiscount(pay, plan * pct / 100); if (was > a) sg.m52d.was = was; } /* given after a stop: of the plan again if the patient goes on */
    sg.waiveNote = trimToLength((sg.waiveNote ? sg.waiveNote + ' · ' : '') + 'تخفیف ' + pct + '٪ پرداخت نقدی پارت جراحی', 300);
  } else { a = Number(cur.amt) || 0; sg.waived = Math.max(0, (Number(sg.waived) || 0) - a); delete sg.m52d; sg.waiveNote = String(sg.waiveNote || '').replace(SURGERY_CASH_DISCOUNT_PATTERN, '').replace(/^ · /, ''); }
  const mark = op === 'on' && isExactCashDiscount(pay) !== isExactCashDiscount(d.pay);
  await db.batch([db.prepare(`UPDATE plans SET surg=?, data=${mark ? "json_set(data,'$.pay',json(?))" : 'data'}, updatedAt=? WHERE id=?`).bind(...[JSON.stringify(sg), ...(mark ? [JSON.stringify(pay)] : []), now, o.id]),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'm52SurgDisc', 'fin', op === 'on' ? 'تخفیف نقدی پارت جراحی' : 'برداشتن تخفیف نقدی پارت جراحی', trimToLength((op === 'on' ? pct + '٪ از پارت جراحی ' + S + ' = ' : 'برگشت ') + a + ' تومان', 300)), bumpQueueVersion(db)]);
  const warn = await cashDiscountInvoices(db, o.id, who, role);
  return Object.assign({ ok: true, on: op === 'on' ? 1 : 0, amt: a }, warn ? { warn } : {});
}
