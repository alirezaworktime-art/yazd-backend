/* ---- payments (consultant) ---- */
function cleanPay(p) { return fin1Pay(p, cleanPay0(p)); }
function cleanPay0(p) {
  p = p || {}; const kind = ['cash', 'card', 'chq'].includes(p.kind) ? p.kind : '';
  const amount = Math.max(0, Math.min(1e13, parseInt(toEnD(p.amount).replace(/[^\d]/g, ''), 10) || 0));
  return { kind, part: ['s', 'p'].includes(p.part) ? p.part : '', amount, due: kind === 'chq' && isDay(p.due) ? p.due : '', no: tcut(toEnD(p.no), 40), bank: tcut(p.bank, 60), note: tcut(p.note, 300), by: tcut(p.by, 60), pos: kind === 'card' ? tcut(p.pos, 40) : '' };
}
async function payAdd(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const p = cleanPay(req.pay);
  if (!p.kind) return { ok: false, error: 'نوع پرداخت را انتخاب کنید.' };
  if (!p.amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
  if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; { const e1 = id1Chq(p); if (e1) return { ok: false, error: e1 }; }
  if (p.pos) { await posInit(db); if (!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(p.pos).first())) return { ok: false, error: 'کارتخوان انتخاب‌شده پیدا نشد.' }; }
  const now = nowIso(); let id = tcut(req.pid, 60) || uuid();
  { const ex0 = await db.prepare('SELECT plan, kind, amount, due, st FROM pays WHERE id=?').bind(id).first(); /* fx3: a payment entered again after it was deleted gets a new id; a different payment under the same id is refused */
    if (ex0 && ex0.st === 'del') { const base = id.slice(0, 48); id = ''; for (let k = 1; k < 40 && !id; k++) { const c = base + '-r' + k, e = await db.prepare('SELECT plan, kind, amount, due, st FROM pays WHERE id=?').bind(c).first(); if (!e) id = c; else if (e.st !== 'del') { if (e.plan === o.id && e.kind === p.kind && Number(e.amount) === p.amount && String(e.due || '') === String(p.due || '')) return { ok: true, id: c, dup: true }; return { ok: false, error: 'این پرداخت قبلاً دوباره ثبت شده است؛ صفحه را تازه کنید.' }; } } if (!id) return { ok: false, error: 'شناسه‌ی پرداخت تکراری است.' }; } /* fx4: the same id on every resend */
    else if (ex0 && (ex0.plan !== o.id || ex0.kind !== p.kind || Number(ex0.amount) !== p.amount || String(ex0.due || '') !== String(p.due || ''))) return { ok: false, error: 'این پرداخت قبلاً با مبلغ یا نوع دیگری ثبت شده است؛ صفحه را تازه کنید و دوباره ثبت کنید.' }; }
  const [ins] = await db.batch([db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, o.id, o.name || '', p.kind, p.part, p.amount, p.due, p.no, p.bank, p.kind === 'chq' ? 'wait' : 'ok', now, p.by, p.note, now, p.pos), bump(db)]);
  if (!ins.meta.changes) { const ex = await db.prepare('SELECT plan, kind FROM pays WHERE id=?').bind(id).first(); if (!ex || ex.plan !== o.id || ex.kind !== p.kind) return { ok: false, error: 'شناسه‌ی پرداخت تکراری است؛ دوباره ثبت کنید.' }; return { ok: true, id, dup: true }; }
  return { ok: true, id };
}
/* paySet (base + q10 payee check) is defined in finance/121-q10 */

