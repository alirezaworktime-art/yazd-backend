/* the open balance when a surgery stops: what is owed for the work done, and the decision about it */
/* owner, 2026-11-07: the balance is decided when «ادامه نمی‌دهد» is recorded */
const prepareRequestFinanceEventInsert = (db, o, req, role, kind, title, detail) => db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, nowIso(), trimToLength((req._user && req._user.name) || req.by || '', 60), role || req._role || req._r5 || '', kind, 'fin', title, trimToLength(detail, 500));
/* what the patient still owes for work already done (after the step the request is about to take) */
async function getOwedForDoneWork(db, o, after) { try { const o2 = after ? after(o) : o; const b = await loadPatientBalance(db, o2); return b.treated && b.rest > 0 ? Math.round(await loadFileDebt(db, o2, b)) : 0; } catch (e) { console.error('ex1 owe', e && e.message); return 0; } }
/* that amount by its parts: text, in words for the question of the page and for the history, and p, what of it is of the prosthesis part (none: not known) */
async function describeOwedByPart(db, o, owe) { try { const b = await loadPatientBalance(db, o), due = (await loadBalanceByPart(db, o, b)).due; return { text: debtByPartText(o, b, owe, due), p: Math.round(divideDebtByPart(o, b, owe, due).p) }; } catch (e) { console.error('ex1 parts', e && e.message); return { text: '' }; } }
const isValidBalanceDecision = x => x && typeof x === 'object' && (x.mode === 'waive' || x.mode === 'collect');
async function applyBalanceDecision(db, o, req, ctx) {
  const x = req.ex1 || {}, owe = Number(req._ex1owe) || 0; if (!owe) return ''; const own = req._ex1parts || {}, parts = own.text ? ' (' + own.text + ')' : '';
  const o2 = await getRow(db, o.id); if (!o2) return ''; const note = trimToLength(x.note, 300);
  if (x.mode === 'waive') { const sg = parseJsonOr(o2.surg, null) || { sessions: [] }, by = (req._user && req._user.name) || req.by; { const h = await healingForgiven(db, o2, sg); addForgivenAmount(sg, { a: owe, hl: Math.min(owe, h.left), k: 'stop', note, by, d: Number(sg.diff) || 0, p: own.p }); } /* the whole debt is forgiven: the healing deposit in it first */ sg.waiveNote = trimToLength((sg.waiveNote ? sg.waiveNote + ' · ' : '') + 'بخشش مانده هنگام ' + ctx + ': ' + note, 300);
    /* the open surgery cost difference is part of the debt forgiven here: it is settled with it and cannot be forgiven a second time in the settlement */
    const shut = o2.settle === 'pending' && await healingOffDiff(db, o.id, sg) > 0; if (shut) { sg.settledDiff = Number(sg.diff) || 0; sg.settledAt = nowIso(); sg.settleNote = trimToLength('بخشش مانده هنگام ' + ctx, 300); sg.settleBy = trimToLength(by, 60); }
    await db.batch([db.prepare('UPDATE plans SET surg=?, settle=? WHERE id=?').bind(JSON.stringify(sg), shut ? 'done' : (o2.settle || ''), o.id), prepareRequestFinanceEventInsert(db, o, req, null, 'ex1Waive', 'مانده‌ی حساب بخشیده شد', owe + ' تومان' + parts + ' · ' + ctx + ' — ' + note), bumpQueueVersion(db)]); return shut ? 'done' : ''; }
  else { const due = isDay(x.due) ? x.due : tehranDay(); await db.batch([taskIns(db, o2, 'collect', due, trimToLength('وصول مانده‌ی ' + owe + ' تومان' + parts + ' بعد از ' + ctx + (note ? ' — ' + note : ''), 300)), prepareRequestFinanceEventInsert(db, o, req, null, 'ex1Collect', 'مانده‌ی حساب باید وصول شود', owe + ' تومان' + parts + ' · پیگیری ' + due + ' · ' + ctx + (note ? ' — ' + note : '')), bumpQueueVersion(db)]); }
  return '';
}
