/* ---- flow4: partial surgery that the patient does not continue ---- */
/* stops an unfinished surgery: asks about the open balance, puts a prosthesis record without a stage aside, closes the surgery, then the follow-ups */
async function surgStop(db, req) {
  /* ex1: what the patient still owes for the work already done — asks first (EX1|…), then goes on with the answer */
  const o1 = await getRow(db, req.id); req._ex1owe = 0;
  if (o1 && o1.queue === 'surgpart') { const s1 = parse(o1.surg, null) || {}; { const ac = Number(s1.actual), pl = Number(s1.planned); s1.diff = (Number.isFinite(ac) ? ac : 0) - (Number.isFinite(pl) ? pl : 0); s1.finished = true; s1.finishedAt = nowIso(); /* as the stop writes it: «سایر خدمات» is inside «actual» then (td2OthOpen) */ await fitSurgeryDiscount(db, o1, s1); }
    const owe = await ex1Owe(db, o1, r => Object.assign({}, r, { surg: JSON.stringify(s1), queue: 'surgdone' }));
    if (owe > 0) { if (!ex1Valid(req.ex1)) return { ok: false, error: 'EX1|' + owe + '|' + (o1.name || '') }; req._ex1owe = owe; } }
  /* fix7b A3 */
  const id = String(req.id || ''), o7 = await getRow(db, id), stash = o7 && o7.queue === 'surgpart' ? await fx7bStash(db, o7) : null;
  let r, cdFit = null; try {
    /* the surgery is closed */
    base: {
      const o = await getRow(db, req.id); if (!o) { r = { ok: false, error: 'این بیمار پیدا نشد.' }; break base; }
      if (o.queue !== 'surgpart') { r = { ok: false, error: 'این بیمار جراحی ناتمام ندارد.' }; break base; }
      const sg = parse(o.surg, null) || {}, now = nowIso(), by = tcut(req.by, 60);
      const fin0 = String(sg.finishedAt || ''); /* audit2 review: only this run's sessions count for sgRemoved */
      sg.finished = true; sg.finishedAt = now; sg.stopped = { at: now, by, note: tcut(req.note, 300) || 'بیمار جلسه‌های بعد را ادامه نداد' };
      const ac = Number(sg.actual), pl = Number(sg.planned); sg.diff = (Number.isFinite(ac) ? ac : 0) - (Number.isFinite(pl) ? pl : 0);
      const cd = cdFit = await fitSurgeryDiscount(db, o, sg); /* «نقد جراحی با تخفیف» given before the stop: of the work done */
      const nd = sg.diff - (Number(sg.settledDiff) || 0), settle = nd ? 'pending' : (o.settle === 'done' ? 'done' : '');
      const ops = [db.prepare(`UPDATE plans SET surg=?, queue='surgdone', settle=?, updatedAt=? WHERE id=? AND queue='surgpart'`).bind(JSON.stringify(sg), settle, now, o.id), closeTasks(db, o.id, ['book'], 'بیمار ادامه نداد'),
        db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay()), bump(db)];
      if (cd) ops.push(db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, by, req._role || '', 'm52SurgDisc', 'fin', 'تخفیف نقدی پارت جراحی به اندازه‌ی کار انجام‌شده شد', 'از ' + cd.was + ' به ' + cd.amt + ' تومان (جراحی ناتمام بسته شد)'));
      const gone = sgRemoved(sg, fin0); let prW = null; /* audit2 #20: an implant removed on a surgery day is not a prosthesis abutment */
      if (!o.pros && gone.kept.length) { prW = pr2Init(o, null, addMonths(4), by, 'جراحی ناتمام بسته شد؛ دوره‌ی جوش خوردن ایمپلنت');
        /* audit2 #35: the implants were already uncovered (a done uncovering visit while the surgery was open): the prosthesis starts at the impression,
           and the impression task comes back with m53Release below (held by m53UncHold, or made here from the done visit) */
        const k53 = parse(await kvGet(db, 'm53impr:' + o.id), null) || {}, ua = await db.prepare("SELECT MAX(day) d FROM appts WHERE plan=? AND kind='uncover' AND st='done' AND day<=?").bind(o.id, tehranDay()).first();
        /* audit2 review: k53.uday alone is not proof (an undone uncovering leaves it): a done uncovering visit, or uncovered teeth in the record set aside */
        const uDay = (ua && ua.d) || (stash && stash.unc && Object.keys(stash.unc).length ? (k53.uday || tehranDay()) : '');
        /* the stage line is dated on the uncovering day, as in the normal flow — not a line of today's visit bill (finSuggest0 bills «impr» lines of the day) */
        if (uDay && ['heal', 'tmpd'].includes(prW.stage)) { prW.stage = 'impr'; prW.ready = tehranDay(); prW.log = (prW.log || []).concat([{ k: 'impr', at: uDay < tehranDay() ? uDay + 'T08:30:00.000Z' : now, by, note: 'آنکاوری قبلاً انجام شده؛ نوبت قالب‌گیری' }]).slice(-80);
          if (!k53.due && !(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='impr' AND done=0").bind(o.id).first())) { let due = addDays(14, uDay); if (due < tehranDay()) due = tehranDay(); due = fx7bFri(due);
            const ut = await db.prepare("SELECT info FROM tasks WHERE plan=? AND kind='uncover' AND done=1 ORDER BY doneAt DESC LIMIT 1").bind(o.id).first();
            ops.push(kvSet(db, 'm53impr:' + o.id, JSON.stringify({ due, info: String((ut && ut.info) || '').split(',').filter(k => /^[UL][RL][1-8]$/.test(k)).join(','), uday: uDay }))); } } }
      const e = await sgGoneOps(db, o, prW || (o.pros ? parse(o.pros, null) : null), gone.gone, by, null, true); ops.push(...e.ops); if (e.pr) prW = e.pr;
      if (prW) ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(prW), o.id));
      await db.batch(ops);
      r = { ok: true, settle };
    }
  } catch (e) { if (stash) await fx7bUnstash(db, id, stash, false); throw e; }
  if (stash) await fx7bUnstash(db, id, stash, !!(r && r.ok !== false));
  if (r && r.ok) await p5KeepBooking(db, id, req.by).catch(e => console.error('p5 stop', e && e.message)); /* the booking tasks were closed: a removed implant still waits for its re-implant */
  /* R2: an open refund is netted against the extra surgery cost */
  if (r && r.ok) { try { const n = await fx7NetPlan(db, req.id, req.by || 'سیستم', 'staff'); if (n.used) { r.settle = n.settle; r.fx7net = n.used; } } catch (e) { console.error('fix7d net', e && e.message); } }
  /* ex1: the balance is waived or a «collect» task is left */
  if (r && r.ok && req._ex1owe) await ex1Apply(db, o1, req, 'ادامه ندادن جراحی').catch(e => console.error('ex1 apply', e && e.message));
  /* m53a (3): the held impression task comes back */
  try { if (r && r.ok && req && req.id) await m53Release(db, String(req.id)); } catch (e) { console.error('m53a stop', e && e.message); }
  /* an All on X «لانگ» is charged whole: what its placed bases did not bill goes on today's automatic invoice */
  if (r && r.ok) try { const S = ((parse((await getRow(db, id)).surg, {}) || {}).sessions || []); if (S.some(x => td2On((((x && x.s) || {}).aox || {}).isel).includes('t:long'))) await xlAuto(db, id, tehranDay(), req.by); } catch (e) { console.error('long stop', e && e.message); }
  if (r && r.ok && cdFit) { const w = await cashDiscountInvoices(db, id, tcut(req.by, 60), req._role || ''); if (w) r.warn = w; }
  return r;
}
