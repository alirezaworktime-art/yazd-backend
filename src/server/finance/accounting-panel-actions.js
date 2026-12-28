/* the actions of the accounting panel and which role may call each */
const RECEPTION_FINANCE_ACTIONS = { finInvSave: 1, finSuggest: 1, finInvList: 1, finCatalog: 1, finXlForm: 1, finXlWork: 1 };
/* who may do what in the accounting panel */
const FIN_READ = { finCatalog: 1, finInvList: 1, finSuggest: 1, finJournal: 1, finTrial: 1, finLedger: 1, finParties: 1, finPayee: 1, finStatements: 1, finDash: 1, finProfit: 1, finXl: 1, finXlForm: 1, finXlSheet: 1, finBudget: 1, finTax: 1, finPayroll: 1, finChqoList: 1 };
const FIN_WRITE = { finCatSave: 1, finInvSave: 1, finInvVoid: 1, finMove: 1, finChqo: 1, finDocVoid: 1, finRec: 1, finPayrollSave: 1, finSync: 1 };
/* runs an accounting action; the manager may also save services and doctor tariffs (saveCatalogEntry with t svc / fees, before the role checks) */
async function runFinanceAction(db, req, role) {
  if (role === 'manager' && req && req.action === 'finCatSave' && (req.t === 'svc' || req.t === 'fees')) { await initFinance(db); await correctRecordedInvoicesOnce(db); return saveCatalogEntry(db, req); }
  await initFinance(db); await correctRecordedInvoicesOnce(db);
  const a = req.action;
  if ((role === 'staff' || role === 'consultant') && !RECEPTION_FINANCE_ACTIONS[a]) return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (role === 'surgery' && a !== 'finXlWork' && a !== 'finCatalog') return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (!['staff', 'consultant', 'surgery', 'accountant', 'manager'].includes(role)) return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (role === 'manager' && FIN_WRITE[a]) return { ok: false, error: 'ورود مدیر فقط برای دیدن گزارش‌هاست.' };
  if (a === 'finXlForm' || a === 'finXlSheet') FIN_SYNC_AT = 0; /* they compare the payments of the day with the ledger: a payment recorded a moment ago must be posted first */
  if (FIN_READ[a] && a !== 'finCatalog' && a !== 'finSuggest') await syncVouchers(db, false);
  switch (a) {
    case 'finSync': await syncVouchers(db, true); return { ok: true };
    case 'finCatalog': { const r = await getAccountingCatalog(db); if (role !== 'accountant' && role !== 'manager') { r.fees = []; r.feesSame = []; r.emps = []; r.accs = []; r.costs = []; r.users = []; } return r; }
    case 'finCatSave': return saveCatalogEntry(db, req);
    case 'finSuggest': { const r = await suggestInvoice(db, req); if (role === 'manager' && r && r.ok && r.patient) { r.patient.phone = ''; r.patient.nid = ''; } if (role !== 'accountant' && role !== 'manager' && r && Array.isArray(r.lines)) r.lines.forEach(l => { if (l) [l.wku, l.wkf].forEach(A => { if (Array.isArray(A)) A.forEach(u => { delete u.f; delete u.g; (Array.isArray(u.hu) ? u.hu : []).forEach(x => { delete x.f; delete x.g; }); }); /* W18: hu too */ }); }); /* audit2 money W9: the shares only for the accountant / manager (W17: wkf and g too) */ return r; }
    case 'finInvSave': { const r = await savePersonInvoice(db, req && req.by === 'خودکار' ? Object.assign({}, req, { by: role === 'staff' ? 'منشی' : role === 'consultant' ? 'مشاور' : 'حسابدار' }) : req, role); /* audit2 money W1: only the server itself writes «خودکار» (rebuildAutoInvoice) */
      if (r && r.ok && req.inv) { const w = await settlePostedDiscount(db, String(req.inv.plan || ''), req.by, role); if (w) r.warn = [r.warn, w].filter(Boolean).join(' '); } return r; }
    case 'finInvVoid': { const v = await db.prepare('SELECT plan FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first(), r = await voidInvoiceWithPayments(db, req); if (r && r.ok && v) { const w = await settlePostedDiscount(db, String(v.plan || ''), req.by, role); if (w) r.warn = w; } return r; }
    case 'finInvList': return listInvoices(db, req, role);
    case 'finMove': return runOncePerSendId(db, req.sendId, () => recordMoneyMovement(db, req), 'finMove');
    case 'finChqo': return req.op === 'new' ? runOncePerSendId(db, req.sendId, () => runIssuedChequeOp(db, req), 'finChqo') : runIssuedChequeOp(db, req);
    case 'finChqoList': { const r = await db.prepare(`SELECT c.*, b.name bname FROM fin_chqo c LEFT JOIN fin_bank b ON b.id=c.bank ORDER BY c.due DESC LIMIT 3000`).all(); const p = await db.prepare(`SELECT * FROM pays WHERE kind='chq' AND st<>'del' ORDER BY due DESC LIMIT 5000`).all(); return { ok: true, out: r.results, in: p.results }; }
    case 'finDocVoid': return voidVoucher(db, req);
    case 'finRec': return markLineReconciled(db, req);
    case 'finJournal': return getJournal(db, req);
    case 'finTrial': return getTrialBalance(db, req);
    case 'finLedger': return getLedger(db, req);
    case 'finParties': return listPartyBalances(db, req);
    case 'finPayee': return getPayeeStatement(db, req);
    case 'finStatements': return getFinancialStatements(db, req);
    case 'finDash': return getFinanceDashboard(db, req);
    case 'finProfit': return getProfitReport(db, req);
    case 'finXl': return getExcelReports(db, req);
    case 'finXlForm': { const r = await getExcelDayForm(db, req, role); if (role === 'manager' && r.ok) [r.patient, ...r.inv].forEach(x => { x.phone = ''; x.nid = ''; }); /* the manager only reads the form: finInvSave is not his */ return r; }
    case 'finXlWork': return req.op === 'add' ? runOncePerSendId(db, req.sendId, () => runDayWorkOp(db, req, role), 'finXlWork') : runDayWorkOp(db, req, role);
    case 'finXlSheet': if (role !== 'accountant' && role !== 'manager') return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' }; return getExcelSheet(db, req);
    case 'finBudget': if (role === 'manager' && req.op === 'save') return { ok: false, error: 'ورود مدیر فقط برای دیدن گزارش‌هاست.' }; return runBudgetOp(db, req);
    case 'finTax': return getTaxReport(db, req);
    case 'finPayroll': return getPayroll(db, req);
    case 'finPayrollSave': return savePayroll(db, req);
  }
  return { ok: false, error: 'عملیات ناشناخته' };
}
