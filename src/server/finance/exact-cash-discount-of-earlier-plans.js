/* once per database: the rounded cash discount of the plans agreed before 2.3.1 and not operated yet becomes exact */
/* ---------- owner, 2026-12-25: «exact for all»: a plan agreed while the cash discount was still rounded to the million (no pay.exact) and without a surgery session gets
   its percent to the toman. The total, the surgery part, the accepted amount (ctot) and a typed cash amount move together in one batch with a line in the history (old and new
   total); payments, cheques and the prosthesis part are not touched. A plan with a session, a cash discount already in an invoice, a closed file or an open edit is left
   as it is (a closed file: exact when it is opened again, makeReopenedDiscountExact; an open edit: at the next save, exactAmountsGuard).
   An earlier plan without a cash discount only takes the mark (pay.discExact), so one given later is exact.
   The version of a changed plan moves, so a form opened before cannot write the earlier amount back.
   The amount before the discount is not stored; two of them can give the same rounded total. Such a plan (and one whose other plans can still be chosen, data.q7t) waits
   (kv 'discAsk:<id>'): the page of reception or the consultant prices it (answerPlansBeforeDiscount) and the server takes the amount only when the earlier rounding of it
   gives the stored total back. ---------- */
const DISCOUNT_ASK_KEY = 'discAsk:', EXACT_DISCOUNT_JOB = { done: false, busy: null, at: 0 };
/* the new amounts of plan d with total old: { total, S, P, q7t } or null when the stored data alone does not tell. sent: the parts before the discount from a page */
function exactDiscountAmounts(d, old, hd, sent) {
  const N = v => Math.round(Number(v)), pay = d.pay, pct = getCashDiscountPercent(pay), H0 = getPlanHealingAmount(d, null, hd), pt = d.parts, has = !!pt && Number(pt.S) >= 0 && Number(pt.P) >= 0 && Math.abs(Number(pt.S) + Number(pt.P) - old) <= 1;
  const of = (S, P) => { const x = applyCashDiscount(Object.assign({}, pay, { discExact: 1 }), S + P, S, H0); return { total: x, S: x - P, P }; }, fits = (S, P) => S >= 0 && P >= 0 && applyCashDiscount(pay, S + P, S, H0) === old;
  const open = Array.isArray(d.q7t) && !pay.m50o; /* in «نقدی کامل» the stored amounts of the other plans are the consultant's, without this discount */
  if (sent) { const S = N(sent.S), P = N(sent.P); if (![S, P].every(v => Number.isFinite(v) && v < 1e13) || !fits(S, P) || (has && Math.abs(P - Number(pt.P)) > 1)) return null;
    const r = of(S, P); if (!open) return r;
    if (!Array.isArray(sent.q7t) || sent.q7t.length !== d.q7t.length) return null; const q = [];
    /* the amounts of the plans and brands still to choose from: each at most half a million from the stored one, the present one equal to the new total */
    for (let i = 0; i < d.q7t.length; i++) { const x = d.q7t[i] || {}, now = Object.assign({}, x.t), t = (sent.q7t[i] || {}).t || {};
      for (const k of Object.keys(now)) { const was = Number(now[k]); if (!(was > 0)) continue; const v = N(t[k]); if (!(v > 0 && Math.abs(v - was) <= 5e5) || (!i && k === d.brand && was === old && v !== r.total)) return null; now[k] = v; }
      q.push(Object.assign({}, x, { t: now })); }
    return Object.assign(r, { q7t: q }); }
  if (open || !has) return null; const P = Number(pt.P), g = parseWholeNumber(pay.m50o && pay.m50o.t); if (g > 0 && fits(g - P, P)) return of(g - P, P);
  const H = Math.min(Number(pt.S), H0), L = findAmountsBeforeDiscount(Number(pt.S) - H, pct, pay).map(x => of(x + H, P)); return L.length && L.every(x => x.total === L[0].total) ? L[0] : null;
}
/* one plan → 'exact' (amount changed), 'marked', 'left' or 'asked' */
async function makeCashDiscountExact(db, id, hd, sent) {
  const ask = db.prepare('DELETE FROM kv WHERE k=?').bind(DISCOUNT_ASK_KEY + id), leave = async () => { await ask.run(); return 'left'; };
  for (let i = 0; i < 3; i++) {
    const o = await getRow(db, id), d = o ? parseJsonOr(o.data, null) : null, old = Number(o && o.total) || 0; if (!d || !cashDiscountTurnsExact(o.status, d, parseJsonOr(o.surg, null), old)) return leave();
    if (!d.pay || typeof d.pay !== 'object') d.pay = {}; const on = isCashDiscountActive(d, old), was = o.data; let x = null;
    if (on) {
      if (d.fx4chg || isPartialCashOption(d) || (await loadClosedFileIds(db)).includes(id) || await db.prepare("SELECT id FROM fin_inv WHERE plan=? AND st='ok' AND cd IS NOT NULL LIMIT 1").bind(id).first()) return leave();
      x = exactDiscountAmounts(d, old, hd, sent);
      if (!x) { if (!sent) { await kvSet(db, DISCOUNT_ASK_KEY + id, '1').run(); return 'asked'; } await leave(); await prepareFinanceEventInsert(db, id, 'discExact', 'تخفیف نقدی این طرح دقیق نشد', 'مبلغ پیش از تخفیف با جمع ثبت‌شده نخواند؛ با تأیید دوباره‌ی طرح دقیق می‌شود. مبلغ طرح همان ماند.', 'سیستم', 'system').run(); return 'left'; }
    }
    d.pay.discExact = 1; const moved = x && x.total !== old, now = nowIso();
    if (x) { const c = parseWholeNumber(d.pay.cash), by = x.total - old; if (by && !isBlankValue(d.pay.cash) && (c < x.S || c === old || c === x.S - by)) d.pay.cash = String(c + by); /* a typed cash amount: all of the plan, or of its surgery part, stays all of it */
      d.parts = { S: x.S, P: x.P }; if (x.q7t) d.q7t = x.q7t; if (d.pay.m50o && parseWholeNumber(d.pay.m50o.t) === old) d.pay.m50o.t = x.total; /* the consultant's terms had the discount already */ }
    if (moved || (x && x.q7t)) recordNewPlanTotal(d, old, x.total, now, null);
    const data = JSON.stringify(d), w = await db.batch([db.prepare(`UPDATE plans SET data=?, total=?, updatedAt=CASE WHEN ? THEN ? ELSE updatedAt END WHERE id=? AND data=? AND total=? AND COALESCE(surg,'')=?`).bind(data, x ? x.total : o.total, moved ? 1 : 0, now, id, was, o.total, o.surg || ''),
      ...(moved ? [db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) SELECT ?,?,?,?,?,?,?,?,?,'',0 WHERE EXISTS (SELECT 1 FROM plans WHERE id=? AND data=?)").bind(uuid(), id, now, 'سیستم', 'system', 'discExact', 'fin', 'تخفیف نقدی پارت جراحی تا یک تومان دقیق شد', 'جمع طرح از ' + old + ' به ' + x.total + ' تومان (پیش از این تخفیف به میلیون گرد شده بود)', id, data)] : []), ask, bumpQueueVersion(db)]);
    if (w[0].meta.changes) return moved ? 'exact' : 'marked';
  }
  throw new Error('plan kept changing');
}
/* every earlier plan, one by one; the mark «done» only when none failed. A failure is logged and tried again a minute later on the next look at a cartable */
async function makeEarlierCashDiscountsExact(db) { const J = EXACT_DISCOUNT_JOB; if (J.busy) return J.busy; if (J.done || Date.now() - J.at < 60000) return; J.at = Date.now();
  J.busy = (async () => { try {
    if ((parseJsonOr(await kvGet(db, 'discExact'), {}) || {}).st === 'done') { J.done = true; return; }
    await initFinance(db); await initInvoiceLinkColumns(db); const hd = await getHealingTariff(db, null), n = { exact: 0, marked: 0, left: 0, asked: 0, failed: 0 };
    const L = (await db.prepare("SELECT id FROM plans WHERE status IN ('confirmed','modified') AND json_valid(data) AND COALESCE(json_extract(data,'$.pay.exact'),0)<>1 AND COALESCE(json_extract(data,'$.pay.discExact'),0)<>1").all()).results;
    for (const p of L) { try { n[await makeCashDiscountExact(db, p.id, hd)]++; } catch (e) { n.failed++; console.error('exact cash discount', p.id, e && e.message); } }
    await kvSet(db, 'discExact', JSON.stringify(Object.assign({ at: nowIso(), st: n.failed ? 'start' : 'done' }, n))).run(); if (L.length) console.log('exact cash discount', JSON.stringify(n)); J.done = !n.failed;
  } catch (e) { console.error('exact cash discount', e && e.message); } finally { J.busy = null; } })(); return J.busy; }
/* a closed file was opened again: its plan was left out by the job. An error leaves it to the page of reception or the consultant (discAsk) */
async function makeReopenedDiscountExact(db, id) { try { await initFinance(db); await initInvoiceLinkColumns(db); await makeCashDiscountExact(db, id, await getHealingTariff(db, null)); }
  catch (e) { console.error('exact cash discount', id, e && e.message); try { await kvSet(db, DISCOUNT_ASK_KEY + id, '1').run(); } catch (x) { } } }
/* the plans that wait for a page's price (reception, consultant), a few at a time */
const listPlansAskedBeforeDiscount = async db => (await db.prepare('SELECT k FROM kv WHERE k>=? AND k<? ORDER BY k LIMIT 5').bind(DISCOUNT_ASK_KEY, 'discAsk;').all()).results.map(x => String(x.k).slice(DISCOUNT_ASK_KEY.length));
/* req: { id, v: the version the page priced, S, P: the parts before the cash discount, q7t: the amounts of the plans to choose from, exact } */
async function answerPlansBeforeDiscount(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const id = String(req.id || ''); if (!(await kvGet(db, DISCOUNT_ASK_KEY + id))) return { ok: true, same: 1 };
  const o = await getRow(db, id); if (o && String((parseJsonOr(o.data, {}) || {}).updatedAt || '') !== String(req.v || '')) return { ok: false, stale: 1, error: STALE_PLAN_ERROR };
  return { ok: true, did: await makeCashDiscountExact(db, id, await getHealingTariff(db, null), { S: req.S, P: req.P, q7t: req.q7t }) };
}
