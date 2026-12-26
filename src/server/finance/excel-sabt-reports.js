/* the clinic's Excel sheets «دفتر اکسل» inside accounting: day form, day sheet, implants and results */
// the 9 services of the Excel that the default catalogue did not have (ids follow the 50 defaults)
const EXCEL_EXTRA_SERVICES = [['آلوئولوپلاستی2', 's', 4000000], ['فيل اوليه', 's', 0], ['خدمات 3', 'o', 0], ['خدمات 4', 'o', 0], ['خدمات 5', 'o', 0], ['خدمات 6', 'o', 0], ['خدمات 7', 'o', 0], ['خدمات 8', 'o', 0], ['خدمات 9', 'o', 0]];
let EXCEL_SERVICES_SEEDED = false;
async function seedExcelServices(db) {
  if (EXCEL_SERVICES_SEEDED) return; EXCEL_SERVICES_SEEDED = true;
  const ops = EXCEL_EXTRA_SERVICES.map(([n, c, p], i) => db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('sv' + (50 + i), n, c, p, 'doctor', 50 + i));
  ops.push(db.prepare(`INSERT OR IGNORE INTO fin_fee (svc,payee,amount) SELECT 'sv50', id, 2000000 FROM fin_payee WHERE kind='doctor'`));
  await db.batch(ops);
}
const IMPLANT_RESULT_LABELS = { new: 'جديد', redo: 'کاشت مجدد', fail: 'فيل اوليه' };
const formatFixtureSize = m => m ? [m.d ? String(m.d) : '', m.l ? String(m.l) : ''].filter(Boolean).join('×') : '';
async function getExcelReports(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), s = await readSettings(db);
  const [iv, pl] = await db.batch([db.prepare(`SELECT id, no, day, party, pname, lines FROM fin_inv WHERE st='ok' AND day>=? AND day<=? ORDER BY day`).bind(from, to),
    db.prepare(`SELECT id, name, nid, data, surg FROM plans WHERE surg IS NOT NULL AND surg<>'' AND surg<>'null'`)]);
  /* 1 + 3: «گزارش پزشکان و خدمات» (sum of مبلغ کل = qty × doctor tariff, service × doctor) and «دستمزد پزشکان تخصصی» */
  const M = {}, D = {}, SV = {}, docs = new Set();
  iv.results.forEach(v => parseJsonOr(v.lines, []).forEach(l => { const doc = l.sp && l.spn, clinic = l.pname || 'کلینیک', dn = doc || clinic /* a clinic-income line with a share: the work and the share are the doctor's, the patient's amount the clinic's */, fee = Number(l.xfee !== undefined ? l.xfee : l.fee) || 0; docs.add(dn); SV[l.name] = 1;
    const m = M[l.name] = M[l.name] || { svc: l.name, c: {}, tot: 0, n: 0 }; m.c[dn] = (m.c[dn] || 0) + fee; m.tot += fee; m.n += Number(l.qty) || 0;
    const one = n => D[n] = D[n] || { doc: n, rows: 0, n: 0, fee: 0, amt: 0, pats: new Set() }, amt = Number(l.amt) || 0, d = one(dn), a = doc && amt ? one(clinic) : d; if (a !== d) docs.add(clinic); d.rows++; d.n += Number(l.qty) || 0; d.fee += (l.xfee === undefined && l.feeNet !== undefined && l.feeNet !== null ? Number(l.feeNet) || 0 : fee); a.amt += amt; d.pats.add(v.party); a.pats.add(v.party); }));
  const docList = [...docs].sort((a, b) => a.localeCompare(b, 'fa'));
  const matrix = Object.values(M).sort((a, b) => a.svc.localeCompare(b.svc, 'fa'));
  const perDoc = Object.values(D).map(d => ({ doc: d.doc, rows: d.rows, n: d.n, fee: d.fee, amt: d.amt, pats: d.pats.size })).sort((a, b) => b.fee - a.fee);
  /* 2 + 4: «گزارش تعداد فیکسچر» and «آرشيو ايمپلنت» from the surgery sessions (one row per fixture) */
  const arch = [], FX = {};
  pl.results.forEach(o => { const sg = parseJsonOr(o.surg, {}) || {}, d = parseJsonOr(o.data, {}) || {}, h = d.h || {};
    (sg.sessions || []).forEach(ses => { const day = tehranDay(ses.at || ses.savedAt); if (!day || day < from || day > to) return;
      const S = ses.s || {}, aox = S.aox && S.aox.sel ? S.aox.sel : {};
      Object.entries(ses.imp || {}).forEach(([k, m]) => { if (!m) return; const size = formatFixtureSize(m), brand = [m.b, m.sys].filter(Boolean).join(' ');
        const row = { day, plan: o.id, name: o.name || h.name || '', nid: o.nid || h.nid || '', phone: h.phone || '', doc: ses.by || s.surgeon || h.doc || '', kind: aox[k] ? 'All on X' : 'ایمپلنت', tooth: k, rs: IMPLANT_RESULT_LABELS[m.rs] || IMPLANT_RESULT_LABELS.new, brand, size, note: m.ht ? baseCoverLabel(m.ht) + (m.hs ? ' ' + m.hs : '') : '', n: ses.n || 0 }; arch.push(row);
        const key = brand + '|' + size, f = FX[key] = FX[key] || { brand, size, n: 0, new: 0, redo: 0, fail: 0 }; f.n++; f[m.rs === 'redo' || m.rs === 'fail' ? m.rs : 'new']++; if (m.rs === 'fail' && Number(m.rep)) { const s2 = getReplacementFixtureItem(m) || m, b2 = [s2.b, s2.sys].filter(Boolean).join(' '), z2 = formatFixtureSize(s2), k2 = b2 + '|' + z2, g2 = FX[k2] = FX[k2] || { brand: b2, size: z2, n: 0, new: 0, redo: 0, fail: 0 }; g2.n++; g2.new++; arch.push(Object.assign({}, row, { rs: IMPLANT_RESULT_LABELS.new, brand: b2, size: z2 })); row.note = ''; /* the cover / healing is on the one that stayed */ } /* m44a: the fixture placed after the failed one */ }); }); });
  arch.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  const fixtures = Object.values(FX).sort((a, b) => a.brand.localeCompare(b.brand, 'fa') || a.size.localeCompare(b.size, 'en', { numeric: true }));
  const sizes = {}; fixtures.forEach(f => sizes[f.size] = (sizes[f.size] || 0) + f.n);
  return { ok: true, from, to, docs: docList, matrix, perDoc, fixtures, sizes: Object.entries(sizes).map(([size, n]) => ({ size, n })).sort((a, b) => a.size.localeCompare(b.size, 'en', { numeric: true })), arch };
}

/* what a patient owes in the ledger at the end of a day; what one invoice adds to it */
const patientDayLedger = async (db, party, day) => Number((await db.prepare("SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc='1106' AND party=? AND day<=?").bind(party, day).first()).b) || 0;
const invoiceNet = v => (Number(v.total) || 0) - (Number(v.discC) || 0) - (Number(v.discD) || 0) + (Number(v.parts) || 0);
/* the Excel form «1» for one file and one day */
async function getExcelDayForm(db, req, role) {
  await initDayWorkTable(db); await initInvoiceLinkColumns(db);
  const plan = trimToLength(req.id, 60), day = isDay(req.day) ? req.day : tehranDay();
  const o = await getRow(db, plan); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const held = role === 'accountant' ? (await bringDifferencesIntoDay(db, plan, day)).held : null, warn = held ? await tellHeldWorks(db, plan, day, held, false, trimToLength(req.by, 60) || 'حسابدار', role) : ''; /* the invoice his form is made from; warn: works not in it that a hand invoice may hold */
  const made = role === 'manager' ? '' : await ensureFileNumber(db, o), d = parseJsonOr(o.data, {}) || {}, h = d.h || {}, file = made || getShownFileNumber(h), sg = parseJsonOr(o.surg, {}) || {};
  const bal = await db.prepare('SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc=? AND party=? AND day<?').bind('1106', partyOfPlan(o.id), day).first();
  const inv = (await db.prepare(`SELECT * FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND cr IS NULL ORDER BY no`).bind(plan, day).all()).results.map(v => { v.lines = parseJsonOr(v.lines, []); if (role !== 'accountant' && role !== 'manager') { delete v.fees; v.lines.forEach(l => { delete l.fee; delete l.feeNet; delete l.xfee; }); } return v; });
  const pays = (await db.prepare(`SELECT kind, amount, st, due, no, bank FROM pays WHERE plan=? AND st<>'del' AND kind<>'tr' AND at>=? AND at<?`).bind(plan, getTehranDayStartIso(day), getTehranDayStartIso(addDays(1, day))).all()).results;
  /* what moved the patient's account that day besides the invoices and payments shown: refund, bounced cheque, credit moved, healing returned */
  const adj = await patientDayLedger(db, partyOfPlan(o.id), day) - bal.b - inv.reduce((a, v) => a + invoiceNet(v), 0) + pays.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const imps = []; (sg.sessions || []).forEach(ses => { if (tehranDay(ses.at || ses.savedAt) !== day) return; const S = ses.s || {}, aox = S.aox && S.aox.sel ? S.aox.sel : {};
    Object.entries(ses.imp || {}).forEach(([k, m]) => { if (!m) return; imps.push({ tooth: k, kind: aox[k] ? 'All on X' : 'ایمپلنت', rs: IMPLANT_RESULT_LABELS[m.rs] || IMPLANT_RESULT_LABELS.new, brand: [m.b, m.sys].filter(Boolean).join(' '), size: formatFixtureSize(m), note: m.ht ? baseCoverLabel(m.ht) : '' }); }); });
  const works = (await db.prepare(`SELECT w.*, s.name sname FROM xl_work w LEFT JOIN fin_svc s ON s.id=w.svc WHERE w.plan=? AND w.day=? AND w.del=0 ORDER BY w.at`).bind(plan, day).all()).results;
  const sug = await suggestInvoice(db, { id: plan, day }); if (role !== 'accountant' && role !== 'manager' && sug && Array.isArray(sug.lines)) sug.lines.forEach(l => { if (l) [l.wku, l.wkf].forEach(A => { if (Array.isArray(A)) A.forEach(u => { delete u.f; delete u.g; (Array.isArray(u.hu) ? u.hu : []).forEach(x => { delete x.f; delete x.g; }); }); /* W18: hu too */ }); }); /* audit2 money W9: shares only for the accountant / manager (W17: wkf and g too) */
  return { ok: true, day, patient: { plan: o.id, name: o.name || h.name || '', nid: o.nid || h.nid || '', phone: h.phone || '', file, doc: h.doc || '', graphy: h.graphy || '' }, prev: bal.b, adj, inv, pays, imps, works, sug: sug && sug.ok ? sug.lines : [], wkOn: !!(sug && sug.wkOn), wkHeld: (sug && sug.wkHeld) || [], wkMiss: (sug && sug.wkMiss) || [], wkSvcW: (sug && sug.wkSvcW) || [], ...(warn ? { warn } : {}) }; /* audit2 money W1; W7: works without a service row */
}
/* the other sheets: «2», «محاسبات پزشکان», «محاسبات بیماران», BANK, «اطلاعات ايمپلنت» */
async function getExcelSheet(db, req) {
  await initDayWorkTable(db);
  const kind = String(req.kind || ''), from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay();
  if (kind === 'bank') {
    const { results } = await db.prepare('SELECT id, name, nid, data, createdAt FROM plans ORDER BY createdAt').all();
    const rows = results.map(r => { const d = parseJsonOr(r.data, {}) || {}, h = d.h || {}; return { plan: r.id, name: r.name || h.name || '', file: getShownFileNumber(h), nid: r.nid || h.nid || '', graphy: h.graphy || '', phone: h.phone || '', since: r.createdAt }; });
    rows.sort((a, b) => (parseDigits(a.file) || 1e12) - (parseDigits(b.file) || 1e12));
    return { ok: true, rows };
  }
  if (kind === 'info') { const s = await readSettings(db); return { ok: true, catalog: s.catalog || [] }; }
  const inv = (await db.prepare(`SELECT * FROM fin_inv WHERE st='ok' AND day>=? AND day<=? ORDER BY day, no`).bind(from, to).all()).results;
  const plans = {}; for (const o of (await db.prepare('SELECT id, nid, data FROM plans WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...new Set(inv.map(v => v.plan).filter(Boolean))])).all()).results) plans[o.id] = { h: (parseJsonOr(o.data, {}) || {}).h || {}, nid: o.nid || '' };
  const numbers = new Map(Object.entries(plans).map(([id, p]) => [id, getShownFileNumber(p.h)]));
  const hdr = v => { const p = plans[v.plan] || { h: {} }; return { file: getInvoiceFileNumber(v, numbers), nid: v.nid || p.nid || p.h.nid || '', name: v.pname || p.h.name || '', phone: v.phone || p.h.phone || '' }; };
  if (kind === 'docs' || kind === 'pats') {
    const rows = []; inv.forEach(v => parseJsonOr(v.lines, []).forEach(l => { const H = hdr(v), fee = Number(l.xfee !== undefined ? l.xfee : l.fee) || 0;
      /* a clinic-income line with a share: the patient's amount is the clinic's — on the doctors' sheet in a row of its own, the doctor's row has his work and share */
      const clinic = l.pname || 'کلینیک', part = l.sp && l.spn && Number(l.amt) > 0, row = { day: v.day, no: v.no, inv: v.id, name: H.name, file: H.file, nid: H.nid, doc: part && kind === 'pats' ? clinic : (l.sp && l.spn) || clinic, svc: l.name, qty: l.qty, tariff: l.qty ? Math.round(fee / l.qty) : 0, fee, init: l.ci && !l.sp ? '' : l.initName || '', discD: fee - (l.xfee === undefined && l.feeNet !== undefined && l.feeNet !== null ? Number(l.feeNet) || 0 : fee), final: (l.xfee === undefined && l.feeNet !== undefined && l.feeNet !== null ? Number(l.feeNet) || 0 : fee), bill: l.amt, note: l.why || '', phone: H.phone, by: v.by };
      if (part && kind === 'docs') { rows.push(Object.assign({}, row, { bill: 0 }), Object.assign({}, row, { doc: clinic, qty: 0, tariff: 0, fee: 0, init: '', discD: 0, final: 0 })); return; } rows.push(row); }));
    return { ok: true, from, to, rows };
  }
  if (kind === 's2') {
    const svcs = (await db.prepare('SELECT id, name FROM fin_svc ORDER BY ord, name').all()).results.map(s => s.name);
    const pays = (await db.prepare(`SELECT plan, kind, amount, at FROM pays WHERE st<>'del' AND kind<>'tr' AND at>=? AND at<?`).bind(getTehranDayStartIso(from), getTehranDayStartIso(addDays(1, to))).all()).results;
    const rows = [];
    const PD8 = new Set(), onSheet = new Set(); let remEnd = 0;
    for (const v of inv) { const H = hdr(v), L = parseJsonOr(v.lines, []), byDoc = {};
      L.forEach(l => { const dn = (l.sp && l.spn) || l.pname || 'کلینیک'; const m = byDoc[dn] = byDoc[dn] || {}; m[l.name] = (m[l.name] || 0) + (Number(l.qty) || 0); });
      const pd8 = v.plan + '|' + v.day, once = !PD8.has(pd8) && Object.keys(byDoc).length > 0, P = once ? pays.filter(p => p.plan === v.plan && tehranDay(p.at) === v.day) : []; if (once) PD8.add(pd8); const cash = P.filter(p => p.kind !== 'chq').reduce((a, p) => a + (Number(p.amount) || 0), 0), chq = P.filter(p => p.kind === 'chq').reduce((a, p) => a + (Number(p.amount) || 0), 0);
      const bal = v.plan && once ? await db.prepare('SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc=? AND party=? AND day<?').bind('1106', v.party, v.day).first() : { b: 0 };
      if (v.plan ? once : Object.keys(byDoc).length) { if (v.plan) onSheet.add(v.party); else remEnd += invoiceNet(v); }
      const prevD = bal.b > 0 ? bal.b : 0, prevC = bal.b < 0 ? -bal.b : 0; /* audit2-money R2 #8: the balance before the day and the day's payments once per patient per day (on its first invoice with rows); later invoices of that day carry 0, so «مانده نسیه» sums right */
      /* «مانده نسیه» is the patient's ledger balance at the end of the day; adj = what moved it besides the columns shown (refund, bounced cheque, credit
         moved, healing returned). An invoice without rows is not on the sheet: its amount is in adj too */
      const shown = inv.filter(z => z.plan === v.plan && z.day === v.day && parseJsonOr(z.lines, []).length).reduce((a, z) => a + invoiceNet(z), 0);
      const adj = v.plan && once ? await patientDayLedger(db, v.party, v.day) - bal.b - shown + cash + chq : 0;
      let first = true;
      Object.entries(byDoc).forEach(([dn, m]) => { const r = { day: v.day, no: v.no, inv: v.id, plan: v.plan, file: H.file, nid: H.nid, name: H.name, phone: H.phone, doc: dn, c: m, by: v.by };
        if (first) Object.assign(r, { total: v.total, discC: v.discC, discD: v.discD, remC: 0, parts: v.parts, prevD, prevC, cash, chq, adj, rem: v.total - v.discC - 0 - v.discD + v.parts + prevD - prevC - cash - chq + adj }); first = false; rows.push(r); }); }
    /* remEnd, the «جمع» of «مانده نسیه»: what the patients of the sheet owe at the end of the period, from their ledger on its last day. A row is the
       balance at the end of its own day, so the rows cannot be added: a patient with two days would count twice, and a payment, refund or cheque of a
       later day without a form would be left out. A form that names no patient has no ledger: its own amount stands */
    if (onSheet.size) (await db.prepare("SELECT party, COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc='1106' AND day<=? GROUP BY party").bind(to).all()).results.forEach(x => { if (onSheet.has(x.party)) remEnd += Number(x.b) || 0; });
    return { ok: true, from, to, svcs, rows, remEnd };
  }
  return { ok: false, error: 'نوع شیت ناشناخته' };
}
