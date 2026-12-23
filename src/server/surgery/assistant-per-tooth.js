/* ---------- pa5: assistant per tooth in surgery sessions; implant failure per abutment at uncovering or any prosthesis stage, with a future re-implant appointment ---------- */
const P5_SOLO = ['imp', 'ovd', 'aox', 'sub'];
/* units of a section = the selected keys (teeth, items, quadrants); ses.st[sec][key] = the assistant who did that unit */
const p5Units = s => { if (!s || typeof s !== 'object') return []; const on = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]); return [...on(s.sel), ...on(s.isel)]; };
const p5CleanSt = st => { const out = {}; if (!st || typeof st !== 'object') return out; Object.keys(st).slice(0, 30).forEach(id => { const m = st[id]; if (!m || typeof m !== 'object' || P5_SOLO.includes(id)) return; const o = {}; Object.keys(m).slice(0, 64).forEach(k => { const v = tcut(m[k], 60); if (v) o[tcut(k, 12)] = v; }); if (Object.keys(o).length) out[id] = o; }); return out; };
/* who did each unit of a section: {name: [keys]} */
function p5Who(ses, id) {
  const S = (ses && ses.s) || {}, s = S[id]; if (!s || P5_SOLO.includes(id)) return null;
  const a1 = ses.by || (ses.sa || {})[id] || ses.asst || td2Surg() /* td2 (owner, 2026-12-17): a section with nobody named = the default surgeon (finance/197); td1 (owner, 2026-12-14): a unit without a «قلم پزشک» mark is the surgeon's, whoever assisted — recorded sessions too */, a2 = (ses.sa2 || {})[id] || '', st = (ses.st || {})[id] || {}, out = {};
  p5Units(s).forEach(k => { const w = st[k] || a1; if (!w) return; (out[w] = out[w] || []).push(k); });
  if (!ses.by && a2 && !out[a2] && !Object.keys(st).length) { /* second assistant named but no split recorded: both names, no per-tooth data */ out[a2] = []; }
  return out;
}
/* surgSave — one definition, contains layers (in the order they run): m46c (surgery/159), m45a (surgery/157), m42e (surgery/152) and m31 (surgery/140)
   tidy the session that was sent; fix7b (surgery/065) checks the fixtures and remembers the state before; pa5 (the base) stores the session (surgSave0,
   surgery/014); then fix7b, R2 (finance/071), pl11 (plans/101), m45a and m53a (plans/170) follow up. It is only called while a request is handled, so
   everything the later layers use (M45_GD, fx7bStash, fx7NetPlan, pl11Clean, m53Hold, …) exists by then. */
async function surgSave__0(db, req) {
  /* m46c: «othx» — teeth, count and doctor of every «oth» row (counted before m31 tidies «oth») */
  try { const ses = req && req.session; if (ses && typeof ses === 'object' && ses.othx !== undefined) {
    const n = Array.isArray(ses.oth) ? ses.oth.filter(o => o && String(o.t || '').trim()).length : 0;
    const L = (Array.isArray(ses.othx) ? ses.othx : []).slice(0, Math.min(20, n)).map(x => { x = x && typeof x === 'object' ? x : {}; const c = Math.round(Number(toEnD(String(x.n == null ? '' : x.n)).replace(/[^\d]/g, ''))) || 0;
      return { teeth: (Array.isArray(x.teeth) ? x.teeth : []).map(String).filter(k => /^[UL][RL][1-8]$/.test(k)).filter((k, i, a) => a.indexOf(k) === i).slice(0, 32), n: c > 0 && c <= 99 ? c : 0, doc: tcut(String(x.doc || '').trim(), 60) }; });
    if (L.some(x => x.teeth.length || x.n || x.doc)) ses.othx = L; else delete ses.othx; } } catch (e) { console.error('m46c', e && e.message); if (req && req.session) delete req.session.othx; }
  /* m45a: suture kind; a «surgical guide» row without an amount gets the manager's tariff × jaws (added to the cost of the session) */
  try { const ses = req && req.session; if (ses && typeof ses === 'object') {
    if (ses.sut !== undefined && !['no', 'abs', 'non'].includes(ses.sut)) delete ses.sut;
    if (Array.isArray(ses.oth)) { let price = null, inPlan = null;
      for (const o of ses.oth.slice(0, 20)) { if (!o || typeof o.t !== 'string' || !o.t.trim().startsWith(M45_GD)) continue;
        const a = Number(toEnD(String(o.amt == null ? '' : o.amt)).replace(/[^\d.]/g, '')) || 0; if (a > 0) continue;
        if (price === null) { const s = await settings(db); price = m14N(((((s || {}).prices) || {}).arc_sgd || {}).price) || 0; } if (!price) continue;
        if (inPlan === null) { const row = await getRow(db, String(req.id || '')); inPlan = planGuideJaws(row ? parse(row.data, {}) || {} : {}); }
        const J = guideRowJaws(o.t), L = J.filter(j => !inPlan.includes(j)), n = L.length; if (!n) continue; /* the plan has it: the row stays without amount */
        if (n < J.length) o.t = M45_GD + ' — ' + GUIDE_JAW[L[0]]; /* the plan has the other jaw */ o.amt = price * n; if (req.actual !== undefined && req.actual !== null && Number.isFinite(Number(req.actual))) req.actual = Number(req.actual) + price * n; } } } } catch (e) { console.error('m45a pre', e && e.message); }
  /* m42e: a session time from a wrong tablet clock is replaced by the server time (the tablet's value stays in «clk») */
  try { const ses = req && req.session; if (ses && typeof ses === 'object') { const t = Date.parse(ses.at), now = Date.now();
    if (!Number.isFinite(t) || t > now + 10 * 60000 || t < now - 7 * 864e5) { ses.clk = tcut(String(ses.at == null ? '' : ses.at), 40); ses.at = nowIso(); ses.jalali = pr2J(tehranDay()); } } }
  catch (e) { console.error('m42e clock', e && e.message); }
  /* m31: «oth» — other treatments of the session, at most 20 rows { t, amt } */
  try { const ses = req && req.session; if (ses && typeof ses === 'object' && ses.oth !== undefined) {
    const L = (Array.isArray(ses.oth) ? ses.oth : []).slice(0, 200).map(o => { const t = tcut(String((o && o.t) || '').trim(), 80), raw = toEnD(String(o && o.amt != null ? o.amt : '')).trim(), n = /^-/.test(raw) ? 0 : Math.round(Number(raw.replace(/[^\d.]/g, ''))); return t ? Object.assign({ t, amt: Number.isFinite(n) && n > 0 && n <= 1e10 ? n : 0 }, o.u ? { u: 1 } : {}) : null; }).filter(Boolean).slice(0, 20); /* td4 #5: u = the amount is one unit's */
    if (L.length) ses.oth = L; else delete ses.oth; } } catch (e) { console.error('m31 surgSave', e && e.message); if (req && req.session) delete req.session.oth; }
  /* fix7b: A9 every fixture needs brand, diameter and length; A3 a prosthesis record without a stage is put aside while the session is stored; the open
     uncovering / impression tasks as they are now */
  const ses = req.session && typeof req.session === 'object' ? req.session : {}, imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {};
  const bad = Object.keys(imp).filter(k => { const m = imp[k] || {}; return !String(m.b == null ? '' : m.b).trim() || !String(m.d == null ? '' : m.d).trim() || !String(m.l == null ? '' : m.l).trim(); });
  if (bad.length) return { ok: false, error: 'برند، قطر و طول فیکسچر این دندان‌ها ثبت نشده: ' + bad.slice(0, 12).map(k => tcut(k, 4)).join('، ') }; /* A9 */
  const id = String(req.id || ''), o = await getRow(db, id);
  const stash = o && o.queue === 'surgery' && req.finish ? await fx7bStash(db, o) : null;
  const before = o ? (await db.prepare("SELECT id, kind, due, info, created FROM tasks WHERE plan=? AND done=0 AND kind IN ('uncover','impr')").bind(id).all()).results : [];
  let r; try {
    /* pa5 (the base): the assistant per unit (st), the session itself, then the re-implant of failed abutments */
    if (req.session && typeof req.session === 'object') { req.session.st = p5CleanSt(req.session.st); if (!Object.keys(req.session.st).length) delete req.session.st; td2GbrClean(req.session); /* td2: GBR / GBR* totals per doctor */ }
    r = await surgSave0(db, req);
    if (r && r.ok !== false) await p5AfterSurg(db, req).catch(e => console.error('p5AfterSurg', e && e.message));
  } catch (e) { if (stash) await fx7bUnstash(db, id, stash, false); throw e; }
  if (stash) await fx7bUnstash(db, id, stash, !!(r && r.ok !== false));
  if (r && r.ok !== false && o) await fx7bAfterSurg(db, o, req, before).catch(e => console.error('fix7b surg', e && e.message));
  /* R2: an open refund is netted against a new extra surgery cost */
  if (r && r.ok) { try { const n = await fx7NetPlan(db, req.id, req.by || 'سیستم', 'surgery'); if (n.used) { r.settle = n.settle; r.fx7net = n.used; } } catch (e) { console.error('fix7d net', e && e.message); } }
  /* pl11: «surgery only» patients get no prosthesis record / tasks */
  try { if (r && r.ok !== false) await pl11Clean(db, req.id); } catch (e) { console.error('pl11 surg', e && e.message); }
  /* m45a: a finished surgery whose cost is far from the plan leaves a line in the history */
  try { if (r && r.ok && req && req.finish) { const o = await getRow(db, req.id), sg = o && parse(o.surg, null);
    if (sg && sg.finished) { const p = Number(sg.planned) || 0, a = Number(sg.actual) || 0;
      if (p > 0 && Math.abs(a - p) > Math.max(0.3 * p, 5e6)) await fx7Ev(db, o.id, 'surgAmt', 'اختلاف زیاد هزینه‌ی جراحی با طرح', 'طرح ' + p + ' تومان · انجام‌شده ' + a + ' تومان · اختلاف ' + (a - p), tcut(req.by || (req.session || {}).by, 60), req._role || 'surgery').run(); } } } catch (e) { console.error('m45a post', e && e.message); }
  /* m53a (3): the impression task is held while the surgery is not finished and comes back when it is */
  try { if (r && r.ok && req && req.id) { if (r.finished === false) await m53Hold(db, String(req.id)); else if (r.finished === true) await m53Release(db, String(req.id)); } } catch (e) { console.error('m53a impr', e && e.message); }
  return r;
}
/* the same save sent again after the first answer was lost in a server stop: the session (its sendId is kept with it) is answered as recorded, and the
   follow-ups after the main write that can run twice without harm are done; no money is counted again */
async function surgSaveAgain(db, req) {
  const sid = tcut(req && req.sendId, 80), o = sid ? await getRow(db, String(req.id || '')) : null, sg = o ? parse(o.surg, null) : null, L = (sg && sg.sessions) || [], i = L.findIndex(x => x && x.sid === sid); if (i < 0) return null;
  if (i === L.length - 1 && o.queue === (req.finish ? 'surgdone' : 'surgpart')) try {
    const pr = parse(o.pros, null); if (pr && !(pr.fails || []).some(f => f && String(f.at || '') > String(L[i].savedAt || ''))) await p5AfterSurg(db, req);
    await pl11Clean(db, o.id); if (req.finish) await m53Release(db, o.id); else await m53Hold(db, o.id);
  } catch (e) { console.error('surgSave again', e && e.message); }
  return { ok: true, n: i + 1, finished: !!req.finish, settle: o.settle || '', [SG_OUT]: { actual: sg.actual, est: sg.est ? 1 : 0 } };
}
/* surgSave layer 1 (was surgery/healing-deposit.js) */
async function surgSave(db, req) { const again = await surgSaveAgain(db, req); if (again) return again; try { if (req && req.session && typeof req.session === 'object') { cleanSessionHealing(req.session); const o = await getRow(db, String(req.id || '')), e = await chargedHealingPriceGuard(db, o) || await dropUnchargedHealing(db, o, req); if (e) return e; } } catch (e) { console.error('td4 hl', e && e.message); } return surgSave__0.apply(this, arguments); }
/* a new surgery session and the failed abutments: a failed tooth placed again ends its failure and is back on the chart (fix7c A3: a delivered case
   reopens at the healing stage); the teeth of the same failure not placed yet stay an open failure with their own removal task / re-implant booking */
async function p5AfterSurg(db, req) {
  const o = await getRow(db, req.id), pr = o ? parse(o.pros, null) : null; if (!pr) return;
  const IM = (req.session || {}).imp || {}, placed = new Set(Object.keys(IM).filter(k => !((IM[k] || {}).rs === 'fail' && !Number((IM[k] || {}).rep)))); /* audit2 #20: a tooth removed again is not placed */
  const by = tcut((req.session || {}).by, 60), now = nowIso(), teeth = [], ended = [], ops = [];
  (Array.isArray(pr.fails) ? pr.fails : []).forEach(f => { if (!f || !f.cont || f.end || !(f.teeth || []).some(k => placed.has(k))) return;
    const e = p5SplitFail(f, [...placed]), d = e || f; if (e) ended.push(e); d.end = now; d.res = 'reimp';
    (d.teeth || []).forEach(k => { teeth.push(k); pr.map = pr.map || {}; if (!pr.map[k]) pr.map[k] = (d.map && d.map[k]) || 'a'; }); });
  if (teeth.length) {
    pr.fails = pr.fails.concat(ended).slice(-10);
    if (pr.stage === 'done') { pr.stage = 'heal'; pr.at = now; delete pr.after; delete pr.wait; pr.reimp = teeth; if (pr.ts && typeof pr.ts === 'object') teeth.forEach(k => { pr.ts[k] = 'heal'; }); const tk = await db.prepare(`SELECT due FROM tasks WHERE plan=? AND done=0 AND kind IN ('uncover','impr') ORDER BY due LIMIT 1`).bind(o.id).first(); pr.ready = tk ? tk.due : addMonths(4); }
    pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'کاشت دوباره — دندان ' + teeth.join('، ') + (pr.stage === 'heal' ? '؛ پروتز این دندان‌ها از اول' : '؛ این دندان‌ها دوباره در «پایه و پونتیک»') }]).slice(-80);
    ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), ...await p5PfailOps(db, o.id, pr, teeth, 'کاشت دوباره انجام شد'));
    if (!p5Waiting(pr).length) ops.push(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='book' AND info='reimp'`).bind(now, 'کاشت دوباره انجام شد', o.id));
  }
  ops.push(...await p5WaitOps(db, o, pr, by));
  if (ops.length) await db.batch([...ops, bump(db)]);
}
/* takes the given teeth out of a failure: the copy that holds them, or null when they are all its teeth */
function p5SplitFail(f, teeth) {
  const out = (f.teeth || []).filter(k => teeth.includes(k)), rest = (f.teeth || []).filter(k => !teeth.includes(k)); if (!rest.length) return null;
  const part = T => f.map ? { map: Object.fromEntries(Object.entries(f.map).filter(([k]) => T.includes(k))) } : {}, e = Object.assign({}, f, { teeth: out }, part(out));
  Object.assign(f, { teeth: rest }, part(rest)); return e;
}
/* the removed failures still waiting for their re-implant (not a tooth made a pontic / left out, m61) */
const p5Waiting = pr => (pr.stage === 'fail' && pr.fail && pr.fail.removed ? [pr.fail] : []).concat((pr.fails || []).filter(f => f && f.cont && f.removed && !f.end && !f.pon && !f.wo));
/* toSurgery closes every booking task: the teeth still waiting get their re-implant booking again (its own due day, not before today), unless an open
   booking task or a coming surgery visit covers it (as pr2Idle) */
async function p5WaitOps(db, o, pr, by) {
  const L = p5Waiting(pr).sort((a, b) => String(a.due || '').localeCompare(String(b.due || ''))), td = tehranDay(); if (!L.length) return [];
  if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(o.id).first() || await db.prepare("SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')").bind(o.id, td).first()) return [];
  return p5ReimpOps(db, o, pr, L[0].months || 3, by, [...new Set(L.flatMap(f => f.teeth || []))], L[0].due && L[0].due > td ? L[0].due : td).ops;
}
async function p5KeepBooking(db, id, by) { const o = await getRow(db, id), pr = o ? parse(o.pros, null) : null, ops = pr ? await p5WaitOps(db, o, pr, by) : []; if (ops.length) await db.batch([...ops, bump(db)]); }
/* the open failure, waiting for removal, that the given teeth name (the page's button, the removal visit); none given (an older page): the first one */
const p5Unremoved = (pr, teeth) => (Array.isArray(pr.fails) ? pr.fails : []).find(f => f && f.cont && !f.end && !f.removed && (!teeth.length || (f.teeth || []).some(k => teeth.includes(k))));
const p5NamedTeeth = req => Array.isArray(req.teeth) ? req.teeth.map(String) : [];
/* the teeth a visit was booked for, from its task («برداشتن ایمپلنت») */
async function p5VisitTeeth(db, task) { const t = task ? await db.prepare("SELECT info FROM tasks WHERE id=? AND kind='pfail'").bind(String(task)).first() : null; return t ? teethOf(t.info) : []; }
/* «برداشتن ایمپلنت»: the given teeth leave the open removal tasks; a task without teeth left closes (all of them once no failure waits for removal) */
async function p5PfailOps(db, id, pr, teeth, note) {
  const last = !p5Unremoved(pr, []) && !(pr.stage === 'fail' && pr.fail && !pr.fail.removed); if (last) return [closeTasks(db, id, ['pfail'], note)];
  const { results } = await db.prepare("SELECT id, info FROM tasks WHERE plan=? AND kind='pfail' AND done=0").bind(id).all();
  return results.flatMap(t => { const a = teethOf(t.info), left = a.filter(k => !teeth.includes(k)); if (a.length && left.length === a.length) return [];
    return [left.length ? db.prepare('UPDATE tasks SET info=? WHERE id=?').bind(left.join(','), t.id) : db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=?').bind(nowIso(), tcut(note, 300), t.id)]; });
}
const p5Months = v => { const n = parseInt(toEnD(v), 10); return n >= 1 && n <= 24 ? n : 3; };
/* failure of some abutments while the rest of the prosthesis goes on (cont), and the re-implant date months ahead */
/* prosAct0 — one definition, contains layers (in the order they run): fix7c R6 / W9 (prosthesis/066), pa5 (the base; every other op goes on to prosAct00,
   prosthesis/042), fix7c B2 (prosthesis/066). Only called while a request is handled, so F7C_CLIN, PR2_TEST, pr2Path … exist by then. */
async function prosAct0(db, req) {
  /* fix7c: R6 a clinical decision by reception / consultant needs the doctor's name; W9 an in-flight case off its path goes to the resin test */
  const op = String(req.op || '');
  if (['staff', 'consultant'].includes(req._role) && F7C_CLIN.includes(op)) {
    const doc = tcut(String(req.doc || '').trim(), 50); if (doc.length < 2) return { ok: false, error: 'نام پزشکی را که این تصمیم را گرفت انتخاب کنید.' };
    const who = tcut(req.by, 40); req.by = doc + (who && who !== doc ? ' (ثبت: ' + who + ')' : '');
  }
  let p0 = null;
  if (['ok', 'redo', 'skip'].includes(op)) {
    const o = await getRow(db, req.id); p0 = o ? parse(o.pros, null) : null;
    if (p0 && PR2_TEST.includes(p0.stage) && !pr2Path(pr2Type(p0)).includes(p0.stage)) {
      const was = p0.stage; p0.stage = 'tryin'; p0.log = (p0.log || []).concat([{ k: 'tryin', at: nowIso(), by: tcut(req.by, 60), note: 'مرحله‌ی «' + pr2L(was) + '» در مسیر «' + PR2_TL[pr2Type(p0)] + '» نیست؛ تست رزین' }]).slice(-80);
      await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p0), o.id), bump(db)]);
    }
  }
  /* pa5 (the base): failure of some abutments while the rest goes on (cont), removal of those (reimp), months until the re-implant */
  let r;
  pa5: {
    if (op === 'fail' && req.cont) { r = await p5FailCont(db, req); break pa5; }
    if (op === 'reimp') { const o = await getRow(db, req.id); const pr = o ? parse(o.pros, null) : null; const T = p5NamedTeeth(req), W = (pr && pr.fail && pr.fail.teeth) || [];
      if (pr && (pr.stage !== 'fail' ? p5Unremoved(pr, []) : T.length && (p5Unremoved(pr, T) || (W.length && !W.some(k => T.includes(k)))) /* named, and not the failure that stopped the prosthesis */)) { r = await p5ReimpCont(db, o, pr, req); break pa5; } }
    if (op === 'fail') { const r1 = await prosAct00(db, Object.assign({}, req)); if (r1 && r1.ok && req.months) { const o = await getRow(db, req.id), pr = o ? parse(o.pros, null) : null; if (pr && pr.fail) { pr.fail.months = p5Months(req.months); await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db)]); } }
      if (r1 && r1.ok && req.removed) { const r2 = await prosAct00(db, { id: req.id, op: 'reimp', by: req.by, note: 'ایمپلنت همان روز برداشته شد' }); if (r2 && r2.ok === false) { r = r2; break pa5; } } r = r1; break pa5; }
    r = await prosAct00(db, req);
  }
  /* fix7c B2: the piece the lab made meanwhile */
  if (r && r.ok && op === 'ok' && p0 && p0.pend) {
    const o = await getRow(db, req.id), p = parse(o.pros, null) || {}, pd = p.pend || p0.pend, now = nowIso();
    const l = await db.prepare('SELECT id, st, log FROM labs WHERE id=?').bind(String(pd.lid || '')).first();
    if (p.stage === 'lab' && l && ['ready', 'done'].includes(l.st) && pr2Path(pr2Type(p)).includes(pd.to)) {
      const ops = [];
      if (l.st === 'done') { const lg = (parse(l.log, []) || []).filter(g => !(g.st === 'done' && g.at >= now.slice(0, 16))); ops.push(db.prepare(`UPDATE labs SET st='ready', log=? WHERE id=?`).bind(JSON.stringify(lg.slice(-80)), l.id), lbump(db)); }
      p.stage = pd.to; p.at = now; delete p.after; delete p.pend; p.log = (p.log || []).concat([{ k: pd.to, at: now, by: tcut(req.by, 60), note: 'کار بعدی از قبل آماده بود' }]).slice(-80);
      ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p), o.id));
      if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='labready' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'labready', tehranDay(), 'کار لابراتوار آماده است|' + (PR2_AK[pd.to] || 'tryin') + '|' + pd.to));
      ops.push(bump(db)); await db.batch(ops); r.pros = p;
    } else if (p.pend) { delete p.pend; await db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p), o.id).run(); }
  }
  return r;
}
function p5ReimpOps(db, o, pr, months, by, teeth, due0) { /* due0: a given due day (a booking given back), else months ahead */
  const due = due0 || addMonths(months), id = uuid(), ops = [];
  ops.push(db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',?,?,?,?)').bind(id, o.id, o.name || '', tcut((parse(o.data, {}).h || {}).phone, 30), 'book', due, 'کاشت دوباره' + (teeth && teeth.length ? ' — دندان ' + teeth.join('، ') : '') + ' · ' + pr2N(months) + ' ماه بعد از برداشتن', tcut(by, 60), nowIso(), 'reimp'));
  return { ops, due };
}
async function p5FailCont(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const pr = parse(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'مرحله‌ی پروتز این بیمار هنوز شروع نشده است.' };
  if (pr.stage === 'fail') return { ok: false, error: 'شکست ایمپلنت قبلاً ثبت شده است.' };
  const sg = parse(o.surg, null) || {}, all = new Set(); (sg.sessions || []).forEach(s => Object.keys(s.imp || {}).forEach(k => all.add(k)));
  const teeth = (Array.isArray(req.teeth) ? req.teeth : []).slice(0, 32).map(v => tcut(v, 4)).filter(v => all.has(v));
  if (!teeth.length) return { ok: false, error: 'ایمپلنت(های) شکست‌خورده را انتخاب کنید.' };
  const pend = (pr.fails || []).filter(f => f.cont && !f.end).flatMap(f => f.teeth || []);
  if (teeth.some(k => pend.includes(k))) return { ok: false, error: 'برای این پایه قبلاً شکست ثبت شده است.' };
  if (teeth.length >= all.size - pend.length) return { ok: false, error: 'همه‌ی پایه‌ها انتخاب شده؛ برای شکست همه‌ی ایمپلنت‌ها گزینه‌ی «توقف تا کاشت دوباره» را بزنید.' };
  const now = nowIso(), by = tcut(req.by, 60), note = tcut(req.note, 300), months = p5Months(req.months), ops = [];
  const f = { at: now, by, teeth, note, months, cont: 1, stage: pr.stage }; if (req.wo) f.wo = 1; /* «بدون این دندان»: no re-implant follows */
  if (req.removed && f.wo) f.removed = now;
  else if (req.removed) { f.removed = now; const r = p5ReimpOps(db, o, pr, months, by, teeth); ops.push(...r.ops); f.due = r.due; }
  else ops.push(taskIns(db, o, 'pfail', tehranDay(), teeth.join(',')));
  if (pr.map) teeth.forEach(k => { if (pr.map[k]) { f.map = f.map || {}; f.map[k] = pr.map[k]; delete pr.map[k]; } });
  pr.fails = (pr.fails || []).concat([f]).slice(-10);
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'شکست ایمپلنت — دندان ' + teeth.join('، ') + (f.removed ? (f.wo ? '؛ برداشته شد؛ بدون این دندان ادامه' : '؛ برداشته شد؛ کاشت دوباره ' + pr2N(months) + ' ماه بعد') : '؛ منتظر برداشتن') + (note ? ' — ' + note : '') }]).slice(-80);
  ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db));
  await db.batch(ops);
  return { ok: true, pros: pr, evt: ['شکست ایمپلنت ثبت شد (بقیه‌ی پایه‌ها ادامه می‌دهند)', ['دندان ' + teeth.join('، '), f.removed ? (f.wo ? 'ایمپلنت برداشته شد؛ بدون این دندان ادامه' : 'ایمپلنت برداشته شد؛ نوبت کاشت دوباره ' + pr2N(months) + ' ماه بعد (' + f.due + ')') : 'منتظر برداشتن ایمپلنت', note, 'ایمپلنت شکست‌خورده به انبار برنمی‌گردد', 'تسویه‌ی مالی خودکار نیست؛ تصمیم با مدیر'].filter(Boolean).join(' · ')] };
}
async function p5ReimpCont(db, o, pr, req) {
  const now = nowIso(), by = tcut(req.by, 60), ops = [];
  const f = p5Unremoved(pr, p5NamedTeeth(req));
  if (!f) return { ok: false, error: 'برداشتن این ایمپلنت قبلاً ثبت شده است.' }; f.removed = now;
  const txt = 'ایمپلنت برداشته شد؛ ' + (f.wo ? 'بدون این دندان ادامه' : 'نوبت کاشت دوباره ' + pr2N(f.months || 3) + ' ماه بعد');
  if (!f.wo) { const r = p5ReimpOps(db, o, pr, f.months || 3, by, f.teeth); ops.push(...r.ops); f.due = r.due; }
  ops.push(...await p5PfailOps(db, o.id, pr, f.teeth || [], tcut(req.note, 300) || 'ایمپلنت برداشته شد'));
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: txt }]).slice(-80);
  ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db));
  await db.batch(ops);
  return { ok: true, pros: pr, evt: [txt, 'دندان ' + (f.teeth || []).join('، ') + (f.due ? ' · ' + f.due : '')] };
}
/* the legacy full failure: re-implant task lands months ahead instead of today */
async function p5FixReimpDue(db, id) {
  const o = await getRow(db, id); if (!o) return; const pr = parse(o.pros, null); if (!pr || pr.stage !== 'fail' || !pr.fail || !pr.fail.removed || pr.fail.due) return;
  const m = pr.fail.months || 3, due = addMonths(m, tehranDay(pr.fail.removed)); pr.fail.due = due;
  await db.batch([db.prepare(`UPDATE tasks SET due=?, note=? WHERE plan=? AND done=0 AND kind='book' AND info='reimp'`).bind(due, 'کاشت دوباره · ' + pr2N(m) + ' ماه بعد از برداشتن', o.id), db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db)]);
}
/* prosAct — one definition, contains layers (in the order they run): m22 (3) (plans/133), ex1 (surgery/103), pl11 (plans/101), pa5 (the base; the action
   itself is prosAct1, prosthesis/042), then ex1 again, m22 (5) (plans/133) and m23 (lab/134) follow up.
   Ops with a part of their own here: «doc» (m22: answered here alone), «stop» (ex1: the open balance), «reimp» / «fail» + removed (pa5: date of the
   re-implant), «resume» (m22: «lab work is ready» task), «pause» / «resume» / «stop» (m23: note on the open lab orders). */
async function prosAct(db, req) {
  /* m22 (3): hand the prosthesis over to another doctor */
  if (req && req.op === 'doc') {
    const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
    const pr = parse(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'برای این بیمار پرونده‌ی پروتز باز نشده است.' };
    const doc = tcut(String(req.doc || '').trim(), 80), why = tcut(String(req.note || '').trim(), 200), by = tcut(req.by, 60) || '';
    if (doc.length < 2) return { ok: false, error: 'پزشک تازه را انتخاب کنید.' };
    const h = (parse(o.data, {}) || {}).h || {}, from = (pr.pdoc && pr.pdoc.name) || h.doc || '';
    if (from === doc) return { ok: false, error: 'پروتز این بیمار همین حالا با «' + doc + '» است.' };
    if (why.length < 3) return { ok: false, error: 'دلیل واگذاری را بنویسید.' };
    const now = nowIso(); pr.pdoc = { name: doc, from, at: now, by, note: why };
    pr.pdocs = (Array.isArray(pr.pdocs) ? pr.pdocs : []).concat([pr.pdoc]).slice(-20);
    pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'واگذاری ادامه‌ی پروتز' + (from ? ' از «' + from + '»' : '') + ' به «' + doc + '» — ' + why }]).slice(-80);
    await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db)]);
    return { ok: true, pros: pr, evt: ['واگذاری پروتز به پزشک دیگر', (from ? from + ' ← ' : '') + doc + ' · ' + why] };
  }
  /* ex1: «stop» while the patient still owes for work already done — asks first (EX1|…), then goes on with the manager's / reception's answer */
  const stop = String(req.op || '') === 'stop'; let oStop = null; req._ex1owe = 0;
  if (stop) { oStop = await getRow(db, req.id);
    if (oStop) { const pr = parse(oStop.pros, null); if (pr && pr.stage === 'pause' && !(pr.pause && pr.pause.stop)) { const owe = await ex1Owe(db, oStop); if (owe > 0) { if (!ex1Valid(req.ex1)) return { ok: false, error: 'EX1|' + owe + '|' + (oStop.name || '') }; req._ex1owe = owe; } } } }
  /* pl11: a «surgery only» patient has no prosthesis here */
  try { const o = await getRow(db, String((req && req.id) || '')); if (o && pl11IO(o)) return { ok: false, error: 'این بیمار «فقط ایمپلنت» است؛ پروتز در جای دیگر انجام می‌شود.' }; } catch (e) { }
  /* pa5 (the base) */
  const r = await prosAct1(db, req); if (r && r.ok && (req.op === 'reimp' || (req.op === 'fail' && req.removed))) await p5FixReimpDue(db, String(req.id || '')).catch(e => console.error('p5 due', e && e.message));
  /* ex1: the balance is waived or a «collect» task is left */
  if (stop && r && r.ok && req._ex1owe) await ex1Apply(db, oStop, req, 'ادامه ندادن درمان پروتز').catch(e => console.error('ex1 apply', e && e.message));
  /* m22 (5): «resume» with a lab piece already ready → the «lab work is ready» task */
  try { if (r && r.ok && req && req.op === 'resume') { const o = await getRow(db, String(req.id || '')), pr = o ? parse(o.pros, null) : null;
    if (o && pr && (PR2_TEST.includes(pr.stage) || pr.stage === 'deliv') && (await m22OpenLabs(db, o.id)).some(l => l.st === 'ready') && !(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='labready' AND done=0").bind(o.id).first()))
      await db.batch([taskIns(db, o, 'labready', tehranDay(), 'کار لابراتوار آماده است|' + (PR2_AK[pr.stage] || 'tryin') + '|' + pr.stage), bump(db)]); } } catch (e) { console.error('m22 resume', e && e.message); }
  /* m23 (1): pause / resume / stop is noted on the open lab orders */
  try { const op = req && req.op; if (r && r.ok && (op === 'pause' || op === 'resume' || op === 'stop')) { const plan = String(req.id || ''), now = nowIso(), by = tcut(req.by, 60) || '', ops = [];
    const o = await getRow(db, plan), ps = o ? ((parse(o.pros, null) || {}).pause || {}) : {};
    const txt = op === 'pause' ? 'پروتز بیمار متوقف شد' + (ps.until ? '؛ تماس دوباره ' + pr2J(ps.until) : '') + (ps.note ? ' — ' + ps.note : '') + ' (ساخت به تشخیص لابراتوار)' : op === 'stop' ? 'بیمار درمان پروتز را ادامه نمی‌دهد' : 'درمان پروتز بیمار ادامه پیدا کرد';
    for (const l of (await db.prepare("SELECT id, st, log FROM labs WHERE plan=?").bind(plan).all()).results) { if (!M23_OPEN.includes(l.st)) continue; const log = parse(l.log, []) || []; log.push({ st: '', at: now, by, note: txt, lab: 0 }); ops.push(db.prepare('UPDATE labs SET log=? WHERE id=?').bind(JSON.stringify(log.slice(-80)), l.id)); }
    ops.push(lbump(db)); await db.batch(ops); } } catch (e) { console.error('m23 pause', e && e.message); }
  return r;
}
/* apptSet — one definition, contains layers (in the order they run): fix7e (inventory/079) may refuse; pa5 (the base; the change itself is apptSet2,
   surgery/038, with its undo snapshot); then fix7b (surgery/065), fix7c A7 (prosthesis/066), fix7e again and pl11 (plans/101) follow up. An error in a
   follow-up part is only logged, as in the old chain. */
async function apptSet(db, req) {
  /* fix7e: a cancelled / missed surgery appointment of a patient who left (lost / undecided) is not set back by hand */
  if (req && req.st === 'set' && !req.sms) { const a = await db.prepare('SELECT plan, kind, st FROM appts WHERE id=?').bind(String(req.aid || '')).first();
    if (a && a.plan && a.st !== 'set' && FX7E_BK.includes(a.kind)) { const o = await getRow(db, a.plan); if (o && ['lost', 'undecided'].includes(o.queue || '')) return { ok: false, error: o.queue === 'lost' ? 'بیمار انصراف داده است؛ اول انصراف را برگردانید یا او را دوباره به پزشک بفرستید.' : 'بیمار هنوز تصمیم نگرفته است؛ اول نتیجه‌ی مشاوره را ثبت کنید.' }; } }
  /* pa5 (the base): a done «remove the implant» visit sets the re-implant date; a done uncovering records which abutments were uncovered */
  /* a done uncovering set back to «تعیین‌شده» is an undo: the recorded change is put back as a whole (the uncovered teeth, their share, the next step) */
  if (req && req.st === 'set' && req.aid && !req.sms) { const a = await db.prepare("SELECT plan FROM appts WHERE id=? AND kind='uncover' AND st='done'").bind(String(req.aid)).first();
    const e = a && a.plan ? await f6Newest(db, a.plan) : null, u = e ? parse(((await db.prepare("SELECT undo FROM events WHERE id=? AND kind='apptSet'").bind(e.id).first()) || {}).undo, null) : null;
    if (u && u.appts && u.appts[String(req.aid)] === 'set') { const x = await evUndo(db, { eid: e.id, by: req.by }); if (x && x.ok) return x; } }
  const r = await apptSet2(db, req, async () => { if (req.st === 'done' && req.aid) try { const a = await db.prepare('SELECT plan, kind, doc, task FROM appts WHERE id=?').bind(String(req.aid)).first(); if (a && a.kind === 'rmv' && a.plan) { const o2 = await getRow(db, a.plan), pr2 = o2 ? parse(o2.pros, null) : null; if (pr2 && pr2.stage !== 'fail' && p5Unremoved(pr2, [])) await p5ReimpCont(db, o2, pr2, { teeth: await p5VisitTeeth(db, a.task), by: a.doc || req.doc, note: 'نوبت برداشتن ایمپلنت انجام شد' }); else await p5FixReimpDue(db, a.plan); } if (a && a.kind === 'uncover' && a.plan && Array.isArray(req.unc)) await p5Unc(db, a.plan, req.unc, a.doc || req.doc);
    if (a && a.kind === 'uncover' && a.plan && Array.isArray(req.unc) && req.unc.length) await uncoverRest(db, String(req.aid), req.unc.map(String));
    if (a && a.plan && ['suture', 'uncover', 'impr'].includes(a.kind)) await fx5Tidy(db, a.plan); /* inside the undo's snapshot */ } catch (e) { console.error('p5 appt', e && e.message); } });
  /* fix7b: an appointment set back to «set» reopens its follow-up task; another open task of the same kind is merged, not doubled */
  try { if (r && r.ok !== false && req && req.st === 'set' && req.aid) { const a = await db.prepare('SELECT plan, task FROM appts WHERE id=?').bind(String(req.aid)).first();
    const t = a && a.task ? await db.prepare('SELECT id, plan, kind, done, info FROM tasks WHERE id=?').bind(a.task).first() : null;
    if (t && !Number(t.done) && ['suture', 'uncover', 'impr'].includes(t.kind)) {
      const others = (await db.prepare('SELECT id, info FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?').bind(t.plan, t.kind, t.id).all()).results, now = nowIso(), ops = [];
      for (const x of others) { const booked = await db.prepare("SELECT id FROM appts WHERE task=? AND st='set' AND COALESCE(time,'')<>''").bind(x.id).first();
        if (!sameFollowUp(...(booked ? [t, x] : [Object.assign({ kind: t.kind }, x), t]))) continue; /* other teeth: both stay */
        if (booked) { ops.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='نوبت دیگری برای همین کار تعیین شده' WHERE id=?").bind(now, t.id)); break; }
        ops.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='ادغام با نوبت برگردانده‌شده' WHERE id=?").bind(now, x.id), db.prepare("UPDATE appts SET st='cancel' WHERE task=? AND st='set'").bind(x.id)); }
      if (ops.length) { ops.push(bump(db)); await db.batch(ops); } } } } catch (e) { console.error('fix7b apptSet', e && e.message); }
  /* fix7c A7: the next yearly checkup is planned when this one is done */
  try {
    if (r && r.ok !== false && req.st === 'done' && req.aid) {
      const a = await db.prepare('SELECT plan, name, phone, day, task FROM appts WHERE id=?').bind(String(req.aid)).first();
      const t = a && a.task ? await db.prepare('SELECT kind FROM tasks WHERE id=?').bind(a.task).first() : null;
      if (t && t.kind === 'recall' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(a.plan).first()))
        await db.batch([db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(uuid(), a.plan, a.name || '', a.phone || '', 'recall', addMonths(12, isDay(a.day) ? a.day : undefined), nowIso(), 'چکاپ سالانه'), bump(db)]);
    }
  } catch (e) { console.error('fix7c recall', e && e.message); }
  /* fix7e: an appointment that reopens its own task (noshow / back to set) never leaves two open tasks of the same kind */
  if (r && r.ok !== false && req && req.aid && !req.sms) { try { const a = await db.prepare('SELECT task FROM appts WHERE id=?').bind(String(req.aid)).first(); const t = a && a.task ? await db.prepare('SELECT id, plan, kind, done, info FROM tasks WHERE id=?').bind(a.task).first() : null;
    if (t && t.plan && !Number(t.done) && (await db.prepare('SELECT id, info FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?').bind(t.plan, t.kind, t.id).all()).results.some(x => sameFollowUp(t, x))) await db.batch([db.prepare("UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=?").bind(nowIso(), 'همین کار باز است', t.id), bump(db)]); } catch (e) { console.error('fix7e appt task', e && e.message); } }
  /* pl11: «surgery only» patients get no prosthesis record / tasks */
  try { if (r && r.ok !== false && req.aid) { const a = await db.prepare('SELECT plan FROM appts WHERE id=?').bind(String(req.aid)).first(); if (a && a.plan) await pl11Clean(db, a.plan); } } catch (e) { console.error('pl11 appt', e && e.message); }
  return r;
}
/* td4 (owner, 2026-12-21): the prosthesis doctor of a file — a prosthesis step recorded by the shared doctor account (no personal doctor) takes its share
   here: the doctor the file was handed to (pr.pdoc, with reason and history), else settings prosDoc, else the clinic default (as the page: PROSDOC());
   never the plan's surgeon. payee: name → fin_payee row or null. at: the session's time — the doctor in force then (pr.pdocs, each hand-over with its
   time): a later hand-over never moves an earlier day's share; before the first hand-over the clinic's prosthesis doctor; a file with a hand-over
   but no history (pdocs) keeps pdoc. Only a step recorded from the release on (at >= F, kv td4from; every prosthesis step is stamped with the server's
   time): an older one keeps the payee it was billed with (old — the code before: the settings / plan doctor), so its day billed again is unchanged. */
const PROS_DOC0 = 'د. مرتضی پور';
const prosthesisDoctorOf = (pr, s0, payee, at, F, old) => { if (F && !(String(at || '') >= F)) return old || null; const H = pr && Array.isArray(pr.pdocs) && pr.pdocs.length ? pr.pdocs.filter(x => x && x.name) : null, t = String(at || '');
  const cur = H ? (t ? H.filter(x => !x.at || String(x.at) <= t).pop() : H[H.length - 1]) : pr && pr.pdoc;
  return payee(cur && cur.name) || payee(s0 && s0.prosDoc) || payee(PROS_DOC0) || null; };
/* td4 #8 (owner): who uncovered gets the share — the name given if it is a doctor, else the doctor of the uncovery appointment (that day's latest,
   else the latest of any day), else the default surgeon; never a non-doctor (reception, a role label) nor the plan's doctor. One rule for the record (p5Unc) and
   the invoice (finSuggest0, an old record too) */
async function uncoveryDoer(db, plan, by, day) {
  try { const D = (await db.prepare("SELECT name FROM fin_payee WHERE kind='doctor'").all()).results.map(p => normN(p.name)).filter(Boolean),
      isDoc = n => { const k = normN(n); return !!k && D.some(q => q === k || (k.length > 3 && (q.includes(k) || k.includes(q)))); };
    if (isDoc(by)) return String(by);
    const ap = await db.prepare("SELECT doc FROM appts WHERE plan=? AND kind='uncover' AND st IN ('set','done') AND COALESCE(doc,'')<>'' ORDER BY (day=?) DESC, day DESC, created DESC LIMIT 1").bind(String(plan), String(day || '')).first();
    return ap && isDoc(ap.doc) ? ap.doc : td2Surg(); } catch (e) { return td2Surg(); } }
/* the teeth of a done uncovering visit that were not uncovered in it still wait: their own work, for reception to give a visit */
async function uncoverRest(db, aid, done) {
  const t = await db.prepare('SELECT k.id, k.plan, k.name, k.phone, k.info FROM appts a JOIN tasks k ON k.id=a.task WHERE a.id=? AND k.kind=\'uncover\'').bind(aid).first(); if (!t) return;
  const o = await getRow(db, t.plan), pr = (o && parse(o.pros, null)) || {}, all = teethOf(t.info), rest = all.filter(k => !done.includes(k) && !(pr.unc && pr.unc[k])); if (!rest.length || !all.some(k => done.includes(k))) return;
  await db.batch([db.prepare("INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,'uncover',?,0,'','تعیین انکاوری','',?,?)").bind(uuid(), t.plan, t.name || '', t.phone || '', tehranDay(), nowIso(), rest.join(',')), bump(db)]);
}
/* which abutments were uncovered, and by whom */
async function p5Unc(db, id, teeth, by) {
  const o = await getRow(db, id); if (!o) return; const pr = parse(o.pros, null) || { log: [] }; const sg = parse(o.surg, null) || {}, L = uncLives(sg), all = new Set(); (sg.sessions || []).forEach(s => Object.keys((s && s.imp) || {}).forEach(k => all.add(k)));
  /* td4 review: one uncovery per base and life — a base already uncovered in its current life (on any day) keeps its first record; a re-implant is a
     new life. Its share: the uncovery-share record (finance/surgeon-day-fees.js), only for a life whose placing session is new (sesNew; an older one
     was paid with its surgery) */
  const td = tehranDay(), now = nowIso(), lf = k => uncLifeAt(L, k, now) || {}, life = k => lf(k).life;
  const T = teeth.slice(0, 32).map(v => tcut(v, 4)).filter((v, i, a) => a.indexOf(v) === i && all.has(v) && !(pr.unc && pr.unc[v] && pr.unc[v].at && (life(v) ? String(pr.unc[v].at) >= life(v) : tehranDay(pr.unc[v].at) === td))); if (!T.length) return;
  /* every recorded tooth is marked and logged (as before td4), a paper-course one (no life) too; only a tooth with a life gets the share record */
  const doer = await uncoveryDoer(db, o.id, by, td), NW = T.filter(k => life(k) && sesNew(lf(k).ses));
  if (NW.length) { await uncRecInit(db); await db.batch(NW.map(k => uncRecPut(db, o.id, k, life(k), td, doer))); }
  pr.unc = pr.unc || {}; T.forEach(k => { pr.unc[k] = { at: now, by: tcut(doer, 60) }; }); /* the page's «uncovered» mark (the latest life) */
  pr.log = (pr.log || []).concat([{ k: pr.stage || 'heal', at: now, by: tcut(by, 60), note: 'آنکاوری — دندان ' + T.join('، ') }]).slice(-80);
  await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db)]);
  try { await xlAuto(db, o.id, td, by); } catch (e) { console.error('td4 uncovery share', e && e.message); } /* td4 #8: the uncovering doctor's share, on this day */
}
/* reception: the re-implant appointment one week ahead shows in «صف من» (book task with a future due is listed from 7 days before) */
/* accounting suggestions: assistants' extractions per assistant; sedation only when recorded as a name */
/* finSuggest — one definition, contains layers (in the order they run): the suggestions themselves (finSuggest0, finance/044), pa5 (the base), pk1
   (finance/115), pk2 (finance/116), pk4 (prosthesis/118). Each part reads the row again by itself and an error in it is only logged, as in the old chain;
   a part that has nothing to add leaves by «break». */
async function finSuggest(db, req) {
  const r = await finSuggest0(db, req); if (!r || r.ok === false) return r;
  try {
    const o = await getRow(db, req.id), day = isDay(req.day) ? req.day : tehranDay(), sg = o ? parse(o.surg, {}) || {} : {};
    const pe = (await db.prepare('SELECT * FROM fin_payee WHERE active=1').all()).results, sv = (await db.prepare('SELECT * FROM fin_svc WHERE active=1').all()).results;
    const payee = n => { const k = normN(n); return k ? pe.find(p => normN(p.name) === k || (k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name))))) : null; };
    const byName = n => sv.find(x => normN(x.name) === normN(n));
    /* audit2 money W6: on a day >= m1from a sedation recorded with an assistant's name stays a work even when no active payee has that name (billed to the
       clinic, like sedation 1) — deactivating or renaming a payee never takes a recorded work (and its amount) off the invoice */
    const M1S = day >= await m1From(db);
    r.lines = (r.lines || []).filter(l => !(/^سدیشن/.test(l.name) && l.why === 'سدیشن' && !l.payee && !(M1S && l.wkp)));
    await xl3Init(db); const W = (await db.prepare('SELECT w.*, s.name sname FROM xl_work w LEFT JOIN fin_svc s ON s.id=w.svc WHERE w.plan=? AND w.day=? AND w.del=0 ORDER BY w.at').bind(String(req.id), day).all()).results;
    W.forEach(w => { if (!w.sname) return; r.lines.push({ svc: w.svc, name: w.sname, qty: Number(w.qty) || 1, payee: w.doc || '', init: w.init || '', why: 'کار امروز' + (w.note ? ' · ' + w.note : ''), ref: 'w:' + w.id /* the work's own id: the automatic invoice finds its recorded line by it */ }); });
    /* td2 (owner, 2026-12-17: «اسم همه رو بذار نسج سخت»): an extraction is the service «نسج سخت 1» (td2Ext, finance/197) — a day whose extractions were
       already recorded as «EXT IMPLANT» keeps that work (its recorded units, amounts and shares) */
    const XN = await td2Ext(db, String(req.id || ''), day), ext = byName(XN);
    /* audit2 money W3: on a day >= m1from the sedation and the extractions of each session stay that session's own lines (never merged with another
       session's, never only the first session's).
       audit2 money W4: an extraction line's key is its session and its payee (the assistant's payee id; an unknown name by its normalised text) — never
       its teeth, so adding / removing a tooth keeps the work (only the extra unit is billed, like GBR / pontic). Moving a tooth to another assistant is
       a change of who is paid: that assistant's work is new and an over-held line of the first gets the lasting warning. Days before m1from: as before.
       audit2 money W5 (defect 1): the key is the assistant's name AS RECORDED in the session (normalised, normN) — never a fin_payee row found by the
       fuzzy lookup: deactivating, renaming or adding a payee (m14Sync too) never renames a work that did not change (no false «gone» warning, no second
       bill). The payee lookup only says who the line pays, never which work it is. (defect 2: a tooth moved to another assistant — see wkCover.) */
    const M1D = day >= await m1From(db);
    const DD = M1D ? a2Dedup(sg, day, await a2Held(db, String(req.id || ''), day)) : null; /* audit2 money: one tooth, one record (finance/044) */
    for (const ses0 of (sg.sessions || [])) { const ses = DD && ses0 && DD.M.get(ses0) || ses0;
      if (!ses || ses.arc || tehranDay(ses.at) !== day) continue; /* fa1 N: not a paper-course session */
      const sk = wkSK(ses);
      /* audit2 money W7: on a day >= m1from the work stays even without an active service row of its name (svc '' — wkSvcFix, finance/044); its code is the fixed name */
      const cS = normN('سدیشن 1'), cE = normN(XN);
      if (typeof ses.sa === 'string' && ses.sa) { const x = byName('سدیشن 1'), p = payee(ses.sa); if ((x || M1D) && !r.lines.some(l => M1D ? l.wkc === cS && l.wkb === sk : l.svc === x.id)) r.lines.push(Object.assign({ svc: x ? x.id : '', name: x ? x.name : 'سدیشن 1', qty: 1, payee: p ? p.id : '', why: 'سدیشن', wkb: sk, wkp: normN(ses.sa) }, M1D ? { wkc: cS } : {})); }
      const w = p5Who(ses, 'ext'); if (!w || (!ext && !M1D)) continue;
      const pe1 = td1Tp(parse(o && o.data, {}) || {})('ext') || (XN === TD2_EXT ? await td2ExtP(db) : ''); /* td1 #15: at the plan's extraction tariff; td2: else the settings extraction tariff (what the patient pays), never the hard-tissue list price */
      const RT = M1D ? reimplantTeeth(ses) : [], xh = RT.length ? byName(rhName(XN)) : null; /* re-implant: the extraction of a re-implanted tooth at half tariff, its own work (finance/reimplant-half-tariff.js) */
      Object.entries(w).forEach(([name, keys0]) => { const hk = keys0.filter(k => RT.includes(k)), keys = keys0.filter(k => !RT.includes(k)), p = payee(name), kb = M1D ? sk + '.x' + wkH(normN(name)) : sk + '.' + wkH(name);
        if (hk.length) r.lines.push({ svc: xh ? xh.id : '', name: xh ? xh.name : rhName(XN), qty: hk.length, payee: p ? p.id : '', why: XN + ' · کاشت مجدد (نصف تعرفه) (' + name + ')', wkb: rhKb(sk, kb), wkp: normN(name), wkc: normN(rhName(XN)), wkt: hk.map(String).sort().join(','), ...(pe1 === '' ? {} : { price: Math.round(pe1 / 2), tp: 1 }) });
        if (!keys.length) return; const e = r.lines.find(l => M1D ? l.wkc === cE && l.wkb === kb : l.svc === ext.id && l.payee === (p ? p.id : '')); if (e) { e.qty += keys.length; if (M1D) e.wkt = [...new Set(String(e.wkt || '').split(',').filter(Boolean).concat(keys.map(String)))].sort().join(','); } else r.lines.push(Object.assign({ svc: ext ? ext.id : '', name: ext ? ext.name : XN, qty: keys.length, payee: p ? p.id : '', why: (XN === TD2_EXT ? 'نسج سخت — کشیدن دندان (' : 'کشیدن دندان (') + name + ')', wkb: kb, wkp: normN(name) }, M1D ? { wkc: cE, wkt: keys.map(String).sort().join(',') /* audit2 money W13: the teeth of this work (xlAuto: a tooth that moved to another assistant takes its recorded unit with it) */ } : {}, pe1 === '' ? {} : { price: pe1, tp: 1 })); });
    }
  } catch (e) { console.error('p5 finSuggest', e && e.message); }
  /* pk1: the surgical guide — one line on the day of the first surgery session (qty = jaws, price per jaw as typed by the consultant) */
  try { pk1: { const o = await getRow(db, req.id); if (!o) break pk1; const d = parse(o.data, {}) || {}, sg = parse(o.surg, {}) || {}, g = pk1Sgd(d);
    if (!g) break pk1; const day = isDay(req.day) ? req.day : tehranDay(), first = (sg.sessions || []).filter(x => x && !x.arc)[0] /* fa1 N: the first surgery on the site, not the paper course */; if (!first || tehranDay(first.at) !== day) break pk1;
    const id = await pk1SgdSvc(db); const S = (sg.sessions || []).filter(x => x && !x.arc && tehranDay(x.at) === day), had = S.flatMap(x => (Array.isArray(x.oth) ? x.oth : []).filter(y => y && Number(y.amt) > 0 && String(y.t || '').trim().startsWith(M45_GD)).flatMap(y => guideRowJaws(y.t)));
    if ((r.lines || []).some(l => l.svc === id) && (!had.length || planGuideJaws(d).some(j => had.includes(j)))) break pk1; /* a guide row of the day for another jaw is its own line */
    const s = await settings(db), pe = (await db.prepare('SELECT id, name FROM fin_payee WHERE active=1').all()).results, nm = normN(first.by || s.surgeon || (d.h || {}).doc || ''), who = pe.find(p => normN(p.name) === nm) || pe.find(p => nm && nm.length > 3 && (normN(p.name).includes(nm) || nm.includes(normN(p.name)))) || null;
    r.lines = (r.lines || []).concat([{ svc: id, name: PK1_SVC, qty: g.n, price: g.a, payee: who ? who.id : '', wkb: 'G', wkc: day >= await m1From(db) ? normN(PK1_SVC) : undefined /* audit2 money W7 */, wkp: typeof first.by === 'string' ? normN(first.by) : '', why: 'گاید جراحی — ' + ({ U: 'فک بالا', L: 'فک پایین', B: 'هر دو فک' })[g.j] + ' (مبلغ مشاور)' }]);
  } } catch (e) { console.error('pk1 finSuggest', e && e.message); }
  /* pk2: a re-implant = service line at the tariff typed on the surgery day, doctor fee 0 */
  try { pk2: { const o = await getRow(db, req.id); if (!o) break pk2; const sg = parse(o.surg, {}) || {}, day = isDay(req.day) ? req.day : tehranDay(), R = pk2Redo(sg, day), keys = Object.keys(R); if (!keys.length) break pk2;
    const id = await pk2Svc(db), base = (r.lines || []).filter(l => !(l && /^کاشت مجدد \|/.test(String(l.why || ''))));
    const sur = (r.lines || []).find(l => l && /^کاشت مجدد \|/.test(String(l.why || ''))), src = sur || (r.lines || []).find(l => l && l.payee) || {}, payee = src.payee || '', wkp = typeof src.wkp === 'string' ? src.wkp : undefined;
    const c2 = day >= await m1From(db) ? normN(PK2_SVC) : undefined; /* audit2 money W7 */
    keys.forEach(k => { const x = R[k]; base.push({ svc: id, name: PK2_SVC, qty: 1, price: x.rp, payee, wkp, fee0: 1, wkb: x.sk /* audit2 money W3: the re-implant's own session */, wkc: c2, why: PK2_RI[x.ri] + ' | ' + [x.m.b, x.m.sys].filter(Boolean).join(' ') + ' | ' + xlSize(x.m) + ' | دندان ' + k + ' | #pk2:' + k }); });
    r.lines = base;
  } } catch (e) { console.error('pk2 finSuggest', e && e.message); }
  /* pk4: one line per typed prosthesis session of the day (replaces the old impression / delivery / try-in lines of that day) */
  try { pk4: { const o = await getRow(db, req.id); if (!o) break pk4; const pr = parse(o.pros, null); const day = isDay(req.day) ? req.day : tehranDay();
    const S = (pr && Array.isArray(pr.sess) ? pr.sess : []).filter(s => s && s.ty && PK4_TY[s.ty] && tehranDay(s.at) === day); if (!S.length) break pk4;
    const old = new Set(['قالبگیری پایه', 'قالبگیری پوینتیک', 'قالبگیری مجدد پایه', 'قالبگیری مجدد پوینتیک', 'تحویل پایه', 'تحویل پوینتیک', 'تحویل مجدد پایه', 'تحویل مجدد پوینتیک', 'امتحان رزین', 'امتحان رزین اباتمنت']);
    const lines = (r.lines || []).filter(l => !old.has(l.name) && !/#pk4/.test(String(l.why || '')));
    const pe = (await db.prepare('SELECT id, name, kind FROM fin_payee WHERE active=1').all()).results, s0 = await settings(db);
    const payee = n => { const k = normN(n); return k ? pe.find(p => normN(p.name) === k || (k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name))))) : null; };
    const clinic = pe.find(p => p.kind === 'clinic'), M4 = day >= await m1From(db) /* audit2 money W7 */, F = await td4From(db), docOld = payee(s0.prosDoc) || payee(((parse(o.data, {}) || {}).h || {}).doc) || null; /* td4: an older step's payee, as before */
    for (const s of S) { const who = payee(s.by) || prosthesisDoctorOf(pr, s0, payee, s.at, F, docOld) /* td4: the shared account → the prosthesis doctor of that day */, pt = s.pt || {}, na = Object.values(pt).filter(v => v === 'a').length, np = Object.values(pt).filter(v => v === 'p').length, N = PK4_SVC[s.ty] || [], tag = '#pk4:' + (s.amt ? 'amt=' + s.amt : s.redo ? 'amt=0' : 'cat');
      const why = PK4_TY[s.ty] + (Object.keys(pt).length ? ' | ' + pk4Roles(pt) : '') + (s.redo ? ' | مجدد' : '') + (s.cem ? ' | چسب ' + (PK4_CEM[s.cem] || s.cem) : '') + ' | ' + tag;
      const first = (pr.sess || []).find(z => z && z.ty === s.ty && !z.redo), init = first ? (payee(first.by) || prosthesisDoctorOf(pr, s0, payee, first.at, F, docOld)) : null;
      const push = async (name, qty, rule) => { if (!qty) return; const sv = await pk4Svc(db, name, 'p', rule); const l = { svc: sv.id, name: sv.name, qty, payee: who ? who.id : '', why, wkb: 'P' + wkH(s.at || s.dk || ''), wkp: typeof s.by === 'string' ? normN(s.by) : '' }; if (M4) l.wkc = normN(name); /* audit2 money W7 */ /* audit2 money W1 R2: the session's own key */ if (rule === 'clinic') l.init = (init || who || clinic || {}).id || ''; if (s.amt) { l.price = Math.round(s.amt / qty); l.amtFix = s.amt; } if (s.redo && !(s.re2 && s.amt)) { l.price = 0; l.amtFix = 0; l.fee0 = 1; } lines.push(l); };
      if (s.ty === 'impr' || s.ty === 'deliv' || s.ty === 'deliv2') { if (s.amt) await push(N[0], Math.max(1, na) , 'doctor'); else { await push(s.redo ? N[2] : N[0], Math.max(1, na), s.redo ? 'clinic' : 'doctor'); await push(s.redo ? N[3] : N[1], np, s.redo ? 'clinic' : 'doctor'); } }
      else await push(N[0], 1, 'doctor'); }
    r.lines = lines;
  } } catch (e) { console.error('pk4 finSuggest', e && e.message); }
  /* audit2 money W1: every suggested line is one work of the day with its identity (wk) and Persian label (wkn); on a day >= m1from a person's form links
     its lines to these (wkOn), and wkHeld says what the live persons' forms of the day already hold ({inv, wk, qty, fr}) — the page shows what is free */
  try { const pe = (await db.prepare('SELECT id, name, kind FROM fin_payee').all()).results, CK = await clinicIncomeKeys(db, String(req.id || '')), NL = new Set((r.lines || []).filter(l => clinicIncomeNew(CK, l))); /* td4: before wkTag drops wkb */
    wkTag(r.lines, pe); clinicIncomeLines(r.lines, pe, l => NL.has(l)); /* td4 #8 */ const day = isDay(req.day) ? req.day : tehranDay();
    r.wkOn = day >= await m1From(db); r.wkHeld = [];
    if (r.wkOn) await wkSvcFix(db, r, req.id, day); /* audit2 money W7: the service of each work from its record, never only the active catalog row */
    if (r.wkOn) { await m1Init(db); (await db.prepare(`SELECT id, no, lines, fr FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no`).bind(String(req.id || ''), day).all()).results
      .forEach(v => wkEach(v, (k, n, nm, fr, hl) => r.wkHeld.push(Object.assign({ inv: v.id, no: Number(v.no) || 0, wk: k, qty: n, fr }, fr ? {} : { l: hl }))));
      /* audit2 money W9: the recorded units of each work (the unit ledger: n, amount a, share f, no-share z, service s, payee p, work code c; W10: h who bills it — a form id, «f:» + form id, «c», «a») — the page
         shows a form line taking recorded units with their recorded amount and share, exactly as finInvSave (wkuForm) saves it */
      const LG = await wkuGet(db, String(req.id || ''), day);
      /* audit2 money W24 (verifier round 23): wkHu — every unit a person's form line holds (h = «<form>#<line key>»), with its recorded amount, gone works
         too: when a line is relinked the page tells a stored price that was only its units' recorded amount (re-priced from the new work) from a TYPED one
         (kept) — read only, no money computed here */
      r.wkHu = []; Object.keys(LG).forEach(k => Object.values(LG[k]).forEach(u => { if (Number(u.n) >= 1 && u.svc && /#/.test(String(u.h || ''))) r.wkHu.push({ k, n: Number(u.n), h: String(u.h), a: Number(u.amt) || 0 }); })); { (r.lines || []).forEach(l => { if (!l || !l.wk || !LG[l.wk]) return; const U = Object.values(LG[l.wk]).filter(u => Number(u.n) >= 1 && u.svc).sort((a, b) => a.n - b.n);
        const ct = typeof l.wkt === 'string' ? l.wkt.split(',') : null; /* W20: o — a unit on a tooth its work no longer does (a line keeps such units last: wkuAssign) */
        if (U.length) l.wku = U.map(u => Object.assign({ n: Number(u.n), a: Number(u.amt) || 0, f: Number(u.fee) || 0, z: Number(u.fee0) ? 1 : 0, s: u.svc, p: u.payee, c: u.wkc || '', h: u.h || '' }, u.pf ? { g: wkPf(u).f } : {}, wkLx(u) ? { x: { h: String(wkLx(u).h), n: Number(wkLx(u).n) } } : {} /* W27: x — the unit a line's replacement stands in for (wkOwn) */, ct && u.tt && !ct.includes(u.tt) ? { o: 1 } : {}, u.tt ? { t: String(u.tt) } : {})); }); } /* W23: t — the unit's tooth (the page orders units as wkOrd) */ /* W17: g — the unit's recorded share per person (pf; wkuOn) */
      /* audit2 money W5 (defect 2): a sibling work's units covered by a form's extra units (wkCover) are held too — by the first form holding the extra
         (cov: the work whose line covers it) — so the page never offers them as free */
      const WQ = {}, HA = {}, F1 = {}; (r.lines || []).forEach(l => { if (l && l.wk) WQ[l.wk] = (WQ[l.wk] || 0) + (Number(l.qty) || 0); }); r.wkHeld.forEach(z => { HA[z.wk] = (HA[z.wk] || 0) + z.qty; if (!F1[z.wk]) F1[z.wk] = z.inv; });
      const WL = {}; (r.lines || []).forEach(l => { if (l && l.wk && !WL[l.wk]) WL[l.wk] = l; }); /* audit2 money W16 (CV): the tooth-aware cover, as finInvSave */
      /* audit2 money W17 (verifier round 16, D2): only units a live form holds count, and each cover is shown on the form whose unit stands for that tooth
         (the page of that form sees it as its own; every other form sees it held) — the first form holding the work only for the rest */
      const FI = new Set(r.wkHeld.map(z => String(z.inv))), HU = new Set();
      /* W20: the placement xlAuto makes (wkView / wkPlace on a copy of the ledger with every live form): HO — the extra held units with the sibling that does
         exactly their tooth (P1) */
      const FV = (await db.prepare(`SELECT id, no, lines, fr FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no`).bind(String(req.id || ''), day).all()).results.map(v => ({ h: String(v.id), no: Number(v.no) || 0, lines: parse(v.lines, []) || [], fr: parse(v.fr, []) || [] }));
      const VW = Object.keys(LG).length ? await wkView(db, LG, r, wkuForms(FV), { plan: String(req.id || ''), day }) : { P: { HW: [] } }, HWA = VW.P.HW.filter(w => FI.has(wkHOwner(w.h)));
      /* audit2 money W26 (verifier round 25, defect 1): v — a recorded unit the cover reserves (its tooth is what a person's held unit stands for, identity
         P1'): no line of a form takes it as free (wkuAssign reserves it first); vf / vk — the form and the work of that held unit (the form itself, releasing
         it, frees it) */
      VW.P.HW.forEach(w => { if (!w.j || w.orf) return; (r.lines || []).forEach(l => { if (!l || l.wk !== w.j || !Array.isArray(l.wku)) return; const u = l.wku.find(x => x.t === String(w.t)); /* W27: also a unit a line of that work holds — the cover takes it from the line (wkuAssign) */
        if (u) Object.assign(u, { v: 1, vf: wkHOwner(w.h), vk: w.k }); }); });
      const HO = HWA.filter(w => w.j).map(w => ({ k: w.k, j: w.j, n: Number(w.n), h: String(w.h || ''), f: wkHOwner(w.h), t: w.t }));
      /* W20 (owner policy P1): only the exact-tooth cover, as finInvSave / xlAuto */
      wkCover(WQ, HA, j => !wkTyped((r.lines || []).find(l => l && l.wk === j)), k => HO.filter(x => x.k === k).map(x => x.j), k => HWA.filter(w => w.k === k).length).mv.forEach(m => { let n = m.n; const by = {};
        HO.forEach((x, i) => { if (n > 0 && !HU.has(i) && x.k === m.k && x.j === m.j) { HU.add(i); n--; by[x.f] = (by[x.f] || 0) + 1; } }); if (n > 0) by[F1[m.k]] = (by[F1[m.k]] || 0) + n;
        Object.keys(by).forEach(inv => r.wkHeld.push({ inv, wk: m.j, qty: by[inv], fr: 0, cov: m.k })); });
      /* audit2 money W17 (D1): a held unit on a tooth its work no longer does follows that tooth when its form releases it (its line relinked to the
         person who now does the tooth) — wkf on that person's work: the unit's recorded amount, the share it will take (wkPf / wkFeeFor, as xlAuto) and
         the holder, so the page of THAT form prices the relinked line exactly as finInvSave (wkPlan) saves it */
      if (HO.length) { const FEE = {}; (await db.prepare('SELECT svc, payee, amount FROM fin_fee').all()).results.forEach(x => { FEE[x.svc + '|' + x.payee] = Number(x.amount) || 0; });
        HO.forEach(x => { const u = (LG[x.k] || {})[x.n], l = WL[x.j]; if (!u || !l || !u.svc) return; const py = l.payee || '';
          /* audit2 money W27 (verifier round 26, page == server): the released unit follows its tooth only to a work that has no unit of that tooth (wkPlace) —
             a work that already records it (its own unit, or the cover's record) keeps its own; the page then prices from that work's units (wku) */
          if (Object.values((VW.LP || {})[x.j] || {}).some(w => Number(w.n) >= 1 && String(w.tt || '') === String(u.tt || ''))) return;
          const P = wkPf(u), f = wkFeeFor(u, py, P, FEE), one = w => { const Q = wkPf(w), e = wkFeeFor(w, py, Q, FEE); return { n: Number(w.n), a: Number(w.amt) || 0, f: e, g: Object.assign({}, Q.f, { [py]: e }), z: Number(w.fee0) ? 1 : 0, s: w.svc, c: w.wkc || '' }; };
          /* audit2 money W18 (verifier round 17, Q1): n — this held unit; hu — every unit its holder (the form line / free mark) has of that work, number order,
             priced for this person: a line that keeps FEWER units than it held keeps its lowest numbers (wkPlace), so the highest go — a held unit on a
             gone tooth goes itself, or (a kept one) swaps teeth with a released unit that then follows the tooth with ITS recorded amount (the page's fiUA) */
          /* W20: in the order the holder keeps them (wkuAssign / wkPlace: the units on a tooth the work still does first, then number order) */
          const ct = String((WL[x.k] || {}).wkt || '').split(','), hu = Object.values(LG[x.k] || {}).filter(w => Number(w.n) >= 1 && w.svc && String(w.h || '') === x.h).sort((p, q) => (ct.includes(p.tt) ? 0 : 1) - (ct.includes(q.tt) ? 0 : 1) || (!p.tt || !q.tt ? p.n - q.n : (Number(p.amt) || 0) - (Number(q.amt) || 0) || (Number(p.fee) || 0) - (Number(q.fee) || 0) || (String(p.tt) < String(q.tt) ? -1 : String(p.tt) > String(q.tt) ? 1 : p.n - q.n))).map(one); /* W23: wkOrd */
          (l.wkf = l.wkf || []).push({ k: x.k, h: x.h, n: Number(x.n), t: String(u.tt || ''), hu, inv: x.f, a: Number(u.amt) || 0, f, g: Object.assign({}, P.f, { [py]: f }), z: Number(u.fee0) ? 1 : 0, s: u.svc, p: py, c: u.wkc || '' }); }); }
      /* audit2 money W20 (owner policy P6): wkSvcW — [{inv, no, wk, t}] a person's form line that still bills its recorded unit with the work's OLD service
         (the work's service / brand changed in the session); the page shows it on that form until the line is saved with the work's service */
      r.wkSvcW = []; if (FI.size) { const SN = {}, SP = {}; (await db.prepare('SELECT id, name, price FROM fin_svc').all()).results.forEach(x => { SN[x.id] = x.name || ''; SP[x.id] = Number(x.price) || 0; });
        (await db.prepare(`SELECT id, no, lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no`).bind(String(req.id || ''), day).all()).results.forEach(v => (parse(v.lines, []) || []).forEach((z, i) => {
          if (!z || !z.wk || !WL[z.wk]) return; const hl = wkuHL(v.id, z, i), t = wkSvcChg(z, Object.values(LG[z.wk] || {}).filter(u => Number(u.n) >= 1 && String(u.h || '') === hl), WL[z.wk], SN, SP);
          if (t) r.wkSvcW.push({ inv: v.id, no: Number(v.no) || 0, wk: z.wk, t }); })); } }
  } catch (e) { console.error('wk finSuggest', e && e.message); }
  return r;
}
/* manager report: work per assistant per section (units), and the failures with their re-implant dates */
MR_KINDS.push('asst');
MR.asst = async (db, q) => {
  const a = tehStart(q.from), b = tehStart(addDays(1, q.to));
  const rows = (await db.prepare(`SELECT id, surg, pros FROM plans WHERE surg IS NOT NULL OR pros IS NOT NULL`).all()).results, A = {}, F = { open: 0, due: 0, re: 0, wait: 0 };
  rows.forEach(o => { const sg = parse(o.surg, null) || {}, pr = parse(o.pros, null);
    (sg.sessions || []).forEach(ses => { const at = ses.savedAt || ses.at || ''; if (!(at >= a && at < b)) return; const S = ses.s || {};
      Object.keys(S).forEach(id => { if (P5_SOLO.includes(id)) return; const g = id === 'gbr' ? td2Gt(ses) : null; /* td2: GBR + GBR* units per doctor of the session's totals */
        let E; if (g) { const m = {}; g.by.concat(g.sby).forEach(([nm, q]) => { if (nm && q > 0) m[nm] = (m[nm] || 0) + q; }); E = Object.entries(m); }
        else { const w = p5Who(ses, id); if (!w) return; E = Object.entries(w).filter(([, keys]) => keys.length).map(([name, keys]) => [name, keys.length + (id === 'gbr' ? gbrExtra({ sel: keys, icnt: (S.gbr || {}).icnt }) : 0) /* gbr1 */]); }
        E.forEach(([name, q]) => { const k = name + '|' + id, x = A[k] || (A[k] = { by: name, sec: id, n: 0, ses: 0, pl: new Set() }); x.n += q; x.ses++; x.pl.add(o.id); }); }); });
    ((pr && pr.fails) || []).forEach(f => { if (!f.cont) return; if (f.end) F.re++; else if (f.removed) { if (!f.wo) F.due++; } else F.wait++; });
    if (pr && pr.stage === 'fail') F.open++; });
  return { rows: Object.values(A).map(x => ({ by: x.by, sec: x.sec, n: x.n, ses: x.ses, pl: x.pl.size })), fails: F };
};
