/* an edited paper file whose treatment is still open, or at another stage */
/* edit: a changed open / stage → pros + follow-up task, the same rules as a new paper file */
async function changePaperFileStage(db, o, a0, a, lines, h, who, now, td) {
  const keep = { open: a0.open, type: a0.type, stage: a0.stage };
  if (a.open === undefined) return keep;
  const open = !!a.open, type = PROSTHESIS_TYPES.includes(a.type) ? a.type : 'fix', P = getProsthesisPath(type);
  const want = open ? String(a.stage || '') : '';
  if (!!a0.open === open && String(a0.stage || '') === want && (a0.type || 'fix') === type) return keep;
  let st = want, task = '', mo = 0;
  if (open) { if (PAPER_WAITING_STAGES[st]) { [task, mo] = PAPER_WAITING_STAGES[st]; st = P.includes('heal') ? 'heal' : P[0]; } else if (!P.includes(st) || st === 'done') return { err: 'مرحله‌ی بعدی بیمار را انتخاب کنید.' }; }
  const last = lines.map(l => l.day).sort().pop() || td;
  let due = isDay(a.due) ? a.due : (task === 'suture' ? addDays(14, last) : addMonths(mo || 3, last)); if (due < td) due = td;
  const pr0 = parseJsonOr(o.pros, null) || {}, log = Array.isArray(pr0.log) ? pr0.log.slice(-40) : [];
  const note = open ? 'ویرایش پرونده‌ی کاغذی: مرحله‌ی بعدی ' + (want || st) : 'ویرایش پرونده‌ی کاغذی: درمان تمام شده';
  log.push({ k: open ? st : 'done', at: now, by: who, note });
  const pros = open ? Object.assign({}, pr0, { type, stage: st, at: now, ready: '', arc: 1, log }) : Object.assign({}, pr0, { type, stage: 'done', at: now, arc: 1, log });
  const ops = [db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pros), o.id), closeTasks(db, o.id, ['suture', 'uncover', 'impr'], 'جایگزین با ویرایش پرونده‌ی کاغذی'),
    db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='book' AND COALESCE(info,'')<>'reimp'`).bind(nowIso(), 'جایگزین با ویرایش پرونده‌ی کاغذی', o.id)]; /* the re-implant follow-up (reimp) belongs to its «فیلد شدن» line, not to the stage */
  if (task) ops.push(taskIns(db, { id: o.id, name: h.name }, task, due, task === 'book' ? 'cont' : lines.filter(l => l.k === 'imp').flatMap(l => l.teeth).join(','), h.phone));
  if (task === 'book') { ops.push(db.prepare("UPDATE plans SET queue='surgpart' WHERE id=?").bind(o.id)); } else if (a0.stage === 'impw') { ops.push(db.prepare("UPDATE plans SET queue=CASE WHEN surg<>'' THEN 'surgdone' ELSE 'done' END WHERE id=? AND queue='surgpart'").bind(o.id)); } /* arc9 */
  await db.batch(ops);
  return { open, type, stage: want };
}

/* paper files: a failed implant with «کاشت مجدد N ماه بعد» makes a reception task (book / reimp) on that date; «معاینه» and «پیگیری» as the next step make a dated
   reception task (aexam / afup) and leave the treatment stage (plans.pros) alone; stored as data.arc.sub */
const toFdiToothNumber = t => (({ UR: '1', UL: '2', LL: '3', LR: '4' })[String(t).slice(0, 2)] || '') + String(t).slice(2);
const PAPER_FOLLOW_UP_STAGES = { exam: ['aexam', 'معاینه'], fup: ['afup', 'پیگیری'] };
