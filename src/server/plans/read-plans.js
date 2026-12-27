/* reading plans: the row of a plan, the plan list, one plan for a role or for the PDF */
const PLAN_COLUMNS = ['id', 'name', 'nid', 'status', 'jalali', 'total', 'emailStatus', 'emailError', 'emailTo', 'emailedAt',
  'fileId', 'fileName', 'edits', 'createdAt', 'updatedAt', 'data', 'queue', 'queuedAt', 'doneAt', 'consultAt', 'doneDay',
  'surg', 'surgN', 'surgAt', 'settle'];
const getRow = (db, id) => db.prepare('SELECT * FROM plans WHERE id=?').bind(String(id || '')).first();
function putRow(db, o) {
  const v = PLAN_COLUMNS.map(c => o[c] === undefined || o[c] === null ? '' : (c === 'total' || c === 'edits' || c === 'surgN' ? Number(o[c]) || 0 : String(o[c])));
  return db.prepare(`INSERT INTO plans (${PLAN_COLUMNS.join(',')}) VALUES (${PLAN_COLUMNS.map(() => '?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${PLAN_COLUMNS.filter(c => c !== 'id').map(c => c + '=excluded.' + c).join(',')}`).bind(...v);
}
/* the rows of the files list, kept until a write (every column of the query is in the index plans_list2) */
async function readPlanListRows(db) {
  /* perf2 */ const k0 = ((await kvGet(db, 'qver')) || '') + '|' + JSON.stringify(await db.prepare('SELECT COUNT(*) n, MAX(updatedAt) u FROM plans').first());
  if (!(PLAN_LIST_CACHE.r && PLAN_LIST_CACHE.k === k0 && Date.now() - PLAN_LIST_CACHE.t < 30000)) PLAN_LIST_CACHE = { k: k0, t: Date.now(), r: (await db.prepare(`SELECT ${PLAN_COLUMNS.filter(c => c !== 'data' && c !== 'surg').join(',')}, CASE WHEN json_valid(data) THEN COALESCE(NULLIF(json_extract(data,'$.h.file'),''), json_extract(data,'$.h.pfile')) END fno, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.phone') END phone, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.arc') END arc, CASE WHEN json_valid(pros) THEN json_extract(pros,'$.stage') END pst FROM plans WHERE typeof(id)<>'' ORDER BY +updatedAt DESC, rowid DESC`).all()).results };
  return PLAN_LIST_CACHE.r;
}
async function listPlans(db, role) {
  const results = (await readPlanListRows(db)).map(r => Object.assign({}, r));
  if (role === 'surgery') results.forEach(r => { r.total = 0; });
  if (role === 'manager') results.forEach(r => { r.nid = ''; r.phone = ''; });
  return { ok: true, items: results };
}
const PDF_ROLES = { staff: 1, doctor: 1, consultant: 1, surgery: 1, manager: 1, accountant: 1 };
async function getPlanForFullPdf(db, id, role) {
  if (!PDF_ROLES[role]) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
  const r = await getPlanForRole(db, id, role);
  if (r.ok && r.data && (role === 'surgery' || role === 'doctor')) r.data = hideMoney(r.data, role, true);
  /* pdf2: the consent page of the full PDF carries the signature and fingerprint wherever get gives them (get hides them from surgery) */
  if (r.ok) { r.tok = ''; r.link = false; if (role === 'surgery' || role === 'doctor') { r.pays = []; r.total = 0; r.refunds = []; r.nofin = 1; } }
  return r;
}
async function getPlanForRole(db, id, role) {
  const r = await readPlanDetails(db, id);
  if (!BALANCE_VIEW_ROLES[role]) delete r.deposit;
  if (r.ok && role === 'surgery') { r.pays = []; r.refunds = []; r.tok = ''; r.sign = ''; r.fprint = ''; r.fprintF = ''; r.link = false; r.total = 0; }
  if (r.ok && role === 'doctor') { r.pays = []; r.refunds = []; r.tok = ''; r.link = false; }
  if (r.ok && (role === 'surgery' || role === 'doctor') && r.data) r.data = hideMoney(r.data, role);
  if (r.ok && (role === 'surgery' || role === 'doctor') && r.data && r.data.arc && Array.isArray(r.data.arc.visits)) r.data.arc.visits = r.data.arc.visits.map(v => Object.assign({}, v, { cost: 0, paid: 0 }));
  if (r.ok && role === 'manager') { if (r.data && r.data.h) { r.data.h.phone = ''; r.data.h.nid = ''; } (r.appts || []).forEach(a => { a.phone = ''; }); r.tok = ''; r.link = false; }
  return addFileRecorders(db, r);
}
async function readPlanDetails(db, id) {
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این فرم پیدا نشد.' };
  const [t, py, lb, ap] = await db.batch([db.prepare('SELECT id, kind, due, done, doneAt, note, info FROM tasks WHERE plan=? ORDER BY due').bind(o.id),
    db.prepare('SELECT * FROM pays WHERE plan=? ORDER BY at').bind(o.id), db.prepare('SELECT * FROM labs WHERE plan=? ORDER BY created').bind(o.id),
    db.prepare(`SELECT ${APPT_COLS} FROM appts WHERE plan=? ORDER BY day, time`).bind(o.id)]);
  const fl = await db.prepare('SELECT id, kind, name, mime, size, thumb, note, at, by FROM files WHERE plan=? AND del=0 ORDER BY at').bind(o.id).all();
  const rf = await db.prepare('SELECT * FROM refunds WHERE plan=? ORDER BY at').bind(o.id).all();
  await initNotesTable(db); const fxn = await listPlanNotes(db, o.id), fxs = getDefaultNoteStage(o, t.results);
  return { ok: true, id: o.id, notes: fxn, ntStage: fxs, refunds: rf.results, data: parseJsonOr(o.data, {}), status: o.status, jalali: o.jalali, emailStatus: o.emailStatus, emailError: o.emailError, pdfName: o.fileName, edits: Number(o.edits) || 0,
    surg: parseJsonOr(o.surg, null), surgN: Number(o.surgN) || 0, settle: o.settle || '', queue: o.queue || '', photo: o.photo || '',
    createdAt: o.createdAt || '', updatedAt: o.updatedAt || '', queuedAt: o.queuedAt || '', surgAt: o.surgAt || '', doneAt: o.doneAt || '', total: Number(o.total) || 0, files: fl.results, tasks: t.results,
    pays: py.results, deposit: describeDepositState(o, py.results), labs: lb.results.map(l => Object.assign({}, l, { data: parseJsonOr(l.data, {}), log: parseJsonOr(l.log, []) })), appts: ap.results,
    pros: parseJsonOr(o.pros, null), uncb: await readUncoverableBases(db, o) /* the bases for the uncovery day: due, healed, failed or done */, lost: parseJsonOr(o.lost, null), link: !!o.tok, tok: o.tok || '', sign: o.sign || '', fprint: o.fprint || '', fprintF: o.fprintF || '' }; /* sig1: fingerprint next to the signature */
}
