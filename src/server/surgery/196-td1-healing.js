/* ---------- td1 #16 (owner, 2026-12-14): healing abutments of «فقط پایه ایمپلنت» patients (h.iOnly) are charged as a refundable deposit
   - the surgery day records how many healings were closed (ses.hl, 0..99); the surgery amount takes hl × the plan's healing tariff (imp.ip.ioh,
     else settings prices.io_heal) instead of the plan (plan/cl15-healing.js: the plan shows it only as an estimate, outside the treatment cost);
   - accounting: the service «هیلینگ امانی» (clinic, a normal service, finance/044) × hl at that tariff;
   - «عودت هیلینگ» (hlReturn, reception / consultant / accountant / manager): n returned healings ≤ closed − returned; the file's cost falls by
     n × the tariff (sg.hlBack, fx4BalCalc) and whatever of it the patient had paid becomes an open refund (paid out by the accountant as any refund). ---------- */
const TD1_HL = 'هیلینگ امانی';
const td1HlN = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))); return Number.isFinite(n) ? Math.max(0, Math.min(99, n)) : 0; };
async function td1HlP(db, d) { const ip = (((d || {}).s || {}).imp || {}).ip || {}, a = td1Num(ip.ioh); if (a > 0) return a;
  try { const s = await settings(db); return td1Num((((s || {}).prices || {}).io_heal || {}).price) || 0; } catch (e) { return 0; } }
function td1HlInfo(sg) { const S = (sg && Array.isArray(sg.sessions)) ? sg.sessions : []; let n = 0; for (const x of S) if (x && !x.arc && x.hl != null) n += td1HlN(x.hl);
  const ret = Math.max(0, Number(sg && sg.hlRet) || 0); return { n, ret, out: Math.max(0, n - ret), back: Math.max(0, Number(sg && sg.hlBack) || 0) }; }
/* the surgery session keeps a clean count */
{ const _s = surgSave; surgSave = async function (db, req) { try { if (req && req.session && typeof req.session === 'object') { if (req.session.hl == null || req.session.hl === '') delete req.session.hl; else req.session.hl = td1HlN(req.session.hl); } } catch (e) { } return _s.apply(this, arguments); }; }
/* the balance: returned healings are no longer owed */
{ const _b = fx4BalCalc; fx4BalCalc = function (o) { const r = _b.apply(this, arguments); try { const sg = typeof (o && o.surg) === 'string' ? (parse(o.surg, {}) || {}) : ((o && o.surg) || {}), hb = Math.max(0, Number(sg.hlBack) || 0);
  if (hb && r && !r.lost) { r.total -= hb; r.rest -= hb; r.credit = r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen); r.hlBack = hb; } } catch (e) { } return r; }; }
async function hlReturn(db, req, role) {
  if (!['staff', 'consultant', 'accountant', 'manager'].includes(role)) return { ok: false, error: 'عودت هیلینگ با پذیرش، مشاور یا حسابدار است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const sg = parse(o.surg, {}) || {}, d = parse(o.data, {}) || {}, I = td1HlInfo(sg);
  if (req.op === 'info') return { ok: true, ...I, p: await td1HlP(db, d) };
  const n = td1HlN(req.n); if (!n) return { ok: false, error: 'تعداد هیلینگ برگشتی را وارد کنید.' };
  if (n > I.out) return { ok: false, error: I.out ? 'فقط ' + I.out + ' هیلینگ برگشت‌نشده دارد.' : 'هیلینگ برگشت‌نشده‌ای ثبت نشده است.' };
  const p = await td1HlP(db, d); if (!p) return { ok: false, error: 'تعرفه‌ی هیلینگ (در طرح یا تنظیمات) خالی است.' };
  const by = tcut(req.by, 60), now = nowIso(), a = n * p;
  sg.hlRet = I.ret + n; sg.hlBack = I.back + a; sg.hlLog = (Array.isArray(sg.hlLog) ? sg.hlLog : []).concat([{ at: now, n, p, a, by }]).slice(-50);
  await db.prepare('UPDATE plans SET surg=? WHERE id=?').bind(JSON.stringify(sg), o.id).run();
  const b = await fx4Bal(db, await getRow(db, o.id)), rf = Math.min(a, Math.max(0, b.credit || 0));
  const q = [bump(db)]; let rid = '';
  if (rf > 0) { rid = 'rfhl-' + o.id.slice(0, 40) + '-' + Date.now().toString(36);
    q.unshift(db.prepare('INSERT INTO refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(rid, o.id, o.name || '', rf, 'عودت ' + n + ' هیلینگ امانی', 'open', by, now, '', '', '', now)); }
  await db.batch(q);
  return { ok: true, n, p, amount: a, refund: rf, rid, ...td1HlInfo(sg) };
}
STAFF_ACTIONS.hlReturn = 1; DOC_ACTIONS.hlReturn = 1; ACC_ACTIONS.hlReturn = 1; MGR_ACTIONS.hlReturn = 1;
{ const _arhl = arc6Route; arc6Route = async function (db, req, role) { if (req && req.action === 'hlReturn') return req.op === 'info' ? hlReturn(db, req, role) : once(db, req.sendId, () => hlReturn(db, req, role), 'hlReturn'); return _arhl.apply(this, arguments); }; }
/* the service «هیلینگ امانی» exists in every database: clinic income, price = settings «هیلینگ · هر واحد» (the line itself carries the plan tariff) */
let TD1_HL_READY = false;
async function td1HlInit(db) { if (TD1_HL_READY) return; try {
  const sv = (await db.prepare('SELECT id, name, ord FROM fin_svc').all()).results;
  if (!sv.some(x => normN(x.name) === normN(TD1_HL))) { const p = await td1HlP(db, {}), ord = Math.max(0, ...sv.map(x => Number(x.ord) || 0)) + 1;
    await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svtd1hl', TD1_HL, 's', p, 'clinic', ord).run(); }
  TD1_HL_READY = true; } catch (e) { console.error('td1 hl', e && e.message); } }
{ const _m43hl = m43Init; m43Init = async function (db) { await _m43hl.apply(this, arguments); await td1HlInit(db); }; }
