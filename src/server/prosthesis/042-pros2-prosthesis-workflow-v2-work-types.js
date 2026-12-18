/* ---- pros2: prosthesis workflow v2 — work types, test outcomes (تأیید/اصلاح), lab remakes, implant failure, patient pause, repair after delivery ---- */
const PR2_TYPES = ['fix', 'aox', 'ovd', 'tmp1'];
const PR2_PATH = { fix: ['heal', 'impr', 'lab', 'rabt', 'frame', 'tryin', 'deliv', 'done'], tmp1: ['tmpd', 'heal', 'impr', 'lab', 'rabt', 'frame', 'tryin', 'deliv', 'done'], aox: ['tmpx', 'heal', 'impr', 'jig', 'lab', 'frame', 'tryin', 'deliv', 'done'], ovd: ['heal', 'impr', 'lab', 'bite', 'lab', 'tryin', 'deliv', 'done'] };
const PR2_TEST = ['rabt', 'frame', 'jig', 'bite', 'tryin'];
const PR2_OPT = { fix: ['rabt', 'frame'], tmp1: ['rabt', 'frame'], aox: [], ovd: [] };
const PR2_AK = { tmpx: 'deliv', impr: 'impr', jig: 'tryin', rabt: 'rabt', frame: 'tryin', bite: 'tryin', tryin: 'tryin', deliv: 'deliv', repair: 'rpr', fail: 'rmv', reimp: 'surg' };
const PR2_APK = ['impr', 'tryin', 'rabt', 'deliv', 'rscr', 'rpr'];
const PR2_FOR = ['tryin', 'rabt', 'deliv', 'frame', 'bite', 'jig', 'abut'];
const PR2_REP = { screw: 'شل شدن پیچ', chip: 'پریدگی یا شکستگی', peri: 'التهاب اطراف ایمپلنت', other: 'سایر' };
const PR2_METH = { open: 'تری باز', closed: 'تری بسته', scan: 'اسکن دیجیتال' };
const PR2_TL = { fix: 'تک‌واحد و بریج', aox: 'All-on-X با موقت فوری', ovd: 'اوردنچر', tmp1: 'روکش موقت فوری تک‌واحد' };
const pr2Type = pr => PR2_TYPES.includes(pr && pr.type) ? pr.type : 'fix';
const pr2Path = t => PR2_PATH[PR2_TYPES.includes(t) ? t : 'fix'];
const pr2L = s => EV_PR[s] || s;
const pr2N = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const pr2J = d => { try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z')); } catch (e) { return d; } };
// the step after a stage on the path; a following «lab» carries what the lab builds next (optional steps skipped by default)
function pr2Next__0(t, st) {
  const P = pr2Path(t), i = P.indexOf(st); if (i < 0) return null;
  const n = P[i + 1]; if (n !== 'lab') return { st: n };
  let j = i + 2; while (j < P.length - 1 && (PR2_OPT[t] || []).includes(P[j])) j++;
  return { st: 'lab', for: P[j] };
}
/* pr2Next layer 1 (was prosthesis/056-fix6a-prosthesis-path-in-the-owner.js) */
/* after an approved (or skipped) test the next piece is always made by the lab */
function pr2Next(t, st) {
  const n = pr2Next__0(t, st);
  if (!n || !PR2_TEST.includes(st) || n.st === 'lab' || n.st === 'done') return n;
  const P = pr2Path(t); let j = P.indexOf(st) + 1;
  while (j < P.length - 1 && (P[j] === 'lab' || (F6_DEFSKIP[t] || []).includes(P[j]))) j++;
  return { st: 'lab', for: P[j] };
}
function pr2TypeOf(o, ses) {
  const d = parse(o && o.data, {}) || {}, s = d.s || {}, on = k => { const v = s[k]; return !!(v && v.sel && Object.values(v.sel).some(Boolean)); };
  if (on('aox')) return 'aox'; if (on('ovd')) return 'ovd';
  const sg = parse(o && o.surg, null) || {};
  return (ses && ses.tmp) || (sg.sessions || []).some(x => x && x.tmp) ? 'tmp1' : 'fix';
}
function pr2Init(o, ses, ready, by, note) {
  const t = pr2TypeOf(o, ses), st = pr2Path(t)[0], at = nowIso();
  const N = { tmpx: 'پایان جراحی؛ موقت فوری All-on-X باید ظرف ۷۲ ساعت تحویل شود', tmpd: 'پایان جراحی؛ روکش موقت فوری تحویل شد' };
  return { type: t, stage: st, at, ready, log: [{ k: st, at, by: tcut(by, 60), note: N[st] || note }] };
}
// open prosthesis tasks to suspend (pause) or close (failure)
const pr2OpenTasks = (db, plan) => db.prepare(`SELECT id, kind, info FROM tasks WHERE plan=? AND done=0 AND (kind IN ('impr','uncover','labready','repair') OR (kind='reno' AND info IN ('impr','tryin','rabt','deliv','rscr','rpr','rmv','uncover')))`).bind(plan).all();
const pr2FutAppts = (db, plan) => db.prepare(`SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr','uncover','rmv')`).bind(plan, tehranDay()).all();
const pr2TodayDone = (db, plan) => db.prepare(`UPDATE appts SET st='done' WHERE plan=? AND st='set' AND day=? AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr')`).bind(plan, tehranDay());
async function prosAct00__0(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const pr = parse(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'مرحله‌ی پروتز این بیمار هنوز شروع نشده است.' };
  pr.log = pr.log || []; pr.type = pr2Type(pr);
  const op = String(req.op || ''), by = tcut(req.by, 60), now = nowIso(), td = tehranDay(), t = pr.type, st = pr.stage, note = tcut(req.note, 300);
  const ops = [], L = (k, n, x) => { pr.log.push(Object.assign({ k, at: now, by, note: n || '' }, x || {})); pr.log = pr.log.slice(-80); };
  const go = (ns, n, x) => { const pv = pr.stage; pr.stage = ns; pr.at = now; delete pr.wait; m61Up(pr, pv); L(ns, n, x); };
  const openLab = async () => db.prepare(`SELECT * FROM labs WHERE plan=? AND st NOT IN ('done','cancel') ORDER BY created DESC LIMIT 1`).bind(o.id).first();
  const labUpd = (l, st2, d, lnote) => { const lg = parse(l.log, []); lg.push({ st: st2, at: now, by, note: lnote, lab: 0 }); ops.push(db.prepare('UPDATE labs SET st=?, data=?, upd=?, log=? WHERE id=?').bind(st2, JSON.stringify(d), now, JSON.stringify(lg.slice(-80)), l.id), lbump(db)); };
  const before = ['done', 'fail', 'pause'];
  let evt = null;
  if (op === 'type') {
    const nt = PR2_TYPES.includes(req.type) ? req.type : ''; if (!nt) return { ok: false, error: 'نوع کار نامعتبر است.' };
    if (nt === t) return { ok: true, pros: pr };
    pr.type = nt; const P = pr2Path(nt);
    if (!before.includes(st) && !P.includes(st)) { const M = { tmpd: 'heal', tmpx: 'heal', jig: 'lab', bite: 'lab', rabt: 'tryin', frame: 'tryin' }; go(M[st] || 'heal', 'نوع کار: ' + PR2_TL[nt] + ' (مرحله‌ی ' + pr2L(st) + ' در این مسیر نیست)'); }
    else L(st, 'نوع کار: ' + PR2_TL[nt]);
    if (st === 'pause' && pr.prev && !P.includes(pr.prev)) pr.prev = 'heal';
    evt = ['نوع کار پروتز: ' + PR2_TL[nt], 'قبلاً: ' + PR2_TL[t]];
  } else if (op === 'impr') {
    const m = Object.prototype.hasOwnProperty.call(PR2_METH, req.meth) ? req.meth : '';
    const imp = { meth: m, shade: tcut(req.shade, 20), abut: tcut(req.abut, 40), ret: ['پیچی', 'سمانی'].includes(req.ret) ? req.ret : '', at: now, by };
    if (!imp.meth && !imp.shade && !imp.abut && !imp.ret) return { ok: false, error: 'روش قالب‌گیری، رنگ یا نوع اباتمنت را مشخص کنید.' };
    pr.imp = imp;
    const l = await openLab(); if (l && l.st === 'new') { const d = parse(l.data, {}) || {}; d.meth = imp.meth || d.meth || ''; if (imp.shade) d.shade = imp.shade; if (imp.abut) d.abut = imp.abut; if (imp.ret) d.ret = imp.ret; ops.push(db.prepare('UPDATE labs SET data=?, upd=? WHERE id=?').bind(JSON.stringify(d), now, l.id), lbump(db)); }
    const det = [imp.meth ? PR2_METH[imp.meth] : '', imp.shade ? 'رنگ ' + imp.shade : '', imp.abut ? 'اباتمنت ' + imp.abut : '', imp.ret].filter(Boolean).join(' · ');
    L(st, 'جزئیات قالب‌گیری: ' + det); evt = ['جزئیات قالب‌گیری ثبت شد', det];
  } else if (op === 'ok' || op === 'skip') {
    const P = pr2Path(t);
    if (op === 'ok' && !(PR2_TEST.includes(st) && P.includes(st))) return { ok: false, error: 'در این مرحله «تأیید» معنا ندارد.' };
    if (op === 'skip' && !(PR2_OPT[t] || []).includes(st)) return { ok: false, error: 'این مرحله را نمی‌شود رد کرد.' };
    const n = pr2Next(t, st);
    if (n.st === 'lab') {
      const l = await openLab();
      if (l) { const d = parse(l.data, {}) || {}; d.for = n.for; delete d.redo; delete d.redoFor; labUpd(l, 'new', d, 'مرحله‌ی بعد: ساخت برای ' + pr2L(n.for) + (note ? ' — ' + note : '')); }
      pr.after = n.for;
    } else delete pr.after;
    go(n.st, (op === 'ok' ? pr2L(st) + ' تأیید شد' : 'رد شدن از مرحله‌ی ' + pr2L(st)) + (note ? ' — ' + note : ''), op === 'skip' ? { skip: st } : { okd: st });
    if (op === 'ok') ops.push(pr2TodayDone(db, o.id));
    ops.push(closeTasks(db, o.id, ['labready'], 'مرحله‌ی بعد ثبت شد'));
    evt = [op === 'ok' ? 'پروتز: ' + pr2L(st) + ' تأیید شد' : 'پروتز: رد شدن از مرحله‌ی ' + pr2L(st), 'مرحله‌ی بعد: ' + pr2L(n.st) + (n.st === 'lab' ? ' (ساخت ' + pr2L(n.for) + ')' : '') + (note ? ' · ' + note : '')];
  } else if (op === 'redo') {
    if (!PR2_TEST.includes(st)) return { ok: false, error: '«اصلاح» فقط در مرحله‌های تست ممکن است.' };
    if (!note) return { ok: false, error: 'بنویسید چه اصلاحی لازم است.' };
    pr.redo = pr.redo || {}; const n = (Number(pr.redo[st]) || 0) + 1; pr.redo[st] = n; pr.after = st;
    const l = await openLab();
    if (l) { const d = parse(l.data, {}) || {}; d.redo = n; d.redoFor = st; d.for = d.for === 'abut' ? 'abut' : st; d.redoNote = note; labUpd(l, 'redo', d, 'اصلاح ' + pr2N(n) + ' (' + pr2L(st) + '): ' + note); }
    go('lab', 'اصلاح ' + pr2L(st) + ' (بار ' + pr2N(n) + '): ' + note, { redo: n, of: st }); ops.push(pr2TodayDone(db, o.id), closeTasks(db, o.id, ['labready'], 'اصلاح؛ برگشت به لابراتوار'));
    evt = ['پروتز: اصلاح ' + pr2L(st) + ' (بار ' + pr2N(n) + ')', note + (l ? '' : ' · سفارش باز لابراتوار نیست؛ سفارش تازه ثبت کنید')];
  } else if (op === 'fail') {
    if (st === 'done' || st === 'fail') return { ok: false, error: st === 'fail' ? 'شکست ایمپلنت قبلاً ثبت شده است.' : 'بعد از تحویل، مشکل را با «ثبت مشکل بعد از تحویل» ثبت کنید.' };
    const sg = parse(o.surg, null) || {}, all = new Set(); (sg.sessions || []).forEach(s => Object.keys(s.imp || {}).forEach(k => all.add(k)));
    const teeth = (Array.isArray(req.teeth) ? req.teeth : []).slice(0, 32).map(v => tcut(v, 4)).filter(v => all.has(v));
    if (!teeth.length && all.size) return { ok: false, error: 'ایمپلنت(های) شکست‌خورده را انتخاب کنید.' };
    const prev = st === 'pause' ? (pr.prev || 'heal') : st;
    if (st === 'pause') { ops.push(closeTasks(db, o.id, ['pcall'], 'شکست ایمپلنت')); delete pr.pause; }
    const tk = await pr2OpenTasks(db, o.id); tk.results.forEach(x => ops.push(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note='شکست ایمپلنت' WHERE id=?`).bind(now, x.id)));
    const fa = await pr2FutAppts(db, o.id); fa.results.forEach(x => ops.push(db.prepare(`UPDATE appts SET st='cancel' WHERE id=?`).bind(x.id)));
    const ol = await db.prepare(`SELECT * FROM labs WHERE plan=? AND st NOT IN ('done','cancel')`).bind(o.id).all(); ol.results.forEach(l => labUpd(l, 'cancel', parse(l.data, {}) || {}, 'شکست ایمپلنت؛ سفارش لغو شد'));
    pr.fail = { at: now, by, teeth, note, prev }; pr.prev = prev; delete pr.after;
    ops.push(taskIns(db, o, 'pfail', td, teeth.join(',')));
    go('fail', 'شکست ایمپلنت' + (teeth.length ? ' — دندان ' + teeth.join('، ') : '') + (note ? ' — ' + note : ''));
    evt = ['شکست ایمپلنت ثبت شد', [teeth.length ? 'دندان ' + teeth.join('، ') : '', note, 'ایمپلنت شکست‌خورده به انبار برنمی‌گردد', 'تسویه‌ی مالی خودکار نیست؛ تصمیم با مدیر'].filter(Boolean).join(' · ')];
  } else if (op === 'reimp') {
    if (st !== 'fail') return { ok: false, error: 'شکست ایمپلنت برای این بیمار ثبت نشده است.' };
    pr.fail = pr.fail || {}; if (!pr.fail.removed) pr.fail.removed = now;
    ops.push(closeTasks(db, o.id, ['pfail'], note || 'ایمپلنت برداشته شد'));
    if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'book', td, 'reimp'));
    L('fail', 'ایمپلنت برداشته شد؛ نوبت کاشت دوباره' + (note ? ' — ' + note : ''));
    evt = ['ایمپلنت برداشته شد؛ نوبت کاشت دوباره', note];
  } else if (op === 'pause') {
    if (before.includes(st)) return { ok: false, error: st === 'pause' ? 'درمان پروتز همین حالا متوقف است.' : 'در این وضعیت توقف معنا ندارد.' };
    const until = isDay(req.until) ? req.until : addDays(30);
    if (until <= td) return { ok: false, error: 'تاریخ تماس دوباره باید بعد از امروز باشد.' };
    const tk = await pr2OpenTasks(db, o.id), fa = await pr2FutAppts(db, o.id);
    tk.results.forEach(x => ops.push(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note='توقف درمان پروتز' WHERE id=?`).bind(now, x.id)));
    fa.results.forEach(x => ops.push(db.prepare(`UPDATE appts SET st='cancel' WHERE id=?`).bind(x.id)));
    pr.prev = st; pr.pause = { at: now, by, until, note, tids: tk.results.map(x => x.id), ca: fa.results.map(x => x.id) };
    ops.push(taskIns(db, o, 'pcall', until, st));
    go('pause', 'توقف به خواست بیمار؛ تماس دوباره ' + pr2J(until) + (note ? ' — ' + note : ''));
    evt = ['توقف درمان پروتز به خواست بیمار', ['از مرحله‌ی ' + pr2L(st), 'تماس دوباره ' + pr2J(until), note].filter(Boolean).join(' · ')];
  } else if (op === 'resume' || op === 'stop') {
    if (st !== 'pause') return { ok: false, error: 'درمان پروتز این بیمار متوقف نیست.' };
    const ps = pr.pause || {};
    if (op === 'stop') {
      if (ps.stop) return { ok: true, pros: pr };
      ps.stop = now; ps.stopBy = by; pr.pause = ps; ops.push(closeTasks(db, o.id, ['pcall'], 'ادامه نمی‌دهد'));
      L('pause', 'بیمار درمان پروتز را ادامه نمی‌دهد؛ به «بازگشت بیماران» رفت' + (note ? ' — ' + note : ''));
      evt = ['بیمار درمان پروتز را ادامه نمی‌دهد', 'به فهرست بازگشت بیماران رفت' + (note ? ' · ' + note : '')];
    } else {
      const ns = pr.prev && pr2Path(t).includes(pr.prev) ? pr.prev : 'heal';
      (ps.tids || []).slice(0, 40).forEach(id => ops.push(db.prepare(`UPDATE tasks SET done=0, doneAt='', note='' WHERE id=? AND plan=? AND note='توقف درمان پروتز'`).bind(String(id), o.id)));
      (ps.ca || []).slice(0, 40).forEach(id => ops.push(db.prepare(`UPDATE appts SET st='set' WHERE id=? AND plan=? AND st='cancel' AND day>=?`).bind(String(id), o.id, td)));
      ops.push(closeTasks(db, o.id, ['pcall'], 'ادامه می‌دهد'));
      pr.pauses = (pr.pauses || []).concat([{ at: ps.at, until: ps.until, end: now, stop: ps.stop || '' }]).slice(-10); delete pr.pause; delete pr.prev;
      go(ns, 'ادامه‌ی درمان بعد از توقف' + (note ? ' — ' + note : ''));
      evt = ['ادامه‌ی درمان پروتز بعد از توقف', 'برگشت به مرحله‌ی ' + pr2L(ns)];
    }
  } else if (op === 'repair') {
    if (st !== 'done') return { ok: false, error: 'مشکل بعد از تحویل فقط برای پروتز تحویل‌شده ثبت می‌شود.' };
    if (pr.repair) return { ok: false, error: 'یک مشکل باز برای این بیمار ثبت شده است.' };
    const k = Object.prototype.hasOwnProperty.call(PR2_REP, req.kind) ? req.kind : ''; if (!k) return { ok: false, error: 'نوع مشکل را انتخاب کنید.' };
    if (k === 'other' && !note) return { ok: false, error: 'مشکل را توضیح دهید.' };
    pr.repair = { at: now, by, kind: k, note }; delete pr.wait;
    ops.push(taskIns(db, o, 'repair', td, k));
    L('repair', PR2_REP[k] + (note ? ' — ' + note : ''));
    evt = ['مشکل بعد از تحویل: ' + PR2_REP[k], note];
  } else if (op === 'rfix' || op === 'rlab') {
    if (!pr.repair || st !== 'done') return { ok: false, error: 'مشکل باز بعد از تحویل برای این بیمار نیست.' };
    ops.push(closeTasks(db, o.id, ['repair'], op === 'rfix' ? 'حل شد' : 'سفارش دوباره‌ی لابراتوار'), pr2TodayDone(db, o.id));
    if (op === 'rfix') {
      pr.repairs = (pr.repairs || []).concat([Object.assign({}, pr.repair, { end: now, res: 'fixed' })]).slice(-10); delete pr.repair; delete pr.wait;
      L('done', 'مشکل بعد از تحویل حل شد' + (note ? ' — ' + note : '')); evt = ['مشکل بعد از تحویل حل شد', note];
    } else {
      pr.repair.lab = now; pr.after = 'deliv';
      go('lab', 'سفارش دوباره‌ی لابراتوار (ترمیم بعد از تحویل)' + (note ? ' — ' + note : '')); evt = ['سفارش دوباره‌ی لابراتوار برای ترمیم بعد از تحویل', note];
    }
  } else return { ok: false, error: 'عملیات نامعتبر' };
  ops.unshift(db.prepare('UPDATE plans SET pros=?, updatedAt=? WHERE id=?').bind(JSON.stringify(pr), now, o.id)); ops.push(bump(db));
  await db.batch(ops);
  return { ok: true, pros: pr, evt };
}
/* prosAct00 layer 1 (was prosthesis/056-fix6a-prosthesis-path-in-the-owner.js) */
/* the tested piece the lab sent («ready») is taken over when the test is approved, so the next step gets its own order */
async function prosAct00(db, req) {
  const op = String(req.op || '');
  if (op === 'ok' || op === 'skip') {
    const o = await getRow(db, req.id), pr = o ? parse(o.pros, null) : null;
    if (pr && pr.stage && PR2_TEST.includes(pr.stage)) {
      const t = pr2Type(pr), valid = op === 'ok' ? pr2Path(t).includes(pr.stage) : (PR2_OPT[t] || []).includes(pr.stage), n = valid ? pr2Next(t, pr.stage) : null;
      if (n && n.st === 'lab') {
        const rd = (await db.prepare(`SELECT id, log FROM labs WHERE plan=? AND st='ready'`).bind(o.id).all()).results, now = nowIso();
        const ops = rd.map(l => { const lg = parse(l.log, []) || []; lg.push({ st: 'done', at: now, by: tcut(req.by, 60), note: 'تست تأیید شد؛ کار تحویل کلینیک شد', lab: 0 }); return db.prepare(`UPDATE labs SET st='done', upd=?, log=? WHERE id=? AND st='ready'`).bind(now, JSON.stringify(lg.slice(-80)), l.id); });
        if (ops.length) { ops.push(lbump(db)); await db.batch(ops); }
      }
    }
  }
  return prosAct00__0(db, req);
}
async function prosAct1(db, req) {
  const before = await evSnap(db, String(req.id || ''));
  const out = await prosAct0(db, req);
  if (out && out.ok && out.evt) { const after = await evSnap(db, String(req.id || '')); out._undo = Object.assign(evDiffSnap(before, after), { plan: String(req.id || '') }); }
  return out;
}
// appointment «انجام شد» → prosthesis: impression/delivery/uncover advance; tests and repair visits wait for the doctor's decision
async function pr2ApptDone__0(db, a, aid, doc) {
  const o = await getRow(db, a.plan); const pr = o ? parse(o.pros, null) : null;
  if (!o || !pr || !pr.stage) { if (o && a.kind === 'uncover' && o.queue === 'surgpart') await m53UncHold(db, o, a, aid, doc || a.doc || 'ثبت نوبت'); return; } /* audit2 #35 */
  const t = pr2Type(pr), st = pr.stage, by = doc || a.doc || 'ثبت نوبت';
  if (a.kind === 'rmv') { if (st === 'fail') await prosAct0(db, { id: a.plan, op: 'reimp', by, note: 'نوبت برداشتن ایمپلنت انجام شد' }); return; }
  if ((PR2_TEST.includes(st) || (st === 'done' && pr.repair && !pr.repair.lab)) && PR2_APK.includes(a.kind)) {
    pr.wait = { aid: String(aid || ''), day: tehranDay(), kind: a.kind };
    await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db)]); return;
  }
  if (['done', 'fail', 'pause'].includes(st)) return;
  let ns = '', note = '';
  if (a.kind === 'uncover' && (st === 'heal' || st === 'tmpd')) { ns = 'impr'; note = 'آنکاوری انجام شد؛ نوبت قالب‌گیری'; }
  else if (a.kind === 'impr' && ['heal', 'tmpd', 'impr'].includes(st)) { const n = pr2Next(t, 'impr'); ns = n.st; note = n.st === 'lab' ? 'قالب گرفته شد؛ منتظر سفارش لابراتوار' : 'قالب گرفته شد؛ مرحله‌ی بعد: ' + pr2L(n.st); }
  else if (a.kind === 'deliv' && st === 'tmpx') { ns = 'heal'; note = 'موقت فوری تحویل شد؛ دوره‌ی جوش خوردن ایمپلنت'; }
  else if (a.kind === 'deliv' && !['tmpd', 'heal'].includes(st)) { if (!(await m61DelivPart(db, o, pr, null, by, 'نوبت تحویل انجام شد'))) { ns = 'done'; note = 'پروتز تحویل شد'; } } /* audit2 #18 */
  if (ns) { try { await prosSet(db, { id: a.plan, stage: ns, by, note, _auto: 1 }); } catch (e) { } }
  if (ns === 'impr' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='impr' AND done=0`).bind(a.plan).first())) {
    let due = addDays(14); if (new Date(due + 'T12:00:00Z').getUTCDay() === 5) due = addDays(15); const tid = uuid(), now = nowIso();
    await db.batch([db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(tid, a.plan, a.name, a.phone || '', 'impr', due, now, 'بعد از آنکاوری'),
      db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), a.plan, a.name, a.phone || '', due, '', 30, 'impr', a.doc || '', 'قالب‌گیری (بعد از آنکاوری)', 'set', '', now, 'خودکار', tid)]);
  }
}
/* pr2ApptDone layer 1 (was prosthesis/066-fix7c-prosthesis-and-lab-flow-journey.js) */
/* A2: a delivery visit at tmpd (lab-made temporary) → heal; the temporary order closes */
async function pr2ApptDone(db, a, aid, doc) {
  const o = a && a.plan ? await getRow(db, a.plan) : null, pr = o ? parse(o.pros, null) : null, st0 = pr && pr.stage;
  const r = await pr2ApptDone__0.apply(this, arguments);
  if (a && a.kind === 'deliv' && F7C_EARLY.includes(st0)) {
    if (st0 === 'tmpd') { try { await prosSet(db, { id: a.plan, stage: 'heal', by: doc || a.doc || 'ثبت نوبت', note: 'پروتز موقت تحویل شد؛ دوره‌ی جوش خوردن ایمپلنت', _auto: 1 }); } catch (e) { } }
    await f7cTmpClose(db, a.plan, doc || a.doc || '');
  }
  return r;
}
// a patient still in the discharge window after surgery (reception shows the «ترخیص» row) — prosthesis rows wait until discharge or day 60
const pr2InDis = o => { if (!['surgdone', 'surgpart'].includes(o.queue || '')) return false; const sg = parse(o.surg, null) || {}; return !!(sg.lastDay && sg.lastDay >= addDays(-60) && !sg.dis); };
// win-back must not repeat a patient reception already has in a work list (needs-appointment list or an overdue prosthesis task)
async function pr2Busy(db, td) {
  const s = new Set((await pr2Idle(db, td)).map(x => x.id));
  (await db.prepare(`SELECT DISTINCT plan FROM tasks WHERE done=0 AND due<=? AND kind IN ('impr','uncover','labready','pcall','pfail','repair')`).bind(td).all()).results.forEach(x => s.add(x.plan));
  return s;
}
// staff: prosthesis patients who need an appointment (one place each; tasks, booked visits and pending decisions excluded)
async function pr2Idle(db, td) {
  const pl = (await db.prepare(`SELECT id, name, data, pros, queue, surg FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND json_extract(pros,'$.stage') IN ('tmpx','impr','jig','lab','rabt','frame','bite','tryin','deliv','fail') AND COALESCE(queue,'') NOT IN ('lost') UNION ALL SELECT id, name, data, pros, queue, surg FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND (json_extract(pros,'$.repair') IS NOT NULL)=1 AND COALESCE(json_extract(pros,'$.stage'),'')='done' AND COALESCE(queue,'') NOT IN ('lost')`).all()).results; /* perf2 */
  /* audit2 #23: a removed failure (some abutments; «ادامه» or a surgery-day removal) waiting for its re-implant, at any stage */
  const seen = new Set(pl.map(o => o.id)); (await db.prepare(`SELECT id, name, data, pros, queue, surg FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND json_type(pros,'$.fails')='array' AND COALESCE(queue,'') NOT IN ('lost')`).all()).results.forEach(o => { if (!seen.has(o.id)) { seen.add(o.id); o._rf = 1; pl.push(o); } });
  if (!pl.length) return [];
  const ids = pl.map(o => o.id), q = ids.map(() => '?').join(',');
  const [ol, ap, tk] = await db.batch([db.prepare(`SELECT DISTINCT plan FROM labs WHERE st NOT IN ('done','cancel') AND plan IN (${q})`).bind(...ids),
    db.prepare(`SELECT plan, kind FROM appts WHERE st='set' AND day>=? AND plan IN (${q})`).bind(td, ...ids),
    db.prepare(`SELECT plan, kind, info FROM tasks WHERE done=0 AND plan IN (${q}) AND (kind IN ('impr','labready','pfail','repair','book') OR (kind='reno' AND info IN ('impr','tryin','rabt','deliv','rscr','rpr','rmv','surg')))`).bind(...ids)]);
  const OL = new Set(ol.results.map(x => x.plan)), FA = new Set(ap.results.map(x => x.plan + '|' + x.kind)), TK = {};
  tk.results.forEach(x => { (TK[x.plan] = TK[x.plan] || []).push(x); });
  // an open task hides the patient only when it is the task for the step they need
  const covered = (plan, need, kind) => (TK[plan] || []).some(x => x.kind === 'labready' ? PR2_TEST.includes(need) || need === 'deliv' : x.kind === 'impr' ? need === 'impr' : x.kind === 'pfail' ? need === 'fail' : x.kind === 'repair' ? need === 'repair' : x.kind === 'book' ? need === 'reimp' : x.kind === 'reno' ? (x.info === kind || (kind === 'rabt' && x.info === 'rscr')) : false);
  const out = [];
  const rfOf = f => f && f.cont && f.removed && !f.end && !f.pon && !f.wo, rf = pr => (pr.fails || []).some(rfOf); /* audit2 #23 (review: a tooth made a pontic / left out by m61 waits for nothing) */
  for (const o of pl) {
    if (o._rf || pr2InDis(o)) continue;
    const pr = parse(o.pros, {}) || {}, st = pr.stage, days = pr.at ? Math.floor((Date.now() - Date.parse(pr.at)) / 864e5) : 0, phone = ((parse(o.data, {}).h) || {}).phone || '';
    if (st === 'lab') { if (!OL.has(o.id) && days >= 3) out.push({ id: o.id, name: o.name, phone, stage: 'lab', days }); continue; }
    const need = st === 'done' ? 'repair' : st === 'fail' ? (pr.fail && pr.fail.removed ? 'reimp' : 'fail') : st, kind = PR2_AK[need];
    if (pr.wait || covered(o.id, need, kind) || (need === 'repair' && pr.repair && pr.repair.lab)) continue;
    if (FA.has(o.id + '|' + kind) || (kind === 'rabt' && FA.has(o.id + '|rscr'))) continue;
    out.push({ id: o.id, name: o.name, phone, stage: need, days, kind, type: pr2Type(pr), rk: need === 'repair' && pr.repair ? pr.repair.kind : '' });
  }
  /* audit2 #23: one place each — a patient not listed for his stage is listed for the re-implant when no booking task and no future surgery visit covers it */
  const inOut = new Set(out.map(x => x.id));
  for (const o of pl) {
    if (inOut.has(o.id) || pr2InDis(o)) continue; const pr = parse(o.pros, {}) || {}; if (pr.stage === 'fail' || !rf(pr)) continue;
    if (covered(o.id, 'reimp', 'surg') || ['surg', 'tooth', 'soft'].some(k => FA.has(o.id + '|' + k))) continue;
    const f = (pr.fails || []).filter(rfOf).sort((a, b) => String(a.removed).localeCompare(String(b.removed)))[0] || {};
    out.push({ id: o.id, name: o.name, phone: ((parse(o.data, {}).h) || {}).phone || '', stage: 'reimp', days: f.removed ? Math.floor((Date.now() - Date.parse(f.removed)) / 864e5) : 0, kind: 'surg', type: pr2Type(pr), rk: '' });
  }
  return out;
}
// surgery: a test / repair visit was done; the doctor must choose «تأیید / اصلاح» or «حل شد / سفارش دوباره»
async function pr2Dec(db, td) {
  const pl = (await db.prepare(`SELECT id, name, pros FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND (json_extract(pros,'$.wait') IS NOT NULL)=1 AND COALESCE(queue,'') NOT IN ('lost') /* perf2 */`).all()).results;
  if (!pl.length) return [];
  const ids = pl.map(o => o.id), q = ids.map(() => '?').join(',');
  const tdy = new Set((await db.prepare(`SELECT DISTINCT plan FROM appts WHERE st='set' AND day=? AND plan IN (${q})`).bind(td, ...ids).all()).results.map(x => x.plan));
  return pl.filter(o => !tdy.has(o.id)).map(o => { const pr = parse(o.pros, {}) || {}; return { id: o.id, name: o.name, stage: pr.stage, type: pr2Type(pr), repair: pr.repair ? pr.repair.kind : '', day: (pr.wait || {}).day || '', redo: pr.redo && pr.redo[pr.stage] || 0 }; });
}
async function refundList(db) {
  const r = await db.prepare(`SELECT * FROM refunds WHERE st='open' OR paidAt>=? ORDER BY st DESC, at`).bind(new Date(Date.now() - 60 * 864e5).toISOString()).all();
  return { ok: true, items: r.results };
}
/* refundPay — one definition with the patch layers pros2 (the base: the open refund is marked paid) and W2 (finance/073: for an open refund — not on a closed cash day unless
   the accountant does it, and only from money the patient still has with the clinic). */
async function refundPay(db, req) {
  { const x = await db.prepare('SELECT * FROM refunds WHERE id=?').bind(String(req.rid || '')).first();
    if (x && x.st === 'open') { /* W2 */
      const role = req._r5 || req._role || '';
      if (role !== 'accountant' && await fx7Closed(db, tehranDay())) return { ok: false, error: FX7_CLOSED(tehranDay()) };
      const o = await getRow(db, x.plan);
      if (o) { const a = Number(x.amount) || 0, ok = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(o.id).first()).s) || 0,
          oth = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid') AND id<>?`).bind(o.id, x.id).first()).s) || 0, b = await fx4Bal(db, o);
        const real = ok - oth, cred = b.hold ? real : b.paid - b.total - (b.rfOpen - a), can = Math.max(0, Math.min(real, cred));
        if (a > can) return { ok: false, error: 'بستانکاری فعلی بیمار ' + can + ' تومان است (پرداخت‌ها یا هزینه بعد از ثبت این استرداد تغییر کرده)؛ استرداد ' + a + ' تومانی را لغو کنید و در صورت نیاز با مبلغ درست دوباره ثبت کنید.' }; }
    } }
  /* the base (it reads the row again, as before) */
  const x = await db.prepare('SELECT * FROM refunds WHERE id=?').bind(String(req.rid || '')).first();
  if (!x) return { ok: false, error: 'مورد استرداد پیدا نشد.' };
  if (x.st !== 'open') return { ok: true };
  const m = ['cash', 'card', 'bank'].includes(req.method) ? req.method : 'cash', now = nowIso();
  await db.batch([db.prepare(`UPDATE refunds SET st='paid', paidAt=?, paidBy=?, method=?, upd=? WHERE id=? AND st='open'`).bind(now, tcut(req.by, 60), m, now, x.id), bump(db)]);
  return { ok: true };
}
/* queueAdd — one definition with the patch layers pros2 (the base) and ex1 c) (surgery/103: a new treatment course — the new file remembers the old one and the old one
   lists the new; this part also runs when the file was already there, i.e. on a repeated send). */
async function queueAdd(db, p, id) {
  const prev = tcut(p && p.prev, 60); /* ex1 c): read before the patient is cleaned */
  p = cleanPatient(p);
  { const e = patErr(p); if (e) return { ok: false, error: e }; }
  id = tcut(id, 60) || uuid();
  if (!(await getRow(db, id))) {
    const now = nowIso();
    const o = { id, name: p.name, nid: p.nid, status: 'queued', total: 0, edits: 0, createdAt: now, updatedAt: now, queue: 'waiting', queuedAt: now,
      data: JSON.stringify({ h: { name: p.name, nid: p.nid, date: p.date, phone: p.phone, age: p.age, asst: p.asst, city: p.city, ref: p.ref, pOnly: p.pOnly, nophone: p.nophone ? 1 : 0, iOnly: p.iOnly ? 1 : 0, oOnly: p.oOnly ? 1 : 0 }, med: p.med, note: p.note, status: 'queued' }) };
    await db.batch([putRow(db, o), bump(db)]);
  }
  const r = { ok: true, id };
  /* ex1 c) */
  if (r && r.ok && prev && r.id && prev !== r.id) { try { const po = await getRow(db, prev), no = await getRow(db, r.id);
    if (po && no && ['confirmed', 'modified'].includes(po.status || '')) { const nd = parse(no.data, {}) || {}, pd = parse(po.data, {}) || {}; nd.h = nd.h || {};
      if (nd.h.prev !== po.id) { nd.h.prev = po.id; nd.h.prevJ = po.jalali || ''; pd.next = [...new Set((Array.isArray(pd.next) ? pd.next : []).concat([no.id]))].slice(-10);
        await db.batch([db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(nd), no.id), db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(pd), po.id),
          db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), po.id, nowIso(), '', 'staff', 'ex1Next', 'plan', 'دوره‌ی درمان تازه آغاز شد', tcut('پرونده‌ی تازه ' + no.id, 300)), bump(db)]); } } } catch (e) { console.error('ex1 prev', e && e.message); } }
  return r;
}
async function queueUpdate(db, id, p) {
  p = cleanPatient(p);
  { const e = patErr(p); if (e) return { ok: false, error: e }; }
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  /* td2 #10 (owner, 2026-12-17): reception's own section (who the patient is: name, national id, phone, age, city, referrer, medical history, note) is
     editable at any stage; the treatment type (فقط پروتز / فقط پایه / سایر) belongs to the plan once the doctor has opened the file, so it is kept then */
  const W = o.queue === 'waiting', d = parse(o.data, {}), now = nowIso(), h0 = d.h || {};
  d.h = Object.assign(h0, { name: p.name, nid: p.nid, date: p.date, phone: p.phone, age: p.age, asst: p.asst, city: p.city, ref: p.ref, nophone: p.nophone ? 1 : 0 }, W ? { pOnly: p.pOnly, iOnly: p.iOnly ? 1 : 0, oOnly: p.oOnly ? 1 : 0 } : {});
  d.note = p.note; d.med = p.med;
  const r = await db.prepare(`UPDATE plans SET name=?, nid=?, data=?, updatedAt=? WHERE id=? AND (queue=? OR ?)`).bind(p.name, p.nid, JSON.stringify(d), now, id, o.queue || '', W ? 0 : 1).run();
  if (!r.meta.changes) return { ok: false, error: 'پرونده هم‌زمان تغییر کرد؛ دوباره باز کنید و ثبت کنید.' };
  await bump(db).run();
  try { const ph0 = String(((parse(o.data, {}) || {}).h || {}).phone || ''); if (ph0 !== String(p.phone || '')) await phSync(db, o.id, ph0); } catch (e) { console.error('phSync queueUpdate', e && e.message); } /* audit2 #30 */
  return { ok: true };
}
/* queueReopen — one definition with the patch layers, in the order they run: fix7e (inventory/079: «ارسال به پزشک» keeps «فقط پروتز» for a patient whose prosthesis case started
   without surgery here), pros2 (the base), fix7a A11 (plans/064: after a reopen the still-open surgery appointments, past ones too, are closed). */
async function queueReopen(db, id, p) {
  /* fix7e */
  try { const o = await getRow(db, tcut(id, 60));
    if (o && fx7aPOnly(o) && !(p && p.pOnly)) { const sg = parse(o.surg, null) || {}; const pr = parse(o.pros, null);
      if (pr && pr.stage && !(sg.sessions || []).some(s => Object.keys(s.imp || {}).length)) p = Object.assign({}, p || {}, { pOnly: 1 }); } } catch (e) { console.error('fix7e reopen', e && e.message); }
  /* the base */
  p = cleanPatient(p);
  { const e = patErr(p); if (e) return { ok: false, error: e }; }
  const o = await getRow(db, tcut(id, 60));
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const q = o.queue || '';
  if (['waiting', 'reviewing', 'consult', 'consulting'].includes(q)) return { ok: false, error: 'این بیمار همین الان در کارتابل است.' };
  if (q === 'surgery' || q === 'surgdone' || q === 'surgpart') return { ok: false, error: 'طرح این بیمار در مرحله‌ی جراحی است؛ برای او طرح تازه بسازید.' };
  const d = parse(o.data, {}), now = nowIso(), ph0 = String((d.h || {}).phone || '');
  d.h = Object.assign(d.h || {}, { name: p.name, nid: p.nid, date: p.date, phone: p.phone, age: p.age, asst: p.asst, city: p.city, ref: p.ref, pOnly: p.pOnly, nophone: p.nophone ? 1 : 0, iOnly: p.iOnly ? 1 : 0, oOnly: p.oOnly ? 1 : 0 });
  d.note = p.note; d.med = p.med; d.updatedAt = now;
  const r = await db.prepare(`UPDATE plans SET name=?, nid=?, data=?, updatedAt=?, queue='waiting', queuedAt=?, lost=NULL WHERE id=? AND (queue IS NULL OR queue IN ('','done','undecided','lost'))`).bind(p.name, p.nid, JSON.stringify(d), now, now, o.id).run();
  if (!r.meta.changes) return { ok: false, error: 'وضعیت این بیمار همین حالا عوض شد؛ دوباره امتحان کنید.' };
  await db.batch([closeTasks(db, o.id, ['book', 'fol1', 'fol4', 'fol3', 'reno'], 'طرح بازنگری شد'), db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay())]);
  await bump(db).run();
  const out = { ok: true, id: o.id };
  try { if (ph0 !== String(p.phone || '')) await phSync(db, o.id, ph0); } catch (e) { console.error('phSync queueReopen', e && e.message); } /* audit2 #30 */
  /* fix7a A11 */
  if (out && out.ok !== false && out.id) { try { const ca = await fx7aCancelSurg(db, out.id, tehranDay()); if (ca.length) await bump(db).run(); } catch (e) { console.error('fx7a reopen', e && e.message); } }
  return out;
}
async function queueDelete(db, id) {
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.status === 'confirmed' || o.status === 'modified' || o.jalali) return { ok: false, error: 'طرح این بیمار قبلاً تأیید شده؛ پرونده حذف نمی‌شود. اگر بیمار منصرف شده، «انصراف» ثبت کنید.' }; /* fx3 */
  { const [a1, a2, a3] = await db.batch([db.prepare("SELECT COUNT(*) n FROM pays WHERE plan=? AND st<>'del'").bind(o.id), db.prepare("SELECT COUNT(*) n FROM appts WHERE plan=? AND st<>'cancel'").bind(o.id), db.prepare('SELECT COUNT(*) n FROM labs WHERE plan=?').bind(o.id)]);
    if ((a1.results[0] || {}).n || (a2.results[0] || {}).n || (a3.results[0] || {}).n) return { ok: false, error: 'این بیمار پرداخت، نوبت یا کار لابراتوار دارد؛ پرونده حذف نمی‌شود.' }; }
  /* audit2 #7: only an untouched admission is deleted — never a plan the doctor wrote, a file sent back by the consultant or reopened after «بیمار رفت», or one with files / notes */
  { const d = parse(o.data, {}) || {}, E = await qdTouched(db, o.id);
    if ((o.status || '') !== 'queued' || d.s || d.sx || d.fx7back || d.lost || o.lost || E) return { ok: false, error: 'پرونده طرح درمان دارد؛ «بیمار رفت» را بزنید' }; }
  const r = await db.prepare(`DELETE FROM plans WHERE id=? AND queue='waiting' AND status='queued'`).bind(id).run();
  if (!r.meta.changes) return { ok: false, error: 'پزشک پرونده را باز کرده؛ دیگر قابل حذف نیست.' };
  await bump(db).run();
  return { ok: true };
}
/* audit2 #7: files, notes, the patient's online form, any invoice / recorded work / refund / prescription, or a history of a written plan / return / «بیمار رفت»
   (events) make a reception entry no longer deletable. One grouped look-up for many ids (the reception queue shows «حذف از صف» only where it would work);
   a table that does not exist yet has no rows, any other read error counts as touched (never delete on a doubt). */
const QD_TB = ['files', 'fx_note', 'intake', 'fin_inv', 'xl_work', 'refunds', 'rxlog'], QD_EV = ['save', 'toConsult', 'confirm', 'queueReopen', 'undecided', 'undecidedSet', 'bookLost', 'bookUndo', 'fx7aBack', 'fx7aLeft'];
async function qdTouchedSet(db, ids) {
  const S = new Set(), V = [...new Set((ids || []).map(String))].filter(Boolean); if (!V.length) return S;
  try { await fxInit(db); } catch (e) { }
  for (let i = 0; i < V.length; i += 80) { const s = V.slice(i, i + 80), ph = s.map(() => '?').join(',');
    const Q = QD_TB.map(t => [`SELECT DISTINCT plan FROM ${t} WHERE plan IN (${ph})`, s]).concat([[`SELECT DISTINCT plan FROM events WHERE plan IN (${ph}) AND kind IN (${QD_EV.map(() => '?').join(',')})`, s.concat(QD_EV)]]);
    for (const [sql, b] of Q) { try { ((await db.prepare(sql).bind(...b).all()).results || []).forEach(r => S.add(String(r.plan))); } catch (e) { if (!/no such table/i.test(String(e && e.message))) s.forEach(x => S.add(x)); } } }
  return S;
}
async function qdTouched(db, id) { return (await qdTouchedSet(db, [id])).has(String(id)); }
async function queueOpen(db, id, role) {
  const from = role === 'consultant' ? 'consult' : 'waiting', to = role === 'consultant' ? 'consulting' : 'reviewing';
  const r = await db.prepare('UPDATE plans SET queue=? WHERE id=? AND queue=?').bind(to, String(id || ''), from).run();
  if (r.meta.changes) await bump(db).run();
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  return { ok: true, id: o.id, data: role === 'doctor' ? hideMoney(parse(o.data, {}), role) : parse(o.data, {}), status: o.status, jalali: o.jalali, emailStatus: o.emailStatus, pdfName: o.fileName, edits: Number(o.edits) || 0 };
}
/* save — one definition with the patch layers, in the order they run: fix6b A4 (finance/057: refused when the file changed since the form was opened; the answer carries the new
   version), pros2 (the base), m18 (2) (appointments/130: a confirmed plan whose treatments or total changed before surgery goes back to the consultant), m50a (A) (plans/163: the
   reception task «gen», m50Gen). The three added parts run only after a real save (not on an error, not on «stale»), as before. */
async function save(db, rec, extra) {
  const pre = await fx6bPre(db, rec); if (pre.err) return pre.err; /* fix6b A4 */
  if (!rec || !rec.data) return { ok: false, error: 'اطلاعات فرم نرسید.' };
  if (JSON.stringify(rec.data).length > 400000) return { ok: false, error: 'اطلاعات فرم بیش از حد بزرگ است.' };
  const now = nowIso();
  if (rec.data.updatedAt && String(rec.data.updatedAt) > new Date(Date.now() + 120000).toISOString()) rec.data.updatedAt = now;
  let o = rec.id ? await getRow(db, rec.id) : null;
  /* the page's clock guard (an older form is dropped) is only for a save without the version; a save of the version now stored (fix6b A4) is fresh even when
     the device clock is behind the stored one (fa1 J: the three actions of reception write the server clock) — its version moves past the stored one */
  if (o) { const old0 = parse(o.data, {}); if (old0.updatedAt && rec.data.updatedAt && String(old0.updatedAt) >= String(rec.data.updatedAt)) {
    if (!pre.fresh) { if (String(old0.updatedAt) > String(rec.data.updatedAt)) return { ok: true, id: o.id, status: o.status, stale: true }; }
    else { const t = Date.parse(String(old0.updatedAt)); rec.data.updatedAt = Number.isFinite(t) ? new Date(t + 1).toISOString() : now; } } }
  if (o) o.status = (o.status === 'confirmed' || o.status === 'modified') ? 'modified' : 'draft';
  else o = { id: tcut(rec.id, 60) || uuid(), createdAt: now, status: 'draft', edits: 0 };
  o.name = tcut(rec.name, 200); o.nid = tcut(rec.nid, 30); o.updatedAt = now;
  if (o.queue === 'waiting') o.queue = 'reviewing';
  rec.data.status = o.status;
  const old = parse(o.data, {});
  fxKeep(old, rec.data); /* fx1 */
  { if (old.arc) rec.data.arc = old.arc; else delete rec.data.arc; if (old.parts) rec.data.parts = old.parts; else delete rec.data.parts; if (old.ctot != null) rec.data.ctot = old.ctot; else delete rec.data.ctot; if (old.ctotAt) rec.data.ctotAt = old.ctotAt; else delete rec.data.ctotAt;
    if (old.q7t && ['s', 'sx', 's2', 'alt', 'brand', 'pay'].every(k => JSON.stringify(old[k] === undefined ? null : old[k]) === JSON.stringify(rec.data[k] === undefined ? null : rec.data[k]))) rec.data.q7t = old.q7t; else delete rec.data.q7t; /* fa1 J: the stored amounts of the plans to choose from live only as long as those plans */
    rec.data.h = rec.data.h || {}; if (old.h && old.h.file) rec.data.h.file = old.h.file; else if (old.h) delete rec.data.h.file; } /* fx5: money split, paper debt and file number are written only by confirm / fxArc / fxFile */
  if (o.status === 'modified') { const ch = ['s', 'sx', 's2', 'brand'].some(k => JSON.stringify(old[k] === undefined ? null : old[k]) !== JSON.stringify(rec.data[k] === undefined ? null : rec.data[k])) || (Number(rec.total) || 0) !== (Number(o.total) || 0); if (old.fx4chg) rec.data.fx4chg = old.fx4chg; else if (ch) rec.data.fx4chg = { at: now }; else delete rec.data.fx4chg; if (old.fx4c) rec.data.fx4c = old.fx4c; } /* fx4: a confirmed plan changed after the patient signed */
  if (!(old.updatedAt && rec.data.updatedAt && String(old.updatedAt) > String(rec.data.updatedAt))) { o.data = JSON.stringify(rec.data); o.total = Number(rec.total) || 0; }
  if (extra) extra(o, now);
  const ops = [putRow(db, o)];
  if (o.queue) ops.push(bump(db));
  await db.batch(ops);
  const r = { ok: true, id: o.id, status: o.status };
  if (rec && rec.data) r.ver = String(rec.data.updatedAt || ''); /* fix6b A4 */
  /* m18 (2) */
  try { if (r && r.ok && !r.stale && !extra && r.status === 'modified') { const o = await getRow(db, r.id), d = o ? (parse(o.data, {}) || {}) : {};
    if (o && d.fx4chg && (!o.queue || o.queue === 'done') && !Number(o.surgN)) { await db.batch([db.prepare("UPDATE plans SET queue='consult', consultAt=? WHERE id=?").bind(nowIso(), o.id), bump(db)]); r.toConsult = 1; }
    /* audit2 #33: after surgery the queue stays (the surgery is under way), so the change goes to the consultant as a task «reconf» that confirm closes;
       the fx4 gate (finance/053) still holds the next surgery step and the delivery until that re-confirmation */
    else if (o && d.fx4chg && (Number(o.surgN) || ['surgery', 'surgpart', 'surgdone'].includes(o.queue || '')) && !(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='reconf' AND done=0").bind(o.id).first())) {
      await db.batch([taskIns(db, o, 'reconf', tehranDay(), 'طرح بعد از جراحی تغییر کرد؛ تأیید دوباره'), bump(db)]); r.reconf = 1; } } } catch (e) { console.error('m18 / reconf', e && e.message); }
  /* m50a (A) */
  try { if (r && r.ok && !r.stale && rec && rec.id && rec.data && typeof rec.data === 'object' && rec.data.h) await m50Gen(db, String(rec.id), rec.data.h, rec.name); } catch (e) { console.error('m50a gen', e && e.message); }
  /* audit2 #30: a corrected mobile reaches the open tasks and the coming appointments */
  try { if (r && r.ok && !r.stale && rec.data.h && String((old.h || {}).phone || '') !== String(rec.data.h.phone || '')) await phSync(db, r.id, (old.h || {}).phone); } catch (e) { console.error('phSync save', e && e.message); }
  return r;
}
const toConsult = async (db, rec) => { const ex = rec && rec.id ? await getRow(db, String(rec.id)) : null; if (ex && ['surgery', 'surgdone', 'surgpart'].includes(ex.queue || '')) return { ok: false, error: 'این بیمار در مرحله‌ی جراحی است؛ ارسال دوباره به مشاور ممکن نیست. برای درمان تازه، طرح جدید بسازید.' }; return toConsult0(db, rec); };
const toConsult0 = (db, rec) => save(db, rec, (o, now) => { o.queue = 'consult'; o.consultAt = now; if (!o.queuedAt) o.queuedAt = now; });
/* confirm — one definition with the patch layers, in the order they run: fix7e (inventory/079: a patient who is already in the surgery room gets no surgery booking), fix7a A13
   (plans/064: confirming the same plan twice is not an «edit»), fix6b A4 / A2 / A3 (finance/057: the version the form was opened with, the one-split discount mark, «sgDiff zero»),
   pros2 (the base). The rows are read again by each part, as before. */
/* audit2 G1 review: an open impression task, or one f7cLostSync (prosthesis/066) opens again after this confirm: closed F7C_LOSTN (its own انصراف), or
   closed «انصراف؛ نوبت نگرفت» since fix7a's pause of the case (pause note F7C_A7N) */
async function a2PoTask(db, o) { const pr = parse(o && o.pros, null), pz = pr && pr.stage === 'pause' && pr.pause && pr.pause.note === F7C_A7N ? String(pr.pause.at || '') : null;
  return !!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='impr' AND (done=0 OR note=?${pz !== null ? " OR (done=1 AND note='انصراف؛ نوبت نگرفت' AND doneAt>=?)" : ''}) LIMIT 1`).bind(o.id, F7C_LOSTN, ...(pz !== null ? [pz] : [])).first()); }
/* audit2 G1 review: an impression appointment of day d0..d1 that fix7c cancelled when the prosthesis-only patient left (pros.f7cCa) and puts back after this confirm */
async function a2PoBack(db, o, d0, d1) { const pr = parse(o && o.pros, null), ca = pr && Array.isArray(pr.f7cCa) ? pr.f7cCa.map(String) : [];
  return !!(ca.length && await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind='impr' AND st='cancel' AND day>=? AND day<=? AND id IN (SELECT value FROM json_each(?))`).bind(o.id, d0, d1, JSON.stringify(ca)).first()); }
/* audit2 #33 (G1 review): plans changed after surgery before the task «reconf» existed (or by any path that made none) get it, once a day from the queue
   tick, so the consultant's «تأیید دوباره‌ی طرح» list has them; idempotent (one open task per plan); a closed file (m54Close) is left alone */
async function a2ReconfFill(db) {
  const td = tehranDay(); if ((await kvGet(db, 'a2reconf')) === td) return;
  const CL = new Set(await m54Closed(db));
  const r = (await db.prepare(`SELECT id, name, data FROM plans p WHERE status='modified' AND json_valid(data) AND json_extract(data,'$.fx4chg') IS NOT NULL
    AND (IFNULL(CAST(surgN AS INTEGER),0)>0 OR queue IN ('surgery','surgpart','surgdone')) AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.plan=p.id AND t.kind='reconf' AND t.done=0) LIMIT 500`).all()).results.filter(x => !CL.has(x.id));
  const ops = r.map(o => taskIns(db, o, 'reconf', td, 'طرح بعد از جراحی تغییر کرد؛ تأیید دوباره')); ops.push(kvSet(db, 'a2reconf', td)); if (r.length) ops.push(bump(db));
  await db.batch(ops);
}
async function confirm(db, req) {
  const rec = req.record;
  /* fix7e: the consultant confirms (again) a plan of a patient who is already in the surgery room — no surgery booking task / «surgery today» appointment */
  { const o = rec && rec.id ? await getRow(db, String(rec.id)) : null;
    if (o && o.queue === 'surgery' && req.next) req = Object.assign({}, req, { next: '' }); }
  /* fix7a A13: the plan as it was before this confirm */
  const o0 = rec && rec.id ? await getRow(db, String(rec.id)) : null;
  const d0 = o0 ? (parse(o0.data, {}) || {}) : null, was0 = fx7aConf(o0);
  /* fix6b A4 */
  const pre = await fx6bPre(db, rec); if (pre.err) return pre.err;
  if (rec && rec.data && typeof rec.data === 'object') rec.data.fx6b = 1; /* A2: confirmed with the one-split discount */
  /* the base */
  if (!rec || !rec.data) return { ok: false, error: 'اطلاعات فرم نرسید.' };
  if (JSON.stringify(rec.data).length > 400000) return { ok: false, error: 'اطلاعات فرم بیش از حد بزرگ است.' };
  const now = nowIso();
  let o = rec.id ? await getRow(db, rec.id) : null;
  if (!o) o = { id: tcut(rec.id, 60) || uuid(), createdAt: now, edits: 0 };
  const was = o.status === 'confirmed' || o.status === 'modified', q0 = o.queue || '';
  o.name = tcut(rec.name, 200); o.nid = tcut(rec.nid, 30); o.total = Number(rec.total) || 0; o.status = 'confirmed';
  if (['waiting', 'reviewing', 'consult', 'consulting', 'undecided', 'lost'].includes(o.queue)) { o.queue = 'done'; o.doneAt = now; o.doneDay = tehranDay(); }
  o.jalali = String(rec.jalali || '');
  o.fileName = String(req.fileName || '').replace(/[\/\\:*?"<>|]+/g, ' ').slice(0, 180);
  o.edits = was ? (Number(o.edits) || 0) + 1 : (Number(o.edits) || 0);
  o.updatedAt = now; o.emailStatus = ''; o.emailError = '';
  rec.data.status = 'confirmed'; rec.data.edits = o.edits;
  { const od = parse(o.data, {}) || {}; if (od.arc && od.h && od.h.arc && !od.fx4c) { rec.data.arc = Object.assign({}, od.arc, rec.data.arc || {}); if (rec.data.arc.vt == null) rec.data.arc.vt = (req._prev && Number(req._prev.total)) || 0; } /* fx4 */
    if (rec.data.arc && typeof rec.data.arc === 'object') m35ShKeep(od.arc, rec.data.arc); /* fa1 E: the page sends the lines of a paper file back without the recorded doctor share (first confirm and every later one) */
    const pt = rec.data.parts; if (pt && typeof pt === 'object') { const S0 = Math.max(0, Number(pt.S) || 0), P0 = Math.max(0, Number(pt.P) || 0), T0 = Number(o.total) || 0; if (S0 + P0 > 0 && T0) { const s2 = Math.round(S0 * T0 / (S0 + P0)); rec.data.parts = { S: s2, P: T0 - s2 }; } else delete rec.data.parts; }
    rec.data.fx4c = 1; delete rec.data.fx4chg; rec.data.ctot = Number(o.total) || 0; rec.data.ctotAt = now; { const q = j1SheetIn(rec.data.q7t, rec.data); if (q) rec.data.q7t = q; else delete rec.data.q7t; } /* fa1 J (plans/100) */ { const od5 = parse(o.data, {}) || {}; if (o.data) { rec.data.h = rec.data.h || {}; if (od5.h && od5.h.file) rec.data.h.file = od5.h.file; else delete rec.data.h.file; } } }
  fxKeep(parse(o.data, {}) || {}, rec.data); /* fx1 */
  o.data = JSON.stringify(rec.data);
  const ops = [putRow(db, o), bump(db), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3', 'reconf'], 'طرح تأیید شد')];
  const nx0 = String(req.next || ''), hh = (rec.data && rec.data.h) || {}, PO = !!hh.pOnly, nx = PO ? '' : nx0;
  if (PO) { { const now4 = nowIso(), t4 = l4PrType(rec.data); ops.push(db.prepare(`UPDATE plans SET pros=? WHERE id=? AND (pros IS NULL OR pros='')`).bind(JSON.stringify({ stage: 'impr', at: now4, type: t4, pOnly: 1, log: [{ k: 'impr', at: now4, by: 'مشاور', note: 'فقط پروتز (ایمپلنت در جای دیگر)؛ طرح تأیید شد' }] }), o.id)); }
    /* audit2 G1 review: a lost prosthesis-only patient confirmed again gets back, from fix7c (prosthesis/066, after confirm), the impression tasks and
       appointments its انصراف closed (a2PoTask / a2PoBack): those count as already there, so nothing is doubled */
    if (nx0 === 'book' && !(await a2PoTask(db, o)) && !(await a2PoBack(db, o, tehranDay(), '9999-12-31'))) ops.push(taskIns(db, o, 'impr', tehranDay(), 'قالب‌گیری (فقط پروتز؛ طرح پذیرفته شد)'));
    if (nx0 === 'today' && !(await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind='impr' AND day=? AND st='set'`).bind(o.id, tehranDay()).first()) && !(await a2PoBack(db, o, tehranDay(), tehranDay()))) ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), o.id, o.name || '', tcut(hh.phone, 30), tehranDay(), '', 30, 'impr', tcut(hh.doc, 80), 'قالب‌گیری امروز (فقط پروتز)', 'set', '', nowIso(), 'مشاور', '')); }
  const hasBook = nx === 'book' && await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first(); const hasToday = nx === 'today' && await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind='surg' AND day=? AND st='set'`).bind(o.id, tehranDay()).first();
  if (nx === 'book' && !hasBook) ops.push(taskIns(db, o, 'book', tehranDay(), 'نوبت جراحی (بیمار طرح را پذیرفت)')); if (nx === 'today' && !hasToday) ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), o.id, o.name || '', tcut(hh.phone, 30), tehranDay(), '', 120, 'surg', tcut(hh.doc, 80), 'جراحی خارج نوبت', 'set', '', nowIso(), 'مشاور', ''));
  /* audit2 #14: a re-confirm without an outcome (the page showed no outcome sheet, or another client) of a patient who came back through a cartable — reception's
     «ارسال به پزشک», «بیمار برگشت», the archive after انصراف — and has no surgery, no open booking and no coming surgery appointment yet: the booking task is made as
     for «نوبت روزهای بعد» (prosthesis only: the impression task while the case has not gone past the impression), so the patient stays in reception's lists */
  if (was && !nx0 && ['waiting', 'reviewing', 'consult', 'consulting', 'undecided', 'lost'].includes(q0)) { const td = tehranDay();
    if (!PO) { const sgs = (parse(o.surg, null) || {}).sessions;
      if (!Number(o.surgN) && !(Array.isArray(sgs) && sgs.length) && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first())
        && !(await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind IN ('surg','tooth','soft') AND st='set' AND day>=?`).bind(o.id, td).first())) ops.push(taskIns(db, o, 'book', td, 'نوبت جراحی (بیمار طرح را پذیرفت)')); }
    else { const pr = parse(o.pros, null);
      if ((!pr || !pr.stage || pr.stage === 'impr') && !(await a2PoTask(db, o))
        && !(await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind='impr' AND st='set' AND day>=?`).bind(o.id, td).first()) && !(await a2PoBack(db, o, td, '9999-12-31'))) ops.push(taskIns(db, o, 'impr', td, 'قالب‌گیری (فقط پروتز؛ طرح پذیرفته شد)')); } }
  const sg = String(req.sign || '');
  if (sg && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(sg) && sg.length < 300000) ops.push(db.prepare('UPDATE plans SET sign=? WHERE id=?').bind(sg, o.id));
  { const fpv = String(req.fprint || ''); if (fpv && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(fpv) && fpv.length < 300000) ops.push(db.prepare('UPDATE plans SET fprint=?, fprintF=? WHERE id=?').bind(fpv, tcut(String(req.fprintF || ''), 30), o.id)); } /* sig1: the patient's fingerprint (optional; none sent = the saved one stays, like sign) */
  await db.batch(ops);
  const r = { ok: true, id: o.id, emailStatus: '', emailError: '' };
  /* audit2 #29: the reception task «gen» (general-dentist visit / referral to another doctor) follows the ticks of the confirmed plan, as after a save (m50a) */
  try { if (rec.data.h) await m50Gen(db, String(o.id), rec.data.h, rec.name); } catch (e) { console.error('m50a confirm', e && e.message); }
  /* audit2 #30: a corrected mobile reaches the open tasks and the coming appointments */
  try { if (String(((d0 && d0.h) || {}).phone || '') !== String(hh.phone || '')) await phSync(db, o.id, ((d0 && d0.h) || {}).phone); } catch (e) { console.error('phSync confirm', e && e.message); }
  if (rec && rec.data) r.ver = String(rec.data.updatedAt || ''); /* fix6b A4 */
  if (pre.sgd === 'zero') await fx6bSgZero(db, r.id, req); /* fix6b A3 */
  /* fix7a A13 */
  if (was0 && rec && rec.data) { try {
      const J = v => JSON.stringify(v === undefined ? null : v), same = ['s', 'sx', 's2', 'brand', 'pay'].every(k => J(d0[k]) === J(rec.data[k])) && (Number(o0.total) || 0) === (Number(rec.total) || 0);
      if (same) await db.prepare(`UPDATE plans SET edits=?, data=json_set(data,'$.edits',?) WHERE id=? AND json_valid(data)`).bind(Number(o0.edits) || 0, Number(o0.edits) || 0, o0.id).run();
    } catch (e) { console.error('fx7a confirm', e && e.message); } }
  return r;
}
async function setFile(db, req) {
  const sets = [], args = [];
  [['fileId', 300], ['emailStatus', 20], ['emailError', 500]].forEach(([k, n]) => { if (req[k] !== undefined) { sets.push(k + '=?'); args.push(tcut(req[k], n)); } });
  if (req.emailStatus === 'sent') { sets.push('emailedAt=?'); args.push(nowIso()); }
  if (!sets.length) return { ok: true };
  await db.prepare(`UPDATE plans SET ${sets.join(', ')} WHERE id=?`).bind(...args, String(req.id || '')).run();
  return { ok: true };
}
/* a retried send (same sendId) returns the first result instead of running again */
async function once(db, sendId, fn, act) {
  sendId = tcut(sendId, 80);
  if (!sendId) return fn();
  const k = 'sid:' + (act ? act + ':' : '') + sendId;
  if (Math.random() < 0.02) await db.prepare(`DELETE FROM kv WHERE k LIKE 'sid:%' AND t < ?`).bind(Date.now() - 30 * 864e5).run();
  const ins = await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind(k, '{"pending":1}', Date.now()).run();
  if (!ins.meta.changes) {
    let row = null;
    for (let i = 0; i < 16; i++) {
      row = await db.prepare('SELECT v,t FROM kv WHERE k=?').bind(k).first();
      if (!row) break;
      const r0 = parse(row.v, {});
      if (!r0.pending) return r0;
      if (Date.now() - row.t > 60000) break;               // abandoned attempt: run again
      await new Promise(z => setTimeout(z, 500));
    }
    if (row && Date.now() - row.t <= 60000) return { ok: false, error: 'هنوز در حال انجام است؛ کمی بعد دوباره تلاش می‌شود.' };
    await kvSet(db, k, '{"pending":1}').run();
  }
  let r;
  try { r = await fn(); } catch (e) { await db.prepare('DELETE FROM kv WHERE k=?').bind(k).run(); throw e; }
  if (r && r.ok) await kvSet(db, k, JSON.stringify(r)).run(); else await db.prepare('DELETE FROM kv WHERE k=?').bind(k).run();
  return r;
}
/* backupAll — pros2 (the base) + the tables of the two retired sections (core/059: oc_plan, lf_case, lf_img; the other oc_ tables are in the list below): their old rows stay in every backup. */
async function backupAll(db) {
  const q = sql => db.prepare(sql).all().then(r => r.results);
  const [plans, kv, items, moves, tasks, pays, labs, appts] = await Promise.all([q('SELECT * FROM plans'), q("SELECT k, v, t FROM kv WHERE k NOT LIKE 'sid:%'"), q('SELECT * FROM inv_items'), q('SELECT * FROM inv_moves'), q('SELECT * FROM tasks'), q('SELECT * FROM pays'), q('SELECT * FROM labs'), q('SELECT * FROM appts')]);
  const [exp, cash, att, rxlog, wb, refunds, users, intake, events] = await Promise.all(['exp', 'cash', 'att', 'rxlog', 'wb', 'refunds', 'users', 'intake', 'events'].map(t => q('SELECT * FROM ' + t))); const FX5F = await fx5Files(db, '', FX5_FILE_BUDGET), files = FX5F.rows; const audit = await q('SELECT * FROM audit').catch(() => []);
  const L2T = {}; for (const t of ['lab_dept', 'lab_proc', 'lab_wt', 'lab_step', 'lab_ret', 'lab_file']) { try { L2T[t] = await q('SELECT * FROM ' + t); } catch (e) { L2T[t] = []; } }
  await finInit(db); const FINT = {}; for (const t of Object.keys(FIN_TB)) FINT[t] = await q('SELECT * FROM ' + t);
  const INV2T = {}; for (const t of ['inv_sup', 'inv_cnt', 'inv_budget', 'inv_po', 'inv_po_line', 'lab_acct', 'lab_plist', 'lab_box', 'lab_inv', 'lab_pay', 'inv_asset', 'inv_asset_log', 'inv_kit', 'inv_kitlog', 'inv_loan', 'inv_cset', 'xl_work', 'fx_note', 'oc_clinic', 'oc_work', 'oc_pay', 'oc_pat', 'oc_ses', 'oc_pros', 'lab_ev']) { try { if (t.startsWith('oc_')) await oc2Init(db); if (t === 'fx_note') await fxInit(db); if (t.startsWith('oc_')) await ocInit(db); if (t === 'lab_ev' || t === 'lab_acct') await l8Init(db); INV2T[t] = await q('SELECT * FROM ' + t); } catch (e) { INV2T[t] = []; } } /* sec8 AR1 */
  let code = null;
  if (typeof CODE !== 'undefined') {
    const f = Object.assign({}, CODE.files), bin = {};
    if (typeof ASSETS !== 'undefined') {
      f['site/index.html'] = ASSETS['/'].d;
      for (const k of Object.keys(ASSETS)) if (ASSETS[k].b) bin['site' + k] = ASSETS[k].d; else if (k !== '/' && k !== '/index.html') f['site' + k + (k.includes('.') ? '' : '.html')] = ASSETS[k].d;
      // a ready-to-paste server file for a new Cloudflare account (site + API; import key empty; no backup key)
      f['worker_core.js'] = '/* implant-plan API + site — Cloudflare Worker (D1 binding: DB) */\n' + (CODE.files['src/hashes.js'] || '') + "const IMPORT_KEY='';\nconst SENDER='sender@example.com';\n" + (CODE.files['src/defaults.js'] || '') + 'const ASSETS=' + JSON.stringify(ASSETS) + ';\n' + (CODE.files['src/main.js'] || '');
    }
    code = { files: f, bin };
  }
  const r = { ok: true, at: nowIso(), app: 'implant-plan', tables: Object.assign({ plans, kv, inv_items: items, inv_moves: moves, tasks, pays, labs, appts, exp, cash, att, rxlog, wb, refunds, users, files, intake, events, audit }, FINT, INV2T, L2T), filesNext: FX5F.next, code };
  try { await oc3Init(db); r.tables.oc_plan = (await db.prepare('SELECT * FROM oc_plan').all()).results; } catch (e) { r.tables.oc_plan = []; } /* oc3 */
  try { await m33Init(db); r.tables.m33_log = (await db.prepare('SELECT * FROM m33_log').all()).results; } catch (e) { r.tables.m33_log = []; } /* fa1 I: the permanent record of full deletes */
  try { await lfInit(db); if (r && r.tables) { r.tables.lf_case = (await db.prepare('SELECT * FROM lf_case').all()).results; r.tables.lf_img = (await db.prepare('SELECT * FROM lf_img').all()).results; } } catch (e) { } /* lf1 */
  /* audit2 #9: every other table of the real schema too (fin_share, lab_fac, surg_snap, ... and any later one), all columns (SELECT *). The big ones share ONE file budget
     with the patient files above: lab file chunks and the 30-day trash (m33_trash, whose snapshots carry images) take only what the files left; the rest is paged
     with part 'fchunk' / 'trash' from fchunkNext / trashNext ('^' = from the start). */
  await bkInit(db); const ALL = await m33Tables(db, true);
  for (const t of Object.keys(ALL)) { if (r.tables[t] || t === 'kv' || t === 'files' || t === 'lab_fchunk' || t === 'm33_trash') continue; try { r.tables[t] = await q('SELECT * FROM ' + t); } catch (e) { console.error('backup ' + t, e && e.message); } }
  let left = FX5_FILE_BUDGET - files.reduce((a, x) => a + String(x.data ?? '').length, 0);
  if (ALL.lab_fchunk) { const C = await bkChunks(db, '', left, true); r.tables.lab_fchunk = C.rows; r.fchunkNext = C.next; left -= C.size; }
  if (ALL.m33_trash) { const C = await bkTrash(db, '', left, true); r.tables.m33_trash = C.rows; r.trashNext = C.next; }
  return r;
}
/* audit2 #9: the schema a restore needs before its rows go in — every table and added column (schema only: no one-time data migration whose kv flag would then skip the restored rows) */
async function bkInit(db) {
  for (const f of [finInit, ocInit, oc2Init, oc3Init, l5Init, l6Init, l8Init, lab4Init, xl3Init, fxInit, m33Init, m42Init, m42dInit, m43Init, lfInit, ap1Init, arc6Init, m1Init /* audit2 M1 review: fin_inv.cov */]) { try { await f(db); } catch (e) { console.error('bkInit', f.name, e && e.message); } }
  for (const [t, c] of [['pays', 'meth'], ['pays', 'acct'], ['pays', 'payee'], ['pays', 'ctype'], ['lab_acct', 'ext']]) { try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN ${c} TEXT`).run(); } catch (e) { } }
}
/* audit2 #9: lab file chunks in (fid, i) order up to a size budget; next = the cursor of the last chunk taken when more are left (backup part 'fchunk' goes on from it).
   strict (the main backup): nothing past the budget, not even a first chunk; when nothing was taken but chunks are left, next = '^' (from the start). */
async function bkChunks(db, after, budget, strict) {
  after = after === '^' ? '' : String(after || ''); const [af, ai] = after.split('|'), fid = af || '', i0 = after ? Number(ai) || 0 : -1;
  const meta = (await db.prepare('SELECT fid, i, LENGTH(d) n FROM lab_fchunk WHERE fid>? OR (fid=? AND i>?) ORDER BY fid, i').bind(fid, fid, i0).all()).results, take = []; let sum = 0, next = '';
  for (const m of meta) { if ((take.length || strict) && sum + (Number(m.n) || 0) > budget) { const l = take[take.length - 1]; next = l ? l.fid + '|' + l.i : (after || '^'); break; } take.push(m); sum += Number(m.n) || 0; }
  const rows = []; for (const m of take) { const x = await db.prepare('SELECT * FROM lab_fchunk WHERE fid=? AND i=?').bind(m.fid, m.i).first(); if (x) rows.push(x); }
  return { rows, next, size: sum };
}
/* audit2 #9: the 30-day trash rows in id order within the same kind of budget (LENGTH(data) is the deleted file's snapshot); part 'trash' pages the rest */
async function bkTrash(db, after, budget, strict) {
  after = after === '^' ? '' : String(after || '');
  const meta = (await db.prepare('SELECT id, LENGTH(data) n FROM m33_trash WHERE id>? ORDER BY id').bind(after).all()).results, take = []; let sum = 0, next = '';
  for (const m of meta) { if ((take.length || strict) && sum + (Number(m.n) || 0) > budget) { next = take.length ? take[take.length - 1] : (after || '^'); break; } take.push(m.id); sum += Number(m.n) || 0; }
  const rows = []; for (let i = 0; i < take.length; i += 50) { const ids = take.slice(i, i + 50); rows.push(...(await db.prepare(`SELECT * FROM m33_trash WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results); }
  return { rows, next, size: sum };
}
/* importAll — one definition with the patch layers, in the order they run: lf1 (the retired lab-feedback tables lf_case / lf_img are stored here and taken out of the request),
   ex1 d2 (surgery/103: oc_plan is stored after the import, or after the count), ex1 d (surgery/103: a «count» request only answers the row counts), pros2 (the base). */
async function importAll(db, req) {
  if (!Array.isArray(req.count)) { /* lf1 */
    const T = req.tables || {}, W = Array.isArray(req.wipe) ? req.wipe : [], C = { lf_case: ['id', 'no', 'st', 'at', 'upd', 'data'], lf_img: ['id', 'cs', 'at', 'd'] };
    const mine = Object.keys(C).filter(t => Array.isArray(T[t]) || W.includes(t));
    if (mine.length) { await lfInit(db); const ops = [];
      for (const t of mine) { if (W.includes(t)) ops.push(db.prepare('DELETE FROM ' + t)); for (const o of (Array.isArray(T[t]) ? T[t] : [])) if (o && o.id) ops.push(db.prepare(`INSERT OR REPLACE INTO ${t} (${C[t].join(',')}) VALUES (${C[t].map(() => '?').join(',')})`).bind(...C[t].map(k => o[k] === undefined ? null : o[k]))); }
      for (let i = 0; i < ops.length; i += 50) await db.batch(ops.slice(i, i + 50)); }
    const rest = Object.assign({}, req, { tables: Object.fromEntries(Object.entries(T).filter(([t]) => !C[t])), wipe: W.filter(t => !C[t]) });
    if (mine.length && !Object.keys(rest.tables).length && !rest.wipe.length && !Array.isArray(req.items) && !req.settings) return { ok: true, n: 0 };
    req = rest; }
  /* ex1 d2: the nightly copy sends oc_plan (other clinics' treatment plans); what the request says about it is read before the import */
  const ocRows = Array.isArray((req.tables || {}).oc_plan) ? (req.tables || {}).oc_plan : null, ocWipe = Array.isArray(req.wipe) && req.wipe.includes('oc_plan');
  const ocStore = async r => {
    if (r && r.ok && (ocRows || ocWipe)) { try { const C = ['id', 'clinic', 'pat', 's', 'note', 'at', 'by', 'upd', 'st']; const ops = []; if (ocWipe) ops.push(db.prepare('DELETE FROM oc_plan'));
      (ocRows || []).filter(x => x && x.id).forEach(x => ops.push(db.prepare(`INSERT OR REPLACE INTO oc_plan (${C.join(',')}) VALUES (${C.map(() => '?').join(',')})`).bind(...C.map(c => x[c] === undefined ? null : x[c]))));
      if (ops.length) await db.batch(ops); } catch (e) { console.error('ex1 oc_plan import', e && e.message); } }
    return r; };
  /* ex1 d: backup copy check — the nightly job asks for the row counts (same import key, nothing imported) */
  if (Array.isArray(req.count)) { const out = {}; for (const t of req.count.slice(0, 120)) { if (!/^[a-z_]{2,40}$/.test(String(t))) continue; try { const r = await db.prepare(`SELECT count(*) AS n FROM ${t}`).first(); out[t] = Number(r && r.n) || 0; } catch (e) { out[t] = null; } } return ocStore({ ok: true, counts: out }); }
  /* the base */
  PW_CACHE.clear(); Q_CACHE.clear(); S_CACHE.r = null;
  await ocInit(db); const WIPE = { oc_pat: 1, oc_ses: 1, oc_pros: 1, lab_ev: 1, oc_clinic: 1, oc_work: 1, oc_pay: 1, audit: 1, plans: 1, tasks: 1, pays: 1, labs: 1, appts: 1, inv_items: 1, inv_moves: 1, inv_sup: 1, inv_cnt: 1, inv_budget: 1, inv_po: 1, inv_po_line: 1, exp: 1, cash: 1, att: 1, rxlog: 1, wb: 1, refunds: 1, users: 1, files: 1, intake: 1, events: 1, lab_dept: 1, lab_proc: 1, lab_wt: 1, lab_step: 1, lab_ret: 1, lab_file: 1, lab_acct: 1, lab_plist: 1, lab_box: 1, lab_inv: 1, lab_pay: 1, inv_asset: 1, inv_asset_log: 1, inv_kit: 1, inv_kitlog: 1, inv_loan: 1, inv_cset: 1, xl_work: 1, fx_note: 1, fin_acc: 1, fin_doc: 1, fin_line: 1, fin_svc: 1, fin_payee: 1, fin_fee: 1, fin_inv: 1, fin_bank: 1, fin_chqo: 1, fin_emp: 1, fin_payroll: 1, fin_budget: 1, fin_cost: 1, fin_share: 1, lab_fac: 1, surg_snap: 1, wk_unit: 1 /* audit2 money W8: the unit ledger (fin_inv's twin) */ }; /* audit2 #9: + the tables backupAll did not carry. lab_fchunk is never wiped (as before): a backup may carry only part of the chunks (fchunkNext), its rows go in with INSERT OR REPLACE */
  await finInit(db); try { await l5Init(db); await l8Init(db); await inv3Init(db); await xl3Init(db); await fxInit(db); } catch (e) { } /* sec8 AR1 + fx1 */ try { await m33Init(db); } catch (e) { } /* fa1 I */
  await bkInit(db);
  /* merge with main: the tables / columns later work creates on first use (who1 wrec/wupd, cl15 cl15_chq, audit2 money wk_unit / wk_rec) exist before the
     import reads the schema, so a backup taken where they exist keeps them (audit2 #9) */
  for (const f of [typeof whoInit === 'function' ? whoInit : null, typeof cl15cInit === 'function' ? cl15cInit : null, typeof wkuInit === 'function' ? wkuInit : null]) if (f) { try { await f(db); } catch (e) { console.error('import init', e && e.message); } }
  const RC = await m33Tables(db, true); /* audit2 #9: every table and column of the current schema exists first; rows go in with the columns the table really has */
  const wipe = (Array.isArray(req.wipe) ? req.wipe : []).filter(t => typeof t === 'string' && Object.prototype.hasOwnProperty.call(WIPE, t));
  if (wipe.length) await db.batch(wipe.map(t => db.prepare(`DELETE FROM ${t}`)));
  const items = Array.isArray(req.items) ? req.items : (Array.isArray((req.tables || {}).plans) ? req.tables.plans : []);
  const ops = items.filter(o => o && o.id).map(o => putRow(db, o));
  if (req.settings) ops.push(kvSet(db, 'settings', JSON.stringify(req.settings)));
  // full restore from a daily backup: kv (settings, extra passwords) and the inventory tables
  const T = req.tables || {};
  (Array.isArray(T.kv) ? T.kv : []).filter(r => r && r.k && !String(r.k).startsWith('sid:')).forEach(r => ops.push(db.prepare('INSERT OR REPLACE INTO kv (k,v,t) VALUES (?,?,?)').bind(String(r.k), String(r.v ?? ''), Number(r.t) || Date.now())));
  const ICOL = ['id', 'k', 'kind', 'b', 'sys', 'd', 'l', 'name', 'unit', 'min', 'qty', 'upd', 'act', 'avg', 'val', 'cq', 'csup'], MCOL = ['id', 'item', 'delta', 'qty', 'type', 'at', 'by', 'note', 'ref', 'refName', 'sup', 'inv', 'price', 'cost', 'val', 'day', 'cid', 'po', 'cu', 'consign', 'who'];
  const ins = (tb, cols0, r) => { const real = RC[tb], cols = real ? [...new Set(cols0.concat(Object.keys(r)))].filter(c => real.includes(c)) : cols0; /* audit2 #9: + the row's other real columns (pays.acct/payee/ctype, users.roles, lab_inv.fac, ...) */
    return db.prepare(`INSERT OR REPLACE INTO ${tb} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map(c => r[c] === undefined ? null : r[c])); };
  (Array.isArray(T.inv_items) ? T.inv_items : []).filter(r => r && r.id).forEach(r => ops.push(ins('inv_items', ICOL, r)));
  (Array.isArray(T.inv_moves) ? T.inv_moves : []).filter(r => r && r.id).forEach(r => ops.push(ins('inv_moves', MCOL, r)));
  (Array.isArray(T.tasks) ? T.tasks : []).filter(r => r && r.id).forEach(r => ops.push(ins('tasks', ['id', 'plan', 'name', 'phone', 'kind', 'due', 'done', 'doneAt', 'note', 'by', 'created', 'info'], r)));
  const PX = [...new Set(['photo', 'pros', 'sign', 'tok', 'snap', 'lost', 'pref', 'fprint', 'fprintF'].concat((RC.plans || []).filter(c => !COLS.includes(c))))].filter(c => !RC.plans || RC.plans.includes(c)); /* audit2 #9: every plans column putRow does not write */
  items.filter(o => o && o.id).forEach(o => { const ex = PX.filter(c => o[c] !== undefined && o[c] !== null && o[c] !== '');
    if (ex.length) ops.push(db.prepare(`UPDATE plans SET ${ex.map(c => c + '=?').join(', ')} WHERE id=?`).bind(...ex.map(c => String(o[c])), o.id)); });
  const TB = { pays: ['id', 'plan', 'name', 'kind', 'part', 'amount', 'due', 'no', 'bank', 'st', 'at', 'by', 'note', 'upd', 'pos', 'meth'], labs: ['id', 'plan', 'name', 'st', 'data', 'due', 'created', 'upd', 'log', 'no'],
    appts: ['id', 'plan', 'name', 'phone', 'day', 'time', 'dur', 'kind', 'doc', 'note', 'st', 'sms', 'created', 'by', 'task', 'onl', 'ref', 'refBy'] };
  Object.assign(TB, { lab_acct: ['id', 'name', 'kind', 'clinic', 'phone', 'code', 'plist', 'note', 'active', 'created', 'parent', 'hid'], lab_plist: ['id', 'name', 'cur', 'items', 'active', 'upd'], lab_inv: ['id', 'no', 'lab', 'acct', 'at', 'day', 'lines', 'sum', 'disc', 'vat', 'total', 'st', 'note', 'by', 'upd'], lab_pay: ['id', 'acct', 'day', 'amount', 'method', 'note', 'by', 'created', 'del'],
    inv_asset: ['id', 'no', 'cls', 'name', 'model', 'serial', 'loc', 'buyDay', 'price', 'sup', 'st', 'note', 'at', 'by', 'upd', 'act'], inv_asset_log: ['id', 'asset', 'kind', 'day', 'note', 'cost', 'who', 'by', 'at'], inv_kit: ['id', 'name', 'parts', 'note', 'act', 'at'], inv_kitlog: ['id', 'kit', 'kind', 'plan', 'pname', 'asst', 'day', 'chk', 'missing', 'note', 'by', 'at', 'ref'],
    inv_loan: ['id', 'item', 'n', 'ret', 'who', 'day', 'note', 'by', 'at', 'st'], inv_cset: ['id', 'item', 'sup', 'n', 'price', 'day', 'note', 'by', 'at'], xl_work: ['id', 'plan', 'day', 'svc', 'qty', 'doc', 'init', 'note', 'by', 'at', 'del'], fx_note: ['id', 'plan', 'at', 'stage', 'role', 'by', 'kind', 'text', 'img', 'upd', 'updBy', 'del', 'author', 'tos'], oc_clinic: ['id', 'name', 'ord', 'active', 'svc', 'ob', 'obDay', 'upd', 'by'], oc_work: ['id', 'clinic', 'day', 'patient', 'items', 'amount', 'note', 'at', 'by', 'upd', 'st', 'src', 'ref'], oc_pay: ['id', 'clinic', 'day', 'kind', 'amount', 'due', 'no', 'bank', 'cst', 'note', 'at', 'by', 'upd', 'st'], oc_pat: ['id', 'clinic', 'name', 'note', 'at', 'by', 'upd', 'st'], oc_ses: ['id', 'clinic', 'pat', 'n', 'day', 'imp', 'items', 'amount', 'last', 'note', 'work', 'at', 'by', 'upd', 'st'], oc_pros: ['id', 'clinic', 'pat', 'stage', 'day', 'amount', 'note', 'work', 'at', 'by', 'st'], lab_ev: ['id', 'at', 'day', 'lab', 'no', 'pname', 'acct', 'acctName', 'doc', 'uid', 'uname', 'role', 'act', 'step', 'dept', 'detail'] }); /* sec8 AR1 + fx1 + oc1 + lab8 */
  (Array.isArray(T.lab_box) ? T.lab_box : []).filter(r => r && r.no != null).forEach(r => ops.push(ins('lab_box', ['no', 'note', 'active', 'sort'], r)));
  Object.assign(TB, { exp: ['id', 'day', 'cat', 'amount', 'pay', 'note', 'by', 'at', 'del'], att: ['id', 'uid', 'name', 'role', 'day', 'inAt', 'outAt', 'inIp', 'outIp'], rxlog: ['id', 'plan', 'at', 'by', 'items'], wb: ['id', 'plan', 'kind', 'until', 'note', 'by', 'at'],
    refunds: ['id', 'plan', 'name', 'amount', 'note', 'st', 'by', 'at', 'paidAt', 'paidBy', 'method', 'upd'], users: ['id', 'name', 'role', 'ph', 'pk', 'active', 'created', 'upd', 'by', 'lab'],
    files: ['id', 'plan', 'kind', 'name', 'mime', 'size', 'thumb', 'data', 'note', 'at', 'by', 'del'], events: ['id', 'plan', 'at', 'user', 'role', 'kind', 'cat', 'title', 'detail', 'undo', 'undone'] });
  Object.assign(TB, { lab_dept: ['id', 'name', 'flags', 'active', 'sort'], lab_proc: ['id', 'name', 'steps', 'active'], lab_wt: ['id', 'name', 'proc', 'active', 'sort'], lab_step: ['id', 'lab', 'idx', 'dept', 'dname', 'grp', 'st', 'asg', 'asg_name', 'acc_by', 'acc_name', 'acc_at', 'done_by', 'done_name', 'done_at', 'note'], lab_ret: ['id', 'lab', 'plan', 'at', 'day', 'kind', 'dept', 'dname', 'suser', 'designer', 'reason', 'by', 'wt', 'no', 'name'], lab_file: ['id', 'lab', 'plan', 'kind', 'name', 'size', 'gz', 'n', 'done', 'by', 'uid', 'role', 'at', 'del'] });
  TB.m33_log = ['id', 'at', 'by', 'user', 'role', 'plan', 'file', 'ini', 'info', 'restAt', 'restBy']; /* fa1 I: never in WIPE — an import only adds or refreshes these rows */
  Object.assign(TB, { inv_sup: ['id', 'name', 'phone', 'note', 'act', 'at'], inv_cnt: ['id', 'at', 'day', 'by', 'note', 'lines'], inv_po: ['id', 'no', 'sup', 'day', 'due', 'st', 'note', 'by', 'at'], inv_po_line: ['id', 'po', 'item', 'qty', 'price'] });
  (Array.isArray(T.inv_budget) ? T.inv_budget : []).filter(r => r && r.month && r.grp).forEach(r => ops.push(ins('inv_budget', ['month', 'grp', 'amount'], r)));
  (Array.isArray(T.intake) ? T.intake : []).filter(r => r && r.tok).forEach(r => ops.push(ins('intake', ['tok', 'created', 'exp', 'st', 'name', 'phone', 'data', 'sign', 'plan', 'by', 'filledAt'], r)));
  Object.keys(TB).forEach(tb => (Array.isArray(T[tb]) ? T[tb] : []).filter(r => r && r.id).forEach(r => ops.push(ins(tb, TB[tb], r))));
  Object.keys(FIN_TB).forEach(tb => (Array.isArray(T[tb]) ? T[tb] : []).filter(r => r && r[FIN_TB[tb][0]] != null).forEach(r => ops.push(ins(tb, FIN_TB[tb], r))));
  (Array.isArray(T.audit) ? T.audit : []).filter(r => r && r.n != null).forEach(r => ops.push(ins('audit', ['n', 'at', 'user', 'role', 'action', 'target', 'info', 'ip'], r)));
  (Array.isArray(T.cash) ? T.cash : []).filter(r => r && r.day).forEach(r => ops.push(ins('cash', ['day', 'cashIn', 'cardIn', 'chqN', 'chqSum', 'cashOut', 'counted', 'diff', 'note', 'by', 'at', 'opening', 'xOut', 'xIn', 'accIn', 'accOut', 'expected', 'openIn'] /* fa1 K */, r)));
  { /* audit2 #9: every other table of the current schema (fin_share, lab_fac, lab_fchunk, surg_snap, m33_trash, ...): the row's keys that are real columns */
    const H = new Set(['plans', 'kv', 'inv_items', 'inv_moves', 'tasks', 'lab_box', 'inv_budget', 'intake', 'audit', 'cash', 'oc_plan'].concat(Object.keys(TB), Object.keys(FIN_TB)));
    Object.keys(T).filter(tb => !H.has(tb) && RC[tb] && Array.isArray(T[tb])).forEach(tb => T[tb].filter(r => r && typeof r === 'object' && Object.keys(r).some(c => RC[tb].includes(c))).forEach(r => ops.push(ins(tb, [], r)))); }
  ops.push(bump(db));
  for (let i = 0; i < ops.length; i += 50) await db.batch(ops.slice(i, i + 50));
  await inv2Fill(db);
  const c = await db.prepare('SELECT COUNT(*) AS n FROM plans').first();
  return ocStore({ ok: true, count: c.n });
}

/* failed-password lockout: 20 per 15-minute window per IP (IPv6 per /64); atomic counter so parallel requests can't reset it */
const ipKey = ip => { ip = String(ip); const m = ip.match(/(\d+\.\d+\.\d+\.\d+)$/); if (m) return m[1]; if (!ip.includes(':')) return ip; const [a, b = ''] = ip.split('::'); const A = a ? a.split(':') : [], B = b ? b.split(':') : []; return [...A, ...Array(Math.max(0, 8 - A.length - B.length)).fill('0'), ...B].slice(0, 4).map(x => (parseInt(x, 16) || 0).toString(16)).join(':'); };
const failKey = ip => 'fail:' + ipKey(ip) + ':' + Math.floor(Date.now() / 9e5);
const AUTH_PEND = new Map(), PW_CACHE = new Map();
let PW_GEN = 0; { const c8 = PW_CACHE.clear.bind(PW_CACHE); PW_CACHE.clear = () => { PW_GEN++; c8(); }; } /* sec8 AR3 */
const failKeyAll = () => 'fail:all:' + Math.floor(Date.now() / 9e5);
async function failChk(db, ip) { const n = Number(await kvGet(db, failKey(ip))) || 0; if (n >= 20) { const ips = parse(await kvGet(db, 'attIps'), []) || [], me = ipKey(ip); if (!ips.some(x => x.k === me) || n >= 60) return true; }
  return false; }
async function failAdd(db, ip) { const now = Date.now(); await db.batch([db.prepare(`INSERT INTO kv (k, v, t) VALUES (?, '1', ?) ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1, t = excluded.t`).bind(failKey(ip), now), db.prepare(`INSERT INTO kv (k, v, t) VALUES (?, '1', ?) ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1, t = excluded.t`).bind(failKeyAll(), now), db.prepare(`DELETE FROM kv WHERE k LIKE 'fail:%' AND t < ?`).bind(now - 36e5)]); }
/* ===== p5: online intake, post-op/prescription templates, win-back, attendance, performance, simple accounting ===== */
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const tehStart = day => new Date(day + 'T00:00:00+03:30').toISOString();
/* -- online intake form (public page /f#token) -- */
async function intakeNew(db, req) {
  const tok = hex(18), now = nowIso();
  if (Math.random() < 0.05) await db.prepare(`DELETE FROM intake WHERE created < ?`).bind(new Date(Date.now() - 90 * 864e5).toISOString()).run();
  await db.prepare('INSERT INTO intake (tok,created,exp,st,name,phone,data,sign,plan,by,filledAt) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(tok, now, new Date(Date.now() + 10 * 864e5).toISOString(), 'new', tcut(req.name, 100), tcut(req.phone, 30), '', '', '', tcut(req.by, 60), '').run();
  return { ok: true, tok };
}
async function intakeRow(db, req) {
  const tok = String(req.tok || ''), ip = tcut(req._ip, 60) || 'x';
  if (await ikChk(db, ip)) return { err: 'تلاش زیاد بود؛ کمی بعد دوباره امتحان کنید.' };
  const r = /^[0-9a-f]{36}$/.test(tok) ? await db.prepare('SELECT * FROM intake WHERE tok=?').bind(tok).first() : null;
  if (!r) { await ikAdd(db, ip); await new Promise(x => setTimeout(x, 500)); return { err: 'این لینک معتبر نیست؛ لطفاً با کلینیک تماس بگیرید.' }; }
  if (r.st === 'used' || r.exp < nowIso()) return { err: 'این فرم بسته شده است. اگر لازم است کلینیک لینک تازه می‌فرستد.' };
  return { r };
}
async function intakeGet(db, req) {
  const { r, err } = await intakeRow(db, req); if (err) return { ok: false, error: err };
  const s = await settings(db), d = parse(r.data, {});
  const fl = r.st === 'filled';
  return { ok: true, clinic: s.clinic || '', consent: s.consent || '', name: fl ? '' : (r.name || ''), phone: fl ? '' : (r.phone || ''), filled: fl, p: fl ? null : (d.p || null) };
}
async function intakeSubmit(db, req) {
  const { r, err } = await intakeRow(db, req); if (err) return { ok: false, error: err };
  if (r.st === 'filled') return { ok: false, error: 'این فرم قبلاً فرستاده شده است. اگر چیزی را باید اصلاح کنید، روز مراجعه به پذیرش بگویید.' };
  const p = cleanPatient(req.p); if (!p.name) return { ok: false, error: 'نام و نام خانوادگی را بنویسید.' };
  if (!/^0?9\d{9}$/.test(String(p.phone || '').replace(/[^\d]/g, '').replace(/^98/, '0'))) return { ok: false, error: 'شماره‌ی موبایل را درست بنویسید.' };
  const sign = String(req.sign || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sign) || sign.length > 90000) return { ok: false, error: 'لطفاً رضایت‌نامه را امضا کنید.' };
  const data = { p: { name: p.name, nid: p.nid, phone: p.phone, age: p.age, city: p.city, ref: p.ref, note: p.note, med: p.med }, consent: tcut(req.consent, 6000) };
  await db.batch([db.prepare(`UPDATE intake SET st='filled', name=?, phone=?, data=?, sign=?, filledAt=? WHERE tok=?`).bind(p.name, p.phone, JSON.stringify(data), sign, nowIso(), r.tok), bump(db)]);
  return { ok: true };
}
async function intakeUse(db, tok, plan, by) {
  const r = await db.prepare(`SELECT * FROM intake WHERE tok=? AND st='filled'`).bind(String(tok || '')).first(); if (!r) return;
  const ops = [db.prepare(`UPDATE intake SET st='used', plan=? WHERE tok=?`).bind(plan, r.tok), bump(db)];
  const d = parse(r.data, {});
  if (r.sign) ops.push(db.prepare('INSERT INTO files (id,plan,kind,name,mime,size,thumb,data,note,at,by,del) VALUES (?,?,?,?,?,?,?,?,?,?,?,0)')
    .bind(uuid(), plan, 'doc', 'امضای رضایت‌نامه (فرم آنلاین)', 'image/png', Math.round(r.sign.length * 3 / 4), r.sign.length < 60000 ? r.sign : '', r.sign.split(',')[1], tcut('امضا شده در ' + (r.filledAt || '').slice(0, 16).replace('T', ' ') + ' — ' + (d.consent || ''), 300), nowIso(), tcut(by, 60)));
  await db.batch(ops);
}
async function intakeDel(db, req) { await db.batch([db.prepare(`UPDATE intake SET st='used' WHERE tok=?`).bind(String(req.tok || '')), bump(db)]); return { ok: true }; }
/* -- post-op instructions and prescription templates -- */
const RX_DEFAULT = { approved: false, items: [
  { id: 'post', kind: 'post', title: 'دستورات بعد از جراحی ایمپلنت', text: 'تا یک ساعت گاز استریل را محکم روی محل جراحی گاز بگیرید.\nتا ۲۴ ساعت دهان را نشویید، تف نکنید و با نی چیزی ننوشید.\nدر ۲۴ ساعت اول، روی صورت در ناحیه‌ی جراحی کمپرس سرد (۲۰ دقیقه گذاشتن، ۲۰ دقیقه برداشتن) بگذارید.\nتا ۳ روز غذای نرم و ولرم بخورید و با سمت جراحی‌شده نجوید.\nتا یک هفته سیگار و قلیان نکشید.\nداروها را دقیقاً طبق نسخه مصرف کنید.\nاز روز دوم، بعد از غذا با دهان‌شویه‌ی تجویزشده به‌آرامی شستشو دهید.\nاگر خونریزی شدید، تب یا تورم رو به افزایش بعد از روز سوم داشتید، با کلینیک تماس بگیرید.' },
  { id: 'sinus', kind: 'post', title: 'دستورات تکمیلی بعد از سینوس‌لیفت', text: 'تا دو هفته فین نکنید و با دهان باز عطسه کنید.\nاز پرواز، غواصی و فعالیت سنگین تا دو هفته خودداری کنید.\nاگر از بینی خونریزی یا ترشح زیاد داشتید با کلینیک تماس بگیرید.' },
  { id: 'rx', kind: 'rx', title: 'نسخه‌ی بعد از جراحی (نمونه — پزشک تکمیل کند)', text: 'نام دارو — دوز — دفعات — مدت\n(این متن نمونه است و تا پزشک آن را تکمیل و ذخیره نکند چاپ نمی‌شود.)' }] };
async function rxGet(db) { const t = parse(await kvGet(db, 'rxtpl'), null) || RX_DEFAULT; return { ok: true, tpl: t }; }
async function rxSave(db, req, role) {
  const items = (Array.isArray(req.items) ? req.items : []).slice(0, 30).map((x, i) => ({ id: tcut(x && x.id, 30) || ('t' + i + hex(3)), kind: x && x.kind === 'rx' ? 'rx' : 'post', title: tcut(x && x.title, 120), text: tcut(x && x.text, 4000) })).filter(x => x.title && x.text);
  if (!items.length) return { ok: false, error: 'دست‌کم یک قالب لازم است.' };
  const t = { items, approved: role === 'doctor', by: tcut(req.by, 60), at: nowIso() };
  await kvSet(db, 'rxtpl', JSON.stringify(t)).run(); return { ok: true, tpl: t };
}
async function rxGive(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const t = parse(await kvGet(db, 'rxtpl'), null) || RX_DEFAULT; if (!t.approved) return { ok: false, error: 'پزشک باید یک بار قالب‌های نسخه و دستور را بازبینی و ذخیره کند.' };
  const ids = Array.isArray(req.ids) ? req.ids.map(String) : [], items = t.items.filter(x => ids.includes(x.id));
  if (!items.length) return { ok: false, error: 'دست‌کم یک مورد را انتخاب کنید.' };
  const id = uuid(), now = nowIso();
  await db.batch([db.prepare('INSERT INTO rxlog (id,plan,at,by,items) VALUES (?,?,?,?,?)').bind(id, o.id, now, tcut(req.by, 60), JSON.stringify(items.map(x => ({ title: x.title, kind: x.kind, text: x.text })))), bump(db)]);
  return { ok: true, id, at: now, items };
}
/* -- win-back: patients who drifted away -- */
/* winback — one definition with the patch layers pros2 (the base list), m18 (3) (appointments/130: patients whose booking task was closed with «بیمار نمی‌آید» and who got no task or
   appointment since) and m54a (surgery/172: healing follow-ups more than 30 days late are added; closed files leave the list), in that order. */
async function winback(db) {
  const td = tehranDay(), now = nowIso(), y1 = new Date(Date.now() - 365 * 864e5).toISOString(), d30 = new Date(Date.now() - 30 * 864e5).toISOString();
  const [pl, rc, sn] = await db.batch([
    db.prepare(`SELECT id, name, status, queue, data, lost, doneAt, updatedAt, surgN, pros FROM plans WHERE ? <> '' AND (queue IN ('undecided','lost') OR (status IN ('confirmed','modified') AND (queue IS NULL OR queue IN ('','done')) AND COALESCE(surgN,0)=0) OR (pros IS NOT NULL AND pros<>''))`).bind(y1),
    db.prepare(`SELECT t.plan, t.name, t.phone, t.due FROM tasks t WHERE t.kind='recall' AND t.done=0 AND t.due < ?`).bind(addDays(-14)),
    db.prepare(`SELECT plan, kind, until FROM wb WHERE until > ?`).bind(now)]);
  const skip = new Set(sn.results.map(x => x.plan + '|' + x.kind)), out = [], BUSY = await pr2Busy(db, td);
  const add = (kind, o, since, info, phone) => { if (!skip.has(o.id + '|' + kind)) out.push({ kind, id: o.id, name: o.name || '', phone: phone || '', since: since || '', info: info || '' }); };
  for (const o of pl.results) {
    const h = (parse(o.data, {}).h) || {};
    if (o.queue === 'undecided' || o.queue === 'lost') { const l = parse(o.lost, {}) || {}; add('lost', o, l.at || o.updatedAt, l.cr || l.r || '', h.phone); continue; }
    const pr = parse(o.pros, null);
    if (pr && pr.stage === 'pause') { if (pr.pause && pr.pause.stop) add('pros', o, pr.pause.stop, 'pause', h.phone); continue; }
    if (pr && pr.stage === 'fail') continue;
    if (pr && pr.stage && pr.stage !== 'done' && BUSY.has(o.id)) continue;
    if (pr && pr.stage && pr.stage !== 'done') { const at = pr.at || '', late = pr.stage === 'heal' ? (pr.ready && pr.ready < addDays(-30)) : (at && at < new Date(Date.now() - 45 * 864e5).toISOString()); if (late) add('pros', o, pr.stage === 'heal' ? pr.ready : at, pr.stage, h.phone); continue; }
    if ((o.status === 'confirmed' || o.status === 'modified') && !Number(o.surgN) && (o.doneAt || o.updatedAt) < d30) add('nosurg', o, o.doneAt || o.updatedAt, '', h.phone);
  }
  for (const t of rc.results) if (!skip.has(t.plan + '|recall')) out.push({ kind: 'recall', id: t.plan, name: t.name || '', phone: t.phone || '', since: t.due, info: '' });
  out.sort((a, b) => String(b.since).localeCompare(String(a.since)));
  const r = { ok: true, items: out.slice(0, 5000), total: out.length, today: td };
  /* m18 (3) */
  try { if (r && r.ok && Array.isArray(r.items)) {
    const rows = (await db.prepare(`SELECT t.plan, t.name, t.phone, t.kind, t.info, t.doneAt, t.note FROM tasks t JOIN plans p ON p.id=t.plan WHERE t.done=1 AND t.note LIKE ? AND COALESCE(p.queue,'')<>'lost' AND NOT EXISTS (SELECT 1 FROM tasks x WHERE x.plan=t.plan AND x.created>t.doneAt) AND NOT EXISTS (SELECT 1 FROM appts a WHERE a.plan=t.plan AND a.created>t.doneAt) ORDER BY t.doneAt DESC`).bind(M18_NO + '%').all()).results;
    const sn = (await db.prepare('SELECT plan, kind FROM wb WHERE until > ?').bind(nowIso()).all()).results, skip = new Set(sn.map(x => x.plan + '|' + x.kind)), have = new Set(r.items.map(x => x.id));
    for (const t of rows) { const kind = (t.kind === 'book' || t.kind === 'reno') && t.info !== 'reimp' && t.info !== 'cont' ? 'nosurg' : 'pros'; /* re-implant / unfinished surgery: the patient was operated, not «جراحی نکرده» */ if (have.has(t.plan) || skip.has(t.plan + '|' + kind)) continue; have.add(t.plan);
      r.items.push({ kind, id: t.plan, name: t.name || '', phone: t.phone || '', since: t.doneAt || '', info: String(t.note || '').slice(M18_NO.length) }); }
    r.items.sort((a, b) => String(b.since).localeCompare(String(a.since))); r.total = Math.max(Number(r.total) || 0, r.items.length); } } catch (e) { }
  /* m54a */
  try { if (r && r.ok && Array.isArray(r.items)) { const S = new Set(await m54Closed(db)), have = new Set(r.items.map(x => x.id));
    const sn = new Set((await db.prepare('SELECT plan, kind FROM wb WHERE until > ?').bind(nowIso()).all()).results.map(x => x.plan + '|' + x.kind));
    const late = (await db.prepare(`SELECT t.plan, t.name, t.phone, MIN(t.due) due, t.kind FROM tasks t JOIN plans p ON p.id=t.plan WHERE t.done=0 AND t.kind IN ('impr','uncover') AND t.due<? AND COALESCE(p.queue,'') NOT IN ('lost','surgery','surgpart') GROUP BY t.plan`).bind(addDays(-30)).all()).results;
    for (const t of late) { if (have.has(t.plan) || sn.has(t.plan + '|pros')) continue; r.items.push({ kind: 'pros', id: t.plan, name: t.name || '', phone: t.phone || '', since: t.due, info: 'heal' }); }
    r.items = r.items.filter(x => !S.has(x.id)); r.items.sort((a, b) => String(b.since).localeCompare(String(a.since))); r.total = r.items.length; } } catch (e) { console.error('m54a winback', e && e.message); }
  return r;
}
async function wbSnooze(db, req) {
  const kind = ['lost', 'nosurg', 'recall', 'pros'].includes(req.kind) ? req.kind : ''; if (!kind) return { ok: false, error: 'نوع نامعتبر' };
  const days = Math.max(1, Math.min(3650, Number(req.days) || 30)), until = new Date(Date.now() + days * 864e5).toISOString();
  await db.prepare('INSERT OR REPLACE INTO wb (id,plan,kind,until,note,by,at) VALUES (?,?,?,?,?,?,?)').bind(tcut(req.id, 60) + '|' + kind, tcut(req.id, 60), kind, until, tcut(req.note, 300), tcut(req.by, 60), nowIso()).run();
  return { ok: true };
}
/* -- attendance (personal accounts only, from the clinic internet) -- */
async function attIpsGet(db) { return parse(await kvGet(db, 'attIps'), []) || []; }
async function attMe(db, req) {
  const ips = await attIpsGet(db), mine = ipKey(req._ip || ''), inside = !ips.length ? false : ips.some(x => x.k === mine);
  if (!req._user) return { ok: true, personal: false, inside, set: ips.length > 0 };
  const { results } = await db.prepare('SELECT * FROM att WHERE uid=? AND day=? ORDER BY inAt').bind(req._user.id, tehranDay()).all();
  return { ok: true, personal: true, inside, set: ips.length > 0, rows: results };
}
async function attMark(db, req) {
  if (!req._user) return { ok: false, error: 'برای ثبت ورود و خروج باید با حساب شخصی وارد شوید.' };
  const ips = await attIpsGet(db); if (!ips.some(x => x.k === ipKey(req._ip || ''))) return { ok: false, error: 'ثبت ورود و خروج فقط با اینترنت (وای‌فای) خود کلینیک ممکن است.' };
  const day = tehranDay(), now = nowIso(), open = await db.prepare(`SELECT * FROM att WHERE uid=? AND day=? AND (outAt IS NULL OR outAt='') ORDER BY inAt DESC`).bind(req._user.id, day).first();
  if (req.type === 'in') { if (open) return { ok: false, error: 'ورود امروز شما قبلاً ثبت شده است.' }; await db.prepare('INSERT INTO att (id,uid,name,role,day,inAt,outAt,inIp,outIp) VALUES (?,?,?,?,?,?,?,?,?)').bind(uuid(), req._user.id, req._user.name, req._role, day, now, '', tcut(req._ip, 60), '').run(); }
  else { if (!open) return { ok: false, error: 'ورودی باز برای امروز ثبت نشده است.' }; await db.prepare('UPDATE att SET outAt=?, outIp=? WHERE id=?').bind(now, tcut(req._ip, 60), open.id).run(); }
  return { ok: true };
}
async function attIps(db, req) {
  let ips = await attIpsGet(db);
  if (req.op === 'add') { const k = ipKey(req._ip || ''); if (!k || k === 'x') return { ok: false, error: 'آدرس اینترنت این دستگاه پیدا نشد.' }; if (!ips.some(x => x.k === k)) ips.push({ k, label: tcut(req.label, 60) || 'اینترنت کلینیک', at: nowIso() }); }
  if (req.op === 'del') ips = ips.filter(x => x.k !== String(req.k || ''));
  if (req.op) await kvSet(db, 'attIps', JSON.stringify(ips.slice(0, 20))).run();
  return { ok: true, ips, mine: ipKey(req._ip || '') };
}
async function attReport(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay();
  const { results } = await db.prepare('SELECT uid, name, role, day, inAt, outAt FROM att WHERE day>=? AND day<=? ORDER BY day, inAt').bind(from, to).all();
  return { ok: true, rows: results, from, to };
}
const ROLE_FA = { doctor: 'پزشک', consultant: 'مشاور', staff: 'پذیرش', surgery: 'دستیار جراحی', lab: 'لابراتوار', inventory: 'انبار', manager: 'مدیر' };
/* -- performance per person (from the change log) and per doctor (from plans) -- */
async function perf(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), a = tehStart(from), b = tehStart(addDays(1, to));
  const [au, pl, ap] = await db.batch([
    db.prepare(`SELECT user, role, action, info FROM audit WHERE at>=? AND at<?`).bind(a, b),
    db.prepare(`SELECT status, total, data, createdAt FROM plans WHERE createdAt>=? AND createdAt<?`).bind(a, b),
    db.prepare(`SELECT by, st FROM appts WHERE day>=? AND day<=? AND st IN ('done','noshow','set')`).bind(from, to)]);
  const P = {};
  for (const r of au.results) { const k = r.user || ('رمز مشترک ' + (ROLE_FA[r.role] || r.role)), x = P[k] = P[k] || { name: k, role: r.role, n: 0, acts: {}, pay: 0 }; x.n++; x.acts[r.action] = (x.acts[r.action] || 0) + 1; if (r.action === 'payAdd') { const s = parse(r.info, {}); x.pay += Number(s.pay && s.pay.amount) || 0; } }
  for (const r of ap.results) { const k = r.by || ''; if (!k || !P[k]) continue; const x = P[k]; x.ap = x.ap || { done: 0, noshow: 0 }; if (r.st === 'done') x.ap.done++; if (r.st === 'noshow') x.ap.noshow++; }
  const D = {};
  for (const o of pl.results) { const doc = ((parse(o.data, {}).h) || {}).doc || 'نامشخص', x = D[doc] = D[doc] || { doc, plans: 0, conf: 0, value: 0 }; x.plans++; if (o.status === 'confirmed' || o.status === 'modified') { x.conf++; x.value += Number(o.total) || 0; } }
  return { ok: true, from, to, people: Object.values(P).sort((x, y) => y.n - x.n), docs: Object.values(D).sort((x, y) => y.plans - x.plans) };
}
/* -- simple accounting -- */
const EXP_CAT = ['salary', 'rent', 'supply', 'lab', 'implant', 'ads', 'bills', 'equip', 'other'];
/* expAdd — one definition with the patch layers pros2 (the base) and M7 (finance/078: the amount is checked first) */
async function expAdd(db, req, role) {
  { const e = fx7AmtErr(req.e && req.e.amount, 'هزینه'); if (e) return { ok: false, error: e }; } /* M7 */
  const e = req.e || {}, amount = Math.max(0, Math.min(1e13, parseInt(toEnD(e.amount).replace(/[^\d]/g, ''), 10) || 0));
  if (!isDay(e.day)) return { ok: false, error: 'تاریخ را درست وارد کنید.' }; if (!amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
  { const set = await finSet(db); if (set.lockDay && e.day <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' }; }
  const pay = ['cash', 'card', 'bank'].includes(e.pay) ? e.pay : 'cash';
  if (role !== 'accountant') { const hd = await cashHold(db, e.day, pay === 'cash'); if (hd) return { ok: false, error: hd === e.day ? 'صندوق آن روز بسته شده است؛ ثبت یا حذف هزینه‌ی آن روز فقط با حسابدار ممکن است.' : cashHeldMsg(e.day, hd, 'ثبت یا حذف هزینه‌ی') }; }
  await db.prepare('INSERT INTO exp (id,day,cat,amount,pay,note,by,at,del) VALUES (?,?,?,?,?,?,?,?,0)').bind(uuid(), e.day, EXP_CAT.includes(e.cat) ? e.cat : 'other', amount, pay, tcut(e.note, 300), tcut(req.by, 60), nowIso()).run();
  /* fa1 K: a cash expense on a day that was not closed moves the opening of the next closed day (the accountant only: others are refused above) */
  return { ok: true, carry: pay === 'cash' ? await cashCarry(db, e.day) : null };
}
async function expDel(db, req, role) { const row = await db.prepare('SELECT day, pay FROM exp WHERE id=?').bind(String(req.eid || '')).first();
  { const set = await finSet(db); if (row && set.lockDay && row.day <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
    if (row && role !== 'accountant') { const hd = await cashHold(db, row.day, row.pay === 'cash'); if (hd) return { ok: false, error: hd === row.day ? 'صندوق آن روز بسته شده است؛ ثبت یا حذف هزینه‌ی آن روز فقط با حسابدار ممکن است.' : cashHeldMsg(row.day, hd, 'ثبت یا حذف هزینه‌ی') }; } }
  const r = await db.prepare('UPDATE exp SET del=1 WHERE id=? AND del=0').bind(String(req.eid || '')).run(); if (!r.meta.changes) return { ok: false, error: 'پیدا نشد.' };
  return { ok: true, carry: row.pay === 'cash' ? await cashCarry(db, row.day) : null }; /* fa1 K */ }
/* fa1 C: accountant vouchers on the cash account are cash of the box too (not the vouchers finSync writes from the pays / exp / refunds rows or from the close itself, not the opening balance).
   fa1 K: x = 1 a transfer out of the box (to the bank…), x = 2 a transfer into the box, 0 any other voucher; days from..to (both included) */
async function cashAccs(db, cashA, from, to) {
  return (await db.prepare(`SELECT d.no, d.desc, SUM(l.dr) dr, SUM(l.cr) cr, CASE WHEN d.src='xfer' AND SUM(l.cr)>SUM(l.dr) THEN 1 WHEN d.src='xfer' AND SUM(l.dr)>SUM(l.cr) THEN 2 ELSE 0 END x FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc=? AND l.day>=? AND l.day<=? AND COALESCE(d.src,'')<>'open' AND NOT (COALESCE(d.by,'')='خودکار' AND COALESCE(d.src,'') IN ('pay','exp','rfd','cash')) GROUP BY d.id ORDER BY d.no`).bind(cashA, from, to).all()).results;
}
function cashAccSum(accs) { const n = v => Number(v) || 0, t = { xOut: 0, xIn: 0, accIn: 0, accOut: 0 };
  for (const m of accs) { if (m.x === 1) t.xOut += n(m.cr) - n(m.dr); else if (m.x === 2) t.xIn += n(m.dr) - n(m.cr); else { t.accIn += n(m.dr); t.accOut += n(m.cr); } } return t; }
/* fa1 K: the net cash of the box over days that were not closed (from..to): cash receipts − cash expenses − cash refunds − transfers out + transfers in ± other vouchers */
async function cashNet(db, cashA, from, to) {
  const a = tehStart(from), b = tehStart(addDays(1, to));
  const [pi, eo, ro] = await db.batch([db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE kind='cash' AND COALESCE(st,'')<>'del' AND at>=? AND at<?`).bind(a, b),
    db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM exp WHERE del=0 AND pay='cash' AND day>=? AND day<=?`).bind(from, to),
    db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE st='paid' AND method='cash' AND paidAt>=? AND paidAt<?`).bind(a, b)]);
  const t = cashAccSum(await cashAccs(db, cashA, from, to)), s = r => Number((r.results[0] || {}).s) || 0;
  return s(pi) - s(eo) - s(ro) - t.xOut + t.xIn + t.accIn - t.accOut;
}
/* fa1 K (owner 2026-12-01: taking the cash to the bank must not show a shortage): the box carries over. Opening of day D = the COUNTED cash of the last closed day
   before D + the net cash of the days between that close and D that were not closed; with no earlier close the opening is 0 (no sum of the whole history), or the
   opening the clerk counted and entered for that first close (req.opening; a first close stored with it keeps it on a re-close without one): first = true. */
async function cashOpen(db, cashA, day, req, row) {
  const prev = await db.prepare(`SELECT day, counted FROM cash WHERE day<? ORDER BY day DESC LIMIT 1`).bind(day).first();
  if (!prev) { const t = req && req.opening != null && String(req.opening).trim() !== '' && !fx7AmtErr(req.opening, '') ? Math.max(0, Math.min(1e13, parseInt(toEnD(req.opening).replace(/[^\d]/g, ''), 10) || 0)) : null;
    /* rev4: a stored opening counts as entered only when the clerk entered it (openIn = 1); a first close without one stored 0 that nobody counted */
    const v = t != null ? t : row && row.opening != null && Number(row.openIn) === 1 ? Number(row.opening) || 0 : null;
    return { opening: v || 0, openSet: v != null, first: true, openDay: '', openCounted: 0, gap: null }; }
  const g0 = addDays(1, prev.day), g1 = addDays(-1, day), net = g0 <= g1 ? await cashNet(db, cashA, g0, g1) : 0;
  return { opening: (Number(prev.counted) || 0) + net, openDay: prev.day, openCounted: Number(prev.counted) || 0, gap: g0 <= g1 ? { from: g0, to: g1, net } : null };
}
async function cashDay__0(db, req) {
  const day = isDay(req.day) ? req.day : tehranDay(), a = tehStart(day), b = tehStart(addDays(1, day));
  const [py, ex, cl] = await db.batch([db.prepare(`SELECT kind, amount, st, name, at, by, pos FROM pays WHERE at>=? AND at<? ORDER BY at`).bind(a, b),
    db.prepare(`SELECT * FROM exp WHERE day=? AND del=0 ORDER BY at`).bind(day), db.prepare(`SELECT * FROM cash WHERE day=?`).bind(day)]);
  const rfc = (await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE st='paid' AND method='cash' AND paidAt>=? AND paidAt<?`).bind(a, b).first() || {}).s || 0;
  await finInit(db); const cashA = (await finSet(db)).cashAcc || '1101';
  const accs = await cashAccs(db, cashA, day, day), { xOut, xIn, accIn, accOut } = cashAccSum(accs);
  const sum = f => py.results.filter(p => p.st !== 'del').filter(f).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const cashIn = sum(p => p.kind === 'cash'), cardIn = sum(p => p.kind === 'card'), chq = py.results.filter(p => p.kind === 'chq' && p.st !== 'del'), cashOut = ex.results.filter(e => e.pay === 'cash').reduce((s, e) => s + e.amount, 0) + Number(rfc);
  const o = await cashOpen(db, cashA, day, req, cl.results[0]);
  /* expected = opening + cash in − cash out − transfers out of the box + transfers into the box ± other vouchers (a deposit on the same day or the next day is both right) */
  return { ok: true, day, opening: o.opening, first: !!o.first, openSet: !!o.openSet, openDay: o.openDay, openCounted: o.openCounted, gap: o.gap, cashIn, cardIn, chqN: chq.length, chqSum: chq.reduce((s, p) => s + (Number(p.amount) || 0), 0), cashOut, xOut, xIn, accIn, accOut, accX: xOut, accs,
    expected: o.opening + cashIn - cashOut - xOut + xIn + accIn - accOut, pays: py.results, exps: ex.results, closed: cl.results[0] || null };
}
/* cashDay layer 1 (was finance/186-rcm1-reception-money.js) */
async function cashDay(db, req) {
  const r = await cashDay__0.apply(this, arguments);
  try { if (r && r.ok && r.chqN > 1) { await rcmInit(db); const day = isDay(req && req.day) ? req.day : tehranDay();
    const x = await db.prepare(`SELECT COUNT(*) n, COUNT(DISTINCT grp) g FROM pays WHERE kind='chq' AND st<>'del' AND grp<>'' AND at>=? AND at<?`).bind(tehStart(day), tehStart(addDays(1, day))).first();
    if (x && x.n > x.g) r.chqN -= (x.n - x.g); } } catch (e) { console.error('rcm1 cashDay', e && e.message); }
  return r; }
/* cashClose — one definition with the patch layers pros2 (the base) and M7 (finance/078: the counted amount is checked first) */
async function cashClose(db, req, role) {
  { const e = fx7AmtErr(req.counted, 'شمارش صندوق'); if (e) return { ok: false, error: e }; } /* M7 */
  /* rev4: the entered opening is digits only (no "-500000" read as 500000, no "1e6" read as 16) and at most 1e13 */
  if (req.opening != null && String(req.opening).trim() !== '') { const e = fx7AmtErr(req.opening, 'موجودی اول روز');
    if (e || parseInt(toEnD(req.opening).replace(/[^\d]/g, ''), 10) > 1e13) return { ok: false, badOpening: true, error: e || 'مبلغ «موجودی اول روز» درست نیست؛ ' + FX7_AMT_MSG }; }
  { const day0 = isDay(req.day) ? req.day : tehranDay(), set = await finSet(db); if (set.lockDay && day0 <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
    if (role !== 'accountant' && await db.prepare('SELECT day FROM cash WHERE day=?').bind(day0).first()) return { ok: false, error: 'صندوق این روز قبلاً بسته شده است؛ بستن دوباره فقط با حسابدار ممکن است.' }; }
  const c = await cashDay(db, req), counted = Math.max(0, parseInt(toEnD(req.counted).replace(/[^\d]/g, ''), 10) || 0);
  /* fa1 K: with the carry-over a transfer to the bank no longer pushes the expected cash below zero. Below zero is an impossible box (a count cannot be negative, so
     the close would post a surplus that does not exist): with an earlier close the records take out more than the box held; with no earlier close (opening taken as 0)
     the box held older cash (e.g. an earlier day's cash taken to the bank today) — that earlier day is closed first with its own count, then this one. */
  /* the first close ever (no earlier close): the opening is not known from the records. Without an entered opening it is 0, which is right only for a box that held no
     older cash; a transfer out of the box (e.g. yesterday's cash taken to the bank today) shows older cash was there, and opening 0 would turn it into a fake surplus
     (income twice, ledger 1101 above the box): refused until the clerk enters the counted opening (0 if the box was empty) or closes the earlier day first. */
  /* also a count above the expected cash when cash was recorded before this day (that older cash in the count would be a fake surplus too); a box with no older
     cash record closes with opening 0 as before (a count below the expected cash is a real shortage whatever the opening: the opening is never below 0) */
  if (c.first && !c.openSet && (c.xOut > 0 || c.expected < 0 || counted > c.expected) && await cashOlder(db, (await finSet(db)).cashAcc || '1101', c.day))
    return { ok: false, needOpening: true, error: 'این اولین بستن صندوق است و ' + (c.xOut > 0 ? 'از صندوق به بانک یا حساب دیگر منتقل شده است' : c.expected < 0 ? 'از صندوق بیشتر از نقد همین روز برداشته شده است' : 'نقد شمرده‌شده بیشتر از نقد همین روز است') + '، پس پول روزهای قبل هم در صندوق بوده است. «موجودی اول روز» (نقد داخل صندوق در شروع این روز؛ اگر خالی بود ۰) را بنویسید، یا اول روزی را که آن پول در صندوق بود با شمارش همان روز ببندید.' };
  if (c.expected < 0) return { ok: false, error: c.first ? 'با این موجودی اول روز، طبق ثبت‌ها از صندوق بیشتر از موجودی آن برداشته شده است (نقد مورد انتظار کمتر از صفر است)؛ صندوق بسته نمی‌شود. موجودی اول روز و ثبت‌های این روز را بررسی کنید.'
    : 'طبق ثبت‌ها از صندوق بیشتر از موجودی آن برداشته شده است (نقد مورد انتظار کمتر از صفر است)؛ صندوق بسته نمی‌شود. دریافت‌ها، هزینه‌ها، انتقال‌ها و سندهای صندوق را با حسابدار بررسی کنید.' };
  /* closing a day changes the opening of the next closed day after it (its counted cash stays: it was counted); only that day, since every later day starts from its own
     close. Rows closed before fa1 K (no stored expected) are not rewritten (cashClose is the accountant's action only: ONLY in finance/049). */
  const cashA = (await finSet(db)).cashAcc || '1101';
  const nx = await db.prepare(`SELECT * FROM cash WHERE day>? ORDER BY day LIMIT 1`).bind(c.day).first();
  let nxt = null;
  if (nx) {
    /* the next day's opening once this close is stored: this day's count + the days between that were not closed */
    const k = await cashCarryCalc(db, cashA, nx, c.day, counted);
    if (k && k.expected < 0) return { ok: false, error: 'با این شمارش، نقد مورد انتظار روز بسته‌شده‌ی بعدی کمتر از صفر می‌شود؛ صندوق بسته نمی‌شود. شمارش این روز و ثبت‌های روزهای بعد را بررسی کنید.' };
    if (k && (k.expected !== Number(nx.expected) || k.diff !== Number(nx.diff))) nxt = k;
  }
  const ops = [db.prepare('INSERT INTO cash (day,cashIn,cardIn,chqN,chqSum,cashOut,counted,diff,note,by,at,opening,xOut,xIn,accIn,accOut,expected,openIn) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET cashIn=excluded.cashIn, cardIn=excluded.cardIn, chqN=excluded.chqN, chqSum=excluded.chqSum, cashOut=excluded.cashOut, counted=excluded.counted, diff=excluded.diff, note=excluded.note, by=excluded.by, at=excluded.at, opening=excluded.opening, xOut=excluded.xOut, xIn=excluded.xIn, accIn=excluded.accIn, accOut=excluded.accOut, expected=excluded.expected, openIn=excluded.openIn')
    .bind(c.day, c.cashIn, c.cardIn, c.chqN, c.chqSum, c.cashOut, counted, counted - c.expected, tcut(req.note, 300), tcut(req.by, 60), nowIso(), c.opening, c.xOut, c.xIn, c.accIn, c.accOut, c.expected, c.first ? (c.openSet ? 1 : 0) : null)];
  if (nxt) ops.push(db.prepare('UPDATE cash SET opening=?, expected=?, diff=? WHERE day=?').bind(nxt.opening, nxt.expected, nxt.diff, nxt.day));
  await db.batch(ops);
  return { ok: true, diff: counted - c.expected, expected: c.expected, opening: c.opening, next: nxt };
}
/* fa1 K: a closed day's opening counts the days before it that were not closed (back to the close before them). So a record on such a gap day changes a close that is
   already stored: only the accountant may add / change / delete it (like a record on a closed day), and the next closed day's opening / expected / diff then follow
   (its count stays: it was counted), so ledger 1101 keeps = counted cash and the same money is never both a «کسری» and an expense.
   cashHold: '' or the closed day that holds day d: the day itself when it is closed, or the next closed day after it when that close carries over from a close
   before d (rows closed before fa1 K have no stored opening and never depended on other days; days before the first close are not carried). */
async function cashHold(db, day, cash = true) {
  if (!isDay(day)) return '';
  const r = await db.prepare(`SELECT day, opening, expected FROM cash WHERE day>=? ORDER BY day LIMIT 1`).bind(day).first();
  if (!r) return ''; if (r.day === day) return day;
  if (!cash) return ''; /* rev4: a card / cheque / bank record never touches the box, so only a cash record of a gap day is held (a closed day itself holds every record, as before) */
  if (r.opening == null || r.expected == null) return '';
  return (await db.prepare(`SELECT day FROM cash WHERE day<? LIMIT 1`).bind(day).first()) ? r.day : '';
}
const cashHeldMsg = (day, hd, what) => 'صندوق روز ' + ux2J(hd) + ' بسته شده و موجودی اول آن روز، نقد روز ' + ux2J(day) + ' (که بسته نشده) را هم حساب کرده است؛ ' + what + ' این روز فقط با حسابدار ممکن است.';
/* any cash record (cash receipt, cash expense, cash refund, accountant voucher on the cash account) on a day before `day` */
async function cashOlder(db, cashA, day) {
  const a = tehStart(day), [p, e, r] = await db.batch([db.prepare(`SELECT 1 x FROM pays WHERE kind='cash' AND COALESCE(st,'')<>'del' AND at<? LIMIT 1`).bind(a),
    db.prepare(`SELECT 1 x FROM exp WHERE del=0 AND pay='cash' AND day<? LIMIT 1`).bind(day), db.prepare(`SELECT 1 x FROM refunds WHERE st='paid' AND method='cash' AND paidAt<? LIMIT 1`).bind(a)]);
  return !!(p.results.length || e.results.length || r.results.length || (await cashAccs(db, cashA, '1900-01-01', addDays(-1, day))).length);
}
/* the carry-over of closed row nx when the close before it is (prevDay, prevCounted): null for a row closed before fa1 K */
async function cashCarryCalc(db, cashA, nx, prevDay, prevCounted) {
  if (!nx || nx.expected == null || nx.opening == null) return null;
  const g0 = addDays(1, prevDay), g1 = addDays(-1, nx.day), open = (Number(prevCounted) || 0) + (g0 <= g1 ? await cashNet(db, cashA, g0, g1) : 0), exp2 = Number(nx.expected) - Number(nx.opening) + open;
  return { day: nx.day, opening: open, expected: exp2, diff: (Number(nx.counted) || 0) - exp2, was: Number(nx.diff) || 0 };
}
/* after a cash record on day d (not closed) changed: the next closed day follows; returns what moved or null */
async function cashCarry(db, day) {
  try {
    if (!isDay(day) || await db.prepare(`SELECT day FROM cash WHERE day=?`).bind(day).first()) return null;
    const nx = await db.prepare(`SELECT * FROM cash WHERE day>? ORDER BY day LIMIT 1`).bind(day).first(); if (!nx) return null;
    const prev = await db.prepare(`SELECT day, counted FROM cash WHERE day<? ORDER BY day DESC LIMIT 1`).bind(nx.day).first(); if (!prev) return null;
    const set = await finSet(db); if (set.lockDay && nx.day <= set.lockDay) return null;
    const k = await cashCarryCalc(db, set.cashAcc || '1101', nx, prev.day, prev.counted);
    if (!k || (k.opening === Number(nx.opening) && k.expected === Number(nx.expected) && k.diff === Number(nx.diff))) return null;
    await db.prepare('UPDATE cash SET opening=?, expected=?, diff=? WHERE day=?').bind(k.opening, k.expected, k.diff, k.day).run(); return k;
  } catch (e) { return null; }
}
/* every closed day after the accounting lock (finSync, when a cash record, a close or a voucher on the cash account changed): catches the records changed by other paths
   (an accountant's voucher or transfer on a gap day, a payment changed on a past day); returns how many rows moved */
async function cashCarryAll(db, cashA) {
  const rows = (await db.prepare(`SELECT day, counted, opening, expected, diff FROM cash ORDER BY day`).all()).results, lock = (await finSet(db)).lockDay || ''; let n = 0;
  for (let i = 1; i < rows.length; i++) { const nx = rows[i]; if (nx.opening == null || nx.expected == null || (lock && nx.day <= lock)) continue;
    const k = await cashCarryCalc(db, cashA, nx, rows[i - 1].day, rows[i - 1].counted);
    if (k && (k.opening !== Number(nx.opening) || k.expected !== Number(nx.expected) || k.diff !== Number(nx.diff))) { await db.prepare('UPDATE cash SET opening=?, expected=?, diff=? WHERE day=?').bind(k.opening, k.expected, k.diff, k.day).run(); n++; } }
  return n;
}
async function accReport(db, req, role) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), a = tehStart(from), b = tehStart(addDays(1, to));
  const [py, ex, pl, pa] = await db.batch([
    db.prepare(`SELECT kind, amount, st, due, at FROM pays WHERE (kind<>'chq' AND at>=? AND at<?) OR (kind='chq' AND due>=? AND due<=?)`).bind(a, b, from, to),
    db.prepare(`SELECT cat, amount FROM exp WHERE del=0 AND day>=? AND day<=?`).bind(from, to),
    db.prepare('SELECT 1 WHERE 0'), db.prepare('SELECT 1 WHERE 0')]); /* perf2: these two results were never used */
  const inc = { cash: 0, card: 0, chq: 0, chqWait: 0, chqBounce: 0 };
  for (const p of py.results) { const v = Number(p.amount) || 0; if (p.st === 'del') continue; if (p.kind === 'arc') { inc.arc = (inc.arc || 0) + (p.st === 'ok' ? v : 0); continue; } /* fix6b A6 */ if (p.kind === 'chq') { if (p.st === 'ok') inc.chq += v; else if (p.st === 'bounce') inc.chqBounce += v; else inc.chqWait += v; } else if (p.st === 'ok') inc[p.kind === 'card' ? 'card' : 'cash'] += v; }
  const exp = {}; for (const e of ex.results) exp[e.cat] = (exp[e.cat] || 0) + e.amount;
  { const rf = await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE st='paid' AND paidAt>=? AND paidAt<?`).bind(a, b).first(); if (rf && Number(rf.s)) exp.refund = Number(rf.s); }
  const paid = {}, wait = {}; for (const p of pa.results) { if (p.st === 'ok') paid[p.plan] = (paid[p.plan] || 0) + (Number(p.amount) || 0); else if (p.kind === 'chq' && p.st === 'wait') wait[p.plan] = (wait[p.plan] || 0) + (Number(p.amount) || 0); }
  const { debt, cred } = await fx4Lists(db, role); /* fx4 */
  debt.sort((x, y) => y.rest - x.rest);
  const byPos = (await db.prepare(`SELECT COALESCE(pos,'') id, SUM(amount) s, COUNT(*) n FROM pays WHERE kind='card' AND st='ok' AND at>=? AND at<? GROUP BY COALESCE(pos,'') ORDER BY s DESC`).bind(a, b).all()).results;
  return { ok: true, byPos, from, to, inc, exp, debt: debt.slice(0, 300), debtSum: debt.reduce((s, d) => s + d.rest, 0), cred: cred.slice(0, 300), credSum: cred.reduce((s, d) => s + d.credit, 0) };
}

/* ===== p6: full accounting (double entry) — accountant role ===== */
const FIN_ACC = [
  ['1', 'دارایی‌ها', 'A', ''], ['11', 'دارایی‌های جاری', 'A', '1'],
  ['1101', 'صندوق', 'A', '11'], ['1102', 'تنخواه‌گردان', 'A', '11'], ['1103', 'بانک‌ها', 'A', '11'], ['1104', 'کارتخوان‌ها (در راه بانک)', 'A', '11'],
  ['1105', 'اسناد دریافتنی (چک‌های بیماران)', 'A', '11'], ['1106', 'حساب‌های دریافتنی بیماران', 'A', '11'], ['1107', 'مساعده و پیش‌پرداخت پرسنل', 'A', '11'],
  ['1108', 'موجودی ایمپلنت و قطعات', 'A', '11'], ['1109', 'سایر دریافتنی‌ها', 'A', '11'],
  ['12', 'دارایی‌های ثابت', 'A', '1'], ['1201', 'تجهیزات پزشکی', 'A', '12'], ['1202', 'اثاثه و منصوبات', 'A', '12'], ['1203', 'استهلاک انباشته', 'A', '12'],
  ['2', 'بدهی‌ها', 'L', ''], ['21', 'بدهی‌های جاری', 'L', '2'],
  ['2101', 'حساب‌های پرداختنی (تأمین‌کنندگان)', 'L', '21'], ['2102', 'اسناد پرداختنی (چک‌های کلینیک)', 'L', '21'], ['2103', 'سهم پزشکان و همکاران پرداختنی', 'L', '21'],
  ['2104', 'حقوق پرداختنی', 'L', '21'], ['2105', 'حق بیمه‌ی پرداختنی', 'L', '21'], ['2106', 'مالیات حقوق پرداختنی', 'L', '21'], ['2107', 'مالیات بر ارزش افزوده‌ی پرداختنی', 'L', '21'],
  ['2108', 'پیش‌دریافت از بیماران', 'L', '21'], ['2109', 'سایر پرداختنی‌ها', 'L', '21'],
  ['3', 'حقوق صاحبان سرمایه', 'E', ''], ['3101', 'سرمایه', 'E', '3'], ['3102', 'برداشت شرکا', 'E', '3'], ['3103', 'سود (زیان) انباشته', 'E', '3'],
  ['4', 'درآمدها', 'I', ''], ['4101', 'درآمد خدمات جراحی', 'I', '4'], ['4102', 'درآمد خدمات پروتز', 'I', '4'], ['4103', 'فروش قطعات', 'I', '4'],
  ['4104', 'سایر درآمدها', 'I', '4'], ['4105', 'درآمد سایر خدمات', 'I', '4'], ['4201', 'تخفیفات اعطایی', 'I', '4'],
  ['5', 'بهای تمام‌شده‌ی خدمات', 'X', ''], ['5101', 'سهم پزشکان و همکاران', 'X', '5'], ['5102', 'ایمپلنت و قطعات مصرفی', 'X', '5'], ['5103', 'هزینه‌ی لابراتوار', 'X', '5'], ['5104', 'مواد مصرفی پزشکی', 'X', '5'],
  ['6', 'هزینه‌های عملیاتی', 'X', ''], ['6101', 'حقوق و دستمزد', 'X', '6'], ['6102', 'بیمه‌ی سهم کارفرما', 'X', '6'], ['6103', 'اجاره', 'X', '6'], ['6104', 'قبوض و شارژ', 'X', '6'],
  ['6105', 'تبلیغات', 'X', '6'], ['6106', 'تعمیرات و نگهداری', 'X', '6'], ['6107', 'کارمزد بانکی', 'X', '6'], ['6108', 'استهلاک', 'X', '6'], ['6109', 'سایر هزینه‌ها', 'X', '6'], ['6110', 'کسری و اضافه‌ی صندوق', 'X', '6']];
const EXP2ACC = { salary: '6101', rent: '6103', supply: '5104', lab: '5103', implant: '5102', ads: '6105', bills: '6104', equip: '6106', other: '6109' };
const FIN_SVC = [['GBR 1', 's', 1050000], ['GBR 2', 's', 1050000], ['GBR مجدد', 's', 1050000], ['هزینه جراحی ایتالیایی', 's', 1050000], ['پوینتیک', 's', 1050000], ['نسج سخت 1', 's', 800000], ['نسج نرم 1', 's', 400000],
  ['سینوس باز 1', 's', 1250000], ['سینوس بسته', 's', 625000], ['ریج اسپلیت', 's', 625000], ['آلوئولوپلاستی', 's', 2000000], ['آنکاوری', 's', 160000], ['FGG', 's', 7500000], ['APF', 's', 2500000],
  ['قالبگیری پایه', 'p', 459000], ['تحویل پایه', 'p', 1071000], ['قالبگیری پوینتیک', 'p', 1071000], ['تحویل پوینتیک', 'p', 1071000], ['قالبگیری مجدد پایه', 'p', 459000, 'clinic'], ['قالبگیری مجدد پوینتیک', 'p', 459000, 'clinic'],
  ['تحویل مجدد پایه', 'p', 1071000, 'clinic'], ['تحویل مجدد پوینتیک', 'p', 1071000, 'clinic'], ['قالبگیری سایر کلینیک ها', 'p', 500000], ['مابه التفاوت هزینه قالبگیری پایه', 'p', 500000], ['دندان نهفته', 's', 500000], ['دندان عقل', 's', 500000],
  ['قالبگیری پایه ESSIX- PMMA', 'p', 500000], ['امتحان رزین', 'p', 500000], ['EXT IMPLANT', 's', 500000], ['هزینه هلینگ', 's', 500000], ['چسب مجدد', 'p', 500000], ['معاینه', 'o', 500000], ['کاشت مجدد', 's', 500000],
  ['سدیشن 1', 's', 500000], ['سدیشن 2', 's', 500000], ['اصلاحیه', 'p', 500000], ['بیس و وکس', 'p', 500000], ['کشیدن بخیه', 's', 500000], ['خرید ژل', 'o', 500000], ['متفرقه', 'o', 500000], ['نسج سخت 2', 's', 500000],
  ['نسج نرم 2', 's', 500000], ['سینوس باز 2', 's', 500000], ['بستن هیلینگ', 's', 500000], ['هزینه جراحی کره ای', 's', 500000], ['هزینه جراحی زایگوما', 's', 0], ['هزینه جراحی رووت', 's', 0], ['هزینه جراحی سویسی', 's', 0],
  ['هزینه روکش', 'p', 0], ['مابه التفاوت پوینتیک', 'p', 0]];
const FIN_PAYEE = [['د. اکبر پور', 'doctor'], ['د. امیرخانی', 'doctor'], ['د. میرجانی', 'doctor'], ['د.صادقی', 'doctor'], ['د.باصری', 'doctor'], ['د.کتیرایی', 'doctor'], ['د.کربلاییان', 'doctor'], ['د.علوی کیا', 'doctor'],
  ['کلینیک', 'clinic'], ['آسایش', 'staff'], ['کارگر', 'staff'], ['مرتضی پور', 'staff']];
// doctor share per service, from the clinic's Excel (td2: in toman — the Excel's rial ÷10) (service index → amount for the payees in FIN_PAYEE order)
const FIN_FEE_STD = { 0: 1050000, 1: 1050000, 2: 1050000, 5: 800000, 6: 400000, 7: 1250000, 8: 625000, 10: 2000000, 11: 250000, 12: 7500000, 13: 2500000, 26: 400000, 40: 800000, 43: 160000 };
const FIN_FEE_PROS = { 'د. اکبر پور': [459000, 1071000, 0, 0, 459000, 0, 1071000, null, 500000], 'د. امیرخانی': [1200000, 2800000, 1500000, 2450000, 1200000, 1500000, 2800000, 2450000], 'د. میرجانی': [459000, 1071000, 0, 0, 459000, 0, 1071000],
  'د.صادقی': [637500, 1487500, 135000, 315000, 637500, 135000, 1487500, 315000], 'د.باصری': [450000, 1050000, 0, 0, 450000, 0, 1050000, null, null, 750000], 'د.کربلاییان': [459000, 1071000, 0, 0, 459000, 0, 1071000, 0] };
const FIN_SET0 = { vatRate: 10, vatCats: ['parts'], insEmp: 7, insEr: 23, taxFree: 0, taxRate: 10, stdHours: 176, otRate: 1.4, labUnit: 0, lockDay: '', posAcc: '1104', bankAcc: '', cashAcc: '1101' };
const nAmt = v => Math.max(-1e14, Math.min(1e14, Math.round(Number(String(v ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d.-]/g, '')) || 0)));
const pAmt = v => Math.max(0, nAmt(v));
const normN = s => String(s || '').replace(/دکتر|^د\.|د\./g, '').replace(/[\s‌.]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
let FIN_INIT = false;
async function finSet(db) { return Object.assign({}, FIN_SET0, parse(await kvGet(db, 'finSet'), {}) || {}); }
async function finAccMap(db) { const { results } = await db.prepare('SELECT * FROM fin_acc').all(); const m = {}; results.forEach(a => m[a.code] = a); return m; }
/* a voucher: returns statements (to batch) and the id; refuses unbalanced/empty or locked-period vouchers */
function finPostOps(db, d, set, accs) {
  const lines = (d.lines || []).map(l => ({ acc: String(l.acc || ''), party: tcut(l.party, 80), pname: tcut(l.pname, 120), dr: pAmt(l.dr), cr: pAmt(l.cr), note: tcut(l.note, 200) })).filter(l => l.dr || l.cr);
  const dr = lines.reduce((s, l) => s + l.dr, 0), cr = lines.reduce((s, l) => s + l.cr, 0);
  if (!lines.length || dr !== cr) return { error: 'سند تراز نیست (جمع بدهکار و بستانکار برابر نیست).' };
  if (!isDay(d.day)) return { error: 'تاریخ سند نامعتبر است.' };
  if (!d.sync && set.lockDay && d.day <= set.lockDay) return { error: 'این دوره بسته شده است؛ تاریخ سند باید بعد از ' + set.lockDay + ' باشد.' };
  if (accs) { const bad = lines.find(l => !accs[l.acc] || accs[l.acc].code.length < 4 || !accs[l.acc].active); if (bad) return { error: 'حساب «' + bad.acc + '» معین یا فعال نیست.' }; }
  const id = d.id || uuid(), now = nowIso();
  const ops = [db.prepare(`INSERT INTO fin_doc (id,no,day,desc,src,ref,sig,by,at,st) VALUES (?,${m33NoNext('fin_doc')},?,?,?,?,?,?,?,'ok')`).bind(id, d.day, tcut(d.desc, 300), d.src || 'man', tcut(d.ref, 80), tcut(d.sig, 200), tcut(d.by, 60), now)];
  lines.forEach(l => ops.push(db.prepare('INSERT INTO fin_line (id,doc,day,acc,party,pname,dr,cr,note,live,rec) VALUES (?,?,?,?,?,?,?,?,?,1,0)').bind(uuid(), id, d.day, l.acc, l.party, l.pname, l.dr, l.cr, l.note)));
  return { id, ops, sum: dr };
}
const finVoidOps = (db, id, by, note) => [db.prepare(`UPDATE fin_doc SET st='void', vby=?, vat=?, vnote=? WHERE id=? AND st='ok'`).bind(tcut(by, 60), nowIso(), tcut(note, 200), id), db.prepare('UPDATE fin_line SET live=0 WHERE doc=?').bind(id)];
const partyOfPlan = plan => String(plan || '').startsWith('x:') ? String(plan) : 'p:' + plan;
/* operational records → vouchers (payments, cheques received, expenses, cash close), idempotent by signature */
let FIN_SYNC_AT = 0, FIN_FP = '';
/* finSync — one definition with the patch layers M3 (finance/077: before the sync, the bank account of each payee and the closed period are loaded for the cheque vouchers) and pros2
   (the base, after it). */
let CASH_FP = ''; /* fa1 K */
async function finSync(db, force) {
  if (!force && Date.now() - FIN_SYNC_AT < 5000) return;
  /* M3 */
  await fx7Init(db);
  try { const m = {}; (await db.prepare(`SELECT name, acc FROM fin_bank WHERE kind='bank' AND active=1`).all()).results.forEach(b => { if (!m[b.name]) m[b.name] = b.acc; }); FX7_PACC = m; FX7_LOCK = (await finSet(db)).lockDay || ''; } catch (e) { }
  /* the base (the same check again: another request may have synced during the reads above) */
  if (!force && Date.now() - FIN_SYNC_AT < 5000) return; FIN_SYNC_AT = Date.now();
  const [f1, f2, f3, f4] = await db.batch([db.prepare(`SELECT COUNT(*) n, MAX(upd) u, SUM(amount) s, SUM(CASE st WHEN 'ok' THEN 1 WHEN 'bounce' THEN 2 ELSE 0 END) k FROM pays`), db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(del) d, SUM(amount) s FROM exp'), db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(diff) d FROM cash'), db.prepare(`SELECT COUNT(*) n, MAX(upd) u, SUM(amount) s FROM refunds WHERE st='paid'`)]);
  const f5 = await db.prepare(`SELECT COUNT(*) n, MAX(updatedAt) u, SUM(total) t FROM plans WHERE id >= 'arc-' AND id < 'arc.'`).first(); /* perf2: paper files */
  /* fa1 K: the closed days' carry-over follows the records of the days between closes (cashCarryAll), when a cash record, a close or a voucher on the cash account changed */
  try { const cA = (await finSet(db)).cashAcc || '1101', v = await db.prepare(`SELECT COUNT(*) n, SUM(l.dr) d, SUM(l.cr) c, MAX(d.no) m FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc=? AND NOT (COALESCE(d.by,'')='خودکار' AND COALESCE(d.src,'') IN ('pay','exp','rfd','cash'))`).bind(cA).first(),
      k = await db.prepare(`SELECT COUNT(*) n, SUM(counted) c, MAX(at) a FROM cash`).first(), cfp = JSON.stringify([f1.results[0], f2.results[0], f4.results[0], v, k, cA]);
    if (force || cfp !== CASH_FP) { if (await cashCarryAll(db, cA)) f3.results[0] = await db.prepare('SELECT COUNT(*) n, MAX(at) u, SUM(diff) d FROM cash').first(); CASH_FP = cfp; } } catch (e) { }
  const fp = JSON.stringify([f1.results[0], f2.results[0], f3.results[0], f4.results[0], f5]);
  if (!force && fp === FIN_FP) return;
  const set = await finSet(db), cashA = set.cashAcc || '1101', posA = set.posAcc || '1104', bankA = set.bankAcc || (await db.prepare(`SELECT acc FROM fin_bank WHERE kind='bank' AND active=1 ORDER BY rowid LIMIT 1`).first() || {}).acc || '1103';
  const [py, ex, cs, dc] = await db.batch([db.prepare('SELECT id, plan, name, kind, amount, st, due, at, no, bank, pos, upd, payee FROM pays'), db.prepare('SELECT * FROM exp'), db.prepare('SELECT * FROM cash'),
    db.prepare(`SELECT id, src, ref, sig FROM fin_doc WHERE st='ok' AND src IN ('pay','exp','cash','rfd','arcc','pchq') AND by='خودکار'`)]);
  const rfd = await db.prepare(`SELECT * FROM refunds WHERE st='paid'`).all();
  const posM = {}; (await db.prepare(`SELECT id, acc FROM fin_bank WHERE kind='pos'`).all()).results.forEach(b => posM[b.id] = b.acc);
  const have = {}; dc.results.forEach(d => { (have[d.src + '|' + d.ref] = have[d.src + '|' + d.ref] || []).push(d); });
  const want = []; // [src, ref, sig, voucher|null]
  for (const p of py.results) {
    const a = Number(p.amount) || 0, party = partyOfPlan(p.plan), day = tehranDay(p.at) || tehranDay(), sig = [p.kind, a, p.st, p.due].join('|') + (p.kind === 'card' && p.pos ? '|' + p.pos : '') + (p.kind === 'arc' ? '|' + day : '') /* arc6 */;
    let v = null;
    if (a > 0 && p.st !== 'del') {
      if (p.kind === 'chq') v = { day, desc: 'دریافت چک ' + (p.no || '') + ' ' + (p.bank || '') + ' سررسید ' + ux2J(p.due) + ' — ' + (p.name || ''), lines: [{ acc: '1105', dr: a, party, pname: p.name }, { acc: '1106', cr: a, party, pname: p.name }] };
      else if (p.kind === 'chq' && p.st === 'ok') v = { day: isDay(p.due) ? p.due : day, desc: 'وصول چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: bankA, dr: a }, { acc: '1106', cr: a, party, pname: p.name }] };
      else if (p.kind === 'arc' && p.st === 'ok') v = { day, desc: 'پرداخت قبلی (پرونده‌ی کاغذی) — ' + (p.name || ''), lines: [{ acc: '3103', dr: a }, { acc: '1106', cr: a, party, pname: p.name }] }; /* fx2 */
      else if (p.kind !== 'chq' && p.st === 'ok') v = { day, desc: (p.kind === 'card' ? 'دریافت کارتخوان' : 'دریافت نقدی') + ' — ' + (p.name || ''), lines: [{ acc: p.kind === 'card' ? (posM[p.pos] || posA) : cashA, dr: a }, { acc: '1106', cr: a, party, pname: p.name }] };
    }
    if (p.kind === 'chq' && a > 0 && p.st !== 'del') { const sd = tehranDay(p.upd) || day, pty = partyOfPlan(p.plan); want.push(['pchq', p.id, p.st + '|' + sd + (p.st === 'ok' ? fx7PchqSig(p, sd) : '') /* fix7d M3 */, p.st === 'ok' ? { day: sd, desc: 'وصول چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: fx7PchqAcc(p, sd) || bankA, dr: a }, { acc: '1105', cr: a }] } : p.st === 'bounce' ? { day: sd, desc: 'برگشت چک ' + (p.no || '') + ' — ' + (p.name || ''), lines: [{ acc: '1106', dr: a, party: pty, pname: p.name }, { acc: '1105', cr: a }] } : null]); } /* fx4: cashing or bouncing a cheque is a new voucher; the receipt stays */
    want.push(['pay', p.id, p.kind === 'chq' ? ['chq', a, p.due, p.no || '', p.bank || ''].join('|') + (p.st === 'del' ? '|del' : '') : sig, v]); /* fix6b: a deleted cheque takes its receipt voucher with it */
  }
  { const ap = await db.prepare("SELECT id, name, total, data FROM plans WHERE id LIKE 'arc-%'").all(); /* fx2: earlier debt of a forgotten (paper) file */
    for (const o of ap.results) { const d = parse(o.data, {}) || {}, a2 = d.arc || {}, t = a2.vt != null ? (Number(a2.vt) || 0) : (Number(o.total) || 0), day = a2.day || ((a2.visits || [])[0] || {}).day || tehranDay(); if (a2.v6) { arc6Want(want, o, d); continue; } /* arc6 */
      want.push(['arcc', o.id, t + '|' + day, t > 0 ? { day, desc: 'بدهی قبلی بیمار (پرونده‌ی کاغذی) — ' + (o.name || ''), lines: [{ acc: '1106', dr: t, party: partyOfPlan(o.id), pname: o.name }, { acc: '3103', cr: t }] } : null]); } }
  for (const e of ex.results) { const sig = [e.amount, e.cat, e.pay, e.day, e.del, e.acc || ''].join('|');
    const v = e.del ? null : { day: e.day, desc: 'هزینه: ' + (e.note || e.cat), lines: [{ acc: e.acc || EXP2ACC[e.cat] || '6109', dr: e.amount, note: e.note }, { acc: e.pay === 'cash' ? cashA : e.pay === 'card' ? posA : bankA, cr: e.amount }] }; want.push(['exp', e.id, sig, v]); }
  for (const x of rfd.results) { const a = Number(x.amount) || 0, party = partyOfPlan(x.plan), day = tehranDay(x.paidAt) || tehranDay(), sig = [a, x.method, day].join('|');
    want.push(['rfd', x.id, sig, a > 0 ? { day, desc: 'استرداد به بیمار — ' + (x.name || '') + (x.note ? ' (' + x.note + ')' : ''), lines: [{ acc: '1106', dr: a, party, pname: x.name }, { acc: x.method === 'card' ? posA : x.method === 'bank' ? bankA : cashA, cr: a }] } : null]); }
  for (const c of cs.results) { const d = Number(c.diff) || 0, sig = String(d);
    const v = !d ? null : { day: c.day, desc: 'بستن صندوق — ' + (d < 0 ? 'کسری' : 'اضافه'), lines: d < 0 ? [{ acc: '6110', dr: -d }, { acc: cashA, cr: -d }] : [{ acc: cashA, dr: d }, { acc: '4104', cr: d }] }; want.push(['cash', c.day, sig, v]); }
  const ops = [];
  for (const [src, ref, sig, v] of want) {
    const h = have[src + '|' + ref] || []; delete have[src + '|' + ref];
    if (h.length === 1 && h[0].sig === sig) continue;
    if (!h.length && !v) continue;
    h.forEach(d => ops.push(...finVoidOps(db, d.id, 'سیستم', 'تغییر در پرونده')));
    if (v) { const r = finPostOps(db, Object.assign(v, { src, ref, sig, by: 'خودکار', sync: 1 }), set); if (r.ops) ops.push(...r.ops); }
  }
  Object.values(have).flat().forEach(d => ops.push(...finVoidOps(db, d.id, 'سیستم', 'رکورد اصلی حذف شد')));
  for (let i = 0; i < ops.length; i += 200) await db.batch(ops.slice(i, i + 200));
  FIN_FP = fp;
}
