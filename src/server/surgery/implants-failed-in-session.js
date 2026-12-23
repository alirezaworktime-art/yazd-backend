/* audit2 #20: the implants removed on a surgery day («فیل اولیه — برداشته شد») and not placed again in a later session (gone), and the ones that stayed (kept) */
/* audit2 review: since = the end of the previous surgery run (surg.finishedAt before this one): «gone» is only a tooth whose last record is in a session
   saved after it — a removal of an older run (or from before this fix) never makes a booking again */
function splitRemovedAndKeptImplants(sg, since) { const st = {}, cur = {}; ((sg && sg.sessions) || []).forEach(s => { const c = !(s && s.arc) && (!since || String((s && s.savedAt) || '') > since); /* audit2: a paper-archive session is never part of this run */ Object.keys((s && s.imp) || {}).forEach(k => { const m = s.imp[k] || {}; st[k] = m.rs === 'fail' && !Number(m.rep) ? 'gone' : 'kept'; cur[k] = c; }); });
  const K = Object.keys(st); return { gone: K.filter(k => st[k] === 'gone' && cur[k]), kept: K.filter(k => st[k] === 'kept') }; }
/* audit2 #20: when the surgery ends (last session or «ادامه نمی‌دهد») a removed implant gets the re-implant booking (as buildReimplantBookingOps: «book» / «reimp», 3 months)
   and is recorded as a removed failure in pros.fails, so it is not in the prosthesis map; with no implant left the prosthesis does not start — the record is
   a removed failure waiting for the re-implant (stage «fail», as after «توقف تا کاشت دوباره»). fresh: the open booking tasks are being closed in the same batch. */
async function buildRemovedImplantOps(db, o, pr, gone, by, ses, fresh) {
  const open = f => f && f.cont && !f.end, pend = new Set(); if (pr) { ((pr.fails) || []).filter(open).forEach(f => (f.teeth || []).forEach(k => pend.add(k))); if (pr.stage === 'fail' && pr.fail) (pr.fail.teeth || []).forEach(k => pend.add(k)); }
  const G = (gone || []).filter(k => !(pr && pr.map && pr.map[k] === 'p')).slice(0, 32); /* review: a tooth the chart already has as a pontic waits for no implant */
  const T = G.filter(k => !pend.has(k));
  /* audit2 review: a tooth already waiting for its re-implant, placed again in this run and removed again: its failure is removed again today and its
     booking starts again (toSurgery closed it) — not a tooth the doctor made a pontic / left out (m61) */
  const R = pr ? G.filter(k => pend.has(k) && !((pr.fails) || []).some(f => open(f) && (f.pon || f.wo) && (f.teeth || []).includes(k))) : [];
  if (!T.length && !R.length) return { ops: [], pr: null };
  const ops = [], ex = fresh ? null : await db.prepare("SELECT id, due FROM tasks WHERE plan=? AND kind='book' AND done=0 AND info='reimp'").bind(o.id).first();
  let due = ex ? ex.due : ''; if (!ex) { const r = buildReimplantBookingOps(db, o, pr, 3, by, T.concat(R)); ops.push(...r.ops); due = r.due; }
  const now = nowIso(), who = trimToLength(by, 60), note = 'فیل اولیه در جلسه‌ی جراحی؛ ایمپلنت برداشته شد', ln = note + ' — دندان ' + T.concat(R).join('، ') + '؛ کاشت دوباره ' + toPersianDigits(3) + ' ماه بعد';
  if (!pr) return { ops, pr: { type: detectProsthesisType(o, ses), stage: 'fail', at: now, ready: '', prev: 'heal', fail: { at: now, by: who, teeth: T, note, prev: 'heal', removed: now, months: 3, due, sday: 1 }, log: [{ k: 'fail', at: now, by: who, note: ln }] } };
  if (T.length) { const f = { at: now, by: who, teeth: T, note, months: 3, cont: 1, stage: pr.stage || 'heal', removed: now, due, sday: 1 };
    if (pr.map) T.forEach(k => { if (pr.map[k]) { f.map = f.map || {}; f.map[k] = pr.map[k]; delete pr.map[k]; } });
    pr.fails = (pr.fails || []).concat([f]).slice(-10); }
  if (R.length) { const re = f => { f.removed = now; f.due = due; f.months = 3; };
    if (pr.stage === 'fail' && pr.fail && (pr.fail.teeth || []).some(k => R.includes(k))) re(pr.fail);
    (pr.fails || []).forEach(f => { if (open(f) && (f.teeth || []).some(k => R.includes(k))) re(f); }); }
  /* review: the line is a failure line (k «fail»), never a stage key — the visit bill (suggestInvoiceLines) bills impr / deliv / tryin / rabt lines of the day */
  pr.log = (pr.log || []).concat([{ k: 'fail', at: now, by: who, note: ln }]).slice(-80);
  return { ops, pr };
}

/* ---------- m44a (owner, 2026-11-17): surgery sheet — an implant that failed in the session («فیل اولیه») and the implant placed after it on the same
   tooth are two fixtures, each with its own brand and size: record m = the failed fixture, m.f2 = { b, sys, g, d, l } = the fixture that was placed.
   Both leave the store. Without f2 the second fixture is the same item as the first (as before). ---------- */
function getReplacementFixtureItem(m) { const f = m && m.f2; if (!f || typeof f !== 'object') return null; const b = trimToLength(String(f.b || ''), 60), d = trimToLength(toTrimmedEnglishDigits(f.d), 8), l = trimToLength(toTrimmedEnglishDigits(f.l), 8); return b && d && l ? { kind: 'fix', b, sys: trimToLength(String(f.sys || ''), 60), d, l } : null; }

/* m43f: page only — no server code */

/* m44b: page only — the server already counts a tooth that is in two implant rows of a paper file twice */

/* m43g: page only — no server code */
