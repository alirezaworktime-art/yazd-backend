/* amounts forgiven in a settlement: their log in the file, their own ledger account and their vouchers */
/* owner, 2026-12-24: what is forgiven to a patient in a settlement («رایگان», or the balance forgiven when the treatment stops) goes to the ledger account
   «اختلاف حساب بیماران»: debit that account, credit the patient's receivable. sg.wvLog = [{ id, at, a, hl, k, note, by }] — a: the amount (inside sg.waived),
   hl: how much of it is the healing deposit (healingForgiven), k: 's' a settlement / 'stop' a stopped treatment; what it was forgiven of (fitForgivenToCost): 's' hb / ob = the healing /
   the other work in the surgery cost difference then, 'stop' d = that difference, c = the cash discount then. The vouchers (src 'wvr', ref «plan:id») follow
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
function addForgivenAmount(sg, x) { sg.waived = (Number(sg.waived) || 0) + x.a; sg.wvLog = listForgiven(sg).concat([Object.assign({ id: uuid().slice(0, 12), at: nowIso(), a: x.a, hl: x.hl || 0, k: x.k, note: trimToLength(x.note, 300), by: trimToLength(x.by, 60) }, x.hb === undefined ? {} : { hb: x.hb, ob: x.ob }, x.d === undefined ? {} : { d: x.d, c: Number((sg.m52d || {}).amt) || 0 })]); }
/* a session taken out of the file (was: the file right after it was recorded): what was forgiven in a settlement since then was the difference this session made, so
   the settlement is undone with it — the difference is open again if it comes back. ns: the file without the session. Returns the sum undone */
function undoForgivenSince(ns, was) { const old = new Set(listForgiven(was).map(x => x.id)), gone = listForgiven(ns).filter(x => x.k === 's' && !old.has(x.id)), a = gone.reduce((t, x) => t + x.a, 0); if (!a) return 0;
  ns.wvLog = listForgiven(ns).filter(x => !gone.includes(x)); if (!ns.wvLog.length) delete ns.wvLog;
  ns.waived = Math.max(0, (Number(ns.waived) || 0) - a); ns.settledDiff = (Number(ns.settledDiff) || 0) - a; const n = String((was || {}).waiveNote || ''); if (n) ns.waiveNote = n; else delete ns.waiveNote; return a; }
/* the surgery cost difference of a file and the healing deposit in it: d the difference, h / o the healing / the other work in it, sum all healings, back those returned */
async function measureSurgeryDifference(db, o, sg, p) { const d = parseJsonOr(o.data, {}) || {}, S = healingDepositsOf(d, sg), D = Number(S.diff) || 0, on = summarizeHealingDeposit(S).n > 0; /* a healing charged as a cost is other work */
  if (!on) return { d: D, h: 0, o: Math.max(0, D), sum: 0, back: 0 };
  const q = p != null ? p : await chargedHealingPrice(db, o, d), sum = healingUnitPrices(S, q).reduce((t, x) => t + x, 0), h = Math.min(Math.max(0, D), Math.max(0, sum - planHealingForDeposits(d, sg, q)));
  return { d: D, h, o: Math.max(0, D) - h, sum, back: returnedWorth(S, q) }; }
/* the healings returned (at their full price) before the time `at` */
const healingReturnedBefore = (sg, at) => ((sg && Array.isArray(sg.hlLog) && sg.hlLog) || []).reduce((t, x) => x && String(x.at || '') < at ? t + (Number(x.g !== undefined ? x.g : x.a) || 0) : t, 0);
/* owner, 2026-12-24: forgiven money is never paid out. A correction that lowers the surgery cost (was: the surgery record before it; sg: after it, with its new
   difference) takes the same share of the lowered work off the amounts forgiven of it: 3 healings forgiven and corrected to 1 leave 1 forgiven, half of the work
   forgiven leaves half of what is left. A balance forgiven at a stop was the whole debt, so it falls by all that the debt would have been less. The
   cash discount of the surgery part (sg.m52d) is counted again before this (refitSurgeryDiscount): what the debt fell less by it is not taken off the forgiven amount too. Amounts forgiven
   before the log are only kept within the cost (of a settlement: whatever the cash discount is, as those of the log). The settled part falls with them, so the settlement stays closed, or gives back only what was really paid. onlyStop: a removed session, whose
   settlement was undone already (undoForgivenSince). Returns the sum taken off */
async function fitForgivenToCost(db, o, was, sg, onlyStop) {
  const L = listForgiven(sg), wv = Number(sg.waived) || 0, old = Math.max(0, wv - (Number((sg.m52d || {}).amt) || 0) - L.reduce((t, x) => t + Number(x.a), 0)); if (!L.length && !(old > 0)) return 0;
  const p = await chargedHealingPrice(db, o, parseJsonOr(o.data, {}) || {}), B = await measureSurgeryDifference(db, o, was, p), A = await measureSurgeryDifference(db, o, sg, p), z = String((sg.fx6z || {}).at || '');
  /* a plan confirmed again took the difference into its total (fx6z) and started a new one at 0: for what was forgiven before, only a cost below that total counts */
  const cash = x => Number(((x || {}).m52d || {}).amt) || 0, cdNow = cash(sg), cdLess = cash(was) - cdNow; /* the discount that went with the work */
  const under = Math.max(0, Math.max(0, -A.d) - Math.max(0, -B.d)), underH = Math.min(under, Math.max(0, B.sum - A.sum)), underO = under - underH;
  let cut = 0, stops = 0, roomH = Math.max(0, A.h - A.back), roomO = A.o; const S = L.map(x => Object.assign({}, x)), part = (v, now, then) => then > 0 && now < then ? Math.round(v * Math.max(0, now) / then) : v;
  const take = (x, h, r) => { const c = x.a - h - r; if (c > 0) { x.a = h + r; x.hl = h; cut += c; } return Math.max(0, c); };
  if (!onlyStop) for (const x of S.filter(x => x.k !== 'stop')) { const h0 = Number(x.hl) || 0, r0 = x.a - h0;
    if (z && String(x.at) <= z) { const hb = Number(x.hb) || 0, ob = Number(x.ob) || 0; stops += take(x, part(h0, hb - underH, hb), part(r0, ob - underO, ob)); if (x.hb !== undefined) { x.hb = Math.max(0, hb - underH); x.ob = Math.max(0, ob - underO); } continue; }
    const g = healingReturnedBefore(sg, String(x.at)), hn = Math.max(0, A.h - g), hb = x.hb !== undefined ? x.hb : Math.max(0, B.h - g), ob = x.ob !== undefined ? x.ob : B.o;
    const h = Math.min(part(h0, hn, hb), roomH), r = Math.min(part(r0, A.o, ob), roomO); roomH -= h; roomO -= r; take(x, h, r); if (x.hb !== undefined) { x.hb = Math.min(hb, hn); x.ob = Math.min(ob, A.o); } }
  for (const x of S.filter(x => x.k === 'stop').reverse()) { const dn = z && String(x.at) <= z, low = dn ? under - Math.max(0, cdLess) : Math.max(0, x.d !== undefined ? x.d - (Number(x.c) || 0) - A.d + cdNow : B.d - A.d - cdLess), c = Math.min(x.a, Math.max(0, low - (dn ? stops : cut))); if (!(c > 0)) continue;
    const h = Math.max(0, (Number(x.hl) || 0) - Math.min(c, Math.max(0, B.sum - A.sum))); x.a -= c; x.hl = Math.min(h, x.a); cut += c; stops += c; if (x.d !== undefined && !dn) { x.d = A.d; x.c = cdNow; } }
  let less = 0; if (old > 0 && !onlyStop) { const atStop = /بخشش مانده هنگام/.test(String(sg.waiveNote || '')), cl = atStop ? cdLess : 0, used = S.filter(x => x.k !== 'stop').reduce((t, x) => t + x.a, 0), low = Math.max(0, B.d - A.d - cut - cl);
    less = Math.min(old, z || atStop ? (z ? Math.max(0, under - stops - Math.max(0, cl)) : low) : Math.max(0, Math.min(low, old + used - Math.max(0, A.d)))); }
  const all = cut + less; if (!all) return 0;
  sg.wvLog = S.filter(x => x.a > 0); if (!sg.wvLog.length) delete sg.wvLog; sg.waived = Math.max(0, wv - all); sg.settledDiff = (Number(sg.settledDiff) || 0) - all; return all; }
/* the same when the crowns leave the file («فقط پایه», surgeryForNewType; sg: the surgery record of the new type, crown: what the cost of the file falls by): the balance forgiven at
   a stop falls by them, and of a settlement the part that was forgiven of the crowns goes. Returns the sum taken off */
function fitForgivenToCrowns(o, sg, crown) {
  const L = listForgiven(sg).map(x => Object.assign({}, x)), wv = Number(sg.waived) || 0, was = parseJsonOr(o.surg, {}) || {}; let left = Math.max(0, crown), cut = 0; if (!(left > 0) || !(wv > 0)) return 0;
  const take = (x, m) => { const c = Math.min(x.a, m); if (!(c > 0)) return; x.a -= c; x.hl = Math.min(Number(x.hl) || 0, x.a); left -= c; cut += c; };
  for (const x of L.filter(x => x.k === 'stop').reverse()) { take(x, left); if (x.d !== undefined) x.d = Number(sg.diff) || 0; }
  if (/بخشش مانده هنگام/.test(String(sg.waiveNote || ''))) { const old = Math.max(0, wv - (Number((sg.m52d || {}).amt) || 0) - listForgiven(sg).reduce((t, x) => t + Number(x.a), 0)), c = Math.min(old, left); left -= c; cut += c; } /* forgiven at a stop before the log */
  { const c = r => calculatePartCosts(o, { diff: was.diff, waived: r }).dP; let of = Math.max(0, c(Number((was.m52d || {}).amt) || 0) - c(wv)); for (const x of L.filter(x => x.k !== 'stop').reverse()) { const b = cut; take(x, Math.min(left, of)); of -= cut - b; } }
  if (!cut) return 0; sg.wvLog = L.filter(x => x.a > 0); if (!sg.wvLog.length) delete sg.wvLog; sg.waived = Math.max(0, wv - cut); return cut; }
const forgivenCutEvent = (db, id, cut, by, role) => prepareFinanceEventInsert(db, id, 'surgFix', 'مبلغ بخشیده‌شده با اصلاح جراحی کم شد', formatPersianNumber(cut) + ' تومان از مبلغی که پیش‌تر بخشیده شده بود مربوط به کاری است که دیگر در هزینه‌ی جراحی نیست؛ این مبلغ بستانکاری بیمار نمی‌شود.', by, role);
/* the same for the person who made the change (the surgery login: without the amount), '' when nothing was taken off */
const forgivenCutText = (cut, role) => cut ? (role === 'surgery' ? 'بخشی' : formatPersianNumber(cut) + ' تومان') + ' از مبلغی که به این بیمار بخشیده شده بود با این تغییر کم شد. اگر این جلسه دوباره به مبلغ قبلی برگردد، این مبلغ بدهی بیمار می‌شود و باید دوباره بخشیده شود.' : '';
/* the logs of all files, for syncVouchers (also its fingerprint) */
async function listForgivenOfFiles(db) { return (await db.prepare("SELECT id, name, json_extract(surg,'$.wvLog') w FROM plans WHERE surg LIKE '%\"wvLog\"%' AND json_valid(surg)").all()).results; }
/* [ref, sig, voucher] of every amount forgiven; lock: the end of the closed period (a voucher that was not there then is posted today) */
function buildForgivenVouchers(rows, acc, lock) { const out = [];
  for (const o of rows) for (const x of listForgiven({ wvLog: parseJsonOr(o.w, []) })) { const day = tehranDay(x.at) || tehranDay(), a = Math.round(Number(x.a));
    out.push([o.id + ':' + x.id, a + '|' + day, { day: lock && day <= lock ? tehranDay() : day, desc: PATIENT_DIFFERENCE_ACCOUNT + ' — ' + (x.k === 'stop' ? 'بخشش مانده هنگام توقف درمان' : 'بخشش در تسویه') + ' — ' + (o.name || '') + (x.note ? ' (' + x.note + ')' : ''),
      lines: [{ acc, dr: a, note: x.note }, { acc: '1106', cr: a, party: partyOfPlan(o.id), pname: o.name || '' }] }]); }
  return out; }
