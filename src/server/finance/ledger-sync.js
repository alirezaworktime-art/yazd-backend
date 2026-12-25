/* keeps the accounting vouchers in step with payments, cheques, expenses, refunds and cash days */
/* operational records → vouchers (payments, cheques received, expenses, cash close), idempotent by signature */
let FIN_SYNC_AT = 0, VOUCHER_SYNC_FINGERPRINT = '';
/* before the sync the bank account of each payee and the closed period are loaded: the vouchers of cheques need them */
let CASH_SYNC_FINGERPRINT = ''; /* fa1 K */
async function syncVouchers(db, force) {
  if (!force && Date.now() - FIN_SYNC_AT < 5000) return;
  await ensurePaymentMigrations(db); await initPaymentHistory(db); /* pays.grp / pays.ed (credit transfers, corrected payments) */
  try { const m = {}, nm = {}, B = (await db.prepare(`SELECT name, acc, active FROM fin_bank WHERE kind='bank'`).all()).results, was = parseJsonOr(await kvGet(db, 'bankWas'), {}) || {}, on = new Set(B.filter(b => b.active && !CHEQUE_PAYEES.includes(b.name)).map(b => b.acc)); /* on: an account now in the name of another payee takes no new cheque in its old name */
    B.forEach(b => { if (b.active && !m[b.name]) m[b.name] = b.acc; (nm[b.name] = nm[b.name] || []).push(b.acc); });
    Object.keys(was).forEach(n => { nm[n] = (nm[n] || []).concat(was[n]); const a = was[n].filter(x => on.has(x)).pop(); if (a && !m[n]) m[n] = a; }); PAYEE_BANK_ACCOUNTS = m; PAYEE_ACCOUNT_HISTORY = nm; CLOSED_PERIOD_DAY = (await readAccountingSettings(db)).lockDay || ''; } catch (e) { }
  /* the sync itself (the same check again: another request may have synced during the reads above) */
  if (!force && Date.now() - FIN_SYNC_AT < 5000) return; FIN_SYNC_AT = Date.now();
  const [f1, f2, f3, f4] = await db.batch([db.prepare(`SELECT COUNT(*) n, MAX(upd) u, SUM(amount) s, SUM(CASE st WHEN 'ok' THEN 1 WHEN 'bounce' THEN 2 ELSE 0 END) k FROM pays`), db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(del) d, SUM(amount) s FROM exp'), db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(diff) d FROM cash'), db.prepare(`SELECT COUNT(*) n, MAX(upd) u, SUM(amount) s FROM refunds WHERE st='paid'`)]);
  const f5 = await db.prepare(`SELECT COUNT(*) n, MAX(updatedAt) u, SUM(total) t FROM plans WHERE id >= 'arc-' AND id < 'arc.'`).first(); /* perf2: paper files */
  /* fa1 K: the closed days' carry-over follows the records of the days between closes (cashCarryAll), when a cash record, a close or a voucher on the cash account changed */
  try { const cA = (await readAccountingSettings(db)).cashAcc || '1101', v = await db.prepare(`SELECT COUNT(*) n, SUM(l.dr) d, SUM(l.cr) c, MAX(d.no) m FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc=? AND NOT (COALESCE(d.by,'')='خودکار' AND COALESCE(d.src,'') IN ('pay','exp','rfd','cash'))`).bind(cA).first(),
      k = await db.prepare(`SELECT COUNT(*) n, SUM(counted) c, MAX(at) a FROM cash`).first(), cfp = JSON.stringify([f1.results[0], f2.results[0], f4.results[0], v, k, cA]);
    if (force || cfp !== CASH_SYNC_FINGERPRINT) { if (await cashCarryAll(db, cA)) f3.results[0] = await db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(diff) d FROM cash').first(); CASH_SYNC_FINGERPRINT = cfp; } } catch (e) { }
  const wv = await listForgivenOfFiles(db); /* the amounts forgiven in settlements (forgiven-amounts.js) */
  const fp = JSON.stringify([f1.results[0], f2.results[0], f3.results[0], f4.results[0], f5, wv]);
  if (!force && fp === VOUCHER_SYNC_FINGERPRINT) return;
  const set = await readAccountingSettings(db), cashA = set.cashAcc || '1101', posA = set.posAcc || '1104', bankA = set.bankAcc || (await db.prepare(`SELECT acc FROM fin_bank WHERE kind='bank' AND active=1 ORDER BY acc LIMIT 1`).first() || {}).acc || '1103';
  const [py, ex, cs, dc] = await db.batch([db.prepare('SELECT id, plan, name, kind, amount, st, due, at, no, bank, pos, upd, payee, grp, ed, fol, cday, cver FROM pays'), db.prepare('SELECT * FROM exp'), db.prepare('SELECT * FROM cash'),
    db.prepare(`SELECT d.id, d.no, d.day, d.desc, d.src, d.ref, d.sig FROM fin_doc d WHERE d.st='ok' AND d.src IN ('pay','exp','cash','rfd','arcc','pchq','wvr') AND d.by='خودکار' AND NOT EXISTS (SELECT 1 FROM fin_doc r WHERE r.id='rv-'||d.id AND r.st='ok')`)]); /* a voucher of a closed period already reversed (rcvChqBack) is finished */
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
      else if (p.kind === 'chq') v = { day, desc: 'دریافت چک ' + (p.no || '') + ' ' + (p.bank || '') + ' سررسید ' + formatJalaliDateOrText(p.due) + ' — ' + (p.name || ''), lines: [{ acc: '1105', dr: a, party, pname: p.name }, { acc: '1106', cr: a, party, pname: p.name }] };
      else if (p.kind === 'chq' && p.st === 'ok') v = { day: isDay(p.due) ? p.due : day, desc: 'وصول چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: bankA, dr: a }, { acc: '1106', cr: a, party, pname: p.name }] };
      else if (p.kind === 'arc' && p.st === 'ok') v = { day, desc: 'پرداخت قبلی (پرونده‌ی کاغذی) — ' + (p.name || ''), lines: [{ acc: '3103', dr: a }, { acc: '1106', cr: a, party, pname: p.name }] };
      else if (p.kind !== 'chq' && p.st === 'ok') v = { day, desc: (p.kind === 'card' ? 'دریافت کارتخوان' : 'دریافت نقدی') + ' — ' + (p.name || ''), lines: [{ acc: p.kind === 'card' ? (posM[p.pos] || posA) : cashA, dr: a }, { acc: '1106', cr: a, party, pname: p.name }] };
    }
    if (p.kind === 'chq' && a > 0 && p.st !== 'del') { const sd = getChequeStatusDay(p) || day, pty = partyOfPlan(p.plan), h = have['pchq|' + p.id] || [], d0 = h.length === 1 ? h[0] : null, sg = d0 && pchqKeep(d0, p, sd) ? d0.sig : p.st + '|' + sd + (p.st === 'ok' ? getChequePayeeSignature(p, sd, d0) : '') + getChequeCorrectionSignature(p), pa = p.st === 'ok' ? getChequePayeeAccount(p, sd, d0) || (d0 && d0.sig !== sg && /^ok\|[^|]*(\|v\d+)?$/.test(String(d0.sig)) && (await db.prepare('SELECT acc FROM fin_line WHERE doc=? AND dr>0').bind(d0.id).first() || {}).acc) || bankA : '' /* a cheque on the default bank stays on it when only its amount is corrected, whichever bank is the default now */; want.push(['pchq', p.id, sg, p.st === 'ok' ? { day: sd, desc: 'وصول چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: pa, dr: a }, { acc: '1105', cr: a }] } : p.st === 'bounce' ? { day: sd, desc: 'برگشت چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: '1106', dr: a, party: pty, pname: p.name }, { acc: '1105', cr: a }] } : null]); } /* fx4: cashing or bouncing a cheque is a new voucher; the receipt stays */
    const rc = p.kind === 'chq' && p.st !== 'del' && (have['pay|' + p.id] || []).length === 1 ? have['pay|' + p.id][0] : null;
    /* the moved part of a joint cheque: the same voucher whether the cheque is waiting or cashed */
    const tv = p.kind === 'tr' && p.fol && ['wait', 'ok'].includes(p.st) && (have['pay|' + p.id] || []).length === 1 ? have['pay|' + p.id][0] : null;
    want.push(['pay', p.id, rc && isLockedChequeReceiptUnchanged(rc, a, day) ? rc.sig : tv && new RegExp('^tr\\|' + a + '\\|(wait|ok)\\|').test(String(tv.sig)) ? tv.sig : p.kind === 'chq' ? ['chq', a, p.due, p.no || '', p.bank || ''].join('|') + (p.st === 'del' ? '|del' : '') + ed : sig, v]); /* fix6b: a deleted cheque takes its receipt voucher with it */
  }
  { const ap = await db.prepare("SELECT id, name, total, data FROM plans WHERE id LIKE 'arc-%'").all(); /* fx2: earlier debt of a forgotten (paper) file */
    for (const o of ap.results) { const d = parseJsonOr(o.data, {}) || {}, a2 = d.arc || {}, t = a2.vt != null ? (Number(a2.vt) || 0) : (Number(o.total) || 0), day = a2.day || ((a2.visits || [])[0] || {}).day || tehranDay(); if (a2.v6) { addPaperFileVouchers(want, o, d); continue; } /* arc6 */
      want.push(['arcc', o.id, t + '|' + day, t > 0 ? { day, desc: 'بدهی قبلی بیمار (پرونده‌ی کاغذی) — ' + (o.name || ''), lines: [{ acc: '1106', dr: t, party: partyOfPlan(o.id), pname: o.name }, { acc: '3103', cr: t }] } : null]); } }
  for (const e of ex.results) { const sig = [e.amount, e.cat, e.pay, e.day, e.del, e.acc || ''].join('|');
    const v = e.del ? null : { day: e.day, desc: 'هزینه: ' + (e.note || e.cat), lines: [{ acc: e.acc || EXPENSE_ACCOUNT_CODES[e.cat] || '6109', dr: e.amount, note: e.note }, { acc: e.pay === 'cash' ? cashA : e.pay === 'card' ? posA : bankA, cr: e.amount }] }; want.push(['exp', e.id, sig, v]); }
  for (const x of rfd.results) { const a = Number(x.amount) || 0, party = partyOfPlan(x.plan), day = tehranDay(x.paidAt) || tehranDay(), sig = [a, x.method, day].join('|');
    want.push(['rfd', x.id, sig, a > 0 ? { day, desc: 'استرداد به بیمار — ' + (x.name || '') + (x.note ? ' (' + x.note + ')' : ''), lines: [{ acc: '1106', dr: a, party, pname: x.name }, { acc: x.method === 'card' ? posA : x.method === 'bank' ? bankA : cashA, cr: a }] } : null]); }
  for (const c of cs.results) { const d = Number(c.diff) || 0, sig = String(d);
    const v = !d ? null : { day: c.day, desc: 'بستن صندوق — ' + (d < 0 ? 'کسری' : 'اضافه'), lines: d < 0 ? [{ acc: '6110', dr: -d }, { acc: cashA, cr: -d }] : [{ acc: cashA, dr: d }, { acc: '4104', cr: d }] }; want.push(['cash', c.day, sig, v]); }
  if (wv.length) for (const [ref, sig, v] of buildForgivenVouchers(wv, await getPatientDifferenceAccount(db), set.lockDay)) want.push(['wvr', ref, sig, v]);
  const ops = [], KD = {}, FOL = new Set(py.results.filter(p => p.kind === 'tr' && p.fol).map(p => p.id)) /* the moved part of a joint cheque follows it */, RV = new Set((await db.prepare(`SELECT DISTINCT ref FROM fin_doc WHERE src='pchr' AND st='ok'`).all()).results.map(d => d.ref)); py.results.forEach(p => { KD[p.id] = p.kind; });
  /* owner, 2026-12-22: the vouchers of a received cheque inside a closed period stay as they are — a cheque bounced, set back to waiting or corrected
     after the closing gets a reversing voucher today (once: its id is the voucher's), and what takes its place is posted today too; a later correction
     keeps the day of that open voucher */
  const rcvChqBack = d => !!set.lockDay && d.day <= set.lockDay && (d.src === 'wvr' /* a forgiven amount taken back: the same */ || !!KD[d.ref]) && (d.src === 'wvr' || d.src === 'pchq' || (d.src === 'pay' && (String(d.sig).startsWith('chq|') || (KD[d.ref] === 'tr' && FOL.has(d.ref)))));
  const takeBack = async (d, note) => { if (!rcvChqBack(d)) { ops.push(...buildVoucherVoidStatements(db, d.id, 'سیستم', note)); return false; }
    const L = (await db.prepare('SELECT acc, party, pname, dr, cr, note FROM fin_line WHERE doc=?').bind(d.id).all()).results;
    const r = buildVoucherStatements(db, { id: 'rv-' + d.id, day: tehranDay(), desc: 'برگشت سند ' + d.no + ' (دوره‌ی بسته‌شده): ' + d.desc, src: 'pchr', ref: d.ref, by: 'خودکار', sync: 1, lines: L.map(l => Object.assign({}, l, { dr: l.cr, cr: l.dr })) }, set);
    if (r.ops) ops.push(...r.ops); return true; };
  for (const [src, ref, sig, v] of want) {
    const h = have[src + '|' + ref] || []; delete have[src + '|' + ref];
    if (h.length === 1 && h[0].sig === sig) continue;
    if (!h.length && !v) continue;
    let back = false; for (const d of h) if (await takeBack(d, 'تغییر در پرونده')) back = true;
    if (v && (back || (RV.has(ref) && (src === 'pay' || src === 'pchq'))) && set.lockDay && v.day <= set.lockDay && KD[ref] !== 'cash' /* cash stays on the day whose box counted it */) v.day = (h.find(d => d.day > set.lockDay) || {}).day || tehranDay();
    if (v) { const r = buildVoucherStatements(db, Object.assign(v, { src, ref, sig, by: 'خودکار', sync: 1 }), set); if (r.ops) ops.push(...r.ops); }
  }
  for (const d of Object.values(have).flat()) await takeBack(d, 'رکورد اصلی حذف شد');
  for (let i = 0; i < ops.length; i += 200) await db.batch(ops.slice(i, i + 200));
  VOUCHER_SYNC_FINGERPRINT = fp;
}

/* ---- the collected cheque goes into the bank account of its payee ---- */
/* PAYEE_BANK_ACCOUNTS: payee → its active account (also by a name the account had before, unless it now has the name of another payee); PAYEE_ACCOUNT_HISTORY: every account that has or had that name, active or not */
let PAYEE_BANK_ACCOUNTS = {}, PAYEE_ACCOUNT_HISTORY = {}, CLOSED_PERIOD_DAY = '';
/* d: the live voucher of the cheque. Its account stays while it is an account of the same payee (a corrected amount after the account was renamed or deactivated) */
const getChequePayeeAccount = (p, sd, d) => { const c = String(d && d.sig || '').split('|'); if (c[0] === 'ok' && p.payee && (PAYEE_ACCOUNT_HISTORY[p.payee] || []).includes(c[2])) return c[2]; const a = p && p.payee && PAYEE_BANK_ACCOUNTS[p.payee]; return a && (Number(p.cver) > 0 || !(CLOSED_PERIOD_DAY && sd <= CLOSED_PERIOD_DAY)) ? a : ''; };
const getChequePayeeSignature = (p, sd, d) => { const a = getChequePayeeAccount(p, sd, d); return a ? '|' + a : ''; };
/* the day a cheque was cashed or bounced: its own column (cday, written with the status), a row from before it: the last change of the row */
const getChequeStatusDay = p => p.cday || tehranDay(p.upd) || tehranDay(p.at);
/* cver: how many corrections changed the amount or payee of a cashed / bounced cheque; its voucher is then written again */
const getChequeCorrectionSignature = p => Number(p.cver) > 0 ? '|v' + p.cver : '';
/* a collected cheque stays on the account it was posted to: same status, day and correction → the voucher is kept, whatever changed since in the bank accounts or the closed period */
const pchqKeep = (d, p, sd) => String(d.sig).startsWith(p.st + '|' + sd) && ((/\|v\d+$/.exec(String(d.sig)) || [''])[0] === getChequeCorrectionSignature(p));
/* the receipt voucher (sig chq|amount|due|no|bank[|e<day>]) of a closed period stays while the amount and the day of the cheque are the same */
const isLockedChequeReceiptUnchanged = (d, amount, day) => { const g = String(d.sig).split('|'), e = /\|e(\d{4}-\d\d-\d\d)$/.exec(String(d.sig)); return !!CLOSED_PERIOD_DAY && d.day <= CLOSED_PERIOD_DAY && g[0] === 'chq' && Number(g[1]) === amount && (e ? e[1] : d.day) === day; };
