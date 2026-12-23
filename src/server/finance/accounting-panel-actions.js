const XL3_LITE = { finInvSave: 1, finSuggest: 1, finInvList: 1, finCatalog: 1, finXlForm: 1, finXlWork: 1 };
/* who may do what in the accounting panel */
const FIN_READ = { finCatalog: 1, finInvList: 1, finSuggest: 1, finJournal: 1, finTrial: 1, finLedger: 1, finParties: 1, finPayee: 1, finStatements: 1, finDash: 1, finProfit: 1, finXl: 1, finXlForm: 1, finXlSheet: 1, finBudget: 1, finTax: 1, finPayroll: 1, finChqoList: 1 };
const FIN_WRITE = { finCatSave: 1, finInvSave: 1, finInvVoid: 1, finMove: 1, finChqo: 1, finDocVoid: 1, finRec: 1, finPayrollSave: 1, finSync: 1 };
/* layers: xl3 (accounting panel dispatcher) + m35 (the manager may save services and doctor tariffs: finCatSave with t svc / fees, before the role checks) */
async function finHandle(db, req, role) {
  if (role === 'manager' && req && req.action === 'finCatSave' && (req.t === 'svc' || req.t === 'fees')) { await finInit(db); return finCatSave(db, req); }
  await finInit(db);
  const a = req.action;
  if ((role === 'staff' || role === 'consultant') && !XL3_LITE[a]) return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (role === 'surgery' && a !== 'finXlWork' && a !== 'finCatalog') return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (!['staff', 'consultant', 'surgery', 'accountant', 'manager'].includes(role)) return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (role === 'manager' && FIN_WRITE[a]) return { ok: false, error: 'ورود مدیر فقط برای دیدن گزارش‌هاست.' };
  if (a === 'finXlForm' || a === 'finXlSheet') FIN_SYNC_AT = 0; /* they compare the payments of the day with the ledger: a payment recorded a moment ago must be posted first */
  if (FIN_READ[a] && a !== 'finCatalog' && a !== 'finSuggest') await finSync(db, false);
  switch (a) {
    case 'finSync': await finSync(db, true); return { ok: true };
    case 'finCatalog': { const r = await finCatalog(db); if (role !== 'accountant' && role !== 'manager') { r.fees = []; r.emps = []; r.accs = []; r.costs = []; r.users = []; } return r; }
    case 'finCatSave': return finCatSave(db, req);
    case 'finSuggest': { const r = await finSuggest(db, req); if (role === 'manager' && r && r.ok && r.patient) { r.patient.phone = ''; r.patient.nid = ''; } if (role !== 'accountant' && role !== 'manager' && r && Array.isArray(r.lines)) r.lines.forEach(l => { if (l) [l.wku, l.wkf].forEach(A => { if (Array.isArray(A)) A.forEach(u => { delete u.f; delete u.g; (Array.isArray(u.hu) ? u.hu : []).forEach(x => { delete x.f; delete x.g; }); }); /* W18: hu too */ }); }); /* audit2 money W9: the shares only for the accountant / manager (W17: wkf and g too) */ return r; }
    case 'finInvSave': return finInvSave(db, req && req.by === 'خودکار' ? Object.assign({}, req, { by: role === 'staff' ? 'منشی' : role === 'consultant' ? 'مشاور' : 'حسابدار' }) : req, role); /* audit2 money W1: only the server itself writes «خودکار» (xlAuto) */
    case 'finInvVoid': return fx4InvVoid(db, req);
    case 'finInvList': return finInvList(db, req, role);
    case 'finMove': return once(db, req.sendId, () => finMove(db, req), 'finMove');
    case 'finChqo': return req.op === 'new' ? once(db, req.sendId, () => finChqo(db, req), 'finChqo') : finChqo(db, req);
    case 'finChqoList': { const r = await db.prepare(`SELECT c.*, b.name bname FROM fin_chqo c LEFT JOIN fin_bank b ON b.id=c.bank ORDER BY c.due DESC LIMIT 3000`).all(); const p = await db.prepare(`SELECT * FROM pays WHERE kind='chq' AND st<>'del' ORDER BY due DESC LIMIT 5000`).all(); return { ok: true, out: r.results, in: p.results }; }
    case 'finDocVoid': return finDocVoid(db, req);
    case 'finRec': return finRec(db, req);
    case 'finJournal': return finJournal(db, req);
    case 'finTrial': return finTrial(db, req);
    case 'finLedger': return finLedger(db, req);
    case 'finParties': return finParties(db, req);
    case 'finPayee': return finPayee(db, req);
    case 'finStatements': return finStatements(db, req);
    case 'finDash': return finDash(db, req);
    case 'finProfit': return finProfit(db, req);
    case 'finXl': return finXl(db, req);
    case 'finXlForm': return finXlForm(db, req, role);
    case 'finXlWork': return req.op === 'add' ? once(db, req.sendId, () => finXlWork(db, req, role), 'finXlWork') : finXlWork(db, req, role);
    case 'finXlSheet': if (role !== 'accountant' && role !== 'manager') return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' }; return finXlSheet(db, req);
    case 'finBudget': if (role === 'manager' && req.op === 'save') return { ok: false, error: 'ورود مدیر فقط برای دیدن گزارش‌هاست.' }; return finBudget(db, req);
    case 'finTax': return finTax(db, req);
    case 'finPayroll': return finPayroll(db, req);
    case 'finPayrollSave': return finPayrollSave(db, req);
  }
  return { ok: false, error: 'عملیات ناشناخته' };
}
