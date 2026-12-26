/* works whose income is the clinic's and whose doctor gets a share apart (pontic, crown, uncovery, healing) */
/* #5 pontic is clinic income: its doctor share comes only from the manager's share table */
const isPonticService = s => !!s && normalizeName(s.name) === normalizeName(PONTIC_SERVICE);
/* td4 #8 (owner, 2026-12-21): pontic, crowns (the impression / try-in / delivery steps of the crown), uncovery and healing are clinic income — the
   invoice line is the clinic's (payee «کلینیک», l.ci = 1) and the doctor who did the work gets his share apart (l.sp), from the manager's share table
   (fin_fee of the service for him; none → 0), on the day he did it. Uncovery: the patient pays it with the surgery (a clinic line with no share); the
   doctor who uncovered gets his share on the uncovery day (a share-only line without an amount, shOnly). Re-implant half services follow their base. */
/* the redo steps («… مجدد …») stay as they were: already the clinic's, no share */
const CLINIC_INCOME_SVC = [PONTIC_SERVICE, 'آنکاوری', 'هیلینگ امانی', 'هیلینگ', 'قالبگیری پایه', 'قالبگیری پوینتیک', 'تحویل پایه', 'تحویل پوینتیک', 'امتحان رزین', 'امتحان رزین اباتمنت', 'قالبگیری روکش دندانی', 'هزینه روکش', 'مابه التفاوت پوینتیک'];
const clinicIncomeBase = n => normalizeName(String(n || '').split(' · کاشت مجدد')[0]);
const clinicIncomeService = n => { const k = clinicIncomeBase(n); return !!k && CLINIC_INCOME_SVC.some(x => normalizeName(x) === k); };
/* the healing closed on the uncovery day: a share-only line of the uncovery record. «بستن هیلینگ» of a paper file (its own lines) stays the doctor's work, as recorded */
const isClosedHealingShare = l => !!l && !!l.shOnly && clinicIncomeBase(l.name) === normalizeName(UNCOVERY_DAY_SHARE_SERVICE);
/* td4 (owner: no rebuild of the past) — old or new shape, one stored fact per record: a surgery session recorded by this server carries ses.ci = 1
   (surgSave; a correction keeps the stored value), never the page's value nor its time; a prosthesis step (pros.log / pros.sess) is stamped with the
   server's own time, so it is new from kv td4from (the first start of this server) on. Only a new record's lines take the clinic-income shape and its
   bases the uncovery record; an older one keeps the old shape everywhere (as billed). */
const usesClinicIncomeRules = ses => !!ses && Number(ses.ci) === 1;
/* the work keys (wkb) of a plan's new records; a share-only uncovery line («U…») comes from the uncovery record, always new */
async function clinicIncomeKeys(db, id) { const K = new Set(), o = await getRow(db, id); if (!o) return K; const sg = parseJsonOr(o.surg, null) || {}, pr = parseJsonOr(o.pros, null) || {}, F = await getClinicIncomeRuleStart(db);
  (sg.sessions || []).forEach(s => { if (usesClinicIncomeRules(s)) K.add(getSurgerySessionKey(s)); });
  (Array.isArray(pr.log) ? pr.log : []).forEach(l => { if (l && l.at && String(l.at) >= F) K.add('L' + hashText(l.at)); });
  (Array.isArray(pr.sess) ? pr.sess : []).forEach(s => { if (s && s.at && String(s.at) >= F) K.add('P' + hashText(s.at)); });
  return K; }
/* owner, 2026-12-26: uncovery, healing and pontic charged on the surgery day are the clinic's only — no doctor on the line and no share; the doctor's
   share is the uncovery day's (its share-only line). Only a session recorded with ses.cio = 1; an earlier one keeps its surgeon and his share, corrected too */
const CLINIC_ONLY_SVC = [PONTIC_SERVICE, 'آنکاوری', 'هیلینگ امانی', 'هیلینگ'].map(normalizeName);
async function clinicOnlyKeys(db, id) { const o = await getRow(db, id), sg = (o && parseJsonOr(o.surg, null)) || {};
  return new Set((sg.sessions || []).filter(s => usesClinicIncomeRules(s) && Number(s.cio) === 1).map(getSurgerySessionKey)); }
/* before the work ids are set, so the work's label names no doctor either */
function clinicOnlyLines(lines, pe, K) { const clinic = (pe || []).find(p => p.kind === 'clinic'); if (!clinic) return;
  for (const l of (lines || [])) { if (!l || l.shOnly || !K.has(String(l.wkb || '').split('.')[0]) || !CLINIC_ONLY_SVC.includes(clinicIncomeBase(l.name))) continue;
    l.payee = l.init = clinic.id; l.clinicOnly = 1; /* read by a person's form (page and keepClinicOnlyWorks), never stored */ if (l.why) l.why = String(l.why).replace(' (جراح)', ''); } }
/* a person's form: a line linked to such a work (W: the works of the day by wk) is the clinic's whatever doctor was picked on it; a line changed to
   another service, or without a link (an extra service), stays as the person wrote it */
async function keepClinicOnlyWorks(db, lines, W) { const L = (lines || []).filter(l => l && l.wk && W[l.wk] && W[l.wk].clinicOnly); if (!L.length) return;
  const own = new Set((await db.prepare('SELECT id, name FROM fin_svc').all()).results.filter(s => CLINIC_ONLY_SVC.includes(clinicIncomeBase(s.name))).map(s => s.id));
  for (const l of L) if (own.has(l.svc)) { l.payee = l.init = W[l.wk].payee; l.ci = 1; delete l.sp; } }
const clinicIncomeNew = (K, l) => { const b = String((l && l.wkb) || ''); return b.startsWith('U') || K.has(b.split('.')[0]); };
/* the suggested lines of a day (suggestInvoice, after the work ids are set): each clinic-income line of a new record (isNew) goes to the clinic, its doctor to l.sp */
function clinicIncomeLines(lines, pe, isNew) { const P = pe || [], clinic = P.find(p => p.kind === 'clinic'); if (!clinic) return lines;
  const byName = n => { const k = normalizeName(n); return k ? P.find(p => p.kind !== 'clinic' && normalizeName(p.name) === k) || P.find(p => p.kind !== 'clinic' && k.length > 3 && (normalizeName(p.name).includes(k) || k.includes(normalizeName(p.name)))) || null : null; };
  for (const l of (lines || [])) { if (!l || !(clinicIncomeService(l.name) || isClosedHealingShare(l)) || (isNew && !isNew(l))) continue; const p = P.find(x => x.id === l.payee), unc = clinicIncomeBase(l.name) === normalizeName('آنکاوری');
    let w = p && p.kind !== 'clinic' ? p : null; if (!p && !unc) w = byName(l.wkp) || byName(getDefaultSurgeon()); /* healing: the doctor of the session */
    if (unc && !l.shOnly && /^آنکاوری( · کاشت مجدد|$)/.test(String(l.why || ''))) w = null; /* the uncovery charged with the surgery session: its share is the uncovering doctor's, on that day */
    l.payee = clinic.id; l.ci = 1; if (w) { l.sp = w.id; if (!l.init) l.init = w.id; } else delete l.sp; }
  return lines; }
/* td4: kv td4from — the time of the first start of this server; only the prosthesis steps (stamped with the server's time) are told old or new by it */
async function getClinicIncomeRuleStart(db) {
  const ok = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v), nw = nowIso();
  try { let v = await kvGet(db, 'td4from'); if (!ok(v)) { await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('td4from', nw, Date.now()).run(); v = await kvGet(db, 'td4from'); } return ok(v) ? v : nw; } catch (e) { return nw; }
}
