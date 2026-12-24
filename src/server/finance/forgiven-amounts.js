/* amounts forgiven in a settlement: their log in the file, their own ledger account and their vouchers */
/* owner, 2026-12-24: what is forgiven to a patient in a settlement («رایگان», or the balance forgiven when the treatment stops) goes to the ledger account
   «اختلاف حساب بیماران»: debit that account, credit the patient's receivable. sg.wvLog = [{ id, at, a, hl, k, note, by }] — a: the amount (inside sg.waived),
   hl: how much of it is the healing deposit (healingForgiven), k: 's' a settlement / 'stop' a stopped treatment. The vouchers (src 'wvr', ref «plan:id») follow
   the log in syncVouchers: an entry gone from the file is reversed, one put back is posted again. Amounts forgiven before the log have no voucher; the 5%
   cash discount (sg.m52d) is inside sg.waived too, but it is a discount of the invoice and never logged here. */
const PATIENT_DIFFERENCE_ACCOUNT = 'اختلاف حساب بیماران';
let PATIENT_DIFFERENCE_CODE = '';
/* the code of the account; made once in a database that has none, on the first free code after «تخفیفات اعطایی» */
async function getPatientDifferenceAccount(db) { if (PATIENT_DIFFERENCE_CODE) return PATIENT_DIFFERENCE_CODE;
  const A = (await db.prepare("SELECT code, name FROM fin_acc WHERE code LIKE '42%'").all()).results, own = A.find(a => normalizeName(a.name) === normalizeName(PATIENT_DIFFERENCE_ACCOUNT)); let c = own ? own.code : '';
  if (!c) { const used = new Set(A.map(a => String(a.code))); let n = 4202; while (used.has(String(n)) && n < 4299) n++; c = String(n);
    await db.prepare("INSERT OR IGNORE INTO fin_acc (code,name,type,parent,sys,active) VALUES (?,?,'I','4',1,1)").bind(c, PATIENT_DIFFERENCE_ACCOUNT).run(); }
  return PATIENT_DIFFERENCE_CODE = c; }
const listForgiven = sg => sg && Array.isArray(sg.wvLog) ? sg.wvLog.filter(x => x && Number(x.a) > 0) : [];
/* an amount forgiven now */
function addForgivenAmount(sg, x) { sg.waived = (Number(sg.waived) || 0) + x.a; sg.wvLog = listForgiven(sg).concat([{ id: uuid().slice(0, 12), at: nowIso(), a: x.a, hl: x.hl || 0, k: x.k, note: trimToLength(x.note, 300), by: trimToLength(x.by, 60) }]); }
/* a session taken out of the file (was: the file right after it was recorded): what was forgiven in a settlement since then was the difference this session made, so
   the settlement is undone with it — the difference is open again if it comes back. ns: the file without the session. Returns the sum undone */
function undoForgivenSince(ns, was) { const old = new Set(listForgiven(was).map(x => x.id)), gone = listForgiven(ns).filter(x => x.k === 's' && !old.has(x.id)), a = gone.reduce((t, x) => t + x.a, 0); if (!a) return 0;
  ns.wvLog = listForgiven(ns).filter(x => !gone.includes(x)); if (!ns.wvLog.length) delete ns.wvLog;
  ns.waived = Math.max(0, (Number(ns.waived) || 0) - a); ns.settledDiff = (Number(ns.settledDiff) || 0) - a; const n = String((was || {}).waiveNote || ''); if (n) ns.waiveNote = n; else delete ns.waiveNote; return a; }
/* the logs of all files, for syncVouchers (also its fingerprint) */
async function listForgivenOfFiles(db) { return (await db.prepare("SELECT id, name, json_extract(surg,'$.wvLog') w FROM plans WHERE surg LIKE '%\"wvLog\"%' AND json_valid(surg)").all()).results; }
/* [ref, sig, voucher] of every amount forgiven; lock: the end of the closed period (a voucher that was not there then is posted today) */
function buildForgivenVouchers(rows, acc, lock) { const out = [];
  for (const o of rows) for (const x of listForgiven({ wvLog: parseJsonOr(o.w, []) })) { const day = tehranDay(x.at) || tehranDay(), a = Math.round(Number(x.a));
    out.push([o.id + ':' + x.id, a + '|' + day, { day: lock && day <= lock ? tehranDay() : day, desc: PATIENT_DIFFERENCE_ACCOUNT + ' — ' + (x.k === 'stop' ? 'بخشش مانده هنگام توقف درمان' : 'بخشش در تسویه') + ' — ' + (o.name || '') + (x.note ? ' (' + x.note + ')' : ''),
      lines: [{ acc, dr: a, note: x.note }, { acc: '1106', cr: a, party: partyOfPlan(o.id), pname: o.name || '' }] }]); }
  return out; }
