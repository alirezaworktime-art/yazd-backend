/* a lab order made by the clinic: its fields, repeats, numbers and the open orders of a patient */
/* the fields a lab order may hold, with the work-order sheet fields implant / ctype / cmat */
function cleanOrder(x) {
  x = x || {}; const t = (v, n) => trimToLength(v, n);
  const TK = v => /^([UL][RL][1-8]|[1-4][1-8])$/.test(v), teeth = (Array.isArray(x.teeth) ? x.teeth : []).slice(0, 32).map(v => t(v, 4)).filter(TK);
  const d = { for: LAB_ORDER_PURPOSES.includes(x.for) ? x.for : 'tryin', meth: Object.prototype.hasOwnProperty.call(IMPRESSION_METHOD_LABELS, x.meth) ? x.meth : '', teeth, pon: (Array.isArray(x.pon) ? x.pon : []).slice(0, 32).map(v => t(v, 4)).filter(v => TK(v) && teeth.includes(v)), type: t(x.type, 40), mat: t(x.mat, 40), abut: t(x.abut, 40), ret: t(x.ret, 20),
    shade: t(x.shade, 20), sys: t(x.sys, 120), doc: t(x.doc, 80), note: t(x.note, 1000), by: t(x.by, 60), txt: t(x.txt, 1000), file: cleanLabSearchText(x.file).slice(0, 30), tbrand: cleanToothBrands(x.tbrand) };
  /* «جدا کردن دندان‌ها» (owner, 2026-12-13): 2 to 8 groups of the order's teeth, each started with its own work type and stages; wt / start (owner, 2026-12-27) = the work type and the
     stage it starts at, optional, checked by checkSplitWorkChoices */
  if (Array.isArray(x.split)) { const seen = new Set(), g = x.split.slice(0, 8).map((p, i) => ({ label: t((p && p.label) || ('گروه ' + (i + 1)), 40), teeth: (Array.isArray(p && p.teeth) ? p.teeth : []).map(v => t(v, 4)).filter(v => teeth.includes(v) && !seen.has(v) && seen.add(v)), ...cleanSplitWorkChoice(p) })).filter(p => p.teeth.length); if (g.length >= 2) d.split = g; }
  const f = cleanWorkOrderFields(x); if (f.crown.length) d.crown = f.crown[0]; if (f.implant.length) d.implant = f.implant[0]; if (f.ctype.length) d.ctype = f.ctype; if (f.cmat.length) d.cmat = f.cmat;
  return d;
}
const cleanSplitWorkChoice = p => { const wt = Number(p && p.wt), start = Number(p && p.start); return Number.isInteger(wt) && wt > 0 ? Object.assign({ wt }, Number.isInteger(start) && start > 0 ? { start } : {}) : {}; };
/* the work type and starting stage chosen for a group must exist: a wrong choice is taken off the group and named in the answer. dept = the department of the starting stage,
   so that a process changed later is noticed at the start of the work */
async function checkSplitWorkChoices(db, split) {
  if (!Array.isArray(split) || !split.some(g => g.wt)) return '';
  await initLabWorkflowTables(db); const defs = await getLabDefinitions(db); let error = '';
  for (const g of split) { if (!g.wt) continue;
    const w = defs.wts.find(x => x.id === g.wt && x.active);
    if (!w) { error = error || 'نوع کارِ «' + g.label + '» پیدا نشد یا فعال نیست؛ دوباره انتخاب کنید.'; delete g.wt; delete g.start; continue; }
    if (g.start) { const s = findStartStage(defs, defs.procs.find(p => p.id === Number(w.proc)), g.start); if (s) g.dept = s.dept; else { error = error || 'مرحله‌ی شروعِ «' + g.label + '» در مراحل «' + w.name + '» نیست؛ دوباره انتخاب کنید.'; delete g.start; } } }
  return error;
}
/* writes the order and moves the case to «لابراتوار» */
async function insertLabOrder(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const d = cleanOrder(req.order);
  if (!(req.order && req.order.m47) && !d.teeth.length && !d.note) return { ok: false, error: 'دندان‌ها یا توضیح سفارش را مشخص کنید.' };
  await checkSplitWorkChoices(db, d.split); /* a wrong choice is only left out: the lab chooses again at the start */
  const due = isDay(req.due) ? req.due : addDays(10), now = nowIso(), id = trimToLength(req.lid, 60) || uuid();
  { const ex = await db.prepare('SELECT plan FROM labs WHERE id=?').bind(id).first(); if (ex) return ex.plan === o.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی سفارش تکراری است؛ دوباره ثبت کنید.' }; }
  const pr = parseJsonOr(o.pros, null) || { log: [], type: detectProsthesisType(o) }; pr.log = pr.log || []; pr.type = getProsthesisType(pr);
  if (!(req.order && req.order.m47)) { const M4 = pr.map || {}, K4 = Object.keys(M4); if (!K4.some(k => M4[k] === 'a')) return { ok: false, error: 'اول «پایه و پونتیک» را روی چارت دندان تعیین کنید.' }; if (d.teeth.some(k => !K4.includes(k))) return { ok: false, error: 'دندان‌های سفارش باید از پایه‌ها و پونتیک‌های تعیین‌شده باشند.' }; }
  if (pr.stage === 'pause' || pr.stage === 'fail') return { ok: false, error: pr.stage === 'pause' ? 'درمان پروتز متوقف است؛ اول «ادامه‌ی درمان» را بزنید.' : 'شکست ایمپلنت ثبت شده؛ سفارش لابراتوار بعد از کاشت دوباره.' };
  { const im = pr.imp || {}; if (!d.meth && im.meth) d.meth = im.meth; if (!d.shade && im.shade) d.shade = im.shade; if (!d.abut && im.abut) d.abut = im.abut; if (!d.ret && im.ret) d.ret = im.ret; }
  if (pr.after && pr.redo && pr.redo[pr.after] && d.for === pr.after) { d.redo = pr.redo[pr.after]; d.redoFor = pr.after; }
  delete pr.wait;
  const pv = pr.stage; pr.stage = 'lab'; pr.at = now; syncToothStages(pr, pv); pr.log.push({ k: 'lab', at: now, by: d.by, note: 'سفارش لابراتوار ثبت شد' });
  await db.batch([db.prepare('INSERT OR IGNORE INTO labs (id,plan,name,st,data,due,created,upd,log,no) VALUES (?,?,?,?,?,?,?,?,?,' + getNextNumberSql('labs') + ')')
    .bind(id, o.id, o.name || '', 'new', JSON.stringify(d), due, now, now, JSON.stringify([{ st: 'new', at: now, by: d.by, note: d.note ? 'ثبت سفارش' : '' }])),
    db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db), bumpLabVersion(db)]);
  try { await initProsthesisReferralColumn(db); await db.prepare('UPDATE plans SET pref=NULL WHERE id=?').bind(o.id).run(); } catch (e) { }
  return { ok: true, id };
}
/* the order must fit the patient's prosthesis path; a temporary is ordered without moving the stage */
async function placeLabOrder(db, req) {
  const o = await getRow(db, req.id); if (!o) return insertLabOrder(db, req);
  const pr = parseJsonOr(o.pros, null), d = cleanOrder(req.order);
  if (!pr || !pr.stage) { if (!canStartProsthesis(o)) return { ok: false, error: NO_SURGERY_YET_ERROR }; if (d.for === 'tmp') return { ok: false, error: checkLabOrderPurpose({ stage: '' }, 'tmp') }; return insertLabOrder(db, req); }
  if (!['pause', 'fail'].includes(pr.stage)) { const e = checkLabOrderPurpose(pr, d.for); if (e) return { ok: false, error: e }; }
  if (d.for !== 'tmp' || ['pause', 'fail'].includes(pr.stage)) return insertLabOrder(db, req);
  const r = await insertLabOrder(db, req); if (!r || !r.ok || r.dup) return r;
  /* a temporary does not start the final prosthesis: the stage stays */
  const o2 = await getRow(db, o.id), p2 = parseJsonOr(o2.pros, null) || {}; p2.stage = pr.stage; p2.at = pr.at; p2.tmpLab = r.id; if (pr.after) p2.after = pr.after; else delete p2.after;
  const lg = p2.log || []; if (lg.length && lg[lg.length - 1].k === 'lab') Object.assign(lg[lg.length - 1], { k: pr.stage, note: 'سفارش پروتز موقت به لابراتوار' });
  await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p2), o.id), bumpQueueVersion(db)]);
  return r;
}
/* an open order of the same stage: a second one only after the doctor confirms (dup2) */
async function findOpenSameStageOrder(db, req) {
  try { const o = await getRow(db, String(req.id || '')); if (o) { const f = cleanOrder(req.order).for, lid = trimToLength(req.lid, 60);
    const ex = (await listOpenLabOrders(db, o.id)).find(l => l.id !== lid && ((parseJsonOr(l.data, {}) || {}).for || 'tryin') === f);
    if (ex) return { ok: false, dup2: 1, error: 'DUP2|' + (ex.no || '') + '|برای این بیمار یک سفارش بازِ همین مرحله (شماره‌ی ' + (ex.no || '') + ') در لابراتوار هست. اگر واقعاً سفارش دیگری لازم است دوباره تأیید کنید؛ وگرنه همان سفارش را ویرایش یا «اصلاح» کنید.' }; } } catch (e) { console.error('m22 labNew', e && e.message); }
  return null;
}
/* an order from the prosthesis card: nothing on the sheet is required; the stage and the teeth it leaves empty come from the patient's case */
async function fillCardLabOrder(db, req) {
  try { const ord = req.order && typeof req.order === 'object' && req.order.m58 ? req.order : null;
    if (ord) { ord.m47 = 1; if (!isDay(req.due)) delete req.due;
      const o = await getRow(db, String(req.id || '')), pr = o ? parseJsonOr(o.pros, null) : null;
      if (pr && pr.stage && !['pause', 'fail'].includes(pr.stage)) {
        const t = getProsthesisType(pr);
        if (!String(ord.for || '')) { const c = (LAB_PURPOSES_BY_TYPE[t] || LAB_PURPOSES_BY_TYPE.fix).concat(['tmp']).find(f => !checkLabOrderPurpose(pr, f)); if (c) ord.for = c; }
        const TK = v => /^([UL][RL][1-8]|[1-4][1-8])$/.test(String(v));
        if (!(Array.isArray(ord.teeth) ? ord.teeth : []).some(TK) && pr.map && typeof pr.map === 'object') { const M = cleanToothRoles(pr.map); ord.teeth = Object.keys(M); ord.pon = Object.keys(M).filter(k => M[k] === 'p'); }
      }
    }
  } catch (e) { console.error('m58b labNew', e && e.message); }
}
/* createClinicLabOrder: a lab order from the clinic. An order inside a prosthesis session arrives without an action: the session has already done the page checks. */
async function createClinicLabOrder(db, req) {
  const fromPage = req && req.action === 'labNew';
  if (fromPage && await waitsForSurgeon(db, req)) return { ok: false, error: 'این بیمار منتظر معاینه‌ی جراح است؛ بعد از نظر جراح سفارش بدهید.' };
  if (fromPage) await fillCardLabOrder(db, req);
  if (req && req.action && req.order && typeof req.order === 'object' && !req.order.m58) delete req.order.m47; /* the «nothing required» mark is never taken from the page */
  if (fromPage) { const e = checkPastDueDate(req); if (e) return e; }
  if (fromPage && !req.dup2) { const e = await findOpenSameStageOrder(db, req); if (e) return e; }
  if (req && req.order && typeof req.order === 'object') { const e = checkWorkOrderFields(req.order); if (e) return { ok: false, error: e }; }
  const r = await placeLabOrder(db, req);
  if (r && r.ok && !r.dup) await recordLabEvent(db, req, r.id, 'reg', { detail: 'ثبت سفارش از کلینیک' + (req.order && req.order.for ? ' · ' + ({ tryin: 'رزین پیچ‌شونده', rabt: 'رزین اباتمنت', deliv: 'کار نهایی', abut: 'اباتمنت' }[req.order.for] || '') : '') });
  return r;
}

/* the open lab orders of a patient */
const listOpenLabOrders = async (db, plan) => (await db.prepare("SELECT id, st, no, data FROM labs WHERE plan=? AND st NOT IN ('done','cancel')").bind(plan).all()).results;
