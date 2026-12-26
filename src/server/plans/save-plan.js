/* saving a treatment plan and sending it to the consultant */
/* saves a plan: refused when the file changed since the form was opened (the answer carries the new version). After a real save (not an error, not
   «stale») a confirmed plan whose treatments or total changed before surgery goes back to the consultant, and the reception task «gen» is kept in step
   (syncGeneralDentistTask). */
async function savePlan(db, rec, extra) {
  const pre = await checkPlanVersion(db, rec); if (pre.err) return pre.err;
  if (!rec || !rec.data) return { ok: false, error: 'اطلاعات فرم نرسید.' };
  if (JSON.stringify(rec.data).length > 400000) return { ok: false, error: 'اطلاعات فرم بیش از حد بزرگ است.' };
  const now = nowIso();
  if (rec.data.updatedAt && String(rec.data.updatedAt) > new Date(Date.now() + 120000).toISOString()) rec.data.updatedAt = now;
  let o = rec.id ? await getRow(db, rec.id) : null;
  /* the page's clock guard (an older form is dropped) is only for a save without the version; a save of the version now stored (fix6b A4) is fresh even when
     the device clock is behind the stored one (fa1 J: the three actions of reception write the server clock) — its version moves past the stored one */
  if (o) { const old0 = parseJsonOr(o.data, {}); if (old0.updatedAt && rec.data.updatedAt && String(old0.updatedAt) >= String(rec.data.updatedAt)) {
    if (!pre.fresh) { if (String(old0.updatedAt) > String(rec.data.updatedAt)) return { ok: true, id: o.id, status: o.status, stale: true }; }
    else { const t = Date.parse(String(old0.updatedAt)); rec.data.updatedAt = Number.isFinite(t) ? new Date(t + 1).toISOString() : now; } } }
  if (o) o.status = (o.status === 'confirmed' || o.status === 'modified') ? 'modified' : 'draft';
  else o = { id: trimToLength(rec.id, 60) || uuid(), createdAt: now, status: 'draft', edits: 0 };
  o.name = trimToLength(rec.name, 200); o.nid = trimToLength(rec.nid, 30); o.updatedAt = now;
  if (o.queue === 'waiting') o.queue = 'reviewing';
  rec.data.status = o.status;
  const old = parseJsonOr(o.data, {});
  keepFileNumberAndArchive(old, rec.data);
  { if (old.arc) rec.data.arc = old.arc; else delete rec.data.arc; if (old.parts) rec.data.parts = old.parts; else delete rec.data.parts; if (old.ctot != null) rec.data.ctot = old.ctot; else delete rec.data.ctot; if (old.ctotAt) rec.data.ctotAt = old.ctotAt; else delete rec.data.ctotAt; if (old.discPaid) rec.data.discPaid = old.discPaid; else delete rec.data.discPaid;
    if (old.q7t && ['s', 'sx', 's2', 'alt', 'brand', 'pay'].every(k => JSON.stringify(old[k] === undefined ? null : old[k]) === JSON.stringify(rec.data[k] === undefined ? null : rec.data[k]))) rec.data.q7t = old.q7t; else delete rec.data.q7t; /* fa1 J: the stored amounts of the plans to choose from live only as long as those plans */
    rec.data.h = rec.data.h || {}; if (old.h && old.h.file) rec.data.h.file = old.h.file; else if (old.h) delete rec.data.h.file; } /* fx5: money split, paper debt and file number are written only by confirm / saveOldFormatPaperFileWithStock / saveFileNumber */
  if (o.status === 'modified') { const ch = ['s', 'sx', 's2', 'brand'].some(k => JSON.stringify(old[k] === undefined ? null : old[k]) !== JSON.stringify(rec.data[k] === undefined ? null : rec.data[k])) || (Number(rec.total) || 0) !== (Number(o.total) || 0); if (old.fx4chg) rec.data.fx4chg = old.fx4chg; else if (ch) rec.data.fx4chg = { at: now }; else delete rec.data.fx4chg; if (old.fx4c) rec.data.fx4c = old.fx4c; } /* fx4: a confirmed plan changed after the patient signed */
  if (!(old.updatedAt && rec.data.updatedAt && String(old.updatedAt) > String(rec.data.updatedAt))) { o.data = JSON.stringify(rec.data); o.total = Number(rec.total) || 0; }
  if (extra) extra(o, now);
  const ops = [putRow(db, o)];
  if (o.queue) ops.push(bumpQueueVersion(db));
  await db.batch(ops);
  const r = { ok: true, id: o.id, status: o.status };
  if (rec && rec.data) r.ver = String(rec.data.updatedAt || '');
  /* m18 (2) */
  try { if (r && r.ok && !r.stale && !extra && r.status === 'modified') { const o = await getRow(db, r.id), d = o ? (parseJsonOr(o.data, {}) || {}) : {};
    if (o && d.fx4chg && (!o.queue || o.queue === 'done') && !Number(o.surgN)) { await db.batch([db.prepare("UPDATE plans SET queue='consult', consultAt=? WHERE id=?").bind(nowIso(), o.id), bumpQueueVersion(db)]); r.toConsult = 1; }
    /* audit2 #33: after surgery the queue stays (the surgery is under way), so the change goes to the consultant as a task «reconf» that confirm closes;
       the fx4 gate still holds the next surgery step and the delivery until that re-confirmation */
    else if (o && d.fx4chg && (Number(o.surgN) || ['surgery', 'surgpart', 'surgdone'].includes(o.queue || '')) && !(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='reconf' AND done=0").bind(o.id).first())) {
      await db.batch([taskIns(db, o, 'reconf', tehranDay(), 'طرح بعد از جراحی تغییر کرد؛ تأیید دوباره'), bumpQueueVersion(db)]); r.reconf = 1; } } } catch (e) { console.error('m18 / reconf', e && e.message); }
  /* m50a (A) */
  try { if (r && r.ok && !r.stale && rec && rec.id && rec.data && typeof rec.data === 'object' && rec.data.h) await syncGeneralDentistTask(db, String(rec.id), rec.data.h, rec.name); } catch (e) { console.error('m50a gen', e && e.message); }
  /* audit2 #30: a corrected mobile reaches the open tasks and the coming appointments */
  try { if (r && r.ok && !r.stale && rec.data.h && String((old.h || {}).phone || '') !== String(rec.data.h.phone || '')) await syncPatientPhone(db, r.id, (old.h || {}).phone); } catch (e) { console.error('phSync save', e && e.message); }
  return r;
}
const toConsult = async (db, rec) => { const ex = rec && rec.id ? await getRow(db, String(rec.id)) : null; if (ex && ['surgery', 'surgdone', 'surgpart'].includes(ex.queue || '')) return { ok: false, error: 'این بیمار در مرحله‌ی جراحی است؛ ارسال دوباره به مشاور ممکن نیست. برای درمان تازه، طرح جدید بسازید.' };
  const r = await savePlanForConsultation(db, rec);
  /* an undecided patient sent back to the consultant: reception's follow-up calls are over, as with «بیمار برگشت» */
  if (ex && ex.queue === 'undecided' && r && r.ok && !r.stale) await db.batch([closeTasks(db, ex.id, ['fol1', 'fol4', 'fol3'], 'طرح دوباره به مشاور رفت'), bumpQueueVersion(db)]);
  return r; };
const savePlanForConsultation = (db, rec) => savePlan(db, rec, (o, now) => { o.queue = 'consult'; o.consultAt = now; if (!o.queuedAt) o.queuedAt = now; });
async function setFile(db, req) {
  const sets = [], args = [];
  [['fileId', 300], ['emailStatus', 20], ['emailError', 500]].forEach(([k, n]) => { if (req[k] !== undefined) { sets.push(k + '=?'); args.push(trimToLength(req[k], n)); } });
  if (req.emailStatus === 'sent') { sets.push('emailedAt=?'); args.push(nowIso()); }
  if (!sets.length) return { ok: true };
  await db.prepare(`UPDATE plans SET ${sets.join(', ')} WHERE id=?`).bind(...args, String(req.id || '')).run();
  return { ok: true };
}
