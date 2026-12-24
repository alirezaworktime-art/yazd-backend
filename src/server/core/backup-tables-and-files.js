/* the accounting tables in the backup, and the patient files sent in parts */
const FINANCE_TABLE_COLUMNS = { fin_acc: ['code', 'name', 'type', 'parent', 'sys', 'active'], fin_doc: ['id', 'no', 'day', 'desc', 'src', 'ref', 'sig', 'by', 'at', 'st', 'vby', 'vat', 'vnote'], fin_line: ['id', 'doc', 'day', 'acc', 'party', 'pname', 'dr', 'cr', 'note', 'live', 'rec'],
  fin_svc: ['id', 'name', 'cat', 'price', 'rule', 'ord', 'active'], fin_payee: ['id', 'name', 'kind', 'ord', 'active'], fin_fee: ['svc', 'payee', 'amount'], fin_inv: ['id', 'no', 'day', 'plan', 'party', 'pname', 'nid', 'phone', 'pfile', 'lines', 'total', 'discC', 'discD', 'parts', 'net', 'fees', 'note', 'by', 'at', 'st', 'doc'],
  fin_bank: ['id', 'name', 'kind', 'accno', 'acc', 'active'], fin_chqo: ['id', 'no', 'bank', 'payee', 'party', 'acc', 'amount', 'day', 'due', 'st', 'note', 'by', 'at', 'doc', 'pdoc'], fin_emp: ['id', 'name', 'uid', 'base', 'hourly', 'allow', 'insured', 'active', 'note'],
  fin_payroll: ['id', 'month', 'emp', 'data', 'gross', 'net', 'st', 'doc', 'at', 'by'], fin_budget: ['month', 'acc', 'amount'], fin_cost: ['k', 'cost'] };

/* the JSON backup sends file contents in parts, so a large photo archive never breaks it */
const BACKUP_FILE_BYTES_LIMIT = 120e6;
async function readFilesPart(db, after, budget) {
  const meta = (await db.prepare('SELECT id, LENGTH(data) n FROM files WHERE id>? ORDER BY id').bind(String(after || '')).all()).results, take = []; let sum = 0, next = '';
  for (const m of meta) { if (take.length && sum + (Number(m.n) || 0) > budget) { next = take[take.length - 1]; break; } take.push(m.id); sum += Number(m.n) || 0; }
  const rows = []; for (let i = 0; i < take.length; i += 50) { const ids = take.slice(i, i + 50); rows.push(...(await db.prepare(`SELECT * FROM files WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results); }
  return { rows, next };
}
async function backupFilesPart(db, req) { const r = await readFilesPart(db, trimToLength(req.after, 80), Math.min(BACKUP_FILE_BYTES_LIMIT, Math.max(1e6, Number(req.max) || 20e6))); return { ok: true, at: nowIso(), part: 'files', tables: { files: r.rows }, next: r.next }; }
