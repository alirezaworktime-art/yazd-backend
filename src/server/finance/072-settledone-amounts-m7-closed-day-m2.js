/* ---- settleDone: amounts (M7), closed day (M2), card terminal (B5), card-to-card (M3), netting of an earlier open refund (R2) ---- */
{ const _sd = settleDone; settleDone = async (db, req) => {
  await fx7Init(db);
  const role = req._role || req._r5 || '';
  const e = fx7AmtList(req.pays, 'دریافت') || fx7AmtErr(req.refund && req.refund.amount, 'استرداد') || fx7AmtErr(req.waive && req.waive.amount, 'رایگان'); if (e) return { ok: false, error: e };
  const P = Array.isArray(req.pays) ? req.pays.slice(0, 24) : [];
  if (P.length && role !== 'accountant' && await fx7Closed(db, tehranDay())) return { ok: false, error: FX7_CLOSED(tehranDay()) + ' «بعداً» را بزنید تا حسابدار دریافت را ثبت کند.' };
  for (const p of P) if (p && p.kind === 'card') { if (p.pos ? !(await fx7PosOk(db, p.pos)) : !FIN1_ACC.includes(p.acct)) return { ok: false, error: p.pos ? 'کارتخوان انتخاب‌شده پیدا نشد.' : 'کارتخوان (یا حساب کارت‌به‌کارت) را انتخاب کنید.' }; }
  for (const p of P) { const c = cleanPay(p); if (!c.kind || !c.amount) return { ok: false, error: 'نوع و مبلغ پرداخت را درست وارد کنید.' }; if (c.kind === 'chq' && !c.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; }
  const pays = []; for (const p of P) pays.push(await fx7MapPay(db, fx7NoXfer(p)));
  const o = await getRow(db, String(req.id || ''));
  if (o && o.settle === 'pending' && req.actual === undefined) { /* R2 for a difference that became pending before this version */
    const dry = await fx7NetPlan(db, o.id, req.by, role, true);
    if (dry.used) { const sum = pays.reduce((s, p) => s + (cleanPay(p).amount || 0), 0), wv = req.waive && typeof req.waive === 'object' ? (parseInt(toEnD(req.waive.amount).replace(/[^\d]/g, ''), 10) || 0) : 0;
      if (sum + wv > dry.open - dry.used) return { ok: false, error: 'استرداد باز ' + dry.used + ' تومانی بیمار با این مبلغ تهاتر می‌شود؛ فقط ' + (dry.open - dry.used) + ' تومان دریافت کنید.' };
      const n = await fx7NetPlan(db, o.id, req.by, role);
      if (n.settle === 'done') return { ok: true, fx7net: n.used, msg: 'با استرداد باز تهاتر شد؛ دریافتی لازم نیست.' }; } }
  const out = await _sd(db, Object.assign({}, req, { pays }));
  if (out && out.ok && o) { try { await fx7FixXfer(db, o.id); } catch (x) { } }
  return out;
}; }
