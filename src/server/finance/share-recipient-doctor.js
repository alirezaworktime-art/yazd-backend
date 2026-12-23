/* Which doctor takes the share of a prosthesis step and of an uncovery (owner, 2026-12-21).
   a prosthesis step recorded by the shared doctor account (no personal doctor) takes its share
   here: the doctor the file was handed to (pr.pdoc, with reason and history), else settings prosDoc, else the clinic default (as the page: getDefaultProsthesisDoctor());
   never the plan's surgeon. payee: name → fin_payee row or null. at: the session's time — the doctor in force then (pr.pdocs, each hand-over with its
   time): a later hand-over never moves an earlier day's share; before the first hand-over the clinic's prosthesis doctor; a file with a hand-over
   but no history (pdocs) keeps pdoc. Only a step recorded from the release on (at >= F, kv td4from; every prosthesis step is stamped with the server's
   time): an older one keeps the payee it was billed with (old: the settings / plan doctor), so its day billed again is unchanged. */
const DEFAULT_PROSTHESIS_DOCTOR = 'د. مرتضی پور';
const prosthesisDoctorOf = (pr, s0, payee, at, F, old) => { if (F && !(String(at || '') >= F)) return old || null; const H = pr && Array.isArray(pr.pdocs) && pr.pdocs.length ? pr.pdocs.filter(x => x && x.name) : null, t = String(at || '');
  const cur = H ? (t ? H.filter(x => !x.at || String(x.at) <= t).pop() : H[H.length - 1]) : pr && pr.pdoc;
  return payee(cur && cur.name) || payee(s0 && s0.prosDoc) || payee(DEFAULT_PROSTHESIS_DOCTOR) || null; };
/* td4 #8 (owner): who uncovered gets the share — the name given if it is a doctor, else the doctor of the uncovery appointment (that day's latest,
   else the latest of any day), else the default surgeon; never a non-doctor (reception, a role label) nor the plan's doctor. One rule for the record (recordUncoveredTeeth) and
   the invoice (suggestInvoiceLines, an old record too) */
async function uncoveryDoer(db, plan, by, day) {
  try { const D = (await db.prepare("SELECT name FROM fin_payee WHERE kind='doctor'").all()).results.map(p => normalizeName(p.name)).filter(Boolean),
      isDoc = n => { const k = normalizeName(n); return !!k && D.some(q => q === k || (k.length > 3 && (q.includes(k) || k.includes(q)))); };
    if (isDoc(by)) return String(by);
    const ap = await db.prepare("SELECT doc FROM appts WHERE plan=? AND kind='uncover' AND st IN ('set','done') AND COALESCE(doc,'')<>'' ORDER BY (day=?) DESC, day DESC, created DESC LIMIT 1").bind(String(plan), String(day || '')).first();
    return ap && isDoc(ap.doc) ? ap.doc : getDefaultSurgeon(); } catch (e) { return getDefaultSurgeon(); } }
