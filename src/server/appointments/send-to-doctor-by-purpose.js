/* ---------- pref: reception refers a patient to the prosthesis doctor (today) ---------- */
let PROSTHESIS_REFERRAL_READY = false;
async function initProsthesisReferralColumn(db) { if (PROSTHESIS_REFERRAL_READY) return; try { await db.prepare('ALTER TABLE plans ADD COLUMN pref TEXT').run(); } catch (e) { } PROSTHESIS_REFERRAL_READY = true; }
async function listProsthesisReferrals(db, td) {
  await initProsthesisReferralColumn(db);
  const { results } = await db.prepare(`SELECT id, name, pref, pros FROM plans WHERE pref IS NOT NULL AND pref<>'' AND json_valid(pref) AND json_extract(pref,'$.day')=?`).bind(td || tehranDay()).all();
  return results.map(r => { const p = parseJsonOr(r.pref, {}) || {}, pr = parseJsonOr(r.pros, null); return { id: r.id, name: r.name || '', at: p.at || '', by: p.by || '', aid: p.aid || '', kind: p.kind || '', stage: pr ? pr.stage || '' : '' }; }).sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/* ---------- appt2 (owner, 2026-10-30): «ارسال به پزشک» with a purpose — plan → treatment-plan doctor (client), surgery → toSurgery,
   other kinds → today's appointment of that kind (made if missing) + referral (appts.ref), so it lands in the doctor's matching section ---------- */
const DOCTOR_VISIT_PURPOSES = { surg: 1, uncover: 1, suture: 1, chks: 1, impr: 1, rscr: 1, rabt: 1, deliv: 1, chkp: 1, pother: 1 };
async function sendDoc(db, req, role) {
  await initAppointmentReferralColumns(db); await initProsthesisReferralColumn(db);
  if (role !== 'staff') return { ok: false, error: 'ارسال به پزشک با ورود منشی است.' };
  const kind = String(req.kind || ''), pid = trimToLength(req.id, 60), by = trimToLength(req.by, 60), td = tehranDay(), now = nowIso();
  if (!DOCTOR_VISIT_PURPOSES[kind]) return { ok: false, error: 'نوع کار را انتخاب کنید.' };
  if (kind === 'surg') { if (!pid) return { ok: false, error: 'این بیمار پرونده ندارد؛ اول پذیرش و طرح درمان لازم است.' }; return toSurgery(db, pid); }
  let name = trimToLength(req.name, 200), phone = trimToLength(req.phone, 30), o = null;
  if (pid) { o = await getRow(db, pid); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' }; name = name || o.name || ''; const h = (parseJsonOr(o.data, {}) || {}).h || {}; phone = phone || h.phone || ''; }
  if (!name) return { ok: false, error: 'نام بیمار لازم است.' };
  let a = pid ? await db.prepare(`SELECT * FROM appts WHERE plan=? AND day=? AND kind=? AND st='set' ORDER BY time LIMIT 1`).bind(pid, td, kind).first()
    : await db.prepare(`SELECT * FROM appts WHERE (plan IS NULL OR plan='') AND name=? AND day=? AND kind=? AND st='set' ORDER BY time LIMIT 1`).bind(name, td, kind).first();
  let made = false;
  if (!a) {
    let tm = ''; try { const p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).forEach(x => p[x.type] = x.value); tm = p.hour + ':' + String(Math.floor(Number(p.minute) / 15) * 15).padStart(2, '0'); } catch (e) { tm = '09:00'; }
    const dur = ['suture', 'chks', 'chkp'].includes(kind) ? 20 : 45, id = uuid();
    await db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,onl,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, pid, name, phone, td, tm, dur, kind, '', 'ارسال به پزشک از پذیرش', 'set', '', now, by, '', null).run();
    a = await db.prepare('SELECT * FROM appts WHERE id=?').bind(id).first(); made = true;
  }
  const r = await apptRef(db, { aid: a.id, op: 'set', by }, role);
  if (!r.ok) return r;
  return { ok: true, aid: a.id, made, kind };
}

async function prosRef(db, req, role) {
  await initProsthesisReferralColumn(db); await initAppointmentReferralColumns(db);
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const op = req.op === 'clear' ? 'clear' : 'set', td = tehranDay();
  if (op === 'set') {
    if (role !== 'staff') return { ok: false, error: 'ارجاع به پزشک پروتز با ورود منشی است.' };
    if (o.queue === 'lost') return { ok: false, error: 'بیمار انصراف داده است.' };
    let aid = '', kind = '';
    if (req.aid) { const a = await db.prepare('SELECT id, plan, day, kind, st FROM appts WHERE id=?').bind(String(req.aid)).first(); if (!a || a.plan !== o.id) return { ok: false, error: 'این نوبت پیدا نشد.' }; if (a.day !== td) return { ok: false, error: 'فقط نوبت امروز ارجاع می‌شود.' }; if (a.st !== 'set') return { ok: false, error: 'این نوبت بسته شده است.' }; aid = a.id; kind = a.kind; }
    else { const a = await db.prepare(`SELECT id, kind FROM appts WHERE plan=? AND day=? AND st='set' AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr','pother','chkp','check') ORDER BY time LIMIT 1`).bind(o.id, td).first(); if (a) { aid = a.id; kind = a.kind; } }
    const old = parseJsonOr(o.pref, null); if (old && old.day === td) return { ok: true, dup: true };
    await db.batch([db.prepare('UPDATE plans SET pref=? WHERE id=?').bind(JSON.stringify({ day: td, at: nowIso(), by: trimToLength(req.by, 60), aid, kind }), o.id)].concat(aid ? [db.prepare('UPDATE appts SET ref=COALESCE(ref,?), refBy=COALESCE(refBy,?) WHERE id=?').bind(nowIso(), trimToLength(req.by, 60), aid)] : []).concat([bumpQueueVersion(db)]));
    return { ok: true };
  }
  if (!o.pref) return { ok: true };
  const pa0 = parseJsonOr(o.pref, null);
  await db.batch([db.prepare('UPDATE plans SET pref=NULL WHERE id=?').bind(o.id)].concat(pa0 && pa0.aid ? [db.prepare('UPDATE appts SET ref=NULL, refBy=NULL WHERE id=?').bind(String(pa0.aid))] : []).concat([bumpQueueVersion(db)]));
  return { ok: true };
}
async function clearProsthesisReferral(db, aid) {
  try { await initProsthesisReferralColumn(db); const a = await db.prepare('SELECT plan FROM appts WHERE id=?').bind(String(aid || '')).first(); if (!a || !a.plan) return;
    const r = await db.prepare(`UPDATE plans SET pref=NULL WHERE id=? AND pref IS NOT NULL AND json_valid(pref) AND json_extract(pref,'$.aid')=?`).bind(a.plan, String(aid)).run(); if (r.meta && r.meta.changes) await bumpQueueVersion(db).run(); } catch (e) { }
}
