/* ---------- pa6: an undecided patient who accepts later goes back to the consultant (sign + pay) when the plan was never confirmed ---------- */
/* an undecided patient: «back» is checked first, then the change (applyUndecidedDecision), then the tidy-up after «lost» */
async function undecidedSet(db, req) {
  if (req.to === 'back') {
    const o = await getRow(db, req.id); const l = o ? (parseJsonOr(o.lost, {}) || {}) : {};
    if (o && o.queue === 'undecided' && l.left && !isPlanConfirmed(o)) { /* fix7a R4: left before the plan was finished → back to the plan doctor (or the consultant if the plan was already made) */
      const to = ['waiting', 'reviewing'].includes(l.left) ? 'waiting' : 'consult', now = nowIso();
      delete l.left; l.back = now;
      await db.batch([db.prepare(`UPDATE plans SET queue=?, ${to === 'waiting' ? 'queuedAt' : 'consultAt'}=?, lost=? WHERE id=? AND queue='undecided'`).bind(to, now, JSON.stringify(l), o.id), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'بیمار برگشت'), bumpQueueVersion(db)]);
      return { ok: true, to }; }
    if (o && o.queue === 'undecided' && (!['confirmed', 'modified'].includes(o.status) || (o.status === 'modified' && (parseJsonOr(o.data, {}) || {}).fx4chg))) {
      await db.batch([db.prepare(`UPDATE plans SET queue='consult', consultAt=? WHERE id=?`).bind(nowIso(), o.id), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'بیمار تلفنی پذیرفت'), bumpQueueVersion(db)]);
      return { ok: true, to: 'consult' };
    }
  }
  const out = await applyUndecidedDecision(db, req);
  /* fix7a (W10): after «انصراف قطعی» no surgery booking or prosthesis task stays open; failures only logged */
  if (out && out.ok !== false && req.to === 'lost') { try { await cancelUndecidedSurgeryBookings(db, req.id, 1); } catch (e) { console.error('fx7a undecidedSet', e && e.message); } }
  return out;
}
