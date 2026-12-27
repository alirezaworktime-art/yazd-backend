/* the change log of the manager: which actions are written to it, and its list */
const AUDIT_SKIP = { referralNeeds: 1, discGross: 1, events: 1, pdfFull: 1, posList: 1, refundList: 1, finXl: 1, finXlForm: 1, arc6Meta: 1, m14Cat: 1, finXlSheet: 1, lab4Pats: 1, lab4Find: 1, labOrder: 1, labRet: 1, mgrReport: 1, invReport: 1, finCatalog: 1, finInvList: 1, finSuggest: 1, finJournal: 1, finTrial: 1, finLedger: 1, finParties: 1, finPayee: 1, finStatements: 1, finDash: 1, finProfit: 1, finTax: 1, finPayroll: 1, finChqoList: 1, finSync: 1, intakeGet: 1, intakeSubmit: 1, rxGet: 1, winback: 1, attMe: 1, attReport: 1, perf: 1, cashDay: 1, accReport: 1, ping: 1, list: 1, get: 1, queue: 1, apptList: 1, prosList: 1, labList: 1, invGet: 1, stats: 1, fileGet: 1, userList: 1, auditList: 1, backup: 1, patient: 1, import: 1, pwSharedGet: 1, surgEditList: 1, m43Get: 1, m51Dup: 1, m52SurgDisc: 1, m54Pat: 1, m57Sms: 1, depDay: 1, rcp1Dup: 1, nt3: 1, cl15ChqGet: 1, mktList: 1 };
/* actions that both show and change something: only these operations ('' = none sent) just show it and are not logged; any other one is */
const AUDIT_READ_ONLY_OPS = { m1Rep: ['', 'drRep', 'drMap', 'ptInfo', 'ptTrash'], inv3: ['', 'list', 'consign', 'assets', 'assetLog', 'kits', 'kitlog', 'gen', 'chart', 'loans'], invCat: ['', 'list'], hlReturn: ['info'], rcmJoint: ['find', 'bal'],
  td1Reshare: ['', 'dry'], finXlWork: ['', 'list'], finBudget: [''], fxNote: ['', 'list'], fxFile: ['next'] };
/* auditLog: the change log. Reads of the lab cartable are not logged; a change by the lab / the manager in the lab carries the person and the step.
   The row is written through wrapDbWithAuthorStamp, which adds who recorded it. */
async function auditLog(db, req, out) {
  db = wrapDbWithAuthorStamp(db, req);
  if (req && req._role) {
    const a = req.action, lab = req._role === 'lab' || req._role === 'manager';
    if (a === 'lab5' && LAB_READ_ONLY_OPS[String(req.op || '')]) return;
    if (lab && (a === 'lab5' || a === 'labStep' || a === 'labStart' || a === 'lab4New' || a === 'labSet' || (a === 'labFile' && ['begin', 'del'].includes(req.op)) || (a === 'labDefs' && (req.op || 'get') !== 'get'))) {
      if (!out || out.ok === false || out.same || out.stale) return;
      const w = await getLabEventActor(db, req), s = {}, put = (k, v) => { if (v !== undefined && v !== null && v !== '') s[k] = v; };
      put('op', trimToLength(req.op, 20)); put('st', trimToLength(req.st, 20));
      if (req.sid) { const st = await db.prepare('SELECT dname, idx FROM lab_step WHERE id=?').bind(String(req.sid)).first(); put('step', st ? st.dname : ''); put('stepNo', st ? st.idx + 1 : ''); }
      put('note', trimToLength(req.text || req.note || req.reason, 80)); put('uid', trimToLength(req.uid, 40)); put('dept', trimToLength(req.dept, 10)); put('box', trimToLength(req.box, 10)); put('file', a === 'labFile' ? trimToLength(req.name, 60) : '');
      if (req.x && req.x.name) put('name', trimToLength(req.x.name, 60)); if (req.order && typeof req.order === 'object') put('teeth', (req.order.teeth || []).length); if (req.wt) put('wt', trimToLength(req.wt, 10)); if (req.from !== undefined && req.from !== '') put('from', trimToLength(req.from, 4));
      const target = trimToLength(req.lid || req.id || req.fid || (out && out.id) || '', 60);
      await db.prepare('INSERT INTO audit (at,user,role,action,target,info,ip) VALUES (?,?,?,?,?,?,?)').bind(nowIso(), trimToLength(w.name, 60), req._role, trimToLength(a, 30), target, JSON.stringify(s).slice(0, 700), trimToLength(req._ip, 60)).run();
      return;
    }
  }
  if (!req || !req._role || AUDIT_SKIP[req.action] || (AUDIT_READ_ONLY_OPS[req.action] || []).includes(String(req.op || '')) || (req.action === 'invPo' && !['new', 'cancel'].includes(req.op)) || (req.action === 'invFin' && req.op !== 'costSave') || (req.action === 'labFile' && !['begin', 'del'].includes(req.op)) || (req.action === 'labDefs' && (req.op || 'get') === 'get') || (req.action === 'm54Close' && req.op === 'check') || (req.action === 'settings' && !(req.settings && typeof req.settings === 'object'))) return;
  if (!out || out.ok === false || out.same || out.stale) return;
  const s = {}, put = (k, v) => { if (v !== undefined && v !== null && v !== '') s[k] = v; };
  ['stage', 'st', 'type', 'n', 'rep', 'kind', 'undo', 'next', 'note', 'actual', 'planned', 'finish', 'doc'].forEach(k => put(k, typeof req[k] === 'string' ? req[k].slice(0, 80) : req[k]));
  if (req.pay && typeof req.pay === 'object') put('pay', { kind: req.pay.kind, part: req.pay.part, amount: req.pay.amount, due: req.pay.due });
  if (req.appt && typeof req.appt === 'object') put('appt', { name: trimToLength(req.appt.name, 40), day: req.appt.day, time: req.appt.time, kind: req.appt.kind });
  { const P = Array.isArray(req.pays) ? req.pays : req.arc && typeof req.arc === 'object' && Array.isArray(req.arc.pays) ? req.arc.pays : null; /* the paper form sends its earlier payments inside arc */
    if (P) put('pays', { n: P.length, sum: P.reduce((a, p) => a + (Number(p && p.amount) || 0), 0) }); }
  if (req.patient && typeof req.patient === 'object') put('patient', trimToLength(req.patient.name, 60));
  if (req.record && req.record.data && req.record.data.h) put('patient', trimToLength(req.record.data.h.name, 60));
  if (req.order && typeof req.order === 'object') put('teeth', (req.order.teeth || []).length);
  /* store actions, also inv3 (consigned receipts and settlements, loans, assets, kits): with their operation, price and supplier; an asset with its number, price and status */
  if (/^inv([A-Z]|3$)/.test(String(req.action))) { put('price', req.price); put('invNo', trimToLength(req.inv, 40)); put('day', req.day); put('sup', trimToLength(req.sup, 60));
    if (req.r && typeof req.r === 'object') put('recv', { sup: trimToLength(req.r.sup, 60), inv: trimToLength(req.r.inv, 40), day: req.r.day, po: trimToLength(req.r.po, 60), lines: Array.isArray(req.r.lines) ? req.r.lines.length : 0, total: out && out.total });
    if (req.c && typeof req.c === 'object') put('count', { lines: Array.isArray(req.c.lines) ? req.c.lines.length : 0, diff: out && out.diff });
    if (req.po && typeof req.po === 'object') put('po', { sup: trimToLength(req.po.sup, 60), lines: Array.isArray(req.po.lines) ? req.po.lines.length : 0, no: out && out.no }); if (req.op) put('op', trimToLength(req.op, 20));
    if (req.s && typeof req.s === 'object') put('supName', trimToLength(req.s.name, 60)); if (Array.isArray(req.rows)) put('rows', req.rows.length);
    if (req.a && typeof req.a === 'object') put('asset', { no: trimToLength((out && out.no) || req.a.no, 30), price: parseIntegerOrZero(req.a.price), st: trimToLength(req.a.st, 10) }); }
  if (req.action === 'm1Rep') put('op', trimToLength(req.op, 20)); /* deleting / restoring a file, the drug code, the mapping table */
  if (req.action === 'lab5') { put('op', trimToLength(req.op, 20)); if (req.lid) put('lid', trimToLength(req.lid, 60)); if (req.reason) put('reason', trimToLength(req.reason, 80)); if (req.amount) put('amount', trimToLength(req.amount, 20)); if (req.x && req.x.name) put('name', trimToLength(req.x.name, 60)); }
  if (req.file && typeof req.file === 'object') put('file', { kind: req.file.kind, name: trimToLength(req.file.name, 60) });
  if (req.settings && typeof req.settings === 'object') put('settings', Object.keys(req.settings).slice(0, 20));
  if (req.action === 'm43Apply') { put('note', trimToLength(out.note, 200)); put('from', isDay(req.from) ? req.from : ''); put('to', isDay(req.to) ? req.to : ''); put('n', out.changed); } /* the mass re-pricing: count and totals before / after */
  if (req.action === 'finInvSave' && out) { put('total', { from: out.was, to: out.total }); put('net', { from: out.wasNet, to: out.net }); put('day', req.inv && req.inv.day); } /* audit2 #4 (+ review: what the patient owes): the invoice total and net before (null: new) and after */
  if (req.action === 'surgSave' && out && out[SURGERY_COST_RESULT]) { put('actual', out[SURGERY_COST_RESULT].actual); if (out[SURGERY_COST_RESULT].est) put('est', 1); } /* audit2 M1 review: the surgery cost the server stored, not the tablet's */
  if (['m50PayMode', 'pl10Brand', 'q7Plan'].includes(req.action) || (req.action === 'queueUpdate' && out.type)) put('total', { from: out.was, to: out.total }); /* fa1 J: the plan total before and after */ if (req.action === 'q7Plan' && out.q7old) put('q7old', 1); /* L-old-plan-choice: the amounts came from reception's page */
  if (out && out.pay && typeof out.pay === 'object') put('payRow', out.pay);
  if (req.u && typeof req.u === 'object') put('user', { name: trimToLength(req.u.name, 40), role: req.u.role, active: req.u.active, pw: req.u.pw ? 'تغییر کرد' : undefined });
  const target = trimToLength(req.id || req.lid || req.aid || req.pid || req.fid || (req.record && req.record.id) || (out && out.id) || '', 60);
  if (Math.random() < 0.01) await db.prepare('DELETE FROM audit WHERE at < ?').bind(new Date(Date.now() - 400 * 864e5).toISOString()).run();
  await db.prepare('INSERT INTO audit (at,user,role,action,target,info,ip) VALUES (?,?,?,?,?,?,?)').bind(nowIso(), req._user ? req._user.name : '', req._role, trimToLength(req.action, 30), target, JSON.stringify(s).slice(0, 700), trimToLength(req._ip, 60)).run();
}
async function auditList(db, req) {
  const lim = Math.min(500, Math.max(20, Number(req.limit) || 200)), w = [], a = [];
  if (isDay(req.from)) { w.push('a.at >= ?'); a.push(getTehranDayStartIso(req.from)); }
  if (isDay(req.to)) { w.push('a.at < ?'); a.push(getTehranDayStartIso(addDays(1, req.to))); }
  if (req.user) { w.push('a.user = ?'); a.push(trimToLength(req.user, 60)); }
  if (req.act) { w.push('a.action = ?'); a.push(trimToLength(req.act, 30)); }
  if (req.before) { w.push('a.n < ?'); a.push(Number(req.before) || 0); }
  const { results } = await db.prepare(`SELECT a.*, COALESCE(p.name, l.name, ap.name, pp.name, fp.name, '') AS pname FROM audit a LEFT JOIN plans p ON p.id=a.target LEFT JOIN labs l ON l.id=a.target LEFT JOIN appts ap ON ap.id=a.target LEFT JOIN pays py ON py.id=a.target LEFT JOIN plans pp ON pp.id=py.plan LEFT JOIN files f ON f.id=a.target LEFT JOIN plans fp ON fp.id=f.plan ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY a.n DESC LIMIT ${lim}`).bind(...a).all();
  /* who recorded the row, from its attribution stamp */
  try { results.forEach(a => { const t = formatAuthorStamp(a.wrec); if (t) { a.who = t; a.wk = (parseJsonOr(a.wrec, {}) || {}).k || ''; } }); } catch (e) { }
  return { ok: true, items: results };
}

/* ---- the audit table: lab rows carry the person and the step (shared password = «رمز مشترک لاب»); reads are not logged ---- */
const LAB_READ_ONLY_OPS = { boot: 1, list: 1, opts: 1, bstats: 1, macs: 1, moein: 1, agg: 1, facs: 1, facGet: 1, invGet: 1, ledger: 1, balances: 1, report: 1, files: 1, boxes: 1, ev: 1, acctUse: 1, procUse: 1, migProp: 1, seen: 1 };
