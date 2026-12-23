/* the reception task «gen»: the patient also needs a general dentist */
/* ---------- owner, 2026-11-18:
   (A) a plan saved with h.gen («بیمار نیاز به مشاوره‌ی دندانپزشک عمومی دارد») makes one reception task of kind «gen» (once per file); unticking closes an open one;
   (B) reception queue: a patient waiting for discharge (surgery done, not discharged) carries «owe» = what the discharge gate still asks for (getStepPaymentShortfall step dis). ---------- */
/* reception's task for the visit to the general dentist; «ارجاع به پزشک دیگر» (h.rdoc / h.rdocN) makes the same task and its text says what it is.
   Works on a copy of h. */
async function syncGeneralDentistTask(db, id, h, name) {
  const h2 = Object.assign({}, h || {});
  if (h2.rdoc) { const rd = 'ارجاع به پزشک دیگر' + (h2.rdocN ? ': ' + trimToLength(h2.rdocN, 80) : ''); h2.genN = [h2.gen ? 'ویزیت دندانپزشک عمومی' + (h2.genN ? ' (' + trimToLength(h2.genN, 80) + ')' : '') : '', rd].filter(Boolean).join(' · '); h2.gen = 1; }
  h = h2;
  const OFF = 'گزینه‌ی مشاوره‌ی عمومی برداشته شد', on = !!(h && h.gen), ex = await db.prepare("SELECT id, done, note FROM tasks WHERE plan=? AND kind='gen' ORDER BY created DESC").bind(id).first();
  if (on && (!ex || (Number(ex.done) && ex.note === OFF))) await db.batch([taskIns(db, { id, name: trimToLength(name || (h && h.name) || '', 120) }, 'gen', tehranDay(), trimToLength((h && h.genN) || '', 200), trimToLength((h && h.phone) || '', 30)), bumpQueueVersion(db)]);
  else if (!on && ex && !Number(ex.done)) await db.batch([db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=? AND done=0').bind(nowIso(), OFF, ex.id), bumpQueueVersion(db)]);
}
