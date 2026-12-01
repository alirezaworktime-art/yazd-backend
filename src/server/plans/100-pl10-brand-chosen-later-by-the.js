/* ---- pl10 (owner, 2026-11-05): brand chosen later by the patient (reception sets it, terms of the consultant, amounts of that brand);
   «۷۰٪ نقد، بقیه روز قالب‌گیری» (opt 3, % of the whole plan before surgery); referral to the surgeon locked until the surgery part is
   settled — only the consultant or the manager can allow it with a reason. ---- */
const PL10_B = ['ir', 'ko', 'it', 'sw', 'rt'];
const pl10Opt3 = d => d && d.pay && String(d.pay.opt) === '3';
const pl10Pct = d => { const v = Number(toEnD(String((d && d.pay && d.pay.c3) || '')).replace(/[^\d.]/g, '')); return v > 0 && v <= 100 ? v : 70; };
/* opt 3: before surgery / discharge only the agreed % of the whole plan is asked for */
/* this rule (the pl10 part of fx4Short) is inside the single fx4Short definition (finance/053); since o3s it only answers when the o3s calculation fails */
/* referral to the surgeon: reception cannot go on with a short payment; the consultant / manager allow it (fx4ok) */
/* this check is the pl10 part of the single fx4Gate definition (finance/053) */
/* reception cannot allow a referral to the surgeon without settlement: checked first in the single fx4Allow definition (finance/053) */
/* ---- fa1 J (audit integrity/1, balance/0, balance/5, integrity/4): the three changes reception (or the consultant) makes to a confirmed plan —
   pl10Brand, q7Plan (plans/119), m50PayMode (finance/164) — no longer store whatever total the page sends. The plan form's price calculation lives
   in the page, so the server redoes what the stored plan allows and refuses every other amount: the cash discount (the page's rule: the plan's
   percent or 5, only with 100% cash, rounded like the page), brand tariff x implants, and for another plan the amounts that the consultant's
   confirmation stored (data.q7t). A lower total may not fall under what the patient has paid. Each action writes the total before and after to
   the history, moves the version (data.updatedAt) and keeps «آخرین مبلغ پذیرفته‌شده» (data.ctot, written at data.ctotAt) in step. ---- */
const J1_BAD = 'مبلغ طرح با حساب سرور نمی‌خواند؛ صفحه را تازه کنید. اگر باز هم ثبت نشد، مشاور طرح را دوباره تأیید کند.';
const J1_PAID = 'بیمار بیشتر از مبلغ تازه‌ی طرح پرداخته است؛ این تغییر را مشاور در فرم طرح ثبت کند.';
const J1_NOQ = 'مبلغ این طرح در سرور ثبت نشده است؛ مشاور طرح را یک بار دیگر تأیید کند، بعد طرح را انتخاب کنید.';
const j1Num = v => Number(toEnD(String(v == null ? '' : v)).replace(/[^\d]/g, '')) || 0; /* the page's num() */
const j1Rnd = v => v >= 1e6 ? Math.round(v / 1e6) * 1e6 : Math.round(v); /* the page's rnd(): a discount of a million or more is rounded to the million */
const j1Blank = v => v === undefined || v === null || String(v).trim() === '';
const j1Pct = pay => pay.disc === undefined || String(pay.disc).trim() === '' ? 5 : Math.min(100, j1Num(pay.disc)); /* the page's discPct() */
/* the page's discOn() from the stored plan: a discount percent and 100% cash (a typed cash amount that covers the total, or cs / cp = 100) */
function j1DiscOn(d, total) {
  const p = (d && d.pay) || {}; if (!(j1Pct(p) > 0)) return false;
  if (!j1Blank(p.cash)) return j1Num(p.cash) >= total;
  const cs = j1Blank(p.cs) ? (p.opt === '1' ? 30 : 50) : Math.min(100, j1Num(p.cs)), cp = j1Blank(p.cp) ? 30 : Math.min(100, j1Num(p.cp));
  return cs >= 100 && (cp >= 100 || !(d.parts && Number(d.parts.P) > 0));
}
/* the amounts g that give t after the cash discount (the discount is rounded, so two neighbours can fit) */
function j1Undisc(t, pct) {
  if (!(pct > 0)) return [t]; if (pct >= 100) return [];
  const g0 = t / (1 - pct / 100), k0 = Math.round((g0 - t) / 1e6), out = [];
  for (let k = Math.max(1, k0 - 2); k <= k0 + 2; k++) { const g = t + k * 1e6; if (g - j1Rnd(g * pct / 100) === t) out.push(g); }
  for (let g = Math.round(g0) - 2; g <= Math.round(g0) + 2; g++) if (g - j1Rnd(g * pct / 100) === t && !out.includes(g)) out.push(g);
  return out;
}
/* implants of one stored plan that are priced with the plan's brand (implant row + overdenture bases, counted like the page); sp = selected
   teeth with a «موارد خاص» row, which the page may price apart; bp = the brand tariffs stored in the plan */
function j1Imp(S) {
  const x = (S && S.imp) || {}, arr = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]), tooth = k => /^[UL][RL]\d$/.test(k);
  let jc = { U: j1Num((x.jc || {}).U), L: j1Num((x.jc || {}).L) }, teeth = arr(x.sel).filter(tooth); const c0 = j1Num(x.cnt);
  if (c0 && !jc.U && !jc.L) { jc = { U: Math.min(14, c0), L: c0 > 14 ? Math.min(14, c0 - 14) : 0 }; teeth = []; }
  const tj = j => teeth.filter(k => k[0] === j).length; let n = 0;
  ['U', 'L'].forEach(j => { n += jc[j] ? (x.lock ? jc[j] : Math.min(14, jc[j] + tj(j))) : tj(j); });
  const sp = {}; if (x.ip && x.ip.m43) (Array.isArray(x.sp) ? x.sp : []).forEach(r => { if (r && tooth(r.k) && teeth.includes(r.k) && !jc[r.k[0]]) sp[r.k] = 1; });
  n += arr(((S && S.ovd) || {}).sel).reduce((a, k) => a + j1Num(String(k).split(':')[1]), 0);
  return { n, sp: Object.keys(sp).length, bp: x.bp || {} };
}
/* the totals the page can reach when brand b replaces «برند بعداً» (priced with the cheapest brand) on a plan of total t0:
   t0 + implants x (tariff of b - cheapest tariff), under the plan's own «تخفیف کلی» percent and cash discount. A brand the stored plan has no
   tariff for (plans older than that brand) is priced like the page does: today's tariff of the settings, Root 21,000,000 when that is empty */
function j1BrandTotals(d, t0, b, fb) {
  const I = j1Imp(d.s), bp = k => j1Num(I.bp[k] !== undefined ? I.bp[k] : ((fb && fb[k]) || (k === 'rt' ? 21000000 : 0))), lo = Math.min(...PL10_B.map(bp)), pay = d.pay || {}, pct = j1Pct(pay), on = j1DiscOn(d, t0);
  const gv = Number(toEnD(String(pay.gdv == null ? '' : pay.gdv)).replace(/[^\d.]/g, '')) || 0, gp = gv && pay.gdm === 'p' ? Math.min(100, gv) : 0, list = [];
  for (const g0 of (on ? j1Undisc(t0, pct) : [t0])) for (let k = 0; k <= I.sp; k++) {
    const dl = Math.max(0, I.n - k) * (bp(b) - lo), g1 = g0 + dl - Math.round(dl * gp / 100), t1 = g1 - j1Rnd(g1 * pct / 100);
    list.push(on && (j1Blank(pay.cash) || j1Num(pay.cash) >= t1) ? t1 : g1);
  }
  return { list, slack: gp ? 2 : 0 };
}
/* the amount of plan no. i + 1 with brand b that the consultant's confirmation stored (data.q7t); 0 = not stored */
function j1Sheet(d, i, b) { const q = Array.isArray(d.q7t) ? d.q7t[i] : null; return q && q.t && Number(q.t[b]) > 0 ? Number(q.t[b]) : 0; }
/* confirm: the amounts of the plans the patient may still choose («ارجاع به پذیرش»), as the consultant's page sent them — one entry per plan */
function j1SheetIn(q, d) {
  const n = d ? 1 + ((Array.isArray(d.sx) && d.sx.length) ? d.sx.length : (d.s2 ? 1 : 0)) : 0;
  if (!Array.isArray(q) || q.length < 2 || q.length > 12 || q.length !== n || !(d.pay && d.pay.plater)) return null;
  const N = v => { const m = Math.round(Number(v)); return Number.isFinite(m) && m >= 0 && m < 1e13 ? m : 0; };
  return q.map(x => { const o = { t: {} }; PL10_B.forEach(k => { if (x && x.t && x.t[k] != null) o.t[k] = N(x.t[k]); }); return o; });
}
/* «آخرین مبلغ پذیرفته‌شده» of a plan with an open edit: data.ctot — but rows written before fa1 J kept the older amount there when reception
   changed the total after the confirmation; the two parts were rewritten by that change and add up to the amount the patient accepted */
function j1Ctot(d) {
  const c = Number(d.ctot) || 0, p = d.pay || {}, a = [p.m50At, p.blAt, p.plAt].filter(x => typeof x === 'string' && x).sort().pop();
  if (!a || d.ctotAt || !d.parts || !(d.fx4chg && String(d.fx4chg.at || '') > a)) return c;
  const s = (Number(d.parts.S) || 0) + (Number(d.parts.P) || 0); return s > 0 ? s : c;
}
/* the three actions: version and accepted amount follow the new total (called before the parts / pay marks of d are rewritten).
   The version is the page's clock at the last save, which may be ahead of the server: it only ever moves forward */
function j1Step(d, old, total, now) {
  { const v = String(d.updatedAt || ''), t = Date.parse(v); d.updatedAt = now > v || !Number.isFinite(t) ? now : new Date(t + 1).toISOString(); }
  if (d.ctot == null) return;
  const acc = d.fx4chg ? j1Ctot(d) : old; d.ctot = acc === old ? total : acc; d.ctotAt = now; /* an open edit with its own new total: the accepted amount stays */
}
/* a lower total may not make (more of) what the patient paid, less refunds, stand above the plan */
async function j1Under(db, o, total) {
  if (!(total < (Number(o.total) || 0))) return false;
  const b0 = await fx4Bal(db, o), b1 = await fx4Bal(db, Object.assign({}, o, { total })); return b1.credit > b0.credit;
}
/* reception (or the consultant) records the brand the patient chose later */
async function pl10Brand(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const d = parse(o.data, {}) || {}; if (!(d.pay && d.pay.blater && d.brand === 'ref')) return { ok: false, error: 'برند این بیمار قبلاً تعیین شده است.' };
  const b = String(req.brand || ''); if (!PL10_B.includes(b)) return { ok: false, error: 'برند را انتخاب کنید.' };
  const N = v => Math.round(Number(v)), total = N(req.total), S0 = N(req.parts && req.parts.S), P0 = N(req.parts && req.parts.P);
  if (![total, S0, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13) || !total) return { ok: false, error: 'مبلغ طرح درست نیست.' };
  /* fa1 J: only the amount of this brand — the one the confirmation stored, else the old total + implants x the tariff difference */
  const old = Number(o.total) || 0, sh = j1Sheet(d, 0, b), bt = sh ? null : j1BrandTotals(d, old, b, (((await settings(db)).prices || {}).imp || {}).bp);
  if (sh ? total !== sh : !bt.list.some(v => Math.abs(v - total) <= bt.slack)) return { ok: false, error: J1_BAD };
  if (await j1Under(db, o, total)) return { ok: false, error: J1_PAID };
  const now = nowIso(), who = (req._user && req._user.name) || ({ staff: 'منشی', consultant: 'مشاور' })[role];
  j1Step(d, old, total, now);
  d.brand = b; d.pay.blater = 0; d.pay.blBy = tcut(who, 60); d.pay.blAt = now;
  if (S0 + P0 > 0) { const s2 = Math.round(S0 * total / (S0 + P0)); d.parts = { S: s2, P: total - s2 }; }
  if (pl10Opt3(d) && req.cash != null) { const c = N(req.cash); if (Number.isFinite(c) && c >= 0 && c <= total) d.pay.cash = String(c); }
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, tcut(who, 60), role, 'pl10Brand', 'fin', 'برند بیمار انتخاب شد', tcut('برند ' + ({ ir: 'ایرانی', ko: 'کره‌ای', it: 'ایتالیایی', sw: 'سوئیسی', rt: 'Root' })[b] + ' · جمع طرح از ' + old + ' به ' + total, 300)), bump(db)]);
  return { ok: true, brand: b, total, was: old };
}
STAFF_ACTIONS.pl10Brand = 1;
/* reception: the remaining 30 % (opt 3) shows on the impression appointment */
queue0 = (orig => async function (db, v, sv, role, td) {
  const r = await orig.apply(this, arguments);
  if (role === 'staff' && r && r.ok) { try {
    const A = (Array.isArray(r.appts) ? r.appts : []).filter(a => a && a.plan && a.kind === 'impr' && a.st === 'set' && a.day >= td);
    const M = {}; for (const id of [...new Set(A.map(a => a.plan))].slice(0, 100)) { const o = await getRow(db, id); if (!o || !['confirmed', 'modified'].includes(o.status)) continue; const d = parse(o.data, {}) || {}; if (!pl10Opt3(d)) continue; const s = await fx4Short(db, o, 'deliv'); if (s > 0) M[id] = s; }
    A.forEach(a => { if (M[a.plan]) a.owe = M[a.plan]; });
  } catch (e) { console.error('pl10 owe', e && e.message); } }
  return r;
})(queue0);

