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
   uncovery works, visits or the doctor's share); a tooth taken off as a repeat (onlyTeeth) comes off it too */
function sessionUncoveryUnits(ses, S, onlyTeeth) { const a = coverBaseUnits(ses, S, onlyTeeth); if (!ses || ses.ucn == null || ses.ucn === '') return a;
  return Math.max(0, parseHealingCount(ses.ucn) - (onlyTeeth ? coverBaseUnits(ses, S) - a : 0)); }
/* ses.drp: the bases of the teeth dropRepeatedWorks took off (a session with the counts of 2026-12-23 only; an earlier one keeps its recorded invoice): one without a
   cover had no uncovery, so nothing comes off for it */
function coverBaseUnits(ses, S, onlyTeeth) { const q = uncoveryUnits(S, onlyTeeth); if (!ses || !Number(ses.ucv) || !S || typeof S !== 'object') return q;
  const im = Object.assign({}, ses.drp, ses.imp && typeof ses.imp === 'object' ? ses.imp : {}), on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [];
  let free = 0; ['imp', 'aox', 'ovd'].forEach(id => { const x = S[id]; if (x && typeof x === 'object') on(x.sel).filter(k => /^[UL][RL]\d$/.test(k) && (id !== 'imp' || !onlyTeeth || onlyTeeth.includes(k))).forEach(k => { const m = im[k]; if (m && m.ht && m.ht !== 'cover') free++; }); });
  return Math.max(0, q - free); }
/* when the uncovering is due: the surgeon's own choice (ses.unc, 2..7 months) wins */
function cov_ready(ses, brand) { const m = Number(ses && ses.unc); if (m >= 2 && m <= 7) return addMonths(Math.round(m)); const ko = Object.keys(ses.imp || {}).some(k => (ses.imp[k] || {}).g === 'ko' || (!(ses.imp[k] || {}).g && brand === 'ko')); return addMonths(ko ? 4 : 3); }

/* the teeth of a done uncovering visit that were not uncovered in it still wait: their own work, for reception to give a visit */
async function uncoverRest(db, aid, done) {
  const t = await db.prepare('SELECT k.id, k.plan, k.name, k.phone, k.info FROM appts a JOIN tasks k ON k.id=a.task WHERE a.id=? AND k.kind=\'uncover\'').bind(aid).first(); if (!t) return;
  const o = await getRow(db, t.plan), pr = (o && parseJsonOr(o.pros, null)) || {}, all = teethOf(t.info), rest = all.filter(k => !done.includes(k) && !(pr.unc && pr.unc[k])); if (!rest.length || !all.some(k => done.includes(k))) return;
  await db.batch([db.prepare("INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,'uncover',?,0,'','تعیین انکاوری','',?,?)").bind(uuid(), t.plan, t.name || '', t.phone || '', tehranDay(), nowIso(), rest.join(',')), bumpQueueVersion(db)]);
}
/* which abutments were uncovered, and by whom */
async function recordUncoveredTeeth(db, id, teeth, by) {
  const o = await getRow(db, id); if (!o) return; const pr = parseJsonOr(o.pros, null) || { log: [] }; const sg = parseJsonOr(o.surg, null) || {}, L = listImplantLives(sg), all = new Set(); (sg.sessions || []).forEach(s => Object.keys((s && s.imp) || {}).forEach(k => all.add(k)));
  /* td4 review: one uncovery per base and life — a base already uncovered in its current life (on any day) keeps its first record; a re-implant is a
     new life. Its share: the uncovery-share record (surgery/uncovery-share-records.js), only for a life whose placing session is new (usesClinicIncomeRules; an older one
     was paid with its surgery) */
  const td = tehranDay(), now = nowIso(), lf = k => findImplantLifeAt(L, k, now) || {}, life = k => lf(k).life;
  const T = teeth.slice(0, 32).map(v => trimToLength(v, 4)).filter((v, i, a) => a.indexOf(v) === i && all.has(v) && !(pr.unc && pr.unc[v] && pr.unc[v].at && (life(v) ? String(pr.unc[v].at) >= life(v) : tehranDay(pr.unc[v].at) === td))); if (!T.length) return;
  /* every recorded tooth is marked and logged (as before td4), a paper-course one (no life) too; only a tooth with a life gets the share record */
  const doer = await uncoveryDoer(db, o.id, by, td), NW = T.filter(k => life(k) && usesClinicIncomeRules(lf(k).ses));
  if (NW.length) { await initUncoverShareRecords(db); await db.batch(NW.map(k => prepareUncoverShareRecordInsert(db, o.id, k, life(k), td, doer))); }
  pr.unc = pr.unc || {}; T.forEach(k => { pr.unc[k] = { at: now, by: trimToLength(doer, 60) }; }); /* the page's «uncovered» mark (the latest life) */
  pr.log = (pr.log || []).concat([{ k: pr.stage || 'heal', at: now, by: trimToLength(by, 60), note: 'آنکاوری — دندان ' + T.join('، ') }]).slice(-80);
  await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)]);
  try { await rebuildAutoInvoice(db, o.id, td, by); await settlePostedDiscount(db, o.id, by, ''); } catch (e) { console.error('td4 uncovery share', e && e.message); } /* td4 #8: the uncovering doctor's share, on this day */
}
