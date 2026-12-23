/* ---- pos: card readers (fin_bank kind='pos') ---- */
let POS_INIT = false;
async function posInit(db) {
  if (POS_INIT) return; await finInit(db);
  if (!(await kvGet(db, 'posSeed1'))) {
    for (const n of ['مریم بیرجندی', 'سادات الحسینی']) { const ex = await db.prepare(`SELECT id FROM fin_bank WHERE kind='pos' AND name=?`).bind(n).first(); if (!ex) await finCatSave(db, { t: 'bank', x: { name: n, kind: 'pos' } }); }
    await kvSet(db, 'posSeed1', nowIso()).run();
  }
  POS_INIT = true;
}
async function posList(db) { await posInit(db); await fin1Seed(db); const r = await db.prepare(`SELECT id, name, acc, active FROM fin_bank WHERE kind='pos' AND id<>'pos-main' ORDER BY rowid`).all(); return { ok: true, items: r.results }; }
async function posSave(db, req) {
  await posInit(db); const x = req.x || {}, name = tcut(x.name, 80);
  if (x.id) { const o = await db.prepare(`SELECT * FROM fin_bank WHERE id=? AND kind='pos'`).bind(String(x.id)).first(); if (!o) return { ok: false, error: 'این کارتخوان پیدا نشد.' };
    return finCatSave(db, { t: 'bank', x: { id: o.id, name: name || o.name, kind: 'pos', accno: o.accno || '', active: x.active === undefined ? !!o.active : !!x.active } }); }
  if (!name) return { ok: false, error: 'نام کارتخوان را بنویسید.' };
  if (await db.prepare(`SELECT id FROM fin_bank WHERE kind='pos' AND name=? AND id<>'pos-main'`).bind(name).first()) return { ok: false, error: 'کارتخوانی با این نام هست.' };
  return finCatSave(db, { t: 'bank', x: { name, kind: 'pos' } });
}

/* the clinic's card readers / accounts, card-to-card destination, cheque kind and payee */
const FIN1_ACC = ['K10', 'K700', 'K797', 'نگارین', 'ربی طب', 'مائده سادات', 'حسین علویکیا'];
const FIN1_OLD = ['مریم بیرجندی', 'سادات الحسینی'];
const FIN1_PAYEE = ['مجتبی سادات‌الحسینی', 'مریم بیرجندی', 'ربابه کاظمی', 'سید مجتبی علویکیا', 'مائده سادات', 'مبینا سادات', 'نگارین'];
const FIN1_CT = { sayad: 'چک صیادی', digi: 'چک دیجیتال' };
/* layers: fin1 (seed once) + q10 (account rename migration q10Mig — runs also when the seed was already done; its error is only logged) */
async function fin1Seed(db) {
  if (!(await kvGet(db, 'fin1Seed'))) {
    for (const n of FIN1_ACC) { const ex = await db.prepare(`SELECT id FROM fin_bank WHERE kind='pos' AND name=?`).bind(n).first(); if (!ex) await finCatSave(db, { t: 'bank', x: { name: n, kind: 'pos' } }); }
    for (const n of FIN1_OLD) await db.prepare(`UPDATE fin_bank SET active=0 WHERE kind='pos' AND name=?`).bind(n).run();
    await kvSet(db, 'fin1Seed', nowIso()).run();
  }
  try { await q10Mig(db); } catch (e) { console.error('q10 mig', e && e.message); }
}
function fin1Pay(p, r) {
  p = p || {}; const parts = [];
  if (r.kind === 'card' && !r.pos) { const a = FIN1_ACC.includes(p.acct) ? p.acct : ''; if (a) { r.bank = a; parts.push('کارت‌به‌کارت به حساب ' + a); } }
  if (r.kind === 'chq') { if (FIN1_CT[p.ctype]) parts.push(FIN1_CT[p.ctype]); if (FIN1_PAYEE.includes(p.payee)) parts.push('در وجه ' + p.payee); }
  if (parts.length) r.note = tcut(parts.concat(r.note ? [r.note] : []).join(' · '), 300);
  return r;
}

/* the clinic's accounts are named K10 and K700 (earlier: پاد, K70): old records are renamed once; a typed («سایر») cheque payee is accepted */
const Q10_REN = [['پاد', 'K10'], ['K70', 'K700']];
async function q10Mig(db) {
  if (await kvGet(db, 'q10Mig')) return;
  for (const [a, b] of Q10_REN) {
    const ex = await db.prepare(`SELECT id FROM fin_bank WHERE kind='pos' AND name=?`).bind(b).first();
    if (ex) await db.prepare(`UPDATE fin_bank SET active=0 WHERE kind='pos' AND name=?`).bind(a).run(); else await db.prepare(`UPDATE fin_bank SET name=? WHERE kind='pos' AND name=?`).bind(b, a).run();
    await db.prepare(`UPDATE pays SET acct=? WHERE acct=?`).bind(b, a).run();
    await db.prepare(`UPDATE pays SET bank=? WHERE kind='card' AND bank=?`).bind(b, a).run();
    await db.prepare(`UPDATE pays SET note=replace(note, ?, ?) WHERE note LIKE ?`).bind('کارت‌به‌کارت به حساب ' + a + ' ·', 'کارت‌به‌کارت به حساب ' + b + ' ·', '%کارت‌به‌کارت به حساب ' + a + ' ·%').run();
    await db.prepare(`UPDATE pays SET note=substr(note, 1, length(note)-length(?)) || ? WHERE note LIKE ? AND substr(note, -length(?))=?`).bind(a, b, '%کارت‌به‌کارت به حساب ' + a, a, a).run();
  }
  await kvSet(db, 'q10Mig', nowIso()).run();
}
/* a typed payee is accepted (and remembered for the note / payee field); «*» alone is refused */
const q10Payee = req => { const p = req && req.pay; if (!p || p.kind !== 'chq') return ''; const pe = tcut(p.payee, 60); if (!pe) return ''; if (pe === '*') return 'نام گیرنده‌ی چک را بنویسید.'; if (pe.length < 2) return 'نام گیرنده‌ی چک کوتاه است.'; if (!FIN1_PAYEE.includes(pe)) FIN1_PAYEE.push(pe); return ''; };
