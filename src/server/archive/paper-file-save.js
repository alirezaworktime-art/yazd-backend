/* saving a paper file: identity checks, data, payments, stage and the follow-ups */
let PAYMENT_METHOD_COLUMN_READY = false;
async function initPaymentMethodColumn(db) { if (PAYMENT_METHOD_COLUMN_READY) return; try { await db.prepare('ALTER TABLE pays ADD COLUMN meth TEXT').run(); } catch (e) { } PAYMENT_METHOD_COLUMN_READY = true; }
const parseNewPaperFileId = v => /^arc-[\w-]{8,60}$/.test(String(v || '')) ? String(v) : '';
async function savePaperFileData(db, req, role) {
  if (!['staff', 'consultant', 'accountant'].includes(role)) return { ok: false, error: 'پرونده‌ی کاغذی را منشی، مشاور یا حسابدار ویرایش می‌کند.' };
  if (role === 'accountant' && !req.id) return { ok: false, error: 'ورود پرونده‌ی تازه با منشی یا مشاور است؛ حسابدار اطلاعات مالی پرونده را ویرایش می‌کند.' };
  await initPaymentMethodColumn(db);
  const a = req.arc && typeof req.arc === 'object' ? req.arc : {}, who = trimToLength(req.by, 60) || '', now = nowIso(), td = tehranDay();
  const id0 = trimToLength(req.id, 80), o = id0 ? await getRow(db, id0) : null, d = o ? (parseJsonOr(o.data, {}) || {}) : null;
  const h = { name: trimToLength(a.name, 200), phone: trimToLength(toTrimmedEnglishDigits(a.phone), 30), nid: trimToLength(toTrimmedEnglishDigits(a.nid), 30), age: trimToLength(toTrimmedEnglishDigits(a.age), 10), city: trimToLength(a.city, 60), doc: trimToLength(a.doc, 80), pfile: toTrimmedEnglishDigits(a.pfile) };
  if (o && d.h) { const bad = keepNewer(h, a.h0, Object.assign({}, d.h, { name: d.h.name || o.name, nid: d.h.nid || o.nid, pfile: d.h.file || d.h.pfile }), Object.keys(h)); if (bad.length) return { ok: false, error: keepNewerMsg(bad) }; }
  if (!h.name) return { ok: false, error: 'نام بیمار را بنویسید.' };
  if (h.pfile && !FILE_NUMBER_PATTERN.test(h.pfile)) return { ok: false, error: 'شماره پرونده‌ی کاغذی را درست بنویسید (حداکثر ۲۰ حرف؛ عدد، حرف، / یا -).' };
  const LL = cleanPaperLines(a.lines, td); if (LL.err) return { ok: false, error: LL.err, line: LL.line };
  const lines = LL.lines, cost = lines.reduce((s, l) => s + l.amt, 0);
  const DQ = calculatePaperDiscount(a.disc, cost); if (DQ.err) return { ok: false, error: DQ.err };
  const net = cost - DQ.dc - DQ.dd, settled = !!a.settled, rem = a.rem === '' || a.rem == null ? null : parsePaperFileAmount(a.rem);
  if (settled && rem) return { ok: false, error: '«حساب تسویه است» و «مانده‌ی بدهی طبق پرونده» با هم نمی‌شوند؛ یکی را بزنید.' };
  if (rem != null && rem > net) return { ok: false, error: 'مانده‌ی بدهی طبق پرونده از هزینه‌ی خالص (' + net + ') بیشتر است.' };
  const PP = cleanPaperPayments(a.pays, td); if (PP.err) return { ok: false, error: PP.err };
  if (id0 && !o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o && !(d.h && d.h.arc)) return { ok: false, error: 'این پرونده از بایگانی کاغذی نیست.' };
  const a0 = (d && d.arc) || {}, old = o ? (a0.v6 ? { cost: Number(a0.cost) || 0, dc: Number(a0.dc) || 0, dd: Number(a0.dd) || 0, settled: !!a0.settled, rem: a0.rem == null ? null : Number(a0.rem) } : { cost: d.fx4c ? (Number(a0.vt) || 0) : (Number(o.total) || 0), dc: 0, dd: 0, settled: false, rem: null }) : null;
  const oldNet = old ? old.cost - old.dc - old.dd : 0;
  /* fa1 E: the doctor share is recorded on every line; a line that is the same as before keeps the share recorded earlier (buildShareRecord) */
  { let X = null; try { await backfillPaperFileShares(db); await initFinance(db); X = await loadDoctorShareContext(db); } catch (e) { console.error('fa1e ctx', e && e.message); }
    const O = {}; (Array.isArray(a0.lines) ? a0.lines : []).forEach(l => { if (l && l.id) O[l.id] = l; });
    lines.forEach(l => { try { if (!isDoctorReportLine(l, a.only)) return; /* not listed by the report: no record */ const sh = buildShareRecord(l, X, O[l.id], now); if (sh) l.sh = sh; } catch (e) { console.error('fa1e sh', e && e.message); } }); }
  if (o && oldNet !== net && Number(req.ackTotal) !== net) return { ok: false, ack: 'total', error: 'A6TOT|' + oldNet + '|' + net };
  { /* cl15 #15 (owner, 2026-12-12): a national id already on another file is refused, no override; the same name or mobile is allowed. The file's own earlier / later treatment period is the same patient. */
    const ni = String(h.nid || '').replace(/[^\d]/g, ''), me = o ? o.id : '';
    if (ni.length >= 8) {
      const { results } = await db.prepare(`SELECT id, name, nid, CASE WHEN json_valid(data) THEN COALESCE(json_extract(data,'$.h.file'), json_extract(data,'$.h.pfile')) END f, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.prev') END pv FROM plans`).all();
      const hit = (results || []).find(r => r.id !== me && !(h.prev && r.id === String(h.prev)) && !(me && String(r.pv || '') === me) && String(r.nid || '').replace(/[^\d]/g, '') === ni);
      if (hit) return { ok: false, error: 'این کد ملی تکراری است: قبلاً برای «' + (hit.name || 'بیمار بدون نام') + '»' + (hit.f ? ' (پرونده ' + hit.f + ')' : '') + ' ثبت شده است. همان پرونده را باز کنید.' };
    }
  }
  if (h.pfile) { const ex10 = await findFileNumberOwner(db, h.pfile, o ? o.id : ''); if (ex10) return { ok: false, error: 'شماره پرونده‌ی ' + h.pfile + ' قبلاً به «' + (ex10.name || 'بیمار دیگر') + '» داده شده است.' }; h.file = h.pfile; if (/^\d{1,7}$/.test(h.pfile) && Number(h.pfile) > await getHighestFileNumber(db)) await kvSet(db, 'xl:fileno', h.pfile).run(); } /* arc10: the paper number is the site file number */
  if (h.pfile) { const ex = await db.prepare("SELECT id, name FROM plans WHERE json_valid(data) AND CAST(json_extract(data,'$.h.pfile') AS TEXT)=? AND COALESCE(json_extract(data,'$.h.file'),'')='' AND id<>? LIMIT 1").bind(h.pfile, o ? o.id : '').first();
    if (ex) return { ok: false, error: 'شماره پرونده‌ی ' + h.pfile + ' تکراری است: قبلاً به «' + (ex.name || 'بیمار دیگر') + '» داده شده است.' }; } /* cl15 #15: no override; a file with a site number is checked by it above (its old paper number may be out of date) */
  const set = await readAccountingSettings(db), lock = set.lockDay || '';
  const first = lines.map(l => l.day).concat(PP.pays.map(p => p.day)).sort()[0] || (o ? (a0.day || td) : td);
  /* payments: kept by id; new ones added, changed ones updated, removed ones soft-deleted */
  const cur = o ? (await db.prepare(`SELECT id, amount, at, meth, pos, bank, no, due, note, st, upd FROM pays WHERE plan=? AND kind='arc' AND st<>'del'`).bind(o.id).all()).results : [];
  const C = {}; cur.forEach(p => C[p.id] = p); let less = 0; const cutIds = []; /* how much less this form leaves received, and the payments it cuts */ const pops = [], pc = { add: 0, upd: 0, del: 0 }, said = { add: [], upd: [], del: [] }, nm = h.name, pid = o ? o.id : parseNewPaperFileId(req.newId) || 'arc-' + uuid();
  /* pays0: the payments as the form loaded them (+ upd). One recorded or changed elsewhere since then is never undone by this form: untouched here = the newer one stays,
     touched here too = refused; a payment is removed only when the form had loaded it */
  const P0 = {}, RAW = {}, js = p => JSON.stringify(Object.assign({}, p, { upd: undefined })), PMSG = 'پرداخت‌های این پرونده هم‌زمان تغییر کرد؛ فرم را ببندید، پرونده را دوباره باز کنید و ثبت کنید.'; let kept = 0;
  (Array.isArray(a.pays0) ? a.pays0 : []).forEach(p => { if (p && p.id) P0[p.id] = p; }); (Array.isArray(a.pays) ? a.pays : []).forEach(p => { if (p && p.id) RAW[p.id] = p; });
  if (req._again) cur.forEach(c => { if (c.upd === o.createdAt) P0[c.id] = { id: c.id, upd: c.upd }; }); /* a new file sent again: the payments its first press stored are this form's own, so one taken out since then is removed */
  const newer = c => P0[c.id] && String(P0[c.id].upd || '') !== String(c.upd || '');
  /* a payment changed or removed in this form keeps its earlier version in the payment history (who, when, before and after), as a correction in the payments tab does */
  const asStored = c => snapshotPayment(Object.assign({ kind: 'arc', part: 's' }, c)); if (cur.length) await initPaymentHistory(db);
  /* the earlier payments are the ones made before the file was entered on the site; money received after that day is recorded in the payments tab with its date */
  const entered = o ? getPaperEntryDay(o, d) : '', LATE = p => 'پرداخت ' + formatJalaliDate(p.day) + ' بعد از ورود این پرونده به سایت (' + formatJalaliDate(entered) + ') گرفته شده و «پرداخت قبلی» نیست؛ آن را در بخش پرداخت‌های پرونده («مالی بیماران») با همان تاریخ ثبت کنید.';
  for (const p of PP.pays) {
    const c = C[p.id], at = p.day + 'T08:30:00.000Z', note = formatPastPaymentNote(p);
    if (c) { delete C[p.id];
      if (Number(c.amount) === p.amount && tehranDay(c.at) === p.day && (c.meth || '') === p.meth && (c.pos || '') === p.pos && (c.bank || '') === p.bank && (c.no || '') === p.no && (c.due || '') === p.due && (c.note || '') === note) continue;
      if (newer(c)) { if (js(P0[p.id]) !== js(RAW[p.id])) return { ok: false, error: PMSG }; kept++; continue; }
      if (entered && p.day >= entered && tehranDay(c.at) < entered) return { ok: false, error: LATE(p) };
      if (lock && (tehranDay(c.at) <= lock || p.day <= lock)) return { ok: false, error: 'پرداخت‌های قبل از ' + lock + ' (دوره‌ی بسته‌شده‌ی حسابداری) تغییر نمی‌کند؛ با حسابدار هماهنگ کنید.' };
      pops.push(db.prepare('UPDATE pays SET amount=?, at=?, meth=?, pos=?, bank=?, no=?, due=?, note=?, name=?, upd=? WHERE id=?').bind(p.amount, at, p.meth, p.pos, p.bank, p.no, p.due, note, nm, now, p.id),
        preparePaymentHistoryInsert(db, { id: c.id, plan: pid }, 'edit', 'ویرایش در فرم پرونده‌ی کاغذی', who, role, asStored(c), asStored(Object.assign({}, c, { amount: p.amount, at, meth: p.meth, pos: p.pos, bank: p.bank, no: p.no, due: p.due, note })))); pc.upd++;
      said.upd.push(Number(c.amount) === p.amount ? 'همان مبلغ ' + p.amount : (Number(c.amount) || 0) + ' ← ' + p.amount); if (c.st === 'ok') { less += (Number(c.amount) || 0) - p.amount; if (p.amount < Number(c.amount)) cutIds.push(c.id); }
    } else {
      const ex = await db.prepare('SELECT plan, st FROM pays WHERE id=?').bind(p.id).first();
      if (ex && ex.plan !== pid) return { ok: false, error: 'شناسه‌ی پرداخت تکراری است؛ صفحه را تازه کنید.' };
      if (ex) continue; /* already saved by an earlier attempt of this same save */
      if (entered && p.day >= entered) return { ok: false, error: LATE(p) };
      if (lock && p.day <= lock) return { ok: false, error: 'پرداخت با تاریخ قبل از ' + lock + ' (دوره‌ی بسته‌شده) ثبت نمی‌شود.' };
      pops.push(db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(p.id, pid, nm, 'arc', 's', p.amount, p.due, p.no, p.bank, 'ok', at, who, note, now, p.pos, p.meth)); pc.add++; said.add.push(p.amount); less -= p.amount;
    }
  }
  for (const c of Object.values(C)) { if (Array.isArray(a.pays0) && !P0[c.id]) { kept++; continue; } if (!P0[c.id] || newer(c)) return { ok: false, error: PMSG };
    if (lock && tehranDay(c.at) <= lock) return { ok: false, error: 'پرداخت‌های قبل از ' + lock + ' (دوره‌ی بسته‌شده‌ی حسابداری) حذف نمی‌شود.' }; pops.push(db.prepare(`UPDATE pays SET st='del', upd=?, note=COALESCE(note,'')||' — حذف از فرم پرونده‌ی کاغذی' WHERE id=?`).bind(now, c.id), preparePaymentHistoryInsert(db, { id: c.id, plan: pid }, 'del', 'حذف از فرم پرونده‌ی کاغذی', who, role, asStored(c), null)); pc.del++; said.del.push(Number(c.amount) || 0); if (c.st === 'ok') { less += Number(c.amount) || 0; cutIds.push(c.id); } }
  if (o) { const e = await getPaperPaymentsCutError(db, o.id, less, cutIds); if (e) return { ok: false, error: e }; }
  if (lock && o && (old.cost !== cost || old.dc !== DQ.dc || old.dd !== DQ.dd) && (a0.day || first) <= lock) return { ok: false, error: 'هزینه و تخفیف پرونده‌ای که در دوره‌ی بسته‌شده (' + lock + ') ثبت شده تغییر نمی‌کند؛ با حسابدار هماهنگ کنید.' };
  const arc = { v6: 1, lines, disc: DQ.disc, dc: DQ.dc, dd: DQ.dd, cost, net, settled, rem, imp: a0.v6 ? a0.imp || 0 : 0, vt: net, sd: a0.v6 ? a0.sd : undefined, sb: a0.v6 ? a0.sb : undefined, sx: a0.v6 ? a0.sx : undefined, se: a0.v6 ? a0.se : undefined, sc: a0.v6 ? a0.sc : undefined, np: a0.v6 ? a0.np : undefined, other: trimToLength(a.other, 2000), note: trimToLength(a.note, 3000), day: first, visits: [], vt0: a0.v6 ? undefined : (a0.vt != null ? a0.vt : undefined), gd: cleanFileWideDiscount(a.gd), msgs: cleanPaperFileNotes(a.msgs) }; /* arc10 */
  delete arc.vt0; if (arc.sd === undefined) { delete arc.sd; delete arc.sb; } ['sx', 'se', 'sc', 'np'].forEach(k => { if (arc[k] === undefined) delete arc[k]; });
  const restate = !o || !a0.v6 || old.settled !== settled || old.rem !== rem; /* the statement of the file is new or changed: it speaks of the balance of this moment */
  const own = restate && d ? await countPaperCourseSiteMoney(db, o, d) : 0;
  const sessions = buildPaperSessions(lines, now, h.doc);
  let money = describePaperMoneyChange(old, { cost, dc: DQ.dc, dd: DQ.dd, settled, rem }); if (pc.add + pc.upd + pc.del) { const amounts = L => ' (' + L.slice(0, 5).join('؛ ') + (L.length > 5 ? '؛ …' : '') + ')'; /* the amounts stand in the history line: added, before ← after, removed */
    money = [money, 'پرداخت‌های قبلی: ' + [pc.add ? pc.add + ' افزوده' + amounts(said.add) : '', pc.upd ? pc.upd + ' ویرایش' + amounts(said.upd) : '', pc.del ? pc.del + ' حذف' + amounts(said.del) : ''].filter(Boolean).join('، ')].filter(Boolean).join(' · '); }
  if (o) { /* edit: patient data, treatment lines, money; sessions done later on the site stay */
    const ph0 = String((d.h || {}).phone || ''); d.h = Object.assign(d.h || {}, h, { arc: 1 }); if (!h.pfile) delete d.h.pfile;
    const a8 = await changePaperFileStage(db, o, a0, a, lines, h, who, now, td); if (a8.err) return { ok: false, error: a8.err }; d.arc = Object.assign(arc, { at: a0.at || now, by: a0.by || '', upd: now, updBy: who, open: a8.open, type: a8.type, stage: a8.stage });
    const sg0 = parseJsonOr(o.surg, null), keep = ((sg0 && sg0.sessions) || []).filter(x => x && !x.arc);
    const all = sessions.concat(keep).sort((p, q) => String(p.at) < String(q.at) ? -1 : 1).map((x, i) => Object.assign(x, { n: i + 1 }));
    let sg = null; if (all.length) { sg = Object.assign({ planned: 0, actual: 0, diff: 0 }, sg0 || {}, { sessions: all, arc: 1 });
      if (!keep.length || String(a8.stage || '') !== String(a0.stage || '')) { /* a surgery recorded on the site keeps its own end (unless the stage itself is changed here, as the queue then is) and discharge */ sg.finished = (a8.open && a8.stage === 'impw') ? false : (a0.stage === 'impw' ? true : (sg0 ? sg0.finished !== false : true)); /* arc9 */ }
      sg.lastDay = all.map(x => tehranDay(x.at) || String(x.at).slice(0, 10)).sort().pop();
      if (!keep.length) { if (!sg.finishedAt) sg.finishedAt = sg.lastDay + 'T12:00:00Z'; if (!sg.dis) sg.dis = { at: now, by: who, care: false, note: 'بایگانی (پرونده‌ی کاغذی)' }; } }
    await db.batch([db.prepare('UPDATE plans SET name=?, nid=?, data=?, surg=?, surgN=?, updatedAt=? WHERE id=?').bind(h.name, h.nid, JSON.stringify(d), sg ? JSON.stringify(sg) : '', all.length, now, o.id), ...pops, bumpQueueVersion(db)]);
    if (!d.fx4c) await db.prepare('UPDATE plans SET total=? WHERE id=?').bind(net, o.id).run();
    await syncPaperFileBalance(db, o.id, restate, own); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
    try { if (ph0 !== String(h.phone || '')) await syncPatientPhone(db, o.id, ph0); } catch (e) { console.error('phSync arc6', e && e.message); }
    return { ok: true, id: o.id, edit: 1, money, kept };
  }
  const open = !!a.open, type = PROSTHESIS_TYPES.includes(a.type) ? a.type : 'fix', P = getProsthesisPath(type);
  let st = String(a.stage || ''), task = '', mo = 0;
  if (open) { if (PAPER_WAITING_STAGES[st]) { [task, mo] = PAPER_WAITING_STAGES[st]; st = P.includes('heal') ? 'heal' : P[0]; } else if (!P.includes(st) || st === 'done') return { ok: false, error: 'مرحله‌ی فعلی درمان را انتخاب کنید.' }; }
  const last = lines.map(l => l.day).sort().pop() || td;
  let due = isDay(a.due) ? a.due : (task === 'suture' ? addDays(14, last) : addMonths(mo || 3, last)); if (due < td) due = td; /* never overdue on the day it is entered */
  const data = { h: Object.assign({}, h, { arc: 1, date: formatJalaliDate(first) }), arc: Object.assign(arc, { at: now, by: who, open, type, stage: open ? String(a.stage || '') : '' }), s: {}, status: 'confirmed', updatedAt: now };
  if (!h.pfile) delete data.h.pfile;
  const surg = sessions.length ? { sessions, finished: true, finishedAt: last + 'T12:00:00Z', lastDay: last, planned: 0, actual: 0, diff: 0, arc: 1, dis: { at: now, by: who, care: false, note: 'بایگانی (پرونده‌ی کاغذی)' } } : null;
  const row = { id: pid, name: h.name, nid: h.nid, status: 'confirmed', jalali: formatJalaliDate(first), total: net, edits: 0, createdAt: now, updatedAt: now, queue: surg ? 'surgdone' : 'done', queuedAt: now, doneAt: now, doneDay: td,
    data: JSON.stringify(data), surg: surg ? JSON.stringify(surg) : '', surgN: sessions.length, surgAt: surg ? now : '' };
  const pros = open ? { type, stage: st, at: now, ready: '', arc: 1, log: [{ k: st, at: now, by: who, note: 'ورود از پرونده‌ی کاغذی (بایگانی)؛ ادامه‌ی درمان' }] }
    : { type, stage: 'done', at: now, arc: 1, log: [{ k: 'done', at: now, by: who, note: 'پرونده‌ی کاغذی؛ درمان قبلاً تمام شده' }] };
  const ops = [putRow(db, row), db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pros), pid), ...pops, bumpQueueVersion(db)];
  if (task) ops.push(taskIns(db, row, task, due, task === 'book' ? 'cont' : lines.filter(l => l.k === 'imp').flatMap(l => l.teeth).join(','), h.phone));
  if (task === 'book') { ops.push(db.prepare("UPDATE plans SET queue='surgpart' WHERE id=?").bind(pid)); if (surg) ops.push(db.prepare("UPDATE plans SET surg=json_set(surg,'$.finished',json('false')) WHERE id=?").bind(pid)); } /* arc9: the rest of the surgery is still to come */
  await db.batch(ops);
  await syncPaperFileBalance(db, pid, restate); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
  return { ok: true, id: pid, money };
}
async function getPaperFileOptions(db) {
  await initFinance(db);
  const { results } = await db.prepare(`SELECT name FROM fin_payee WHERE kind='doctor' AND active=1 ORDER BY ord, name`).all();
  return { ok: true, docs: results.map(r => r.name), def: { unc: 500000, heal: 160000 } };
}

/* saves a paper file; a save refused because of a likely duplicate says who the other patients are */
async function savePaperFile(db, req, role) {
  /* newId: the id the page gave this new file; when an earlier press already stored it (its answer was lost) this press edits that file */
  if (req) { req._again = !req.id && parseNewPaperFileId(req.newId) && (await getRow(db, req.newId)) ? 1 : 0; if (req._again) req.id = req.newId; }
  const r = await savePaperFileWithFollowUps(db, req, role);
  await describeDuplicateFiles(db, req, r);
  return r;
}
/* the amounts are digits only (checked first); the kind of the file (complete / only implant / only prosthesis) is stored with it */
async function savePaperFileOfKind(db, req, role) {
  { const a = (req && req.arc) || {};
    const e = findAmountError(a.pays, 'پرداخت') || getAmountError(a.rem, 'مانده‌ی بدهی') || (Array.isArray(a.lines) ? a.lines.map(l => l && getAmountError(l.price, 'تعرفه')).find(Boolean) : '') || '';
    if (e) return { ok: false, error: e }; }
  const a = req && req.arc && typeof req.arc === 'object' ? req.arc : null, only = a && ['i', 'p'].includes(a.only) ? a.only : '';
  if (a && only && Array.isArray(a.lines)) { const N = only === 'i' ? KINDS_BARRED_IMPLANT_ONLY : KINDS_BARRED_PROSTHESIS_ONLY; const bad = a.lines.find(l => l && N[l.k]); /* «فقط پروتز»: the page sends no implant line for All on X / overdenture */
    if (bad) return { ok: false, error: (only === 'i' ? 'فقط ایمپلنت' : 'فقط پروتز') + ': درمان «' + bad.k + '» در این نوع درمان نیست.' }; }
  const r = await savePaperFileWithStock(db, req, role);
  if (r && r.ok && r.id && a) { try { const o = await getRow(db, r.id); if (o) { const d = parseJsonOr(o.data, {}) || {}; d.arc = d.arc || {}; d.h = d.h || {};
    const was = d.arc.only || ''; d.arc.only = only; if (only === 'i') { d.h.iOnly = 1; delete d.h.pOnly; } else if (only === 'p') { d.h.pOnly = 1; delete d.h.iOnly; } else { delete d.h.iOnly; delete d.h.pOnly; }
    if (was !== only || only) await db.batch([db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(d), o.id), bumpQueueVersion(db)]); } } catch (e) { console.error('m2 only', e && e.message); } }
  return r;
}
/* the save, then what it starts: the re-implant booking of a failed implant and the next stage of an open file (examination / follow-up) */
async function savePaperFileWithFollowUps(db, req, role) {
  const a = req && req.arc && typeof req.arc === 'object' ? req.arc : null; if (!a || !a.v6) return savePaperFileOfKind(db, req, role);
  const td = tehranDay(), sub = a.open && PAPER_FOLLOW_UP_STAGES[a.stage] ? String(a.stage) : '';
  const id0 = trimToLength(req.id, 80), o0 = id0 ? await getRow(db, id0) : null, d0 = o0 ? (parseJsonOr(o0.data, {}) || {}) : {}, a0 = d0.arc || {}, sub0 = a0.sub && a0.sub.k ? a0.sub : null;
  let sdue = '';
  if (sub) { sdue = isDay(a.due) ? a.due : ''; if (!sdue) return { ok: false, error: 'تاریخ ' + PAPER_FOLLOW_UP_STAGES[sub][1] + ' را درست بزنید.' };
    if (sdue < td && !(sub0 && sub0.k === sub && sub0.due === sdue)) return { ok: false, error: 'تاریخ ' + PAPER_FOLLOW_UP_STAGES[sub][1] + ' نمی‌تواند گذشته باشد.' }; }
  const oldL = {}; (Array.isArray(a0.lines) ? a0.lines : []).forEach(l => { if (l && l.k === 'ifail') oldL[l.id] = l; });
  let req2 = req;
  if (sub) { const a2 = Object.assign({}, a); if (o0) { delete a2.open; delete a2.type; delete a2.stage; delete a2.due; } else { a2.open = false; a2.stage = ''; a2.due = ''; } req2 = Object.assign({}, req, { arc: a2 }); }
  const r = await savePaperFileOfKind(db, req2, role); if (!r || !r.ok || !r.id) return r;
  try { const o = await getRow(db, r.id); if (!o) return r; const d = parseJsonOr(o.data, {}) || {}, arc = d.arc || (d.arc = {}), h = d.h || {}, who = trimToLength(req.by, 60) || '', now = nowIso(), ops = []; let ch = false;
    const shut = (tid, note) => db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=? AND done=0').bind(now, note, String(tid));
    const seen = {}, redone = (l, L) => (l.teeth || []).length > 0 && l.teeth.every(t => (L || []).some(x => (x.k === 'reimp' || x.ri > 0) && x.day > l.day && (x.teeth || []).includes(t))); /* a later «کاشت مجدد» line covers its teeth: no follow-up is left */
    (Array.isArray(arc.lines) ? arc.lines : []).forEach(l => { if (!l || l.k !== 'ifail') return; seen[l.id] = 1; const ol = oldL[l.id], rd = redone(l, arc.lines);
      if (ol && Number(ol.rm || 0) === Number(l.rm || 0) && ol.day === l.day && (ol.teeth || []).join() === (l.teeth || []).join() && (rd || !redone(ol, a0.lines))) { if (ol.rmT) { l.rmT = ol.rmT; l.rmDue = ol.rmDue; ch = true; if (rd) ops.push(shut(ol.rmT, 'کاشت دوباره انجام شد')); } return; }
      if (ol && ol.rmT) ops.push(shut(ol.rmT, 'جایگزین با ویرایش پرونده‌ی جا مانده'));
      if (l.rm && !rd) { let due = addMonths(l.rm, l.day); if (due < td) due = td; const tid = uuid();
        ops.push(db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',?,?,?,?)').bind(tid, o.id, o.name || '', trimToLength(h.phone, 30), 'book', due, 'کاشت دوباره — دندان ' + (l.teeth || []).map(toFdiToothNumber).join('، ') + ' · ' + toPersianDigits(l.rm) + ' ماه بعد از فیلد شدن (پرونده‌ی جا مانده)', who, now, 'reimp'));
        l.rmT = tid; l.rmDue = due; ch = true; } });
    Object.values(oldL).forEach(ol => { if (!seen[ol.id] && ol.rmT) ops.push(shut(ol.rmT, 'ردیف «فیلد شدن ایمپلنت» از پرونده حذف شد')); });
    if (sub) { const same = sub0 && sub0.k === sub && sub0.due === sdue;
      if (!same) { ops.push(closeTasks(db, o.id, ['aexam', 'afup'], 'جایگزین با ویرایش پرونده‌ی جا مانده')); ops.push(taskIns(db, { id: o.id, name: o.name }, PAPER_FOLLOW_UP_STAGES[sub][0], sdue, 'پرونده‌ی جا مانده', h.phone)); }
      arc.sub = same ? sub0 : { k: sub, due: sdue, at: now, by: who }; ch = true; }
    else if (sub0) { if (a.open === undefined) { arc.sub = sub0; ch = true; } else { ops.push(closeTasks(db, o.id, ['aexam', 'afup'], 'مرحله‌ی بعدی بیمار در پرونده‌ی جا مانده عوض شد')); } }
    if (ch) ops.unshift(db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(d), o.id));
    if (ops.length) { ops.push(bumpQueueVersion(db)); await db.batch(ops); }
  } catch (e) { console.error('m29 arc6Save', e && e.message); }
  return r;
}
