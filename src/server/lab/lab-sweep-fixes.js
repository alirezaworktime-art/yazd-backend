/* ---------- lab7 (owner, 2026-11-03): fixes from the lab sweep (docs: implant/audits/2026-11-03-lab6.md) ---------- */
/* M1 / O2 / A1 / M3 (l6Make), M6 (l6FacSum) and the lab6 checks below are now in lab/036 */

/* taskDone: one definition with its fix7b / fix7e / m18 layers in appointments/130 */
async function setPhoto(db, req) {
  const v = String(req.photo || '');
  if (v && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v) || v.length > 600000)) return { ok: false, error: 'عکس نامعتبر یا خیلی بزرگ است.' };
  const r = await db.prepare('UPDATE plans SET photo=? WHERE id=?').bind(v, String(req.id || '')).run();
  if (!r.meta.changes) return { ok: false, error: 'این بیمار پیدا نشد؛ اول طرح را ذخیره کنید.' };
  return { ok: true };
}
async function settleDone__0(db, req) {
  req._wv = 0;
  const o = await getRow(db, req.id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.settle !== 'pending') return { ok: false, error: 'تسویه‌ی این بیمار قبلاً ثبت شده است.' };
  const sg = parse(o.surg, null) || {};
  /* audit2 #1 + review: reception's recount is taken only for an amount the server estimated for the surgery login (est), and only within what that
     login could not see (sgGap: uncover fee, general discount, guide, rounding); otherwise the stored amount stays, as before */
  const stOk = ac => sg.est === 1 && Math.abs(ac - (Number(sg.actual) || 0)) <= sgGap(parse(o.data, {}) || {});
  if (req.actual !== undefined && (req._role === 'consultant' || req._role === 'manager' || req._role === 'staff') && !sg.arc) { const ac = Math.round(Number(req.actual)); if (Number.isFinite(ac) && ac >= 0 && ac < 1e13 && ac !== Number(sg.actual) && (req._role !== 'staff' || stOk(ac))) { await db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, nowIso(), tcut(req.by, 60), req._role, 'fx5ac', 'fin', 'هزینه‌ی جراحی هنگام تسویه دوباره حساب شد', 'از ' + (Number(sg.actual) || 0) + ' به ' + ac).run(); sg.fx4ac = { from: Number(sg.actual) || 0, to: ac, at: nowIso() }; sg.actual = ac; delete sg.est; sg.diff = ac - (Number(sg.planned) || 0); } } /* fx4: counted again by the person who settles */
  const P = (Array.isArray(req.pays) ? req.pays : []).slice(0, 24).map(cleanPay), open = await healingOffDiff(db, o.id, sg);
  for (const p of P) {
    if (!p.kind || !p.amount) return { ok: false, error: 'نوع و مبلغ پرداخت را درست وارد کنید.' };
    if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; { const e1 = id1Chq(p); if (e1) return { ok: false, error: e1 }; }
  }
  if (P.length && !(open > 0)) return { ok: false, error: 'برای این بیمار مبلغی برای دریافت نمانده است.' };
  const rfq = req.refund && typeof req.refund === 'object' ? req.refund : null, rfa = rfq ? Math.max(0, Math.min(1e13, parseInt(String(rfq.amount || '').replace(/[^\d]/g, ''), 10) || 0)) : 0;
  if (rfq && !(open < 0)) return { ok: false, error: 'این بیمار بستانکار نیست.' };
  if (rfq && (!rfa || rfa > -open)) return { ok: false, error: 'مبلغ استرداد درست نیست.' };
  if (P.length && P.reduce((a, p) => a + p.amount, 0) > open) return { ok: false, error: 'جمع مبلغ‌ها از اختلاف بیشتر است؛ فقط ' + open + ' تومان مانده است.' };
  { const wq = req.waive && typeof req.waive === 'object' ? req.waive : null, wv = wq ? Math.max(0, Math.min(1e13, parseInt(String(wq.amount || '').replace(/[^\d]/g, ''), 10) || 0)) : 0; /* fx4: free (waived) part of a higher surgery cost */
    if (wq) { if (!(open > 0)) return { ok: false, error: 'برای این بیمار مبلغی برای بخشودن نمانده است.' }; if (!wv) return { ok: false, error: 'مبلغ رایگان را وارد کنید.' }; if (tcut(wq.note, 300).length < 3) return { ok: false, error: 'دلیل رایگان بودن را بنویسید.' }; if (wv + P.reduce((a, p) => a + p.amount, 0) > open) return { ok: false, error: 'مبلغ رایگان و دریافتی از اختلاف بیشتر است.' };
      sg.waived = (Number(sg.waived) || 0) + wv; sg.waiveNote = tcut(wq.note, 300); req._wv = wv; } }
  /* an open refund is his money: with it given back, no more is taken or waived than his payments do not cover (the page sends «actual», so the netting check of settleDone does not see it) */
  { const got = P.reduce((a, p) => a + p.amount, 0) + (req._wv || 0), b = got ? await fx4Bal(db, Object.assign({}, o, { surg: JSON.stringify(sg) })) : null, owe = b && b.rfOpen > 0 ? Math.max(0, b.rfOpen + b.rest + (req._wv || 0)) : got;
    if (got > owe) return { ok: false, error: owe > 0 ? 'بیمار بخشی از این هزینه را قبلاً پرداخت کرده است؛ فقط ' + owe + ' تومان دریافت کنید.' : 'این هزینه قبلاً پرداخت شده است؛ دریافتی لازم نیست.' }; }
  if (rfa) { const pb = await fx4Bal(db, Object.assign({}, o, { surg: JSON.stringify(sg) })); if (rfa > pb.credit) return { ok: false, error: pb.credit > 0 ? 'حداکثر استرداد ' + pb.credit + ' تومان است (پرداختی بیمار منهای هزینه‌ی تازه‌ی درمان). باقی را «از مانده کم شود» ثبت کنید.' : (pb.rest > 0 ? 'بیمار با هزینه‌ی تازه‌ی درمان هنوز ' + pb.rest + ' تومان بدهکار است (یا چک در راه دارد)' : 'پرداختی بیمار از هزینه‌ی تازه‌ی درمان بیشتر نیست' + (pb.rfOpen ? ' (استرداد باز ' + pb.rfOpen + ' تومان قبلاً ثبت شده)' : '')) + '؛ «از مانده کم شود» را انتخاب کنید.' }; } /* fx4 */
  if (rfa) { const pr0 = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'").bind(o.id).first(), rf0 = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st<>'cancel'").bind(o.id).first(), cr = (Number(pr0.s) || 0) - (Number(rf0.s) || 0); /* fx3 */
    if (rfa > cr) return { ok: false, error: 'مبلغ استرداد از پولی که بیمار واقعاً پرداخته بیشتر است' + (cr > 0 ? ' (حداکثر ' + cr + ' تومان)' : '؛ بیمار پرداختی ندارد') + '. باقی را «کم از بدهی» ثبت کنید.' }; }
  const now = nowIso(), by = tcut(req.by, 60), sn = (Number(sg.settleN) || 0) + 1;
  sg.settledAt = now; sg.settleNote = tcut(req.note, 500); sg.settleBy = by; sg.settledDiff = Number(sg.diff) || 0; sg.settleN = sn;
  if (rfa) sg.refund = { amount: rfa, at: now, by };
  const ops = [db.prepare(`UPDATE plans SET settle='done', surg=? WHERE id=? AND settle='pending'`).bind(JSON.stringify(sg), o.id), bump(db)];
  P.forEach((p, i) => ops.push(db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,payee,ctype) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind('st-' + o.id + '-' + sn + '-' + i, o.id, o.name || '', p.kind, 's', p.amount, p.due, p.no, p.bank, p.kind === 'chq' ? 'wait' : 'ok', now, by, p.note || 'تسویه‌ی اختلاف جراحی', now, p.pos,
      p.kind === 'chq' && FIN1_PAYEE.includes(req.pays[i].payee) ? req.pays[i].payee : '', p.kind === 'chq' && FIN1_CT[req.pays[i].ctype] ? req.pays[i].ctype : ''))); /* a collected cheque is booked on its payee's bank account */
  { const got = P.reduce((a, p) => a + p.amount, 0) + (req._wv || 0); let left = open > 0 ? open - got : 0; if (left > 0) { const b = await fx4Bal(db, Object.assign({}, o, { surg: JSON.stringify(sg) })); if (b.rfOpen > 0) left = Math.min(left, b.rest - P.reduce((a, p) => a + p.amount, 0)); } /* money is still to be given back to him: only what his payments do not cover */
    if (left > 0) ops.push(taskIns(db, o, 'collect', tehranDay(), tcut('تسویه‌ی اختلاف جراحی: ' + left + ' تومان مانده' + (req.note ? ' — ' + req.note : ''), 300))); } /* fx3 */
  if (rfa) ops.push(db.prepare('INSERT OR IGNORE INTO refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind('rf-' + o.id + '-' + sn, o.id, o.name || '', rfa, tcut(rfq.note, 300), 'open', by, now, '', '', '', now));
  await db.batch(ops);
  return { ok: true };
}
/* settleDone layer 1 (was finance/072-settledone-amounts-m7-closed-day-m2.js) */
/* ---- settleDone: amounts (M7), closed day (M2), card terminal (B5), card-to-card (M3), netting of an earlier open refund (R2) ---- */
async function settleDone(db, req) {
  await fx7Init(db);
  const role = req._role || req._r5 || '';
  const e = fx7AmtList(req.pays, 'دریافت') || fx7AmtErr(req.refund && req.refund.amount, 'استرداد') || fx7AmtErr(req.waive && req.waive.amount, 'رایگان'); if (e) return { ok: false, error: e };
  const P = Array.isArray(req.pays) ? req.pays.slice(0, 24) : [];
  if (P.length && role !== 'accountant' && await fx7Closed(db, tehranDay())) return { ok: false, error: FX7_CLOSED(tehranDay()) + ' «بعداً» را بزنید تا حسابدار دریافت را ثبت کند.' };
  for (const p of P) if (p && p.kind === 'card') { if (p.pos ? !(await fx7PosOk(db, p.pos)) : !FIN1_ACC.includes(p.acct)) return { ok: false, error: p.pos ? 'کارتخوان انتخاب‌شده پیدا نشد.' : 'کارتخوان (یا حساب کارت‌به‌کارت) را انتخاب کنید.' }; }
  for (const p of P) { { const e1 = q10Payee({ pay: p }); if (e1) return { ok: false, error: e1 }; } const c = cleanPay(p); if (!c.kind || !c.amount) return { ok: false, error: 'نوع و مبلغ پرداخت را درست وارد کنید.' }; if (c.kind === 'chq' && !c.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; }
  const pays = []; for (const p of P) pays.push(await fx7MapPay(db, fx7NoXfer(p)));
  const o = await getRow(db, String(req.id || ''));
  if (o && o.settle === 'pending' && req.actual === undefined) { /* R2 for a difference that became pending before this version */
    const dry = await fx7NetPlan(db, o.id, req.by, role, true);
    if (dry.owe !== undefined) { const sum = pays.reduce((s, p) => s + (cleanPay(p).amount || 0), 0), wv = req.waive && typeof req.waive === 'object' ? (parseInt(toEnD(req.waive.amount).replace(/[^\d]/g, ''), 10) || 0) : 0;
      const lim = Math.min(dry.open, dry.owe) - dry.used, net = dry.used ? 'استرداد باز ' + dry.used + ' تومانی بیمار با این مبلغ تهاتر می‌شود؛ ' : '';
      if (sum + wv > lim) return { ok: false, error: lim > 0 ? net + 'فقط ' + lim + ' تومان دریافت کنید.' : net + (net ? '' : 'این هزینه قبلاً پرداخت شده است؛ ') + 'دریافتی لازم نیست.' };
      const n = await fx7NetPlan(db, o.id, req.by, role);
      if (n.settle === 'done') return { ok: true, fx7net: n.used, msg: 'با استرداد باز تهاتر شد؛ دریافتی لازم نیست.' }; } }
  const out = await settleDone__0(db, Object.assign({}, req, { pays }));
  if (out && out.ok && o) { try { await fx7FixXfer(db, o.id); } catch (x) { } }
  return out;
}
