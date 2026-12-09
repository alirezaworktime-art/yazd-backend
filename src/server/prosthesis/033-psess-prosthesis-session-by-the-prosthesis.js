/* ---------- psess: prosthesis session by the prosthesis doctor (read-only file + work of this session + lab order) ---------- */
const L5_W = { impr: 'قالب‌گیری', rscr: 'امتحان رزین پیچ‌شونده', rabt: 'امتحان رزین اباتمنت', deliv: 'تحویل روکش', other: 'سایر' };
/* prosSess — the base. A long chain that stays in layers; a request passes them in this order: m61a (prosthesis/181: refused while the surgeon's opinion is awaited), m53a (plans/170:
   after a session the surgery follow-ups are tidied, m53Pros), m47a (prosthesis/160: an order marked m47 is filled in), m23 (lab/134: impression on the surgery day and a delivery date
   in the past ask for a confirmation), m22 (plans/133: work «deliv2» is handled there alone), pk4 (prosthesis/118: the typed works, teeth, cement, amount), lab8 (lab/084: the order
   fields are checked / stored), fix7c (prosthesis/066: the order is checked first, the stage moves), then this base. */
/* audit2 money R3 (#4) + R2-B (round 2): «ادامه درمان» marks its session request with dk (an opt-in: a page that can ask the doctor). The server keys
   the session itself: patient + Tehran day + work + type + teeth (pt) + result — not the free-text note, not the assistant, not who saved it. A session
   whose key this patient already holds today is not recorded again (another device or login, a form filled in again): prosDup answers dup1 at the
   route, before any layer acts; the page then asks the doctor, and only an explicit yes sends force:true, which records a second session. A request
   without dk works as before. */
const prosDk = req => { const k = req && typeof req.dk === 'string' ? req.dk.trim() : ''; return /^m61\|\d{4}-\d{2}-\d{2}\|[0-9a-z]{4,40}$/.test(k) ? k : ''; };
/* audit2 money R3-B (round 3): the teeth of the key are only the worked teeth the doctor picked: dkt (the page's list; empty = none picked), else the
   'a' teeth of pt (an older page). Never the pontic teeth of the plan nor the live-teeth fallback of pt: a failure → pontic recorded the same visit
   (another device) changes those, and the same session would then pass as new. */
const prosKey = (req, td) => { const pt = req && req.pt && typeof req.pt === 'object' && !Array.isArray(req.pt) ? req.pt : {};
  const kt = Array.isArray(req.dkt) ? req.dkt.map(k => tcut(String(k), 8)) : Object.keys(pt).filter(k => pt[k] === 'a').map(k => tcut(k, 8));
  const t = Array.from(new Set(kt)).filter(Boolean).sort().join(',');
  return 'm61|' + td + '|' + (req.work || '') + '|' + (req.ty === 'impr' ? 'impr' : '') + '|' + (req.result === 'redo' ? 'redo' : req.result === 'ok' ? 'ok' : '') + '|' + t.slice(0, 600); };
async function prosDup(db, req) { req._pk = ''; if (!prosDk(req)) return null; const td = tehranDay(), k = req._pk = prosKey(req, td); /* the key of the request as it came (the layers may change req) */
  if (req.force === true) return null; const o = await getRow(db, String(req.id || '')); if (!o) return null; const pr = parse(o.pros, null) || {};
  const s = (Array.isArray(pr.sess) ? pr.sess : []).find(x => x && x.dk === k && x.day === td); return s ? { ok: true, dup: true, dup1: 1, lid: s.lid || '', msg: '', stage: pr.stage, ts: pr.ts || null } : null; }
async function prosSess(db, req) {
  let o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  let pr = parse(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'مرحله‌ی پروتز این بیمار هنوز شروع نشده است.' };
  const work = Object.prototype.hasOwnProperty.call(L5_W, req.work) ? req.work : ''; if (!work) return { ok: false, error: 'کار این جلسه را انتخاب کنید.' };
  const note = tcut(req.note, 1000), by = tcut(req.by, 60) || 'پزشک', res = req.result === 'redo' ? 'redo' : req.result === 'ok' ? 'ok' : '', td = tehranDay();
  if ((work === 'rscr' || work === 'rabt') && !res) return { ok: false, error: 'نتیجه‌ی امتحان را بزنید: تأیید یا اصلاح.' };
  if ((work === 'other' || res === 'redo') && !note) return { ok: false, error: work === 'other' ? 'بنویسید در این جلسه چه کاری انجام شد.' : 'بنویسید چه اصلاحی لازم است.' };
  if (['pause', 'fail'].includes(pr.stage)) return { ok: false, error: pr.stage === 'pause' ? 'درمان پروتز متوقف است؛ اول «ادامه‌ی درمان» را بزنید.' : 'شکست ایمپلنت ثبت شده است.' };
  let a = null;
  if (req.aid) { a = await db.prepare(`SELECT id, task, kind FROM appts WHERE id=? AND plan=? AND day=? AND st='set' AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr','pother','chkp','check')`).bind(String(req.aid), o.id, td).first(); } /* sec8 P3 */
  if (!a) a = await db.prepare(`SELECT id, task, kind FROM appts WHERE plan=? AND day=? AND st='set' AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr','pother','chkp','check') ORDER BY time LIMIT 1`).bind(o.id, td).first();
  let lid = '', msg = '';
  if (work === 'impr') {
    const im = req.imp || {};
    if (im.meth || im.shade || im.abut || im.ret) { const r = await prosAct0(db, { id: o.id, op: 'impr', meth: im.meth, shade: im.shade, abut: im.abut, ret: im.ret, by }); if (r && r.ok === false && !/مشخص کنید/.test(r.error || '')) return r; }
    if (req.order && typeof req.order === 'object') { const r = await labNew(db, { id: o.id, lid: tcut(req.lid, 60) || uuid(), order: Object.assign({}, req.order, { by }), due: req.due }); if (!r.ok) return r; lid = r.id; }
    else { o = await getRow(db, o.id); pr = parse(o.pros, {}) || {}; if (['heal', 'tmpd', 'impr'].includes(pr.stage)) { const n = pr2Next(pr2Type(pr), 'impr'); if (n && n.st) await prosSet(db, { id: o.id, stage: n.st, by, note: 'قالب گرفته شد؛ سفارش لابراتوار هنوز ثبت نشده' + (note ? ' — ' + note : ''), _auto: 1 }); } }
  } else if (work === 'rscr' || work === 'rabt') {
    if (PR2_TEST.includes(pr.stage)) { const r = await prosAct0(db, { id: o.id, op: res, note, by }); if (r && r.ok === false) return r; }
    else msg = 'مرحله‌ی فعلی پروتز «تست» نیست؛ جلسه فقط در پرونده ثبت شد.';
  } else if (work === 'deliv') {
    if (pr.stage === 'tmpx') await prosSet(db, { id: o.id, stage: 'heal', by, note: 'موقت فوری تحویل شد؛ دوره‌ی جوش خوردن ایمپلنت' + (note ? ' — ' + note : '') }); /* sec8 P1 */
    else if (!['done', 'tmpd', 'heal'].includes(pr.stage) && !(await m61DelivPart(db, o, pr, req.pt, by, note))) await prosSet(db, { id: o.id, stage: 'done', by, note: 'تحویل روکش' + (note ? ' — ' + note : '') }); /* audit2 #18: other live teeth still behind → only these teeth */
  }
  /* h9b: a lab order (the work-order sheet) can go with every work of the session; with «اصلاح» it joins the reopened order */
  if (work !== 'impr' && req.order && typeof req.order === 'object') {
    const ro = res === 'redo' ? await db.prepare(`SELECT id, data FROM labs WHERE plan=? AND st='redo' ORDER BY created DESC LIMIT 1`).bind(o.id).first() : null;
    if (ro) { const d0 = parse(ro.data, {}) || {}, d1 = cleanOrder(req.order); d0.redoSheet = d1.note; ['shade', 'mat', 'ret', 'type', 'sys'].forEach(k => { if (d1[k]) d0[k] = d1[k]; });
      await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d0), ro.id).run(); lid = ro.id; }
    else { const r = await labNew(db, { id: o.id, lid: tcut(req.lid, 60) || uuid(), order: Object.assign({}, req.order, { by }), due: req.due }); if (!r.ok) return r; lid = r.id; }
  }
  const now = nowIso(), ops = [];
  if (a) { ops.push(db.prepare(`UPDATE appts SET st='done', doc=? WHERE id=? AND st='set'`).bind(by, a.id)); if (a.task) ops.push(db.prepare('UPDATE tasks SET done=1, doneAt=? WHERE id=?').bind(now, a.task)); }
  o = await getRow(db, o.id); pr = parse(o.pros, {}) || {};
  const ses = { at: now, day: td, by, work, res, note, lid, aid: a ? a.id : '' }; if (prosDk(req) && typeof req._pk === 'string' && req._pk) ses.dk = req._pk; /* audit2 money R3 (#4), R2-B: the server's own session key */
  pr.sess = (Array.isArray(pr.sess) ? pr.sess : []).concat([ses]).slice(-60); pr.lastSess = ses;
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'جلسه‌ی پروتز: ' + L5_W[work] + (res ? (res === 'ok' ? ' — تأیید' : ' — اصلاح') : '') + (note ? ' — ' + note : '') + (lid ? ' · سفارش لابراتوار ثبت شد' : '') }]).slice(-80);
  ops.push(db.prepare('UPDATE plans SET pros=?, pref=NULL WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db));
  await db.batch(ops);
  return { ok: true, lid, msg, stage: pr.stage, ts: pr.ts || null };
}
async function l5Today(db, td) {
  const { results } = await db.prepare(`SELECT id, name, pros FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND json_extract(pros,'$.lastSess.day')=?`).bind(td).all();
  if (!results.length) return [];
  const ids = results.map(r => r.id), q = ids.map(() => '?').join(',');
  const [ap, lb] = await db.batch([db.prepare(`SELECT DISTINCT plan FROM appts WHERE st='set' AND day>? AND plan IN (${q})`).bind(td, ...ids), db.prepare(`SELECT id, plan, no, st FROM labs WHERE plan IN (${q}) AND st NOT IN ('done','cancel')`).bind(...ids)]);
  const NX = new Set(ap.results.map(x => x.plan)), LB = {}; lb.results.forEach(l => { LB[l.plan] = l; });
  return results.map(r => { const pr = parse(r.pros, {}) || {}, s = pr.lastSess || {}, l = LB[r.id]; return { id: r.id, name: r.name || '', work: s.work, res: s.res || '', note: s.note || '', by: s.by || '', at: s.at || '', lid: s.lid || '', lno: l ? l.no : null, lst: l ? l.st : '', stage: pr.stage || '', next: NX.has(r.id) ? 1 : 0 }; }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

