/* amounts forgiven in a settlement: their log in the file, their own ledger account and their vouchers */
/* owner, 2026-12-24: what is forgiven to a patient in a settlement («رایگان», or the balance forgiven when the treatment stops) goes to the ledger account
   «اختلاف حساب بیماران»: debit that account, credit the patient's receivable. sg.wvLog = [{ id, at, a, hl, k, note, by }] — a: the amount (inside sg.waived),
   hl: how much of it is the healing deposit (healingForgiven), k: 's' a settlement / 'stop' a stopped treatment. 's': hb / ob = the healing / the other work in the surgery cost difference it was
   forgiven of (fitForgivenToCost). 'stop': p (0 too) = how much of a was of the prosthesis part (calculatePartCosts); a stop recorded before 2026-12-27 has none until the first correction of its
   sessions (nameStopParts); d, c, dp, pu of older entries are not read any more. The vouchers (src 'wvr', ref «plan:id») follow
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
function addForgivenAmount(sg, x) { sg.waived = (Number(sg.waived) || 0) + x.a; sg.wvLog = listForgiven(sg).concat([Object.assign({ id: uuid().slice(0, 12), at: nowIso(), a: x.a, hl: x.hl || 0, k: x.k, note: trimToLength(x.note, 300), by: trimToLength(x.by, 60) }, x.hb === undefined ? {} : { hb: x.hb, ob: x.ob }, x.p === undefined ? {} : { p: x.p })]); }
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
   forgiven leaves half of what is left. Of a balance forgiven at a stop each part keeps what that part would still owe at today's cost, never more than it was, the newest entry lowered first; and a
   correction never takes off more than the work became cheaper by it (cutStopsToUnpaid). The
   cash discount of the surgery part (sg.m52d) is counted again before this (refitSurgeryDiscount): what the debt fell less by it is not taken off the forgiven amount too. Amounts forgiven
   before the log are only kept within the cost (of a settlement: whatever the cash discount is, as those of the log). The settled part falls with them, so the settlement stays closed, or gives back only what was really paid. onlyStop: a removed session, whose
   settlement was undone already (undoForgivenSince). Returns the sum taken off */
/* takes the forgiven amounts down to the entries L: all off in all, C = [{ at, s, p }] what of it is off a stop forgiven at `at`, by part. The settled difference falls with them; sg.wvCut keeps, for
   differenceSettledBefore, what was not money of that settlement: a stop forgiven after it (s), and the prosthesis part (p) */
function lowerForgiven(sg, L, all, C) { sg.wvLog = L.filter(x => x.a > 0); if (!sg.wvLog.length) delete sg.wvLog; sg.waived = Math.max(0, (Number(sg.waived) || 0) - all); sg.settledDiff = (Number(sg.settledDiff) || 0) - all;
  const s = C.reduce((t, x) => t + (String(x.at) > String(sg.settledAt || '') ? x.s : 0), 0), p = C.reduce((t, x) => t + x.p, 0); if (s || p) sg.wvCut = (Array.isArray(sg.wvCut) ? sg.wvCut : []).slice(-59).concat([{ at: nowIso(), s, p }]); }
const stopParts = x => { const p = Math.min(x.a, Math.max(0, Number(x.p) || 0)); return { s: x.a - p, p }; };
/* what each part of the file would still owe if nothing had been forgiven at its stops: { s, p, due } — the same split as everywhere (loadBalanceByPart). sg: the surgery record */
async function unpaidWithoutStops(db, o, sg) { const g = Object.assign({}, sg), L = listForgiven(sg), S = L.filter(x => x.k === 'stop');
  lowerForgiven(g, L.filter(x => x.k !== 'stop'), S.reduce((t, x) => t + Number(x.a), 0), S.map(x => Object.assign({ at: x.at }, stopParts(x)))); const X = await loadBalanceByPart(db, Object.assign({}, o, { surg: JSON.stringify(g) }));
  return { s: Math.max(0, Math.round(X.sRest)), p: Math.max(0, Math.round(X.pRest)), due: X.due }; }
/* a stop recorded without its parts gets them at the first correction, from the file as it was before it (was): the surgery part first, then the prosthesis part when it is due. Returns whether one was named */
async function nameStopParts(db, o, was, S) { const L = S.filter(x => x.k === 'stop' && x.p === undefined); if (!L.length) return false;
  const U = await unpaidWithoutStops(db, o, was); for (const x of S) if (x.k === 'stop' && x.p !== undefined) { const v = stopParts(x); U.s -= v.s; U.p -= v.p; }
  for (const x of L) { const s = Math.min(x.a, Math.max(0, U.s)); x.p = U.due ? Math.min(x.a - s, Math.max(0, U.p)) : 0; U.s -= x.a - x.p; U.p -= x.p; } return true; }
/* lowers the stops S to what each part still owes (U), the newest first, at most max in all; sumLess: what the healings of the file cost less. Returns what was taken off, as [{ at, s, p }] */
function cutStopsToUnpaid(S, U, max, sumLess) { const L = S.filter(x => x.k === 'stop').reverse(), of = k => L.reduce((t, x) => t + stopParts(x)[k], 0); let s = Math.min(max, Math.max(0, of('s') - U.s)), p = Math.min(max - s, Math.max(0, of('p') - U.p)); const r = [];
  for (const x of L) { const v = stopParts(x), cs = Math.min(v.s, s), cp = Math.min(v.p, p); if (!(cs + cp > 0)) continue; s -= cs; p -= cp; r.push({ at: x.at, s: cs, p: cp }); x.a -= cs + cp; x.p = v.p - cp; x.hl = Math.min(Math.max(0, (Number(x.hl) || 0) - Math.min(cs, sumLess)), x.a - x.p); }
  return r; }
async function fitForgivenToCost(db, o, was, sg, onlyStop) {
  const L = listForgiven(sg), wv = Number(sg.waived) || 0, old = Math.max(0, wv - (Number((sg.m52d || {}).amt) || 0) - L.reduce((t, x) => t + Number(x.a), 0)); if (!L.length && !(old > 0)) return 0;
  const p = await chargedHealingPrice(db, o, parseJsonOr(o.data, {}) || {}), B = await measureSurgeryDifference(db, o, was, p), A = await measureSurgeryDifference(db, o, sg, p), z = String((sg.fx6z || {}).at || '');
  /* a plan confirmed again took the difference into its total (fx6z) and started a new one at 0: for what was forgiven before, only a cost below that total counts */
  const cash = x => Number(((x || {}).m52d || {}).amt) || 0, cdNow = cash(sg), cdLess = cash(was) - cdNow; /* the discount that went with the work */
  const under = Math.max(0, Math.max(0, -A.d) - Math.max(0, -B.d)), underH = Math.min(under, Math.max(0, B.sum - A.sum)), underO = under - underH;
  let cut = 0, stops = 0, roomH = Math.max(0, A.h - A.back), roomO = A.o; const S = L.map(x => Object.assign({}, x)), part = (v, now, then) => then > 0 && now < then ? Math.round(v * Math.max(0, now) / then) : v;
  const take = (x, h, r) => { const c = x.a - h - r; if (c > 0) { x.a = h + r; x.hl = h; cut += c; } return Math.max(0, c); };
  /* a correction that moves no amount takes nothing off: the change of the two parts may cancel out (a difference of 0 with work forgiven in it) */
  const moved = ['actual', 'prs', 'planned'].some(k => (Number(was[k]) || 0) !== (Number(sg[k]) || 0)) || A.d !== B.d || A.sum !== B.sum || cdLess !== 0;
  if (!onlyStop && moved) for (const x of S.filter(x => x.k !== 'stop')) { const h0 = Number(x.hl) || 0, r0 = x.a - h0;
    if (z && String(x.at) <= z) { const hb = Number(x.hb) || 0, ob = Number(x.ob) || 0; stops += take(x, part(h0, hb - underH, hb), part(r0, ob - underO, ob)); if (x.hb !== undefined) { x.hb = Math.max(0, hb - underH); x.ob = Math.max(0, ob - underO); } continue; }
    const g = healingReturnedBefore(sg, String(x.at)), hn = Math.max(0, A.h - g), hb = x.hb !== undefined ? x.hb : Math.max(0, B.h - g), ob = x.ob !== undefined ? x.ob : B.o;
    const h = Math.min(part(h0, hn, hb), roomH), r = Math.min(part(r0, A.o, ob), roomO); roomH -= h; roomO -= r; take(x, h, r); if (x.hb !== undefined) { x.hb = Math.min(hb, hn); x.ob = Math.min(ob, A.o); } }
  const named = await nameStopParts(db, o, was, S); let C = [];
  if (S.some(x => x.k === 'stop')) { const dB = planPartsAndProsthesisChange(o, was, B.d).dP, dA = planPartsAndProsthesisChange(o, sg, A.d).dP, fell = Math.max(0, B.d - dB - A.d + dA - cdLess) + Math.max(0, dB - dA) - cut;
    if (fell > 0) { const now = Object.assign({}, sg); lowerForgiven(now, S, cut, []); C = cutStopsToUnpaid(S, await unpaidWithoutStops(db, o, now), fell, Math.max(0, B.sum - A.sum)); const c = C.reduce((t, x) => t + x.s + x.p, 0); cut += c; stops += c; } }
  let less = 0; if (old > 0 && !onlyStop) { const atStop = /بخشش مانده هنگام/.test(String(sg.waiveNote || '')), cl = atStop ? cdLess : 0, used = S.filter(x => x.k !== 'stop').reduce((t, x) => t + x.a, 0), low = Math.max(0, B.d - A.d - cut - cl);
    less = Math.min(old, z || atStop ? (z ? Math.max(0, under - stops - Math.max(0, cl)) : low) : Math.max(0, Math.min(low, old + used - Math.max(0, A.d)))); }
  const all = cut + less; if (all) lowerForgiven(sg, S, all, C); else if (named) sg.wvLog = S; return all; }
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
