/* #5 pontic is clinic income: its doctor share comes only from the manager's share table */
const td2Pon = s => !!s && normN(s.name) === normN(TD2_PON);
/* td4 #8 (owner, 2026-12-21): pontic, crowns (the impression / try-in / delivery steps of the crown), uncovery and healing are clinic income — the
   invoice line is the clinic's (payee «کلینیک», l.ci = 1) and the doctor who did the work gets his share apart (l.sp), from the manager's share table
   (fin_fee of the service for him; none → 0), on the day he did it. Uncovery: the patient pays it with the surgery (a clinic line with no share); the
   doctor who uncovered gets his share on the uncovery day (a share-only line without an amount, shOnly). Re-implant half services follow their base. */
/* the redo steps («… مجدد …») stay as they were: already the clinic's, no share */
const CLINIC_INCOME_SVC = [TD2_PON, 'آنکاوری', 'هیلینگ امانی', 'قالبگیری پایه', 'قالبگیری پوینتیک', 'تحویل پایه', 'تحویل پوینتیک', 'امتحان رزین', 'امتحان رزین اباتمنت', 'قالبگیری روکش دندانی', 'هزینه روکش', 'مابه التفاوت پوینتیک'];
const clinicIncomeBase = n => normN(String(n || '').split(' · کاشت مجدد')[0]);
const clinicIncomeService = n => { const k = clinicIncomeBase(n); return !!k && CLINIC_INCOME_SVC.some(x => normN(x) === k); };
/* td4 (owner: no rebuild of the past) — old or new shape, one stored fact per record: a surgery session recorded by this server carries ses.ci = 1
   (surgSave; a correction keeps the stored value), never the page's value nor its time; a prosthesis step (pros.log / pros.sess) is stamped with the
   server's own time, so it is new from kv td4from (the first start of this server) on. Only a new record's lines take the clinic-income shape and its
   bases the uncovery record; an older one keeps the old shape everywhere (as billed). */
const sesNew = ses => !!ses && Number(ses.ci) === 1;
/* the work keys (wkb) of a plan's new records; a share-only uncovery line («U…») comes from the uncovery record, always new */
async function clinicIncomeKeys(db, id) { const K = new Set(), o = await getRow(db, id); if (!o) return K; const sg = parse(o.surg, null) || {}, pr = parse(o.pros, null) || {}, F = await td4From(db);
  (sg.sessions || []).forEach(s => { if (sesNew(s)) K.add(wkSK(s)); });
  (Array.isArray(pr.log) ? pr.log : []).forEach(l => { if (l && l.at && String(l.at) >= F) K.add('L' + wkH(l.at)); });
  (Array.isArray(pr.sess) ? pr.sess : []).forEach(s => { if (s && s.at && String(s.at) >= F) K.add('P' + wkH(s.at)); });
  return K; }
const clinicIncomeNew = (K, l) => { const b = String((l && l.wkb) || ''); return b.startsWith('U') || K.has(b.split('.')[0]); };
/* the suggested lines of a day (finSuggest, after the work ids are set): each clinic-income line of a new record (isNew) goes to the clinic, its doctor to l.sp */
function clinicIncomeLines(lines, pe, isNew) { const P = pe || [], clinic = P.find(p => p.kind === 'clinic'); if (!clinic) return lines;
  const byName = n => { const k = normN(n); return k ? P.find(p => p.kind !== 'clinic' && normN(p.name) === k) || P.find(p => p.kind !== 'clinic' && k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name)))) || null : null; };
  for (const l of (lines || [])) { if (!l || !clinicIncomeService(l.name) || (isNew && !isNew(l))) continue; const p = P.find(x => x.id === l.payee), unc = clinicIncomeBase(l.name) === normN('آنکاوری');
    let w = p && p.kind !== 'clinic' ? p : null; if (!p && !unc) w = byName(l.wkp) || byName(td2Surg()); /* healing: the doctor of the session */
    if (unc && !l.shOnly && /^آنکاوری( · کاشت مجدد|$)/.test(String(l.why || ''))) w = null; /* the uncovery charged with the surgery session: its share is the uncovering doctor's, on that day */
    l.payee = clinic.id; l.ci = 1; if (w) { l.sp = w.id; if (!l.init) l.init = w.id; } else delete l.sp; }
  return lines; }
/* td4: kv td4from — the time of the first start of this server; only the prosthesis steps (stamped with the server's time) are told old or new by it */
async function td4From(db) {
  const ok = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v), nw = nowIso();
  try { let v = await kvGet(db, 'td4from'); if (!ok(v)) { await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('td4from', nw, Date.now()).run(); v = await kvGet(db, 'td4from'); } return ok(v) ? v : nw; } catch (e) { return nw; }
}
