/* surgery of a patient who has paid nothing (getGateShortfall), allowed with the manager's approval and a written note */
/* ---- reception may send a patient to surgery without the financial settlement, «با تأیید مدیریت», with a written note (logged like the consultant's / manager's allowance; the «وصول» task follows) ---- */
async function allowSurgeryWithoutSettlement(db, req, role) {
  if (role !== 'staff' && role !== 'manager' && role !== 'consultant') return { ok: false, error: 'این کار با منشی، مشاور یا مدیر است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const why = trimToLength(req.reason, 300); if (why.length < 3) return { ok: false, error: 'توضیح را بنویسید (دست‌کم ۳ حرف).' };
  const short = await getGateShortfall(db, o, 'surg'); const who = (req._user && req._user.name) || ({ staff: 'منشی', consultant: 'مشاور', manager: 'مدیر' })[role];
  const txt = 'با تأیید مدیریت بدون تعیین تکلیف مالی — ' + why;
  if (short > 0) { try { await logUnpaidApproval(db, o, 'surg', short, txt, req, role); } catch (e) { console.error('q9 acklog', e && e.message); } }
  await db.batch([kvSet(db, 'fx4ok:' + o.id + ':surg', JSON.stringify({ at: nowIso(), why: txt, by: trimToLength(who, 60), q9: 1 })), closeTasks(db, o.id, ['payok'], 'ادامه با تأیید مدیریت: ' + why),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, nowIso(), trimToLength(who, 60), role, 'q9Allow', 'fin', 'ارجاع به جراحی بدون تعیین تکلیف مالی (تأیید مدیریت)', trimToLength((short > 0 ? 'مانده ' + short + ' تومان — ' : '') + why, 300)), bumpQueueVersion(db)]);
  return { ok: true, short };
}
