/* ===== p6: full accounting (double entry) — accountant role ===== */
const FIN_ACC = [
  ['1', 'دارایی‌ها', 'A', ''], ['11', 'دارایی‌های جاری', 'A', '1'],
  ['1101', 'صندوق', 'A', '11'], ['1102', 'تنخواه‌گردان', 'A', '11'], ['1103', 'بانک‌ها', 'A', '11'], ['1104', 'کارتخوان‌ها (در راه بانک)', 'A', '11'],
  ['1105', 'اسناد دریافتنی (چک‌های بیماران)', 'A', '11'], ['1106', 'حساب‌های دریافتنی بیماران', 'A', '11'], ['1107', 'مساعده و پیش‌پرداخت پرسنل', 'A', '11'],
  ['1108', 'موجودی ایمپلنت و قطعات', 'A', '11'], ['1109', 'سایر دریافتنی‌ها', 'A', '11'],
  ['12', 'دارایی‌های ثابت', 'A', '1'], ['1201', 'تجهیزات پزشکی', 'A', '12'], ['1202', 'اثاثه و منصوبات', 'A', '12'], ['1203', 'استهلاک انباشته', 'A', '12'],
  ['2', 'بدهی‌ها', 'L', ''], ['21', 'بدهی‌های جاری', 'L', '2'],
  ['2101', 'حساب‌های پرداختنی (تأمین‌کنندگان)', 'L', '21'], ['2102', 'اسناد پرداختنی (چک‌های کلینیک)', 'L', '21'], ['2103', 'سهم پزشکان و همکاران پرداختنی', 'L', '21'],
  ['2104', 'حقوق پرداختنی', 'L', '21'], ['2105', 'حق بیمه‌ی پرداختنی', 'L', '21'], ['2106', 'مالیات حقوق پرداختنی', 'L', '21'], ['2107', 'مالیات بر ارزش افزوده‌ی پرداختنی', 'L', '21'],
  ['2108', 'پیش‌دریافت از بیماران', 'L', '21'], ['2109', 'سایر پرداختنی‌ها', 'L', '21'],
  ['3', 'حقوق صاحبان سرمایه', 'E', ''], ['3101', 'سرمایه', 'E', '3'], ['3102', 'برداشت شرکا', 'E', '3'], ['3103', 'سود (زیان) انباشته', 'E', '3'],
  ['4', 'درآمدها', 'I', ''], ['4101', 'درآمد خدمات جراحی', 'I', '4'], ['4102', 'درآمد خدمات پروتز', 'I', '4'], ['4103', 'فروش قطعات', 'I', '4'],
  ['4104', 'سایر درآمدها', 'I', '4'], ['4105', 'درآمد سایر خدمات', 'I', '4'], ['4201', 'تخفیفات اعطایی', 'I', '4'],
  ['5', 'بهای تمام‌شده‌ی خدمات', 'X', ''], ['5101', 'سهم پزشکان و همکاران', 'X', '5'], ['5102', 'ایمپلنت و قطعات مصرفی', 'X', '5'], ['5103', 'هزینه‌ی لابراتوار', 'X', '5'], ['5104', 'مواد مصرفی پزشکی', 'X', '5'],
  ['6', 'هزینه‌های عملیاتی', 'X', ''], ['6101', 'حقوق و دستمزد', 'X', '6'], ['6102', 'بیمه‌ی سهم کارفرما', 'X', '6'], ['6103', 'اجاره', 'X', '6'], ['6104', 'قبوض و شارژ', 'X', '6'],
  ['6105', 'تبلیغات', 'X', '6'], ['6106', 'تعمیرات و نگهداری', 'X', '6'], ['6107', 'کارمزد بانکی', 'X', '6'], ['6108', 'استهلاک', 'X', '6'], ['6109', 'سایر هزینه‌ها', 'X', '6'], ['6110', 'کسری و اضافه‌ی صندوق', 'X', '6']];
const EXP2ACC = { salary: '6101', rent: '6103', supply: '5104', lab: '5103', implant: '5102', ads: '6105', bills: '6104', equip: '6106', other: '6109' };
const FIN_SVC = [['GBR 1', 's', 1050000], ['GBR 2', 's', 1050000], ['GBR مجدد', 's', 1050000], ['هزینه جراحی ایتالیایی', 's', 1050000], ['پوینتیک', 's', 1050000], ['نسج سخت 1', 's', 800000], ['نسج نرم 1', 's', 400000],
  ['سینوس باز 1', 's', 1250000], ['سینوس بسته', 's', 625000], ['ریج اسپلیت', 's', 625000], ['آلوئولوپلاستی', 's', 2000000], ['آنکاوری', 's', 160000], ['FGG', 's', 7500000], ['APF', 's', 2500000],
  ['قالبگیری پایه', 'p', 459000], ['تحویل پایه', 'p', 1071000], ['قالبگیری پوینتیک', 'p', 1071000], ['تحویل پوینتیک', 'p', 1071000], ['قالبگیری مجدد پایه', 'p', 459000, 'clinic'], ['قالبگیری مجدد پوینتیک', 'p', 459000, 'clinic'],
  ['تحویل مجدد پایه', 'p', 1071000, 'clinic'], ['تحویل مجدد پوینتیک', 'p', 1071000, 'clinic'], ['قالبگیری سایر کلینیک ها', 'p', 500000], ['مابه التفاوت هزینه قالبگیری پایه', 'p', 500000], ['دندان نهفته', 's', 500000], ['دندان عقل', 's', 500000],
  ['قالبگیری پایه ESSIX- PMMA', 'p', 500000], ['امتحان رزین', 'p', 500000], ['EXT IMPLANT', 's', 500000], ['هزینه هلینگ', 's', 500000], ['چسب مجدد', 'p', 500000], ['معاینه', 'o', 500000], ['کاشت مجدد', 's', 500000],
  ['سدیشن 1', 's', 500000], ['سدیشن 2', 's', 500000], ['اصلاحیه', 'p', 500000], ['بیس و وکس', 'p', 500000], ['کشیدن بخیه', 's', 500000], ['خرید ژل', 'o', 500000], ['متفرقه', 'o', 500000], ['نسج سخت 2', 's', 500000],
  ['نسج نرم 2', 's', 500000], ['سینوس باز 2', 's', 500000], ['بستن هیلینگ', 's', 500000], ['هزینه جراحی کره ای', 's', 500000], ['هزینه جراحی زایگوما', 's', 0], ['هزینه جراحی رووت', 's', 0], ['هزینه جراحی سویسی', 's', 0],
  ['هزینه روکش', 'p', 0], ['مابه التفاوت پوینتیک', 'p', 0]];
const FIN_PAYEE = [['د. اکبر پور', 'doctor'], ['د. امیرخانی', 'doctor'], ['د. میرجانی', 'doctor'], ['د.صادقی', 'doctor'], ['د.باصری', 'doctor'], ['د.کتیرایی', 'doctor'], ['د.کربلاییان', 'doctor'], ['د.علوی کیا', 'doctor'],
  ['کلینیک', 'clinic'], ['آسایش', 'staff'], ['کارگر', 'staff'], ['مرتضی پور', 'staff']];
// doctor share per service, from the clinic's Excel (td2: in toman — the Excel's rial ÷10) (service index → amount for the payees in FIN_PAYEE order)
const FIN_FEE_STD = { 0: 1050000, 1: 1050000, 2: 1050000, 5: 800000, 6: 400000, 7: 1250000, 8: 625000, 10: 2000000, 11: 250000, 12: 7500000, 13: 2500000, 26: 400000, 40: 800000, 43: 160000 };
const FIN_FEE_PROS = { 'د. اکبر پور': [459000, 1071000, 0, 0, 459000, 0, 1071000, null, 500000], 'د. امیرخانی': [1200000, 2800000, 1500000, 2450000, 1200000, 1500000, 2800000, 2450000], 'د. میرجانی': [459000, 1071000, 0, 0, 459000, 0, 1071000],
  'د.صادقی': [637500, 1487500, 135000, 315000, 637500, 135000, 1487500, 315000], 'د.باصری': [450000, 1050000, 0, 0, 450000, 0, 1050000, null, null, 750000], 'د.کربلاییان': [459000, 1071000, 0, 0, 459000, 0, 1071000, 0] };
const FIN_SET0 = { vatRate: 10, vatCats: ['parts'], insEmp: 7, insEr: 23, taxFree: 0, taxRate: 10, stdHours: 176, otRate: 1.4, labUnit: 0, lockDay: '', posAcc: '1104', bankAcc: '', cashAcc: '1101' };
const nAmt = v => Math.max(-1e14, Math.min(1e14, Math.round(Number(String(v ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d.-]/g, '')) || 0)));
const pAmt = v => Math.max(0, nAmt(v));
const normN = s => String(s || '').replace(/دکتر|^د\.|د\./g, '').replace(/[\s‌.]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
let FIN_INIT = false;
async function finSet(db) { return Object.assign({}, FIN_SET0, parse(await kvGet(db, 'finSet'), {}) || {}); }
async function finAccMap(db) { const { results } = await db.prepare('SELECT * FROM fin_acc').all(); const m = {}; results.forEach(a => m[a.code] = a); return m; }
/* a voucher: returns statements (to batch) and the id; refuses unbalanced/empty or locked-period vouchers */
function finPostOps(db, d, set, accs) {
  const lines = (d.lines || []).map(l => ({ acc: String(l.acc || ''), party: tcut(l.party, 80), pname: tcut(l.pname, 120), dr: pAmt(l.dr), cr: pAmt(l.cr), note: tcut(l.note, 200) })).filter(l => l.dr || l.cr);
  const dr = lines.reduce((s, l) => s + l.dr, 0), cr = lines.reduce((s, l) => s + l.cr, 0);
  if (!lines.length || dr !== cr) return { error: 'سند تراز نیست (جمع بدهکار و بستانکار برابر نیست).' };
  if (!isDay(d.day)) return { error: 'تاریخ سند نامعتبر است.' };
  if (!d.sync && set.lockDay && d.day <= set.lockDay) return { error: 'این دوره بسته شده است؛ تاریخ سند باید بعد از ' + set.lockDay + ' باشد.' };
  if (accs) { const bad = lines.find(l => !accs[l.acc] || accs[l.acc].code.length < 4 || !accs[l.acc].active); if (bad) return { error: 'حساب «' + bad.acc + '» معین یا فعال نیست.' }; }
  const id = d.id || uuid(), now = nowIso();
  const ops = [db.prepare(`INSERT INTO fin_doc (id,no,day,desc,src,ref,sig,by,at,st) VALUES (?,${m33NoNext('fin_doc')},?,?,?,?,?,?,?,'ok')`).bind(id, d.day, tcut(d.desc, 300), d.src || 'man', tcut(d.ref, 80), tcut(d.sig, 200), tcut(d.by, 60), now)];
  lines.forEach(l => ops.push(db.prepare('INSERT INTO fin_line (id,doc,day,acc,party,pname,dr,cr,note,live,rec) VALUES (?,?,?,?,?,?,?,?,?,1,0)').bind(uuid(), id, d.day, l.acc, l.party, l.pname, l.dr, l.cr, l.note)));
  return { id, ops, sum: dr };
}
const finVoidOps = (db, id, by, note) => [db.prepare(`UPDATE fin_doc SET st='void', vby=?, vat=?, vnote=? WHERE id=? AND st='ok'`).bind(tcut(by, 60), nowIso(), tcut(note, 200), id), db.prepare('UPDATE fin_line SET live=0 WHERE doc=?').bind(id)];
const partyOfPlan = plan => String(plan || '').startsWith('x:') ? String(plan) : 'p:' + plan;
/* operational records → vouchers (payments, cheques received, expenses, cash close), idempotent by signature */
let FIN_SYNC_AT = 0, FIN_FP = '';
/* finSync — one definition with the patch layers M3 (finance/077: before the sync, the bank account of each payee and the closed period are loaded for the cheque vouchers) and pros2
   (the base, after it). */
let CASH_FP = ''; /* fa1 K */
async function finSync(db, force) {
  if (!force && Date.now() - FIN_SYNC_AT < 5000) return;
  /* M3 */
  await fx7Init(db); await payFixInit(db); /* pays.grp / pays.ed (credit transfers, corrected payments) */
  try { const m = {}, nm = {}, B = (await db.prepare(`SELECT name, acc, active FROM fin_bank WHERE kind='bank'`).all()).results, was = parse(await kvGet(db, 'bankWas'), {}) || {}, on = new Set(B.filter(b => b.active && !FIN1_PAYEE.includes(b.name)).map(b => b.acc)); /* on: an account now in the name of another payee takes no new cheque in its old name */
    B.forEach(b => { if (b.active && !m[b.name]) m[b.name] = b.acc; (nm[b.name] = nm[b.name] || []).push(b.acc); });
    Object.keys(was).forEach(n => { nm[n] = (nm[n] || []).concat(was[n]); const a = was[n].filter(x => on.has(x)).pop(); if (a && !m[n]) m[n] = a; }); FX7_PACC = m; FX7_PNAME = nm; FX7_LOCK = (await finSet(db)).lockDay || ''; } catch (e) { }
  /* the base (the same check again: another request may have synced during the reads above) */
  if (!force && Date.now() - FIN_SYNC_AT < 5000) return; FIN_SYNC_AT = Date.now();
  const [f1, f2, f3, f4] = await db.batch([db.prepare(`SELECT COUNT(*) n, MAX(upd) u, SUM(amount) s, SUM(CASE st WHEN 'ok' THEN 1 WHEN 'bounce' THEN 2 ELSE 0 END) k FROM pays`), db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(del) d, SUM(amount) s FROM exp'), db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(diff) d FROM cash'), db.prepare(`SELECT COUNT(*) n, MAX(upd) u, SUM(amount) s FROM refunds WHERE st='paid'`)]);
  const f5 = await db.prepare(`SELECT COUNT(*) n, MAX(updatedAt) u, SUM(total) t FROM plans WHERE id >= 'arc-' AND id < 'arc.'`).first(); /* perf2: paper files */
  /* fa1 K: the closed days' carry-over follows the records of the days between closes (cashCarryAll), when a cash record, a close or a voucher on the cash account changed */
  try { const cA = (await finSet(db)).cashAcc || '1101', v = await db.prepare(`SELECT COUNT(*) n, SUM(l.dr) d, SUM(l.cr) c, MAX(d.no) m FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc=? AND NOT (COALESCE(d.by,'')='خودکار' AND COALESCE(d.src,'') IN ('pay','exp','rfd','cash'))`).bind(cA).first(),
      k = await db.prepare(`SELECT COUNT(*) n, SUM(counted) c, MAX(at) a FROM cash`).first(), cfp = JSON.stringify([f1.results[0], f2.results[0], f4.results[0], v, k, cA]);
    if (force || cfp !== CASH_FP) { if (await cashCarryAll(db, cA)) f3.results[0] = await db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(diff) d FROM cash').first(); CASH_FP = cfp; } } catch (e) { }
  const fp = JSON.stringify([f1.results[0], f2.results[0], f3.results[0], f4.results[0], f5]);
  if (!force && fp === FIN_FP) return;
  const set = await finSet(db), cashA = set.cashAcc || '1101', posA = set.posAcc || '1104', bankA = set.bankAcc || (await db.prepare(`SELECT acc FROM fin_bank WHERE kind='bank' AND active=1 ORDER BY acc LIMIT 1`).first() || {}).acc || '1103';
  const [py, ex, cs, dc] = await db.batch([db.prepare('SELECT id, plan, name, kind, amount, st, due, at, no, bank, pos, upd, payee, grp, ed, fol, cday, cver FROM pays'), db.prepare('SELECT * FROM exp'), db.prepare('SELECT * FROM cash'),
    db.prepare(`SELECT d.id, d.no, d.day, d.desc, d.src, d.ref, d.sig FROM fin_doc d WHERE d.st='ok' AND d.src IN ('pay','exp','cash','rfd','arcc','pchq') AND d.by='خودکار' AND NOT EXISTS (SELECT 1 FROM fin_doc r WHERE r.id='rv-'||d.id AND r.st='ok')`)]); /* a voucher of a closed period already reversed (rcvChqBack) is finished */
  const rfd = await db.prepare(`SELECT * FROM refunds WHERE st='paid'`).all();
  const posM = {}; (await db.prepare(`SELECT id, acc FROM fin_bank WHERE kind='pos'`).all()).results.forEach(b => posM[b.id] = b.acc);
  const have = {}; dc.results.forEach(d => { (have[d.src + '|' + d.ref] = have[d.src + '|' + d.ref] || []).push(d); });
  const want = []; // [src, ref, sig, voucher|null]
  const TRG = {}; py.results.forEach(p => { if (p.kind === 'tr' && p.grp) (TRG[p.grp] = TRG[p.grp] || []).push(p); }); /* a credit transfer: its two rows */
  for (const p of py.results) {
    const a = Number(p.amount) || 0, party = partyOfPlan(p.plan), day = tehranDay(p.at) || tehranDay(), ed = Number(p.ed) > 0 ? '|e' + day : '' /* a corrected payment: its voucher follows its day */, sig = [p.kind, a, p.st, p.due].join('|') + (p.kind === 'card' && p.pos ? '|' + p.pos : '') + (p.kind === 'arc' ? '|' + day : '') /* arc6 */ + ed;
    let v = null;
    if (a > 0 && p.st !== 'del') {
      /* a credit transfer (kind 'tr') is not money received: one voucher on its + row moves the amount from the giving patient's receivable to the receiving one's */
      if (p.kind === 'tr') { const f = p.st === 'bounce' ? null : (TRG[p.grp] || []).find(x => x.id !== p.id && Number(x.amount) < 0 && x.st !== 'del' && String(x.id).replace(/-a$/, '') === String(p.id).replace(/-b$/, '')); if (f) v = { day, desc: (/^js-/.test(String(p.grp)) ? 'تقسیم دوباره‌ی پرداخت مشترک' : 'انتقال بستانکاری') + ' — از ' + (f.name || '') + ' به ' + (p.name || ''), lines: [{ acc: '1106', dr: a, party: partyOfPlan(f.plan), pname: f.name }, { acc: '1106', cr: a, party, pname: p.name }] }; }
      else if (p.kind === 'chq') v = { day, desc: 'دریافت چک ' + (p.no || '') + ' ' + (p.bank || '') + ' سررسید ' + ux2J(p.due) + ' — ' + (p.name || ''), lines: [{ acc: '1105', dr: a, party, pname: p.name }, { acc: '1106', cr: a, party, pname: p.name }] };
      else if (p.kind === 'chq' && p.st === 'ok') v = { day: isDay(p.due) ? p.due : day, desc: 'وصول چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: bankA, dr: a }, { acc: '1106', cr: a, party, pname: p.name }] };
      else if (p.kind === 'arc' && p.st === 'ok') v = { day, desc: 'پرداخت قبلی (پرونده‌ی کاغذی) — ' + (p.name || ''), lines: [{ acc: '3103', dr: a }, { acc: '1106', cr: a, party, pname: p.name }] }; /* fx2 */
      else if (p.kind !== 'chq' && p.st === 'ok') v = { day, desc: (p.kind === 'card' ? 'دریافت کارتخوان' : 'دریافت نقدی') + ' — ' + (p.name || ''), lines: [{ acc: p.kind === 'card' ? (posM[p.pos] || posA) : cashA, dr: a }, { acc: '1106', cr: a, party, pname: p.name }] };
    }
    if (p.kind === 'chq' && a > 0 && p.st !== 'del') { const sd = chqStDay(p) || day, pty = partyOfPlan(p.plan), h = have['pchq|' + p.id] || [], d0 = h.length === 1 ? h[0] : null, sg = d0 && pchqKeep(d0, p, sd) ? d0.sig : p.st + '|' + sd + (p.st === 'ok' ? fx7PchqSig(p, sd, d0) : '') /* fix7d M3 */ + chqVerSig(p), pa = p.st === 'ok' ? fx7PchqAcc(p, sd, d0) || (d0 && d0.sig !== sg && /^ok\|[^|]*(\|v\d+)?$/.test(String(d0.sig)) && (await db.prepare('SELECT acc FROM fin_line WHERE doc=? AND dr>0').bind(d0.id).first() || {}).acc) || bankA : '' /* a cheque on the default bank stays on it when only its amount is corrected, whichever bank is the default now */; want.push(['pchq', p.id, sg, p.st === 'ok' ? { day: sd, desc: 'وصول چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: pa, dr: a }, { acc: '1105', cr: a }] } : p.st === 'bounce' ? { day: sd, desc: 'برگشت چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: '1106', dr: a, party: pty, pname: p.name }, { acc: '1105', cr: a }] } : null]); } /* fx4: cashing or bouncing a cheque is a new voucher; the receipt stays */
    const rc = p.kind === 'chq' && p.st !== 'del' && (have['pay|' + p.id] || []).length === 1 ? have['pay|' + p.id][0] : null;
    /* the moved part of a joint cheque: the same voucher whether the cheque is waiting or cashed */
    const tv = p.kind === 'tr' && p.fol && ['wait', 'ok'].includes(p.st) && (have['pay|' + p.id] || []).length === 1 ? have['pay|' + p.id][0] : null;
    want.push(['pay', p.id, rc && rcvChqSame(rc, a, day) ? rc.sig : tv && new RegExp('^tr\\|' + a + '\\|(wait|ok)\\|').test(String(tv.sig)) ? tv.sig : p.kind === 'chq' ? ['chq', a, p.due, p.no || '', p.bank || ''].join('|') + (p.st === 'del' ? '|del' : '') + ed : sig, v]); /* fix6b: a deleted cheque takes its receipt voucher with it */
  }
  { const ap = await db.prepare("SELECT id, name, total, data FROM plans WHERE id LIKE 'arc-%'").all(); /* fx2: earlier debt of a forgotten (paper) file */
    for (const o of ap.results) { const d = parse(o.data, {}) || {}, a2 = d.arc || {}, t = a2.vt != null ? (Number(a2.vt) || 0) : (Number(o.total) || 0), day = a2.day || ((a2.visits || [])[0] || {}).day || tehranDay(); if (a2.v6) { arc6Want(want, o, d); continue; } /* arc6 */
      want.push(['arcc', o.id, t + '|' + day, t > 0 ? { day, desc: 'بدهی قبلی بیمار (پرونده‌ی کاغذی) — ' + (o.name || ''), lines: [{ acc: '1106', dr: t, party: partyOfPlan(o.id), pname: o.name }, { acc: '3103', cr: t }] } : null]); } }
  for (const e of ex.results) { const sig = [e.amount, e.cat, e.pay, e.day, e.del, e.acc || ''].join('|');
    const v = e.del ? null : { day: e.day, desc: 'هزینه: ' + (e.note || e.cat), lines: [{ acc: e.acc || EXP2ACC[e.cat] || '6109', dr: e.amount, note: e.note }, { acc: e.pay === 'cash' ? cashA : e.pay === 'card' ? posA : bankA, cr: e.amount }] }; want.push(['exp', e.id, sig, v]); }
  for (const x of rfd.results) { const a = Number(x.amount) || 0, party = partyOfPlan(x.plan), day = tehranDay(x.paidAt) || tehranDay(), sig = [a, x.method, day].join('|');
    want.push(['rfd', x.id, sig, a > 0 ? { day, desc: 'استرداد به بیمار — ' + (x.name || '') + (x.note ? ' (' + x.note + ')' : ''), lines: [{ acc: '1106', dr: a, party, pname: x.name }, { acc: x.method === 'card' ? posA : x.method === 'bank' ? bankA : cashA, cr: a }] } : null]); }
  for (const c of cs.results) { const d = Number(c.diff) || 0, sig = String(d);
    const v = !d ? null : { day: c.day, desc: 'بستن صندوق — ' + (d < 0 ? 'کسری' : 'اضافه'), lines: d < 0 ? [{ acc: '6110', dr: -d }, { acc: cashA, cr: -d }] : [{ acc: cashA, dr: d }, { acc: '4104', cr: d }] }; want.push(['cash', c.day, sig, v]); }
  const ops = [], KD = {}, FOL = new Set(py.results.filter(p => p.kind === 'tr' && p.fol).map(p => p.id)) /* the moved part of a joint cheque follows it */, RV = new Set((await db.prepare(`SELECT DISTINCT ref FROM fin_doc WHERE src='pchr' AND st='ok'`).all()).results.map(d => d.ref)); py.results.forEach(p => { KD[p.id] = p.kind; });
  /* owner, 2026-12-22: the vouchers of a received cheque inside a closed period stay as they are — a cheque bounced, set back to waiting or corrected
     after the closing gets a reversing voucher today (once: its id is the voucher's), and what takes its place is posted today too; a later correction
     keeps the day of that open voucher */
  const rcvChqBack = d => !!set.lockDay && d.day <= set.lockDay && !!KD[d.ref] && (d.src === 'pchq' || (d.src === 'pay' && (String(d.sig).startsWith('chq|') || (KD[d.ref] === 'tr' && FOL.has(d.ref)))));
  const takeBack = async (d, note) => { if (!rcvChqBack(d)) { ops.push(...finVoidOps(db, d.id, 'سیستم', note)); return false; }
    const L = (await db.prepare('SELECT acc, party, pname, dr, cr, note FROM fin_line WHERE doc=?').bind(d.id).all()).results;
    const r = finPostOps(db, { id: 'rv-' + d.id, day: tehranDay(), desc: 'برگشت سند ' + d.no + ' (دوره‌ی بسته‌شده): ' + d.desc, src: 'pchr', ref: d.ref, by: 'خودکار', sync: 1, lines: L.map(l => Object.assign({}, l, { dr: l.cr, cr: l.dr })) }, set);
    if (r.ops) ops.push(...r.ops); return true; };
  for (const [src, ref, sig, v] of want) {
    const h = have[src + '|' + ref] || []; delete have[src + '|' + ref];
    if (h.length === 1 && h[0].sig === sig) continue;
    if (!h.length && !v) continue;
    let back = false; for (const d of h) if (await takeBack(d, 'تغییر در پرونده')) back = true;
    if (v && (back || (RV.has(ref) && (src === 'pay' || src === 'pchq'))) && set.lockDay && v.day <= set.lockDay && KD[ref] !== 'cash' /* cash stays on the day whose box counted it */) v.day = (h.find(d => d.day > set.lockDay) || {}).day || tehranDay();
    if (v) { const r = finPostOps(db, Object.assign(v, { src, ref, sig, by: 'خودکار', sync: 1 }), set); if (r.ops) ops.push(...r.ops); }
  }
  for (const d of Object.values(have).flat()) await takeBack(d, 'رکورد اصلی حذف شد');
  for (let i = 0; i < ops.length; i += 200) await db.batch(ops.slice(i, i + 200));
  FIN_FP = fp;
}
