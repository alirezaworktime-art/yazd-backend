/* the surgery login corrects the last session on the day it was recorded */
/* ---------- owner, 2026-11-17: the surgery assistant may correct a session on the day it was recorded (everything: teeth, fixtures, materials,
   doctors, follow-ups, last-session mark). How: every recorded session keeps a picture of the patient just before and just after the save (plan state,
   tasks, appointments, open refunds, stock moves; table surg_snap, keyed by «pid» so the patient-delete tool, which sweeps every table with a «plan»
   column, leaves it alone — the pictures expire by themselves after 7 days). An edit puts back exactly what that save changed and nobody touched since, returns the fixtures to
   the store, and records the corrected session through the same surgSave path (stock, follow-ups, prosthesis start, money, accounting). Only the last
   session, only the same day, only the «پزشک» login. A settlement done in between is kept, so a changed amount goes back to «منتظر تسویه». ---------- */
let SESSION_SNAPSHOT_TABLE_READY = false;
async function initSessionSnapshotTable(db) { if (SESSION_SNAPSHOT_TABLE_READY) return; await db.prepare('CREATE TABLE IF NOT EXISTS surg_snap (pid TEXT, n INTEGER, at TEXT, day TEXT, by TEXT, name TEXT, edits INTEGER DEFAULT 0, before TEXT, after TEXT, PRIMARY KEY (pid, n))').run(); SESSION_SNAPSHOT_TABLE_READY = true; }
const SNAPSHOT_TABLES = ['tasks', 'appts', 'refunds'];
/* the picture of a patient as it is now, without the «who recorded it» marks: two pictures are compared and those marks are stamped later */
async function snapshotPatientRecords(db, id) {
  const o = await db.prepare('SELECT id, name, surg, surgN, queue, settle, pros, surgAt FROM plans WHERE id=?').bind(id).first(); if (!o) return null;
  const S = { plan: o }; for (const t of SNAPSHOT_TABLES) S[t] = (await db.prepare(`SELECT * FROM ${t} WHERE plan=?`).bind(id).all()).results;
  S.moves = (await db.prepare('SELECT id FROM inv_moves WHERE ref=?').bind(id).all()).results.map(r => r.id); S.held = await kvGet(db, 'm53impr:' + id) || ''; /* the held impression (prosthesis/impression-hold-until-surgery-ends.js) */
  try { if (S.plan) { S.plan = Object.assign({}, S.plan); for (const c of ['surg', 'pros']) if (typeof S.plan[c] === 'string') S.plan[c] = removeAuthorStamps(S.plan[c]); }
    for (const t of Object.keys(S)) if (t !== 'plan' && t !== 'moves' && Array.isArray(S[t])) S[t] = S[t].map(r => r && typeof r === 'object' ? removeAuthorStamps(r) : r); } catch (e) { console.error('who1 m42d', e && e.message); }
  return S; }
async function listEditableSessions(db) { await initSessionSnapshotTable(db);
  const { results } = await db.prepare(`SELECT s.pid id, s.name, s.n, s.at, s.by, s.edits, p.queue FROM surg_snap s JOIN plans p ON p.id=s.pid WHERE s.day=? AND p.surgN=s.n ORDER BY s.at DESC LIMIT 80`).bind(tehranDay()).all();
  return { ok: true, items: results.map(x => ({ id: x.id, name: x.name, n: x.n, at: x.at, by: x.by, edits: Number(x.edits) || 0, fin: x.queue === 'surgdone' ? 1 : 0 })) }; }
/* audit2 money W4: put the session's own save time back on session n (a restore through surgSave stamps a new one); none before → none after */
async function restoreSessionSaveTime(db, id, n, oldSes) {
  try { const o = await getRow(db, id), sg = parseJsonOr(o && o.surg, null), x = sg && Array.isArray(sg.sessions) ? sg.sessions[n - 1] : null; if (!x) return;
    if ((oldSes.savedAt ? x.savedAt === oldSes.savedAt : x.savedAt === undefined) && sameSessionRules(x, oldSes)) return;
    if (oldSes.savedAt) x.savedAt = oldSes.savedAt; else delete x.savedAt;
    keepSessionRules(x, oldSes);
    await db.batch([db.prepare('UPDATE plans SET surg=? WHERE id=?').bind(JSON.stringify(sg), id), bumpQueueVersion(db)]); } catch (e) { console.error('m42d keep savedAt', e && e.message); } }
async function editSameDaySession(db, req, role) { const D = !!req._drop; /* td1: «حذف جلسه‌ی تکراری» (manager) = the same rollback without a new save */
  await initSessionSnapshotTable(db); const id = String(req.id || ''), n = Math.round(Number(req.n) || 0);
  const sn = await db.prepare('SELECT * FROM surg_snap WHERE pid=? AND n=?').bind(id, n).first();
  if (!sn) return { ok: false, error: 'این جلسه از این‌جا ویرایش نمی‌شود؛ از پرونده‌ی بیمار «اصلاح جلسه‌ی جراحی» را بزنید.' };
  if (!D && sn.day !== tehranDay()) return { ok: false, error: 'این جلسه امروز ثبت نشده است؛ از پرونده‌ی بیمار «اصلاح جلسه‌ی جراحی» را بزنید.' };
  const B = parseJsonOr(sn.before, null), A = parseJsonOr(sn.after, null), cur = await snapshotPatientRecords(db, id);
  if (!B || !A || !B.plan || !A.plan) return { ok: false, error: 'اطلاعات این جلسه برای ویرایش کامل نیست.' };
  if (!cur) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (Number(cur.plan.surgN) !== n) return { ok: false, error: 'بعد از این جلسه، جلسه‌ی دیگری برای این بیمار ثبت شده است؛ فقط آخرین جلسه ویرایش می‌شود.' };
  if (cur.plan.queue !== A.plan.queue) return { ok: false, error: 'وضعیت این بیمار بعد از ثبت جلسه عوض شده است (دوباره به جراحی فرستاده شده یا جای دیگری رفته)؛ ویرایش این جلسه ممکن نیست.' };
  const cs = parseJsonOr(cur.plan.surg, null) || {}, as = parseJsonOr(A.plan.surg, null) || {}, bs = parseJsonOr(B.plan.surg, null);
  /* td1 (owner, 2026-12-14): a discharged patient may still be corrected on the same day; the discharge (and its drug code) is kept */
  const dis0 = cs.dis && typeof cs.dis === 'object' ? JSON.parse(JSON.stringify(cs.dis)) : null;
  if (!D) { const e = surgSeenErr(req.seen, cs); if (e) return e; const d = parseJsonOr(((await getRow(db, id)) || {}).data, {}); if (countedByOlderPage(req.seen, d, cs)) return { ok: false, error: REFRESH_AND_RETRY_ERROR };
    if (req.rc && planChangedSinceRead(req.seen, d)) return { ok: false, error: EARLIER_SESSION_CHANGED_ERROR }; }
  else { const o = await getRow(db, id); if (sentRounded(parseJsonOr(o && o.data, {}) || {}, Number(o && o.total) || 0, req)) return { ok: false, error: REFRESH_AND_RETRY_ERROR }; }
  const oldSes = (cs.sessions || [])[n - 1]; if (!oldSes) return { ok: false, error: 'این جلسه در پرونده پیدا نشد.' };
  const ses = req.session && typeof req.session === 'object' ? req.session : (D ? {} : null); if (!ses) return { ok: false, error: 'اطلاعات جلسه نرسید.' };
  { const imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {}; const bad = Object.keys(imp).filter(k => { const m = imp[k] || {}; return !String(m.b == null ? '' : m.b).trim() || !String(m.d == null ? '' : m.d).trim() || !String(m.l == null ? '' : m.l).trim(); });
    if (bad.length) return { ok: false, error: 'برند، قطر و طول فیکسچر این دندان‌ها ثبت نشده: ' + bad.slice(0, 12).map(k => trimToLength(k, 4)).join('، ') }; }
  { const amt = v => { const x = Math.round(Number(toEnglishDigits(v))); return Number.isFinite(x) && x >= 0 && x <= 1e13; }, t = await db.prepare('SELECT total FROM plans WHERE id=?').bind(id).first();
    if (!D && (!amt(req.actual) || !(Number(t && t.total) > 0 || amt(req.planned)))) return { ok: false, error: 'مبلغ‌های جلسه نامعتبر است.' }; }
  if (JSON.stringify(ses).length > 200000) return { ok: false, error: 'اطلاعات جلسه بیش از حد بزرگ است.' };
  if (!D) normalizeReimplantedJaws(ses);
  { const o = await getRow(db, id), d = parseJsonOr(o && o.data, {}) || {}, e = (D ? null : sessionCountsGuard(d, cs, req, oldSes) || await healingPriceGuard(db, o, req, oldSes)) || healingBelowReturned(d, cs, oldSes, D ? null : ses, await chargedHealingPrice(db, o, d), (await healingForgiven(db, o, cs)).f); if (e) return e; }
  const by = trimToLength(req.by || ses.by, 60), ops = [], J = x => JSON.stringify(x === undefined ? null : x);
  /* the plan as it was before the session; what others changed since (settlement, prosthesis) is kept */
  const SKIP = ['sessions', 'actual', 'prs', 'planned', 'diff', 'finished', 'finishedAt', 'lastDay', 'brand'];
  let ns = bs ? JSON.parse(JSON.stringify(bs)) : null, keptSettle = false; const cdOwn = J(cs.m52d) !== J(as.m52d) || J(cs.waived) !== J(as.waived) || J(cs.wvLog) !== J(as.wvLog); /* the discount of the surgery part and the amounts forgiven are inside waived: they stay together */
  for (const k of new Set([...Object.keys(cs), ...Object.keys(as)])) if (!SKIP.includes(k) && (['m52d', 'waived', 'wvLog'].includes(k) ? cdOwn : J(cs[k]) !== J(as[k]))) { ns = ns || { sessions: [] }; if (k in cs) ns[k] = cs[k]; else delete ns[k]; if (/settle/i.test(k)) keptSettle = true; }
  /* the plan total of the picture came back: the prosthesis part kept beside it is of that plan too, not of one agreed after the treatment type was changed */
  if (ns && ns.planP && countedPlanKept(ns) == null) { const p = (cs.typeCut || {}).planP; if (p && Number(p.t) === Number(ns.planned)) ns.planP = p; }
  /* the earlier sessions stay as they are now: a correction made since (surgFix) keeps its change and what it moved of the amount */
  let moved = 0, corrected = Number(B.corrected) || 0; if (ns && n > 1) { ns.sessions = cs.sessions.slice(0, n - 1); const fd = Object.assign({}, cs.fixd); delete fd[n]; delete ns.fixd;
    for (const k of Object.keys(fd)) moved += (Number(fd[k]) || 0) - (Number(((bs && bs.fixd) || {})[k]) || 0);
    /* corrections made before fixd was kept: the rest of what the amount moved since this save is theirs, unless this session was corrected so too or the settlement counted it again */
    { const c = sessionMarks(cs.sessions), a = sessionMarks(as.sessions), un = i => c[i] !== a[i] && !(cs.fixd || {})[i + 1], sum = x => Object.values(x || {}).reduce((t, v) => t + (Number(v) || 0), 0);
      if (!un(n - 1) && ns.sessions.some((x, i) => un(i)) && J(cs.fx4ac) === J(as.fx4ac)) moved += (Number(cs.actual) || 0) - (Number(as.actual) || 0) - sum(cs.fixd) + sum(as.fixd); }
    if (Object.keys(fd).length) ns.fixd = fd;
    if (moved) ns.actual = Math.max(0, (Number(ns.actual) || 0) + moved);
    /* the prosthesis share inside the amount: as before this session, moved by the corrections of the earlier ones */
    const had = new Set(((bs && bs.fixl) || []).map(J)), since = (cs.fixl || []).filter(f => f.n < n /* not of this session, nor of a later one removed since */ && !had.has(J(f)));
    if (ns.prs !== undefined) ns.prs = Math.max(0, since.reduce((t, f) => t + (Number(f.p) || 0), Number(ns.prs) || 0));
    /* an earlier session corrected, or the cost counted again at a settlement, since this save (corrected: how many times; an edit of this session after it keeps the
       number in the picture): what that moved is not exact without this session (amountOfSessionsLeft) */
    const recount = J(cs.fx4ac) === J(as.fx4ac) || !cs.fx4ac ? 0 : Math.abs((Number(cs.fx4ac.to) || 0) - (Number(cs.fx4ac.from) || 0));
    if (recount || J(sessionMarks(ns.sessions)) !== J(sessionMarks(bs && bs.sessions))) corrected += Math.max(1, since.length);
    const now = D ? await getRow(db, id) : null, retyped = now && sessionsLeftOfNewType(parseJsonOr(now.data, {}) || {}, Number(now.total) || 0, cs, bs, sn.at, req);
    if (retyped) { const shared = sameDayWork(cs, bs, n); if (shared && shared.repeat) ns.rpd = shared.day; Object.assign(ns, retyped); delete ns.typeCut; moved = retyped.actual - (Number(bs.actual) || 0); }
    else if (D && corrected) { const o = now, shared = sameDayWork(cs, bs, n), r = amountOfSessionsLeft(parseJsonOr(o && o.data, {}) || {}, Number(o && o.total) || 0, cs, [cs.planned, (bs || {}).planned], { actual: Number(ns.actual) || 0, prs: ns.prs }, corrected, recount, shared, req);
      if (r.error) return { ok: false, error: r.error }; if (shared && shared.repeat) ns.rpd = shared.day; ns.actual = r.actual; if (r.prs !== undefined) ns.prs = r.prs; moved = r.actual - (Number(bs && bs.actual) || 0); }
    if (ns.prs !== undefined) ns.prs = Math.min(ns.actual, ns.prs);
    if (D && ns.fixl) { ns.fixl = ns.fixl.filter(f => f.n < n); if (!ns.fixl.length) delete ns.fixl; } /* the corrections of a removed session go with it */
    if (moved && ns.finished) ns.diff = ns.actual - (Number(ns.planned) || 0); }
  /* the discount without this session: given, or money forgiven, since the save — counted for the sessions left (surgSave counts it again at the end of the surgery) */
  if (ns && ns.m52d && (cdOwn || (D && ns.finished))) { if (cdOwn) ns.m52d = Object.assign({}, ns.m52d, { top: surgeryDiscountTop(ns.m52d, siteSurgeryEnd(cs, cs.finishedAt)) }); await refitSurgeryDiscount(db, await getRow(db, id), ns, ns.finishedAt, 1); }
  const cd = x => Number(((x || {}).m52d || {}).amt) || 0, cdEvent = (x, why) => cs.m52d && cd(x) !== cd(cs) ? [prepareDiscountRefitEvent(db, id, { was: cd(cs), amt: cd(x) }, by, role, why)] : [];
  const unforgiven = D && ns ? undoForgivenSince(ns, as) + await fitForgivenToCost(db, await getRow(db, id), cs, ns, true) : 0;
  let settle = D && (moved || unforgiven) && ns.finished ? (ns.diff - (Number(ns.settledDiff) || 0) ? 'pending' : (Number(ns.settledDiff) ? 'done' : '')) : cur.plan.settle === A.plan.settle ? (B.plan.settle || '') : (cur.plan.settle || ''); if (cur.plan.settle !== A.plan.settle) keptSettle = true;
  /* the surgery is open again: a wait that a count typed or a correction since this save began ends here, one that was there before this session (the difference of the end before) goes on */
  if (settle === 'pending' && !(ns && ns.finished)) settle = B.plan.settle || '';
  const pd = await withdrawFailureDecision(db, id, cur.plan.pros, A.plan.pros, B.plan.pros, oldSes, ses, by); /* the decision about a stopped prosthesis that rested on this session */
  const pros = pd ? pd.pros : cur.plan.pros === A.plan.pros ? B.plan.pros : cur.plan.pros; if (pd) ops.push(...pd.ops);
  ops.push(db.prepare('UPDATE plans SET surg=?, surgN=?, queue=?, settle=?, pros=?, surgAt=? WHERE id=?').bind(ns ? JSON.stringify(ns) : null, n - 1, D ? ((ns && ns.finished) ? 'surgdone' : 'surgpart') : (B.plan.queue || 'surgery'), settle, pros == null ? null : pros, B.plan.surgAt || '', id));
  /* follow-ups this session made that somebody booked or did since stay: their teeth are not put back in another work or in the hold */
  const FU = r => ['uncover', 'impr'].includes(r.kind), inS = (S, id) => (S.tasks || []).find(x => x.id === id), kept = (A.tasks || []).filter(r => FU(r) && !inS(B, r.id)).map(r => inS(cur, r.id)).filter(c => c && J(c) !== J(inS(A, c.id)));
  const waits = (S, r) => !Number(r.done) || (S.appts || []).some(x => x.task === r.id && x.st === 'set'), keptT = kind => new Set(kept.filter(r => r.kind === kind).flatMap(r => teethOf(r.info)));
  for (const t of SNAPSHOT_TABLES) { if (t === 'refunds' && keptSettle) continue;
    const bm = new Map((B[t] || []).map(r => [r.id, r])), cm = new Map((cur[t] || []).map(r => [r.id, r]));
    for (const ar of (A[t] || [])) { const br = bm.get(ar.id), cr = cm.get(ar.id); if (!cr) continue;
      if (!br) { if (J(cr) === J(ar)) ops.push(db.prepare(`DELETE FROM ${t} WHERE id=?`).bind(ar.id)); continue; }
      const set = Object.keys(ar).filter(c => c !== 'id' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(c) && J(ar[c]) !== J(br[c]) && J(cr[c]) === J(ar[c]));
      if (t === 'tasks' && ['uncover', 'impr'].includes(br.kind) && Number(cr.done)) {
        /* teeth this session took out of a work that was done since without them wait again, on their first date; the done work keeps its own teeth */
        const lost = waits(B, br) && waits(A, ar) && (!Number(ar.done) || !waits(cur, cr)) ? teethOf(br.info).filter(k => !teethOf(ar.info).includes(k) && !keptT(br.kind).has(k)) : [];
        if (lost.length) { const tid = uuid(), now = nowIso(), [ak, an] = br.kind === 'uncover' ? FOLLOW_UP_APPOINTMENT_KINDS.uncover : ['impr', 'قالب‌گیری']; if (set.includes('info')) set.splice(set.indexOf('info'), 1);
          ops.push(db.prepare("INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,'','','',?,?)").bind(tid, id, br.name || '', br.phone || '', br.kind, br.due, now, lost.join(',')),
            db.prepare("INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,'',30,?,'',?,'set','',?,'خودکار',?)").bind(uuid(), id, br.name || '', br.phone || '', br.due, ak, an + ' — دندان ' + lost.join(','), now, tid)); }
        else if (Number(br.done) && cr.note === 'همین کار باز است') ops.push(db.prepare("UPDATE tasks SET done=0, doneAt='', note='' WHERE id=?").bind(ar.id)); /* closed only because this session's work was open */
      }
      if (t === 'tasks' && FU(br) && set.includes('info')) br.info = teethOf(br.info).filter(k => !keptT(br.kind).has(k) || teethOf(ar.info).includes(k)).join(',');
      if (set.length) ops.push(db.prepare(`UPDATE ${t} SET ${set.map(c => c + '=?').join(', ')} WHERE id=?`).bind(...set.map(c => br[c] === undefined ? null : br[c]), ar.id)); } }
  if (typeof B.held === 'string' && B.held !== A.held && cur.held === A.held) {
    let h = parseJsonOr(B.held, null); const K = keptT('impr'), T = teethOf((h || {}).info), L = T.filter(k => !K.has(k)); if (h && kept.some(r => r.kind === 'impr') && L.length < Math.max(T.length, 1)) h = L.length ? Object.assign({}, h, { info: L.join(',') }) : null;
    ops.push(h ? kvSet(db, 'm53impr:' + id, JSON.stringify(h)) : db.prepare('DELETE FROM kv WHERE k=?').bind('m53impr:' + id));
    /* the impressions this session put in the hold are open works again (their visits are set back above) */
    for (const x of (B.tasks || []).filter(x => x.kind === 'impr' && !inS(A, x.id) && !inS(cur, x.id))) { const c = Object.keys(x).filter(n => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n)); ops.push(db.prepare(`INSERT OR IGNORE INTO tasks (${c.join(',')}) VALUES (${c.map(() => '?').join(',')})`).bind(...c.map(n => x[n] === undefined ? null : x[n]))); } }
  /* fixtures and parts of this session go back to the store: per item what the session still holds of it, unit by unit, each at the value it left with. The units of
     the teeth that keep the item come back last, the first tooth very last: the save below takes the last one back first, so every tooth gets its own unit again. Turned back row by row, a unit a correction had already returned would
     leave the store again for a moment, taking the supplier's consigned units first */
  { const b0 = new Set(B.moves || []), cm0 = new Set(cur.moves || []), fx = (await db.prepare("SELECT id FROM inv_moves WHERE ref=? AND type='use' AND note LIKE ?").bind(id, 'اصلاح جلسه‌ی ' + n + ' جراحی توسط %').all()).results.map(r => r.id),
      mine = [...new Set((A.moves || []).concat(fx))].filter(x => !b0.has(x) && cm0.has(x)); const net = new Map(); /* its own save and its corrections since (surgFix), not those of an earlier session */
    for (let i = 0; i < mine.length; i += 80) { const part = mine.slice(i, i + 80); const { results } = await db.prepare(`SELECT id, item, delta FROM inv_moves WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all();
      for (const m of results) net.set(m.item, (net.get(m.item) || 0) + (Number(m.delta) || 0)); }
    const own = new Set(mine), nt = D ? 'حذف جلسه‌ی تکراری ' + n + ' جراحی — برگشت به انبار' : 'ویرایش جلسه‌ی ' + n + ' جراحی — برگشت ثبت قبلی';
    for (const [it, d] of net) { if (d > 0) for (let k = d; k > 0; k--) ops.push(...buildStockMoveOps(db, it, -1, 'use', by, nt, id, cur.plan.name)); if (d >= 0) continue;
      const k = ((await db.prepare('SELECT k FROM inv_items WHERE id=?').bind(it).first()) || {}).k, teeth = s => listSessionStockItems(s).filter(([sp]) => buildStockItemSpec(sp).k === k).flatMap(([, q, t]) => Array(q).fill(trimToLength(t, 4)));
      const had = teeth(oldSes), gone = teethOnlyIn(had, D ? [] : teeth(ses)), units = pickSessionUnits(await listHeldUnits(db, it, id), -d, u => own.has(u.row), had, gone.concat(D ? [] : teethOnlyIn(teeth(ses), teethOnlyIn(teeth(ses), had)).reverse()));
      units.sort((a, b) => (gone.includes(b.of) - gone.includes(a.of)) || (gone.includes(a.of) ? (b.free || 0) - (a.free || 0) : 0)); /* of the teeth that leave, a unit without a value first: it covers the shortage */
      for (const u of units) ops.push(...buildGiveBackOps(db, it, [u], 'use', by, nt, id, cur.plan.name)); }
    if ([...net.values()].some(d => d)) ops.push(bumpInventoryVersion(db)); }
  if (unforgiven) ops.push(prepareFinanceEventInsert(db, id, 'surgFix', 'بخشش تسویه با حذف جلسه‌ی ' + n + ' جراحی برگشت', unforgiven + ' تومان رایگانِ همین جلسه دیگر در حساب بیمار نیست.', by, role));
  if (D) ops.push(...cdEvent(ns, 'حذف جلسه‌ی ' + n)); ops.push(bumpQueueVersion(db));
  const day0 = tehranDay(oldSes.at), shut = await readBooksBeforeCorrection(db, id, day0, getSurgerySessionKey(oldSes)); /* a closed day before this change */
  await db.batch(ops);
  if (D) await restoreReimplantBooking(db, id, by).catch(e => console.error('p5 drop', e && e.message));
  if (D) return finishDuplicateSessionRemoval(db, id, n, oldSes, by, role, shut, !!cs.m52d, unforgiven);
  const B2 = await snapshotPatientRecords(db, id); /* the patient without this session, with what others did since: the new «before» */
  if (B2 && corrected) B2.corrected = corrected;
  /* the corrected session, through the normal path */
  const ses2 = Object.assign({}, ses, { n, at: oldSes.at, jalali: oldSes.jalali }); if (oldSes.sid) ses2.sid = oldSes.sid; else delete ses2.sid; if (Number(oldSes.ucv)) ses2.ucv = 1; else delete ses2.ucv; keepSessionRules(ses2, oldSes); /* td4 #11: the uncovery rule stays the stored session's own */
  const req2 = { id, session: ses2, finish: !!req.finish, actual: req.actual, planned: req.planned, prs: req.prs, cq: req.cq, pm: req.pm, cnt: req.cnt, exact: req.exact, hp: req.hp, brand: req.brand, by: req.by, _role: req._role, _user: req._user, dupOk: 1, [CORRECTED_SESSION_MARK]: oldSes, [SURGERY_BEFORE_EDIT]: cs };
  let r = null; try { r = await surgSave(db, req2); } catch (e) { console.error('m42d save', e && e.message); r = { ok: false, error: 'ثبت جلسه‌ی اصلاح‌شده انجام نشد.' }; }
  if (!r || r.ok === false) { let rr = null; try { const o0 = Object.assign({}, oldSes); delete o0.savedAt; rr = await surgSave(db, { id, session: o0, finish: !!as.finished, actual: cs.actual, planned: as.planned, prs: cs.prs /* with its corrections since */, brand: as.brand, by: oldSes.by, _role: req._role, _user: req._user, dupOk: 1, [SERVER_AMOUNTS_MARK]: { est: as.est ? 1 : 0, m52d: cs.m52d, waived: cs.waived } /* audit2 #1 (+ review: with its estimate mark): the amounts the server stored, put back as they were */ }); } catch (e) { console.error('m42d restore', e && e.message); }
    /* audit2 money W4: the session put back keeps its own save time (surgSave stamps a new one) — its key is part of every work id of the session
       (getSurgerySessionKey), so the persons' forms linked to its works still hold them (no false «gone» warning, no second bill) */
    if (rr && rr.ok !== false) await restoreSessionSaveTime(db, id, n, oldSes);
    if (dis0) try { await db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis',json(?)) WHERE id=? AND json_valid(surg)`).bind(JSON.stringify(dis0), id).run(); } catch (e) { console.error('td1 dis back', e && e.message); }
    try { await rebuildAutoInvoice(db, id, tehranDay(oldSes.at), by); } catch (e) { }
    try { const post = await snapshotPatientRecords(db, id); if (B2 && post) await db.prepare('UPDATE surg_snap SET before=?, after=? WHERE pid=? AND n=?').bind(JSON.stringify(B2), JSON.stringify(post), id, n).run(); } catch (e) { console.error('m42d resnap', e && e.message); }
    return { ok: false, error: ((r && r.error) || 'ویرایش ثبت نشد.') + (rr && rr.ok !== false ? ' جلسه‌ی قبلی بدون تغییر ماند.' : ' جلسه‌ی قبلی هم برنگشت؛ همین حالا به مدیر خبر بدهید.') }; }
  try { await keptFollowUps(db, id, kept); } catch (e) { console.error('m42d follow-ups', e && e.message); }
  try { const o = await getRow(db, id), sg = parseJsonOr(o && o.surg, null); if (sg && Array.isArray(sg.sessions) && sg.sessions[n - 1]) { const e0 = (oldSes.edited && Number(oldSes.edited.c)) || 0; const at = nowIso(), x = (Number(sg.actual) || 0) - (Number(cs.actual) || 0), p = cs.prs === undefined || sg.prs === undefined ? 0 : sg.prs - cs.prs; sg.sessions[n - 1].edited = { at, by, c: e0 + 1 }; keepCountTime(oldSes, sg.sessions[n - 1], at); if (cs.fixl) sg.fixl = cs.fixl; if (x || p) surgFixLog(sg, n, x, at, p); /* for a new-session sheet opened before this edit (surgMovedSince) */ if (oldSes.savedAt) sg.sessions[n - 1].savedAt = oldSes.savedAt; else delete sg.sessions[n - 1].savedAt; /* audit2 money W4: a session that had no save time keeps its key from «at» */ keepSessionRules(sg.sessions[n - 1], oldSes); /* td4: it keeps its recorded shape (ses.ci) */
    await db.batch([db.prepare('UPDATE plans SET surg=? WHERE id=?').bind(JSON.stringify(sg), id), prepareFinanceEventInsert(db, id, 'surgEdit', 'جلسه‌ی ' + n + ' جراحی ویرایش شد', 'ثبت قبلی برگشت و جلسه‌ی اصلاح‌شده جایگزین شد؛ انبار و مبلغ دوباره حساب شد.', by, role), ...cdEvent(sg, 'ویرایش جلسه‌ی ' + n), bumpQueueVersion(db)]); } } catch (e) { console.error('m42d mark', e && e.message); }
  if (dis0) try { await db.batch([db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis',json(?)) WHERE id=? AND json_valid(surg)`).bind(JSON.stringify(Object.assign({}, dis0, { edAt: nowIso(), edBy: by })), id),
    prepareFinanceEventInsert(db, id, 'surgEdit', 'اصلاح جلسه‌ی ' + n + ' بعد از ترخیص', 'جلسه بعد از ترخیص همان روز اصلاح شد؛ ترخیص و نسخه سر جایشان ماندند.', by, role), bumpQueueVersion(db)]); } catch (e) { console.error('td1 dis', e && e.message); }
  let warn = '', oth = '';
  try { const sg = parseJsonOr((await getRow(db, id)).surg, {}) || {}; oth = await warnOtherServicesInManualInvoices(db, id, oldSes, (sg.sessions || [])[n - 1], by, role); } catch (e) { console.error('other services in a manual invoice', e && e.message); }
  try { if (shut) warn = await postBooksAfterCorrection(db, id, shut, n, by, role); else await rebuildAutoInvoice(db, id, day0, by, false, null, false, { oth: getSurgerySessionKey(oldSes) }); } catch (e) { console.error('m42d xl', e && e.message); }
  try { warn = [warn, await dropLostUncoveryShares(db, id, by, role)].filter(Boolean).join(' '); } catch (e) { console.error('uncovery shares of an edited session', e && e.message); }
  const terms = await followCashTermsAtSession(db, id, by, role, true); /* the plan was agreed with other cash terms since: the invoices of every day follow them, as the cost does */
  if (terms) warn = [warn, terms].filter(Boolean).join(' '); else if (cs.m52d || await hasPostedDiscount(db, id)) warn = [warn, await cashDiscountInvoices(db, id, by, role)].filter(Boolean).join(' ');
  try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { }
  /* the rest of the request is treated as a recorded session (follow-up hooks, history, change log) */
  req.action = 'surgSave'; req.session = req2.session; req.finish = req2.finish; req.note = 'ویرایش جلسه‌ی ' + n; req._m42dEdit = { n, before: B2 };
  warn = [oth, warn, forgivenCutText((r[SURGERY_COST_RESULT] || {}).fgCut, role)].filter(Boolean).join(' '); return Object.assign({}, r, { edit: 1 }, warn ? { warn } : {});
}
/* a visit of the first save that was booked or done meanwhile keeps its teeth: the corrected session's own work of the same kind does not name them again */
async function keptFollowUps(db, id, kept) {
  const ops = []; if (!kept.length) return;
  const M = new Map((await db.prepare("SELECT id, kind, info, done FROM tasks WHERE plan=? AND kind IN ('uncover','impr')").bind(id).all()).results.map(t => [t.id, Object.assign(t, { T: teethOf(t.info) })]));
  for (const r of kept) for (const t of M.values()) { const now = M.get(r.id); if (!now || t.id === r.id || t.kind !== r.kind || Number(t.done) || !t.T.some(k => now.T.includes(k))) continue;
    t.T = t.T.filter(k => !now.T.includes(k)); t.ch = 1; }
  for (const t of M.values()) if (t.ch) { if (t.T.length) ops.push(db.prepare('UPDATE tasks SET info=? WHERE id=?').bind(t.T.join(','), t.id));
    else ops.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='نوبت دیگری برای همین کار تعیین شده' WHERE id=?").bind(nowIso(), t.id), db.prepare("UPDATE appts SET st='cancel' WHERE task=? AND st='set' AND COALESCE(time,'')=''").bind(t.id)); }
  if (ops.length) await db.batch(ops.concat(bumpQueueVersion(db)));
}
