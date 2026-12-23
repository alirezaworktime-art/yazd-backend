/* accounting vouchers: building one, voiding one, the account map and the accounting settings */
const parseSignedAmount = v => Math.max(-1e14, Math.min(1e14, Math.round(Number(String(v ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d.-]/g, '')) || 0)));
const parseNonNegativeAmount = v => Math.max(0, parseSignedAmount(v));
const normalizeName = s => String(s || '').replace(/دکتر|^د\.|د\./g, '').replace(/[\s‌.]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
let FIN_INIT = false;
async function readAccountingSettings(db) { return Object.assign({}, DEFAULT_ACCOUNTING_SETTINGS, parseJsonOr(await kvGet(db, 'finSet'), {}) || {}); }
async function loadAccountMap(db) { const { results } = await db.prepare('SELECT * FROM fin_acc').all(); const m = {}; results.forEach(a => m[a.code] = a); return m; }
/* a voucher: returns statements (to batch) and the id; refuses unbalanced/empty or locked-period vouchers */
function buildVoucherStatements(db, d, set, accs) {
  const lines = (d.lines || []).map(l => ({ acc: String(l.acc || ''), party: trimToLength(l.party, 80), pname: trimToLength(l.pname, 120), dr: parseNonNegativeAmount(l.dr), cr: parseNonNegativeAmount(l.cr), note: trimToLength(l.note, 200) })).filter(l => l.dr || l.cr);
  const dr = lines.reduce((s, l) => s + l.dr, 0), cr = lines.reduce((s, l) => s + l.cr, 0);
  if (!lines.length || dr !== cr) return { error: 'سند تراز نیست (جمع بدهکار و بستانکار برابر نیست).' };
  if (!isDay(d.day)) return { error: 'تاریخ سند نامعتبر است.' };
  if (!d.sync && set.lockDay && d.day <= set.lockDay) return { error: 'این دوره بسته شده است؛ تاریخ سند باید بعد از ' + set.lockDay + ' باشد.' };
  if (accs) { const bad = lines.find(l => !accs[l.acc] || accs[l.acc].code.length < 4 || !accs[l.acc].active); if (bad) return { error: 'حساب «' + bad.acc + '» معین یا فعال نیست.' }; }
  const id = d.id || uuid(), now = nowIso();
  const ops = [db.prepare(`INSERT INTO fin_doc (id,no,day,desc,src,ref,sig,by,at,st) VALUES (?,${getNextNumberSql('fin_doc')},?,?,?,?,?,?,?,'ok')`).bind(id, d.day, trimToLength(d.desc, 300), d.src || 'man', trimToLength(d.ref, 80), trimToLength(d.sig, 200), trimToLength(d.by, 60), now)];
  lines.forEach(l => ops.push(db.prepare('INSERT INTO fin_line (id,doc,day,acc,party,pname,dr,cr,note,live,rec) VALUES (?,?,?,?,?,?,?,?,?,1,0)').bind(uuid(), id, d.day, l.acc, l.party, l.pname, l.dr, l.cr, l.note)));
  return { id, ops, sum: dr };
}
const buildVoucherVoidStatements = (db, id, by, note) => [db.prepare(`UPDATE fin_doc SET st='void', vby=?, vat=?, vnote=? WHERE id=? AND st='ok'`).bind(trimToLength(by, 60), nowIso(), trimToLength(note, 200), id), db.prepare('UPDATE fin_line SET live=0 WHERE doc=?').bind(id)];
const partyOfPlan = plan => String(plan || '').startsWith('x:') ? String(plan) : 'p:' + plan;
