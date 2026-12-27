/* uncovering of implants: its units and fee, the due date, and recording the uncovered teeth */
/* audit2 #1: the uncover fee (pay.unc per implant unit, m11 on the page: sections imp / aox / ovd) of the units in the sessions minus the units of
   the plan, after the cash discount the tablet applied (cq %). Units are counted as the page's qty(): implants = teeth (or the typed count per jaw),
   All on X / overdenture = the number in each chosen chip («U:4»). */
function getUncoverCostAdjustment(d, sessions, cq) {
  const unc = parseDecimalOrZero(d && d.pay && d.pay.unc); if (!unc) return 0;
  const done = (sessions || []).reduce((a, s) => a + sessionUncoveryUnits(s, s && s.s), 0), plan = uncoveryUnits(d && d.s);
  return Math.round((done - plan) * unc * (1 - (Number(cq) || 0) / 100));
}
const parseDecimalOrZero = v => { const x = Number(toEnglishDigits(v).replace(/[^\d.]/g, '')); return Number.isFinite(x) ? x : 0; };
/* the implant units of a plan / session view S, as the page's qty() counts them for the uncover fee (m11: sections imp / aox / ovd): implants = the
   teeth (or the typed count per jaw), All on X / overdenture = the number in each chosen chip («U:4»). onlyTeeth (optional): the implant teeth that
   count (a session whose repeated tooth was taken off by dropRepeatedWorks keeps its teeth in imp only) */
function uncoveryUnits(S, onlyTeeth) { let q = 0; if (!S || typeof S !== 'object') return 0;
  const on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [];
  const im = S.imp; if (im && typeof im === 'object') { const k = on(im.sel).filter(t => !onlyTeeth || onlyTeeth.includes(t)), jc = im.jc || {}; ['U', 'L'].forEach(j => { q += parseDecimalOrZero(jc[j]) || k.filter(t => new RegExp('^' + j + '[RL]\\d$').test(t)).length; }); }
  ['aox', 'ovd'].forEach(id => { const x = S[id]; if (x && typeof x === 'object') on(x.sel).forEach(k => { q += parseDecimalOrZero(String(k).split(':')[1]); }); });
  return q; }
/* owner (2026-12-21): a session saved with ucv: 1 has uncovery only on its cover bases — a base recorded with a healing, a custom healing or
   neither (ses.imp[k].ht heal / chl / none) takes none. A session saved before (no ucv) keeps uncovery on every unit, as it was billed. */
/* ses.ucn (owner, 2026-12-23): the number typed by the assistant or reception replaces that count, for the patient's cost and the invoice only (never the
   uncovery works, visits or the doctor's share). In a session without its same-day repeats it is charged as typed (ses.rpo, dropRepeatedWorks); in a file on the earlier count a tooth
   taken off as a repeat (onlyTeeth) comes off it too */
function sessionUncoveryUnits(ses, S, onlyTeeth) { const a = coverBaseUnits(ses, S, onlyTeeth); if (!ses || ses.ucn == null || ses.ucn === '') return a; if (Number(ses.rpo)) return parseHealingCount(ses.ucn);
  return Math.max(0, parseHealingCount(ses.ucn) - (onlyTeeth ? coverBaseUnits(ses, S) - a : 0)); }
/* the sections S without the implant bases of these teeth: the tooth itself, or one off the number of its jaw in All on X and overdenture (the page: takeBasesOff) */
function withoutImplantBases(S, teeth) { const T = Object.assign({}, S), on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [];
  ['imp', 'aox', 'ovd'].forEach(id => { const x = T[id]; if (!x || typeof x !== 'object') return; let sel = on(x.sel); teeth.filter(k => sel.includes(k)).forEach(k => { sel = sel.filter(z => z !== k); if (id === 'imp') return;
    const j = k[0] === 'U' ? '0' : '1', c = sel.find(z => z.split(':').length > 1 && z.split(':')[0] === j), n = c ? parseDecimalOrZero(c.split(':')[1]) - 1 : 0; if (c) sel = sel.filter(z => z !== c).concat(n > 0 ? [j + ':' + n] : []); });
    T[id] = Object.assign({}, x, { sel }); });
  return T; }
/* the session as its uncovery is charged: without the repeats of an earlier session of its day (dropRepeatedWorks), in a file that charges a repeated work once, and without the bases placed
   before beside a re-implanted one (listBasesPlacedBefore); else as recorded */
const chargedUncoverySession = (sg, ses) => (fileCountsDiscountByPart(sg) || chargesReimplantedJaws(ses)) && ses.at ? dropRepeatedWorks(sg, tehranDay(ses.at)).M.get(ses) || ses : ses;
/* ses.drp: the bases of the teeth dropRepeatedWorks took off (in a file on the earlier count, a session with the counts of 2026-12-23 only; an earlier one keeps its recorded invoice):
   one without a cover had no uncovery, so nothing comes off for it. With ses.rpo they are taken off every section, All on X and overdenture too, as in the patient's cost.
   ses.ucf (owner, 2026-12-25; sent by the page that prices so, kept by every correction): a cover base whose implant failed in the same session and was not placed
   again takes no uncovery either; a session recorded without it keeps its count */
function coverBaseUnits(ses, S, onlyTeeth) { if (ses && Number(ses.rpo) && S && typeof S === 'object') S = withoutImplantBases(S, Object.keys(ses.drp || {})); const q = uncoveryUnits(S, onlyTeeth); if (!ses || !Number(ses.ucv) || !S || typeof S !== 'object') return q;
  const im = Object.assign({}, ses.drp, ses.imp && typeof ses.imp === 'object' ? ses.imp : {}), on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [];
  let free = 0; ['imp', 'aox', 'ovd'].forEach(id => { const x = S[id]; if (x && typeof x === 'object') on(x.sel).filter(k => /^[UL][RL]\d$/.test(k) && (id !== 'imp' || !onlyTeeth || onlyTeeth.includes(k))).forEach(k => { const m = im[k]; if (m && ((m.ht && m.ht !== 'cover') || (Number(ses.ucf) && m.rs === 'fail' && !Number(m.rep)))) free++; }); });
  return Math.max(0, q - free); }
/* when the uncovering is due: the surgeon's own choice (ses.unc, 2..7 months) wins */
function cov_ready(ses, brand) { const m = Number(ses && ses.unc); if (m >= 2 && m <= 7) return addMonths(Math.round(m)); const ko = Object.keys(ses.imp || {}).some(k => (ses.imp[k] || {}).g === 'ko' || (!(ses.imp[k] || {}).g && brand === 'ko')); return addMonths(ko ? 4 : 3); }

/* the state of each implant base in its current life, for the uncovery day (owner, 2026-12-25): due = closed with a cover, no healing on it yet; healed = got a healing (or a
   custom one) on the surgery day; none = recorded with neither; failed = its implant failed or was removed; done = its healing was closed (day, by). sg = the surgery
   record, pr = the prosthesis record, R = the plan's uncovery-share records (kept also when «فقط پایه» clears pr) */
function uncoverableBases(sg, pr, R) {
  const L = listImplantLives(sg), now = nowIso(), out = {}, unc = (pr && pr.unc) || {};
  ((sg && sg.sessions) || []).filter(s => s && s.imp).map((s, i) => [s, Date.parse(s.at) || 0, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).forEach(([s]) => Object.keys(s.imp).filter(k => /^[UL][RL][1-8]$/.test(k)).forEach(k => {
    const m = s.imp[k] || {}, was = m.rs === 'redo' ? null : out[k], ht = m.ht || (was && was.ht) || 'cover';
    out[k] = { ht, st: m.rs === 'fail' && !Number(m.rep) ? 'failed' : ht === 'cover' ? 'due' : ht === 'none' ? 'none' : 'healed' }; }));
  const failed = new Set(((pr && pr.fails) || []).filter(f => f && f.cont && !f.end).concat(pr && pr.stage === 'fail' && pr.fail ? [pr.fail] : []).flatMap(f => f.teeth || []));
  Object.keys(out).forEach(k => { const b = out[k], life = (findImplantLifeAt(L, k, now) || {}).life || '', r = (R || []).find(x => x.tooth === k && x.life === life), u = unc[k] && unc[k].at && String(unc[k].at) >= life ? unc[k] : null;
    b.life = life; if (r || u) { b.day = r ? r.day : tehranDay(u.at); b.by = (r ? r.by : u.by) || ''; } if (failed.has(k)) b.st = 'failed'; else if (b.day && b.st !== 'failed') b.st = 'done'; });
  return out;
}
const readUncoverableBases = async (db, o, pr) => uncoverableBases(parseJsonOr(o.surg, null) || {}, pr === undefined ? parseJsonOr(o.pros, null) : pr, await loadPlanUncoverRecords(db, o.id));
/* a visit marked done must say on which teeth a healing was closed while bases are due: without it the doctor's share is lost silently. An empty choice is sent as uncNone. */
const CLOSED_TEETH_REQUIRED = 'دندان‌هایی که هیلینگ روی آن‌ها بسته شد را انتخاب کنید (یا «هیچ‌کدام»). اگر جدول دندان را نمی‌بینید، صفحه را تازه کنید.';
async function closedTeethGuard(db, req) {
  if (!req || req.st !== 'done' || req.sms || !req.aid || req.uncNone || (Array.isArray(req.unc) && req.unc.length)) return null;
  const a = await db.prepare("SELECT plan FROM appts WHERE id=? AND kind='uncover' AND st<>'done'").bind(String(req.aid)).first(), o = a && a.plan ? await getRow(db, a.plan) : null; if (!o) return null;
  const failing = closedTeethOptions(req).failing, B = await readUncoverableBases(db, o);
  return Object.keys(B).some(k => B[k].st === 'due' && !failing.includes(k)) ? { ok: false, needTeeth: 1, error: CLOSED_TEETH_REQUIRED } : null;
}
/* what the page sent with the chosen teeth: hand = bases with a healing (or neither) confirmed by hand, failing = bases marked failed in the same sheet, who = the person who recorded it */
const closedTeethOptions = req => ({ hand: Array.isArray(req.uncX) ? req.uncX.map(String) : [], failing: Array.isArray(req.failT) ? req.failT.map(String) : [], who: trimToLength((req._user && req._user.name) || req.by, 60) });
/* a done uncovering visit in which no tooth was marked: do its own teeth (those of its work; every base when it names none) go on all the same? Yes when each of them has its
   healing already — closed earlier from the patient file, or on the surgery day — or failed, and at least one did not fail. named = the teeth of the work that go on; no base
   recorded at all: as the visit says (uncNone) */
async function visitWithoutClosing(db, o, a) {
  const t = a.task ? await db.prepare('SELECT info FROM tasks WHERE id=?').bind(String(a.task)).first() : null, B = await readUncoverableBases(db, o), failing = (a.uncOpt || {}).failing || [];
  const own = teethOf(t && t.info).filter(k => B[k]), T = own.length ? own : Object.keys(B), live = T.filter(k => B[k].st !== 'failed' && !failing.includes(k)), wait = live.some(k => B[k].st === 'due');
  return { goes: wait || !T.length ? !a.uncNone : live.length > 0, named: own.length && !wait ? live : [] };
}
/* the teeth of a done uncovering visit that were not uncovered in it still wait: their own work, for reception to give a visit */
async function uncoverRest(db, task, done, failing = []) {
  const t = await db.prepare("SELECT id, plan, name, phone, info FROM tasks WHERE id=? AND kind='uncover'").bind(String(task || '')).first(); if (!t) return;
  const o = await getRow(db, t.plan), pr = (o && parseJsonOr(o.pros, null)) || {}, all = teethOf(t.info), B = o ? await readUncoverableBases(db, o, pr) : {}, rest = all.filter(k => !done.includes(k) && !failing.includes(k) && !(pr.unc && pr.unc[k]) && (!B[k] || B[k].st === 'due')); if (!rest.length || (done.length && !all.some(k => done.includes(k)))) return;
  await db.batch([db.prepare("INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,'uncover',?,0,'','تعیین انکاوری','',?,?)").bind(uuid(), t.plan, t.name || '', t.phone || '', tehranDay(), nowIso(), rest.join(',')), bumpQueueVersion(db)]);
}
/* on which bases a healing was closed, and by whom. X (closedTeethOptions): a base that is not due is recorded only when it was confirmed by hand (X.hand); a failed base, or
   one whose healing was closed already in its current life, never. The patient's cost never moves here: he paid the uncovery with the surgery. */
async function recordUncoveredTeeth(db, id, teeth, by, X = {}) {
  const o = await getRow(db, id); if (!o) return; const pr = parseJsonOr(o.pros, null) || { log: [] }, sg = parseJsonOr(o.surg, null) || {}, B = await readUncoverableBases(db, o, pr);
  const td = tehranDay(), now = nowIso(), byHand = k => ['healed', 'none'].includes(B[k].st) && (X.hand || []).includes(k);
  const T = teeth.slice(0, 32).map(v => trimToLength(v, 4)).filter((v, i, a) => a.indexOf(v) === i && B[v] && !(X.failing || []).includes(v) && (B[v].st === 'due' || byHand(v))); if (!T.length) return;
  const doer = await uncoveryDoer(db, o.id, by, td); await writeClosedHealings(db, o, sg, pr, T, { day: td, at: now, doer, by, hand: T.filter(byHand), who: X.who });
}
/* writes the closed healings T of a day: the mark of the page (pr.unc), the history line of the prosthesis, the share record of each base, and the day's automatic invoice */
async function writeClosedHealings(db, o, sg, pr, T, { day, at, doer, by, hand, who }) {
  const L = listImplantLives(sg), lf = k => findImplantLifeAt(L, k, nowIso()) || {}, old = T.filter(k => lf(k).life && !usesClinicIncomeRules(lf(k).ses));
  /* every recorded tooth is marked and logged, a paper-course one (no life) too; only a tooth with a life gets the share record */
  const paid = old.length > 0 && (!SHARE_FOR_EARLIER_SURGERIES || await surgeryInvoicePaidUncovery(db, o.id)), S = T.filter(k => lf(k).life && !(paid && old.includes(k)) && (SHARE_FOR_HEALED_BASES || !hand.includes(k)));
  await initUncoverShareRecords(db); if (S.length) await db.batch(S.map(k => prepareUncoverShareRecordInsert(db, o.id, k, lf(k).life, day, doer)));
  pr.unc = pr.unc || {}; T.forEach(k => { const life = lf(k).life || ''; pr.unc[k] = { at: at > life ? at : life, by: trimToLength(doer, 60) }; }); /* the page's «uncovered» mark (the latest life) */
  if (T.length) pr.log = (pr.log || []).concat([{ k: pr.stage || 'heal', at: nowIso(), by: trimToLength(by, 60), note: 'آنکاوری — دندان ' + T.join('، ') + (hand.length ? ' · دندان ' + hand.join('، ') + ' روز جراحی هیلینگ داشت؛ با تأیید ' + (who || by || 'کاربر') : '') }]).slice(-80);
  await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)]);
  try { await rebuildAutoInvoice(db, o.id, day, by); await settlePostedDiscount(db, o.id, by, ''); } catch (e) { console.error('td4 uncovery share', e && e.message); } /* the doctor's share, on this day */
}
/* the accountant's own form of a day is never changed here: when it holds healings that are not recorded any more, the user is told */
async function heldHealingShareWarning(db, plan, day) { await initInvoiceLinkColumns(db);
  const N = (await db.prepare("SELECT no, wkw FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' AND wkw IS NOT NULL ORDER BY no").bind(plan, day).all()).results.filter(v => String(v.wkw).includes(UNCOVERY_DAY_SHARE_SERVICE)).map(v => v.no);
  return N.length ? 'صورتحساب ' + formatJalaliDateOrText(day) + ' (شماره‌ی ' + N.join('، ') + ') را حسابدار دستی ثبت کرده و سهم پزشک در آن خودکار عوض نمی‌شود؛ با حسابدار هماهنگ کنید.' : ''; }
/* after a surgery session was corrected or removed: the share records whose implant is not recorded any more, or failed in its own session, go with their share. A tooth
   placed by another session before its healing was closed keeps its record, on that implant. Returns what the user must know ('' = nothing) */
async function dropLostUncoveryShares(db, id, by, role) {
  const o = await getRow(db, id); if (!o) return ''; const L = listImplantLives(parseJsonOr(o.surg, null) || {}), R = await loadPlanUncoverRecords(db, o.id);
  const failed = x => { const m = (x.ses.imp || {})[x.k] || {}; return m.rs === 'fail' && !Number(m.rep); }, of = r => L.find(x => x.k === r.tooth && x.life === r.life);
  const lost = R.filter(r => { const x = of(r); return !x || failed(x); }); if (!lost.length) return '';
  const pr = parseJsonOr(o.pros, null), ops = [], gone = [], had = new Set(R.filter(r => !lost.includes(r)).map(r => r.tooth + '|' + r.life));
  for (const r of lost) { const x = of(r) ? null : L.filter(z => z.k === r.tooth && z.life <= String(r.at || '') && !failed(z) && !had.has(z.k + '|' + z.life)).sort((a, b) => a.life < b.life ? -1 : 1).pop();
    if (x) { had.add(x.k + '|' + x.life); ops.push(db.prepare('UPDATE unc_rec SET life=? WHERE plan=? AND tooth=? AND life=?').bind(x.life, o.id, r.tooth, r.life)); continue; }
    gone.push(r); ops.push(db.prepare('DELETE FROM unc_rec WHERE plan=? AND tooth=? AND life=?').bind(o.id, r.tooth, r.life)); }
  const T = [...new Set(gone.map(r => r.tooth))].filter(k => !had.has(k + '|' + (findImplantLifeAt(L, k, nowIso()) || {}).life)), days = [...new Set(lost.map(r => r.day))], W = [];
  if (pr && T.length) { T.forEach(k => { if (pr.unc) delete pr.unc[k]; }); pr.log = (pr.log || []).concat([{ k: pr.stage || 'heal', at: nowIso(), by: trimToLength(by, 60), note: 'بستن هیلینگ برداشته شد (اصلاح جلسه‌ی جراحی) — دندان ' + T.join('، ') }]).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); }
  if (gone.length) ops.push(prepareFinanceEventInsert(db, o.id, 'surgFix', 'سهم بستن هیلینگ با اصلاح جلسه‌ی جراحی برداشته شد', gone.map(r => 'دندان ' + r.tooth + ' · ' + formatJalaliDateOrText(r.day) + ' · ' + (r.by || '')).join('؛ '), by, role));
  await db.batch([...ops, bumpQueueVersion(db)]);
  for (const day of days) { if (await isDayInClosedPeriod(db, day)) { if (gone.some(r => r.day === day)) W.push('سهم بستن هیلینگ ' + formatJalaliDateOrText(day) + ' در دوره‌ی بسته‌ی حسابداری است و عوض نشد؛ با حسابدار هماهنگ کنید.'); continue; }
    const off = gone.filter(r => r.day === day); if (off.length) W.push('هیلینگ بسته‌شده‌ی دندان ' + off.map(r => r.tooth + (r.by ? ' (' + r.by + ')' : '')).join('، ') + ' در ' + formatJalaliDateOrText(day) + ' با این اصلاح برداشته شد و سهم پزشک آن حساب نمی‌شود. اگر هیلینگ روی دندان دیگری بسته شده بود، دندان درست را در پرونده‌ی بیمار، «هیلینگ‌های بسته‌شده»، برای همان روز ثبت کنید.');
    await rebuildAutoInvoice(db, o.id, day, by); W.push(await heldHealingShareWarning(db, o.id, day)); }
  await settlePostedDiscount(db, o.id, by, ''); return W.filter(Boolean).join(' ');
}
/* a done uncovering visit is taken back (set, cancelled or missed) after other changes of the patient, when it is not the newest event any more: what the visit itself
   recorded goes back — its healings with their share, the prosthesis stage it moved and the works it made — and what others did since stays. Returns null (it recorded
   nothing), { error } (cannot be taken back as it is) or what applyUncoverVisitReturn needs */
async function readUncoverVisitReturn(db, aid) {
  const a = await db.prepare("SELECT id, plan, task, day FROM appts WHERE id=? AND kind='uncover' AND st='done'").bind(aid).first(), o = a && a.plan ? await getRow(db, a.plan) : null; if (!o) return null;
  let u = null, at = '', eid = '', key = ''; const mine = x => x && x.appts && x.appts[aid] === 'set';
  for (const e of (await db.prepare("SELECT id, at, undo FROM events WHERE plan=? AND kind='apptSet' AND undone=0 AND undo<>'' ORDER BY at DESC, rowid DESC").bind(o.id).all()).results) { const x = parseJsonOr(e.undo, null); if (mine(x)) { u = x; at = e.at; eid = e.id; break; } }
  if (!u && a.task) { const x = parseJsonOr(await kvGet(db, 'm18u:' + a.task), null); if (x && mine(x.u)) { u = x.u; at = x.at; key = 'm18u:' + a.task; } } /* closed from the work list (taskDone) */
  const day = u ? tehranDay(at) : a.day, R = await loadUncoverShareRecords(db, o.id, day), del = ((u && u.unr && u.unr.del) || []), own = R.filter(r => del.some(d => d.tooth === r.tooth && d.life === r.life)), rest = R.filter(r => !own.includes(r));
  const others = await db.prepare("SELECT id FROM appts WHERE plan=? AND kind='uncover' AND st='done' AND id<>? AND day=? LIMIT 1").bind(o.id, aid, day).first();
  if (rest.length && (!u || !others)) return { error: 'برای ' + formatJalaliDateOrText(day) + ' روی دندان ' + rest.map(r => r.tooth).join('، ') + ' هیلینگ بسته‌شده با سهم پزشک ثبت است. اول در پرونده‌ی بیمار، «هیلینگ‌های بسته‌شده»، با «اصلاح» آن را بردارید؛ بعد نوبت را برگردانید.' };
  if (!u) return null;
  if (own.length && await isDayInClosedPeriod(db, day)) return { error: 'روز این نوبت در دوره‌ی بسته‌ی حسابداری است؛ با حسابدار هماهنگ کنید. چیزی عوض نشد.' };
  const back = { plan: o.id, day, at, eid, key, u: { plan: o.id, newTasks: [], newAppts: [], tasks: u.tasks || {}, appts: {}, unr: { del: own, add: [] }, held: u.held, held1: u.held1, q: u.q, q1: u.q1 } };
  const now = await snapshotPatientState(db, o.id); for (const k in u.appts) if (k === aid || now.appts[k] === 'cancel') back.u.appts[k] = u.appts[k];
  if (!rest.length) { /* the healings of another visit keep the next step */
    for (const id of u.newTasks || []) { const t = await db.prepare('SELECT kind, done FROM tasks WHERE id=?').bind(id).first(); if (!t) continue; if (!Number(t.done)) back.u.newTasks.push(id); else if (t.kind === 'impr') return { error: 'قالب‌گیری بعد از این آنکاوری انجام شده است؛ نوبت برگردانده نشد. دندان اشتباه را در پرونده‌ی بیمار، «هیلینگ‌های بسته‌شده»، با «اصلاح» بردارید.' }; }
    for (const id of u.newAppts || []) { const x = await db.prepare("SELECT st, COALESCE(time,'') time FROM appts WHERE id=?").bind(id).first(); if (!x) continue; if (x.st === 'set' && x.time) return { error: 'برای مرحله‌ی بعد نوبت داده شده است؛ اول آن نوبت را لغو کنید، بعد این نوبت را برگردانید.' }; if (x.st === 'set') back.u.newAppts.push(id); } }
  if (u.pros !== undefined && u.pros !== null) { const pr = parseJsonOr(o.pros, null) || {}, pb = u.pros ? parseJsonOr(u.pros, null) || {} : {}, unc = Object.assign({}, pr.unc);
    for (const k of Object.keys(unc)) if (own.some(r => r.tooth === k) || (((pb.unc || {})[k] || {}).at !== unc[k].at && tehranDay(unc[k].at) === day && !rest.some(r => r.tooth === k))) { if (pb.unc && pb.unc[k]) unc[k] = pb.unc[k]; else delete unc[k]; }
    const x = Object.assign({}, pr, { log: undefined, unc });
    if (!rest.length) { if (!(pr.stage === pb.stage || (pb.stage && pr.stage === 'impr')) || (pr.sess || []).length !== (pb.sess || []).length) return { error: 'کار پروتز بیمار بعد از این آنکاوری جلو رفته است؛ نوبت برگردانده نشد. دندان اشتباه را در پرونده‌ی بیمار، «هیلینگ‌های بسته‌شده»، با «اصلاح» بردارید.' };
      Object.assign(x, { stage: pb.stage, at: pb.at, ts: pb.ts, wait: pb.wait }); }
    if (!Object.keys(unc).length) delete x.unc; /* never the marks of before the visit: one of them may have been corrected away since */ const s = JSON.stringify(x); back.u.pros = s === '{}' ? '' : s; }
  return back;
}
async function applyUncoverVisitReturn(db, back, by) {
  const ops = await buildUndoOps(db, back.u, by, back.at); if (back.eid) ops.push(db.prepare('UPDATE events SET undone=1 WHERE id=?').bind(back.eid)); if (back.key) ops.push(db.prepare('DELETE FROM kv WHERE k=?').bind(back.key));
  await db.batch([...ops, bumpQueueVersion(db)]); await rebuildInvoiceAfterUncoverUndo(db, back.plan, ops, by);
  return back.u.unr.del.length ? heldHealingShareWarning(db, back.plan, back.day) : '';
}
/* uncFix {id, day, teeth, was, uncX, doc, docAll, by, sendId} (owner, 2026-12-25: «دستی کم و زیاد شود»): the bases whose healing was closed on a day, set in the patient file at any
   time — a marked base is recorded (due, or confirmed by hand in uncX), an unmarked one goes back to waiting with its share. was = the teeth the page showed for the day.
   doc = the doctor of the teeth added now; the teeth recorded before keep their own doctor, unless docAll says they are his too.
   Only the doctor's share moves (the day's automatic invoice is made again); the patient's cost and what he paid stay. */
const CLOSED_HEALING_ROLES = ['doctor', 'surgery', 'staff', 'consultant', 'manager'];
async function correctClosedHealings(db, req, role) {
  if (!CLOSED_HEALING_ROLES.includes(role)) return { ok: false, error: 'ثبت هیلینگ‌های بسته‌شده با پزشک، دستیار، پذیرش، مشاور یا مدیر است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const day = req.day ? String(req.day) : tehranDay(); if (!isDay(day) || day > tehranDay()) return { ok: false, error: 'روز بستن هیلینگ نمی‌تواند بعد از امروز باشد.' };
  if (!Array.isArray(req.teeth)) return { ok: false, error: 'دندان‌ها نرسید؛ صفحه را تازه کنید.' };
  const before = await snapshotPatientState(db, o.id), sg = parseJsonOr(o.surg, null) || {}, raw = o.pros, pr = parseJsonOr(raw, null) || { log: [] }, B = await readUncoverableBases(db, o, pr), X = closedTeethOptions(req);
  const T = [...new Set(req.teeth.slice(0, 32).map(k => trimToLength(k, 4)))], cur = Object.keys(B).filter(k => B[k].day === day), same = (a, b) => a.slice().sort().join() === b.slice().sort().join();
  if (Array.isArray(req.was) && !same(req.was.map(String), cur)) return { ok: false, stale: 1, error: 'هیلینگ‌های این روز هم‌زمان تغییر کرد؛ دوباره باز کنید.' };
  const add = T.filter(k => !cur.includes(k)), del = cur.filter(k => !T.includes(k)), bad = add.filter(k => !B[k] || !(B[k].st === 'due' || (['healed', 'none'].includes(B[k].st) && X.hand.includes(k))));
  if (bad.length) return { ok: false, error: 'برای این دندان‌ها هیلینگ ثبت نمی‌شود (ایمپلنت ندارد، ناموفق است یا قبلاً ثبت شده): ' + bad.join('، ') };
  { const early = add.filter(k => B[k].life && tehranDay(B[k].life) > day); if (early.length) return { ok: false, error: 'این روز پیش از کاشت این دندان‌ها است: ' + early.join('، ') }; }
  const by = trimToLength(req.by, 60) || X.who || HISTORY_ROLE_LABELS[role], named = trimToLength(req.doc, 80), doer = await uncoveryDoer(db, o.id, named || by, day);
  const old = await loadUncoverShareRecords(db, o.id, day), move = named && req.docAll ? old.filter(r => !del.includes(r.tooth) && normalizeName(r.by) !== normalizeName(doer)) : [], moved = move.map(r => r.tooth + ' از ' + (r.by || 'نامشخص')).join('، '); /* named in the history: another doctor loses a share */
  if (!add.length && !del.length && !move.length) return { ok: true, same: 1, teeth: cur };
  if (await isDayInClosedPeriod(db, day)) return { ok: false, error: 'این روز در دوره‌ی بسته‌ی حسابداری است؛ با حسابدار هماهنگ کنید. چیزی ثبت نشد.' };
  const hand = add.filter(k => B[k].st !== 'due'), ops = del.map(k => db.prepare('DELETE FROM unc_rec WHERE plan=? AND tooth=? AND life=? AND day=?').bind(o.id, k, B[k].life, day))
    .concat(move.map(r => db.prepare('UPDATE unc_rec SET by=? WHERE plan=? AND tooth=? AND life=?').bind(trimToLength(doer, 80), o.id, r.tooth, r.life)));
  if (ops.length) await db.batch(ops);
  del.forEach(k => { if (pr.unc) delete pr.unc[k]; }); move.forEach(r => { if (pr.unc && pr.unc[r.tooth]) pr.unc[r.tooth].by = trimToLength(doer, 60); });
  if (del.length) pr.log = (pr.log || []).concat([{ k: pr.stage || 'heal', at: nowIso(), by, note: 'بستن هیلینگ برداشته شد — دندان ' + del.join('، ') }]).slice(-80);
  await writeClosedHealings(db, o, sg, pr, add, { day, at: day === tehranDay() ? nowIso() : day + 'T08:30:00.000Z', doer, by, hand, who: X.who });
  /* a base that waits again needs its visit; an open work of a base closed now is finished */
  const wait = del.filter(k => B[k].st === 'done' && B[k].ht === 'cover'), open = (await db.prepare("SELECT info FROM tasks WHERE plan=? AND kind='uncover' AND done=0").bind(o.id).all()).results.map(t => String(t.info || ''));
  const need = wait.filter(k => !open.some(i => i.includes(k))); if (need.length) await taskIns(db, o, 'uncover', tehranDay(), need.join(',')).run();
  if (add.length) await closeFinishedTasks(db, o.id);
  const now = cur.filter(k => !del.includes(k)).concat(add), say = a => a.length ? a.join('، ') : 'هیچ‌کدام';
  req.note = formatJalaliDateOrText(day) + ' · از «' + say(cur) + '» به «' + say(now) + '»' + (add.length ? ' · پزشک' + (cur.length > del.length ? ' ' + add.join('، ') : '') + ': ' + doer : '') + (moved ? ' · پزشک عوض شد: ' + moved + ' به ' + doer : '') + (hand.length ? ' · دندان ' + hand.join('، ') + ' روز جراحی هیلینگ داشت؛ با تأیید ' + (X.who || by) : '');
  await bumpQueueVersion(db).run(); const warn = del.length || move.length ? await heldHealingShareWarning(db, o.id, day) : '';
  return { ok: true, teeth: now, by: doer, ...(warn ? { warn } : {}), _undo: Object.assign(diffPatientSnapshots(before, await snapshotPatientState(db, o.id)), { plan: o.id }) };
}
