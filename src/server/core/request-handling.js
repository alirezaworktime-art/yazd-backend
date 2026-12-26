/* every POST request: what happens before the answer, the answer (answerRequest) and what follows from it */
async function handleRequest(req, env) {
  resetRequestUser(req);
  let db = env.DB, recorded = null;
  if (db) { recorded = await rememberRecordedRows(db, req); db = wrapDbWithAuthorStamp(db, req); } /* every write below carries its recorder */
  const surgeryBefore = await snapshotBeforeSurgerySave(db, req), surplusBefore = await readSurgerySurplus(db, req);
  try { if (db && req.password) await resyncOverpaidPaperFiles(db); } catch (e) { } /* once: the credit of the paper files */
  delete req._m40in; req._fx7acks = [];
  let out = await answerRequest(db, req);
  await writePaymentGateNotes(db, req, out);
  await syncLostPatient(db, req, out);
  out = keepOwnLabOrders(req, out);
  addLoginRoles(req, out);
  await saveSurgerySnapshot(db, req, out, surgeryBefore);
  await storeSurgerySurplus(db, surplusBefore, out);
  if (recorded && out && out.ok !== false && req._role) { try { await stampPatientHistory(env.DB, req, recorded); } catch (e) { console.error('who1 stamp', e && e.message); } }
  return out;
}
/* the server sets the role and the person itself; «خودکار» is never a person's name, and the page's own name is kept only as a claim */
function resetRequestUser(req) {
  delete req._role; delete req._user; delete req._whoClaim;
  for (const o of [req, req.pay, req.order, req.appt]) if (o && typeof o === 'object' && typeof o.by === 'string' && o.by.trim() === WHO_AUTO) o.by = '';
  if (typeof req.by === 'string') req._whoClaim = req.by;
}
/* the rows of this request as they were, so that afterwards only what it added or changed gets its recorder (stampPatientHistory) */
async function rememberRecordedRows(db, req) {
  try { await initDatabase(db); await initStampColumns(db); } catch (e) { console.error('who1', e && e.message); }
  let S = null; try { S = await snapshotBeforeStamping(db, req); if (S) S.bw = collectClientStamps(req); } catch (e) { console.error('who1 snap', e && e.message); }
  return S;
}
/* a booking lost, taken back or a plan confirmed: the tasks and appointments of that patient follow */
async function syncLostPatient(db, req, out) {
  try { if (out && out.ok !== false && ['bookLost', 'undecidedSet', 'undecided', 'bookUndo', 'queueReopen', 'confirm'].includes(req.action)) { const id = String(req.id || (req.record && req.record.id) || out.id || ''); if (id) await syncLostProsthesisPatient(db, id); } } catch (e) { console.error('fix7c lost', e && e.message); }
}
