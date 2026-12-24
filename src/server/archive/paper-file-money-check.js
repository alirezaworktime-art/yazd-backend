/* paper-file money edits: never inside a closed period, and the change is written into the history */
function listPaperVisitMoneyKeys(vs) { return (vs || []).map(v => [v.day, Number(v.cost) || 0, Number(v.paid) || 0, v.method || 'cash'].join('|')); }
async function checkPaperFileMoneyEdit(db, req, role) {
  if (!req.id) return null;
  const o = await getRow(db, String(req.id)); if (!o) return null; const d = parseJsonOr(o.data, {}) || {}; if (!(d.h && d.h.arc)) return null;
  const a = req.arc && typeof req.arc === 'object' ? req.arc : {}, td = tehranDay();
  const fx2amt = v => Math.max(0, Math.min(1e12, parseInt(toTrimmedEnglishDigits(v).replace(/[^\d]/g, ''), 10) || 0));
  const nv = (Array.isArray(a.visits) ? a.visits : []).slice(0, 100).filter(x => x && typeof x === 'object' && isDay(x.day) && x.day <= td).map(x => ({ day: x.day, cost: fx2amt(x.cost), paid: fx2amt(x.paid), method: PAPER_VISIT_PAYMENT_METHODS[x.method] ? x.method : 'cash' }));
  const ov = ((d.arc || {}).visits) || [];
  const A = listPaperVisitMoneyKeys(ov), B = listPaperVisitMoneyKeys(nv), cnt = {}; A.forEach(k => cnt[k] = (cnt[k] || 0) + 1); const ch = [];
  B.forEach(k => { if (cnt[k]) cnt[k]--; else ch.push(k); }); Object.keys(cnt).forEach(k => { for (let i = 0; i < cnt[k]; i++) ch.push(k); });
  if (!ch.length) return { o, changed: 0 };
  const set = await readAccountingSettings(db); if (set.lockDay && (ch.some(k => k.split('|')[0] <= set.lockDay) || ov.concat(nv).some(v => v.day <= set.lockDay))) return { error: 'مبلغ مراجعه‌های قبل از ' + set.lockDay + ' (دوره‌ی بسته‌شده‌ی حسابداری) تغییر نمی‌کند؛ با حسابدار هماهنگ کنید.' };
  const s = (L, i) => L.reduce((t, v) => t + (Number(v[i]) || 0), 0);
  return { o, changed: 1, txt: 'مبالغ پرونده‌ی کاغذی: جمع هزینه ' + s(ov, 'cost') + ' ← ' + s(nv, 'cost') + ' · جمع پرداخت ' + s(ov, 'paid') + ' ← ' + s(nv, 'paid') };
}
