/* the healing abutments given as a refundable deposit: count, price, charge and return */
const getHealingDepositName = () => typeof HEALING_DEPOSIT_SERVICE !== 'undefined' ? HEALING_DEPOSIT_SERVICE : 'هیلینگ امانی'; /* the healing deposit is refunded on return: never discounted */
/* td4: every healing deposit line, the re-implant one («هیلینگ امانی · کاشت مجدد», finance/reimplant-half-tariff.js) too — that one only for a new
   record (K: clinicIncomeKeys of the plan; its work key's record), an older one was discounted and stays so */
const isHealingDepositLine = (l, K) => !!l && (l.name === getHealingDepositName() || (l.name === getReimplantServiceName(getHealingDepositName()) && (!K || K.has(String(String(l.wk || '').split('@')[1] || '').split('.')[0]))));

/* ---------- owner, 2026-12-14: healing abutments of «فقط پایه ایمپلنت» patients (h.iOnly) are charged as a refundable deposit
   - the surgery day records how many healings were closed (ses.hl, 0..99); the surgery amount takes hl × the plan's healing tariff (imp.ip.ioh,
     else settings prices.io_heal) instead of the plan (which shows it only as an estimate, outside the treatment cost);
   - accounting: the service «هیلینگ امانی» (clinic, a normal service) × hl at that tariff;
   - «عودت هیلینگ» (returnHealingDeposit, reception / consultant / accountant / manager): n returned healings ≤ closed − returned; the file's cost falls by
     n × the tariff (sg.hlBack, calculatePatientBalance) and whatever of it the patient had paid becomes an open refund (paid out by the accountant as any refund). ---------- */
const HEALING_DEPOSIT_SERVICE = 'هیلینگ امانی';
const parseHealingCount = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))); return Number.isFinite(n) ? Math.max(0, Math.min(99, n)) : 0; };
async function getHealingTariff(db, d) { const ip = (((d || {}).s || {}).imp || {}).ip || {}, a = parseTariffAmount(ip.ioh); if (a > 0) return a;
  try { const s = await readSettings(db); return parseTariffAmount((((s || {}).prices || {}).io_heal || {}).price) || 0; } catch (e) { return 0; } }
/* a surgery that charges healing for a plan without its own healing tariff keeps the tariff charged (the settings one, as the page took it) in the plan
   (imp.ip.ioh), so a later change of the settings moves neither the invoice, a corrected session nor the return. Returns the statements to run */
async function keepHealingPrice(db, o, sg) { const d = parseJsonOr(o.data, {}) || {}, im = (d.s || {}).imp; if (!im || typeof im !== 'object' || String((im.ip || {}).ioh == null ? '' : im.ip.ioh).trim() !== '' || !(summarizeHealingDeposit(sg).n > 0)) return [];
  const p = await getHealingTariff(db, d); return p > 0 ? [healingPriceIntoPlan(db, o.id, p)] : []; }
const healingPriceIntoPlan = (db, id, p) => db.prepare("UPDATE plans SET data=json_set(CASE WHEN json_type(data,'$.s.imp.ip')='object' THEN data ELSE json_set(data,'$.s.imp.ip',json('{}')) END,'$.s.imp.ip.ioh',?) WHERE id=? AND json_valid(data)").bind(String(p), id);
/* the price a return gives back: the plan's; a plan without one (a session recorded before keepHealingPrice): the newest «هیلینگ امانی» line of its
   surgery-day invoices; never invoiced: the settings */
async function chargedHealingPrice(db, o, d) { if (!(parseTariffAmount((((d.s || {}).imp || {}).ip || {}).ioh) > 0)) { await initFinance(db);
    for (const v of (await db.prepare("SELECT lines FROM fin_inv WHERE plan=? AND st='ok' ORDER BY day DESC, no DESC").bind(o.id).all()).results) { const L = parseJsonOr(v.lines, []) || [], one = nm => L.find(l => l && normalizeName(l.name) === normalizeName(nm));
      const l = one(HEALING_DEPOSIT_SERVICE), l2 = l ? null : one(getReimplantServiceName(HEALING_DEPOSIT_SERVICE)); if (l || l2) return l ? Number(l.price) || 0 : (Number(l2.price) || 0) * 2; } }
  return getHealingTariff(db, d); }
/* a plan without its own tariff whose healings were billed at another price than the settings of today (recorded before keepHealingPrice): the page has
   priced them all at today's — the price charged goes into the plan and a refreshed page sends the amount again. Returns an error to send back, or null */
async function chargedHealingPriceGuard(db, o) { const d = parseJsonOr(o && o.data, {}) || {}, im = (d.s || {}).imp, sg = parseJsonOr(o && o.surg, null); if (!im || typeof im !== 'object' || healingMarkOf(d) === '0' || !(summarizeHealingDeposit(sg).n > 0) || String((im.ip || {}).ioh == null ? '' : im.ip.ioh).trim() !== '') return null;
  const p = await chargedHealingPrice(db, o, d); if (!(p > 0) || p === await getHealingTariff(db, d)) return null;
  await db.batch([healingPriceIntoPlan(db, o.id, p), bumpQueueVersion(db)]); return { ok: false, error: 'تعرفه‌ی هیلینگ بعد از جراحی این بیمار عوض شده است؛ ' + REFRESH_AND_RETRY_ERROR }; }
/* a corrected / removed session cannot leave fewer healings than the patient has already returned (their money went back) */
function healingBelowReturned(sg, oldSes, ses) { const c = ses ? { hl: ses.hl, hlk: ses.hlk, imp: ses.imp } : {}; cleanSessionHealing(c); const I = summarizeHealingDeposit(sg), n = I.n - parseHealingCount(oldSes.hl) + parseHealingCount(c.hl);
  return n < I.n && n < I.ret ? { ok: false, error: 'برای این بیمار عودت ' + I.ret + ' هیلینگ ثبت شده است؛ تعداد هیلینگ جراحی کمتر از آن ثبت نمی‌شود.' } : null; }
function summarizeHealingDeposit(sg) { const S = (sg && Array.isArray(sg.sessions)) ? sg.sessions : []; let n = 0; for (const x of S) if (x && !x.arc && x.hl != null) n += parseHealingCount(x.hl);
  const ret = Math.max(0, Number(sg && sg.hlRet) || 0); return { n, ret, out: Math.max(0, n - ret), back: Math.max(0, Number(sg && sg.hlBack) || 0) }; }
/* the surgery session keeps a clean count. td3 (owner, 2026-12-20): the surgery day ticks, base by base, the ones closed with a healing (ses.hlk = their
   teeth; each one an implant of the session whose cover is a healing, ht heal / chl); the rest are cover screws and get the uncovery booking. ses.hl is
   the number ticked. A session sent without the ticks (an older page or a session queued offline before) keeps its typed count. */
const isHealingCover = ht => ht === 'heal' || ht === 'chl';
/* td4 (owner, 2026-12-21): the base's cover / healing as the surgery day names it (cover / heal / chl / none) — one label table for the Excel reports */
const BASE_COVER_LBL = { cover: 'کاور', heal: 'هیلینگ', chl: 'کاستومایز هیلینگ', none: 'بدون کاور و هیلینگ' };
const baseCoverLabel = ht => BASE_COVER_LBL[ht] || 'کاور';
function cleanSessionHealing(ses) { if (!ses || typeof ses !== 'object') return;
  if (Array.isArray(ses.hlk)) { const imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {};
    ses.hlk = [...new Set(ses.hlk.map(String))].filter(k => /^[UL][RL]\d$/.test(k) && imp[k] && isHealingCover(imp[k].ht)).slice(0, 40); ses.hl = ses.hlk.length; return; }
  if (ses.hl == null || ses.hl === '') delete ses.hl; else ses.hl = parseHealingCount(ses.hl); }
/* td4 #4 (owner, 2026-12-21): a plan with «هزینه هیلینگ» not ticked (imp.ip.hlc '0') charges no healing: a session sent with healings anyway (an older
   page, a session queued offline) is recorded with none, and n × the plan's healing tariff (n = the bases the server itself finds ticked with a healing
   cover) comes off the amount the page added them to. When that page also took the cash discount off them, its rounding cannot be undone exactly here:
   the save is refused (nothing recorded; the page keeps its draft) and a refreshed page sends the session without healing. '1' and no mark keep the
   rules above. Returns an error to send back, or null. */
const REFRESH_AND_RETRY_ERROR = 'صفحه را تازه کنید و دوباره ثبت کنید.';
async function dropUnchargedHealing(db, o, req) { const ses = req && req.session; if (!o || !ses || typeof ses !== 'object') return null;
  const d = parseJsonOr(o.data, {}) || {}; if (String(((((d.s || {}).imp) || {}).ip || {}).hlc) !== '0') return null;
  const c = { hl: ses.hl, hlk: ses.hlk, imp: ses.imp }; cleanSessionHealing(c); const n = c.hl == null || c.hl === '' ? 0 : parseHealingCount(c.hl);
  if (!n) { ses.hl = 0; ses.hlk = []; return null; }
  if (Number(req.cq) > 0 || isCashDiscountActive(d, Number(o.total) || 0)) return { ok: false, error: REFRESH_AND_RETRY_ERROR };
  const a = healingUnitPrices({ sessions: [Object.assign({}, c, { rh: ses.rh })] }, await getHealingTariff(db, d)).reduce((t, x) => t + x, 0), v = /* re-implant: a healing charged at half, as on the invoice and the return */ Math.round(Number(toEnglishDigits(String(req.actual == null ? '' : req.actual))));
  ses.hl = 0; ses.hlk = []; if (a > 0 && req.actual !== '' && req.actual != null && Number.isFinite(v)) req.actual = Math.max(0, v - a); return null; }
/* td4: once a surgery session has recorded healing for the plan, its «هزینه هیلینگ» mark (imp.ip.hlc) stays: changing it would move the healing between
   the plan total and the surgery day again (and a return already given back would be credited twice). save / confirm / toConsult / undecided */
const HEALING_MARK_LOCKED_ERROR = 'برای این بیمار در روز جراحی هیلینگ ثبت شده است؛ تیک «هزینه هیلینگ» طرح دیگر عوض نمی‌شود.';
const healingMarkOf = d => { const v = String(((((d || {}).s || {}).imp || {}).ip || {}).hlc == null ? '' : d.s.imp.ip.hlc); return v === '1' || v === '0' ? v : ''; };
async function healingMarkGuard(db, req) { const rec = req && req.record; if (!rec || !rec.id || !rec.data || typeof rec.data !== 'object') return null;
  const o = await getRow(db, String(rec.id)); if (!o) return null; const sg = parseJsonOr(o.surg, null);
  if (!sg || !(sg.sessions || []).some(x => x && x.hl != null && x.hl !== '' && parseHealingCount(x.hl) > 0)) return null;
  return healingMarkOf(parseJsonOr(o.data, {}) || {}) === healingMarkOf(rec.data) ? null : { ok: false, error: HEALING_MARK_LOCKED_ERROR }; }
/* td3 (owner, 2026-12-20): a return is recorded once the surgery cost is in the file (the surgery finished or stopped; not during a surgery course) —
   before that the healings are not owed yet, so taking them off would leave the file in credit */
const healingOwedInFile = (o, sg) => sg && sg.diff !== undefined && sg.diff !== null && Number.isFinite(Number(sg.diff)) && !['surgery', 'surgpart'].includes(o.queue);

/* the balance: returned healings are not owed */
/* an open surgery cost difference falls by the healings returned since it was last settled, each return once (hlLog.off); also asked before a settlement
   or a netting, for returns recorded before this rule. When the cost changed after such an earlier return (last), the difference open now may be other
   work: a return whose money went back, or one after a settlement, is not taken off it. Returns the difference still open */
async function healingOffDiff(db, id, sg) { let open = (Number(sg.diff) || 0) - (Number(sg.settledDiff) || 0);
  const L = (Array.isArray(sg.hlLog) ? sg.hlLog : []).filter(x => x && x.off === undefined); if (!L.length) return open;
  const back = new Set((await db.prepare("SELECT at FROM refunds WHERE plan=? AND id LIKE 'rfhl-%'").bind(id).all()).results.map(r => r.at));
  const T = [sg.finishedAt, (sg.fx4ac || {}).at, ...(Array.isArray(sg.fx7net) ? sg.fx7net : []).map(y => y && y.at)]; (sg.sessions || []).forEach(s => { if (s) T.push((s.edited || {}).at, ...Object.values(s.imp || {}).flatMap(m => m && Array.isArray(m.rpLog) ? m.rpLog.map(y => y && y.at) : [])); });
  const last = T.map(t => String(t || '')).sort().pop();
  for (const x of L) { const at = String(x.at || ''); x.off = open > 0 && at > String(sg.settledAt || '') && !(last > at && (sg.settledAt || back.has(x.at))) ? Math.min(open, Math.max(0, Number(x.a) || 0)) : 0;
    if (x.off) { sg.settledDiff = (Number(sg.settledDiff) || 0) + x.off; open -= x.off; } }
  return open; }

/* once per database: an open settlement whose healings were returned before returns came off the difference (hlLog without off): its open difference falls
   by them now, as at a return today, so the settlement list and sheet ask for what is really left */
async function healingOffOnce(db) { if (await kvGet(db, 'hlOffOnce')) return;
  for (const o of (await db.prepare("SELECT * FROM plans WHERE settle='pending' AND surg LIKE '%\"hlLog\"%'").all()).results) { const sg = parseJsonOr(o.surg, null) || {}, n = sg.settledDiff, open = await healingOffDiff(db, o.id, sg); if (sg.settledDiff === n) continue;
    const L = sg.hlLog[sg.hlLog.length - 1] || {}, done = open === 0; if (done) { sg.settledAt = L.at || nowIso(); sg.settleNote = 'عودت هیلینگ'; sg.settleBy = L.by || ''; }
    await db.batch([db.prepare("UPDATE plans SET surg=?, settle=? WHERE id=? AND settle='pending' AND surg=?").bind(JSON.stringify(sg), done ? 'done' : 'pending', o.id, o.surg), bumpQueueVersion(db)]); }
  await db.batch([kvSet(db, 'hlOffOnce', JSON.stringify({ at: nowIso() }))]); }
async function returnHealingDeposit(db, req, role) {
  if (!['staff', 'consultant', 'accountant', 'manager'].includes(role)) return { ok: false, error: 'عودت هیلینگ با پذیرش، مشاور یا حسابدار است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const sg = parseJsonOr(o.surg, {}) || {}, d = parseJsonOr(o.data, {}) || {}, I = summarizeHealingDeposit(sg);
  if (req.op === 'info') return { ok: true, ...I, p: await chargedHealingPrice(db, o, d) };
  const n = parseHealingCount(req.n); if (!n) return { ok: false, error: 'تعداد هیلینگ برگشتی را وارد کنید.' };
  if (n > I.out) return { ok: false, error: I.out ? 'فقط ' + I.out + ' هیلینگ برگشت‌نشده دارد.' : 'هیلینگ برگشت‌نشده‌ای ثبت نشده است.' };
  const p = await chargedHealingPrice(db, o, d); if (!p) return { ok: false, error: 'تعرفه‌ی هیلینگ (در طرح یا تنظیمات) خالی است.' };
  if (!healingOwedInFile(o, sg)) return { ok: false, error: 'هزینه‌ی جراحی این بیمار هنوز بسته نشده؛ عودت هیلینگ بعد از پایان جراحی ثبت می‌شود.' };
  const by = trimToLength(req.by, 60), now = nowIso(), a = healingUnitPrices(sg, p).slice(I.ret, I.ret + n).reduce((t, x) => t + x, 0) || n * p; /* re-implant: a healing charged at half gives back half */
  /* td3 (owner, 2026-12-20): «بیمار بعد از عودت بدهکار نشود» — the healings were billed on the surgery day's invoice (receivable of the patient), so the
     return takes the same amount back off the patient's account (clinic income back); the refund then pays out what he had paid, and his account ends at 0 */
  const fv = buildVoucherStatements(db, { day: tehranDay(), desc: 'عودت ' + n + ' هیلینگ امانی — ' + (o.name || ''), src: 'hlr', ref: o.id + ':' + (I.ret + n), by: by || 'پذیرش',
    lines: [{ acc: '4101', dr: a, note: 'عودت هیلینگ امانی' }, { acc: '1106', cr: a, party: partyOfPlan(o.id), pname: o.name || '' }] }, await readAccountingSettings(db));
  if (fv.error) return { ok: false, error: fv.error };
  sg.hlRet = I.ret + n; sg.hlBack = I.back + a; sg.hlLog = (Array.isArray(sg.hlLog) ? sg.hlLog : []).concat([{ at: now, n, p, a, by }]).slice(-50);
  let settle = o.settle || ''; if (await healingOffDiff(db, o.id, sg) === 0 && settle === 'pending') { settle = 'done'; sg.settledAt = now; sg.settleNote = 'عودت هیلینگ'; sg.settleBy = by; } /* nothing left of the difference = settled */
  const b = await loadPatientBalance(db, Object.assign({}, o, { surg: JSON.stringify(sg) })), rf = Math.min(a, Math.max(0, b.credit || 0));
  const q = [db.prepare('UPDATE plans SET surg=?, settle=? WHERE id=?').bind(JSON.stringify(sg), settle, o.id), ...fv.ops, bumpQueueVersion(db)]; let rid = '';
  if (rf > 0) { rid = 'rfhl-' + o.id.slice(0, 40) + '-' + Date.now().toString(36);
    q.unshift(db.prepare('INSERT INTO refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(rid, o.id, o.name || '', rf, 'عودت ' + n + ' هیلینگ امانی', 'open', by, now, '', '', '', now)); }
  await db.batch(q);
  return { ok: true, n, p, amount: a, refund: rf, rid, ...summarizeHealingDeposit(sg) };
}

/* the service «هیلینگ امانی» exists in every database: clinic income, price = settings «هیلینگ · هر واحد» (the line itself carries the plan tariff) */
let HEALING_SERVICE_READY = false;
async function ensureHealingDepositService(db) { if (HEALING_SERVICE_READY) return; try {
  const sv = (await db.prepare('SELECT id, name, ord FROM fin_svc').all()).results;
  if (!sv.some(x => normalizeName(x.name) === normalizeName(HEALING_DEPOSIT_SERVICE))) { const p = await getHealingTariff(db, {}), ord = Math.max(0, ...sv.map(x => Number(x.ord) || 0)) + 1;
    await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svtd1hl', HEALING_DEPOSIT_SERVICE, 's', p, 'clinic', ord).run(); }
  HEALING_SERVICE_READY = true; } catch (e) { console.error('td1 hl', e && e.message); } }
