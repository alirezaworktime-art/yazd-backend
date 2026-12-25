/* the page «مالی»: receipts, patient debts, doctors' shares, expenses and profit of a period */
/* ---- m1 (owner 2026-11-10): one «مالی» page for the manager and the accountant — four reports for a period: receipts, patient debts, doctors' shares, expenses & profit (profit = receipts − doctors' shares − expenses − cost of consumed implants/material). */
function getValidDayOr(v, d) { return isDay(v) ? v : d; }
/* paper-file (archive) treatment lines → service names of the fee table; the doctor of each line is the performer. A failed implant (ifail) is free: not a service */
const PAPER_LINE_SERVICES = { gbr1: 'GBR 1', gbr2: 'GBR 2', gbr3: 'GBR 2', gbr4: 'GBR ستاره‌دار' /* the paper file's «جراحی GBR*» */, sino1: 'سینوس باز 1', sino2: 'سینوس باز 2', sinc1: 'سینوس بسته', sinc2: 'سینوس بسته', alv1: 'آلوئولوپلاستی', alv2: 'آلوئولوپلاستی2', alv3: 'آلوئولوپلاستی2', hard1: 'نسج سخت 1', hard2: 'نسج سخت 2', hard3: 'نسج سخت 2', tn1: 'دندان نهفته', tn2: 'دندان نهفته', tn3: 'دندان نهفته', pon: 'پوینتیک', unc: 'آنکاوری', fgg: 'FGG', heal: 'بستن هیلینگ', crw: 'هزینه روکش', vip: 'GBR 1', sub: 'هزینه جراحی کره ای', heal2: 'بستن هیلینگ' };
/* extractions 1 / 2 / 3 are «نسج سخت 1» (a line whose share was recorded keeps its record) */
const PAPER_LINE_OTHER_SERVICES = { ext: 'نسج سخت 1', aox: 'All on X', ovd: 'اوردنچر', ram: 'پیوند استخوان بلاک راموس', cbct: 'CT scan', anes: 'زمان بیهوشی', tmp: 'روکش موقت', sgd: 'سرجیکال گاید', esx: 'روکش موقت Essix', dnt: 'روکش موقت دنچر', ext2: 'نسج سخت 1', ext3: 'نسج سخت 1' };
const PAPER_SURGERY_SERVICE_BY_BRAND = { ko: 'هزینه جراحی کره ای', ir: 'هزینه جراحی ایرانی', it: 'هزینه جراحی ایتالیایی', sw: 'هزینه جراحی سویسی', rt: 'هزینه جراحی رووت' };
/* the reports of one period; «تحویل مجدد روکش نهایی» (deliv2) counts as a redo of the delivery */
function mapPaperLineToServices(l) { // → [[service name, qty], …]
  if (l && l.k === 'pros' && l.ty === 'deliv2') l = Object.assign({}, l, { ty: 'deliv', redo: 1 });
  const n = Math.max(1, Number(l.n) || (Array.isArray(l.teeth) ? l.teeth.length : 0) || 1);
  if (l.k === 'imp') { if (+l.ri > 0) return [['کاشت مجدد', n]]; const g = {}; (Array.isArray(l.teeth) ? l.teeth : []).forEach(t => { const m = (l.imp || {})[t] || {}; const k = PAPER_SURGERY_SERVICE_BY_BRAND[getImplantBrandGroup(m.b)] || PAPER_SURGERY_SERVICE_BY_BRAND.ko; g[k] = (g[k] || 0) + 1; }); return Object.keys(g).length ? Object.entries(g) : [[PAPER_SURGERY_SERVICE_BY_BRAND.ko, n]]; }
  if (l.k === 'reimp') return [['کاشت مجدد', n]];
  if (l.k === 'pros') { const pt = l.pt || {}, T = Array.isArray(l.teeth) ? l.teeth : [], a = T.filter(t => pt[t] !== 'p').length, p = T.filter(t => pt[t] === 'p').length, re = l.redo ? 'مجدد ' : '';
    if (l.ty === 'impr') return [['قالبگیری ' + re + 'پایه', a || 1], ['قالبگیری ' + re + 'پوینتیک', p]].filter(x => x[1] > 0);
    if (l.ty === 'deliv') return [['تحویل ' + re + 'پایه', a || 1], ['تحویل ' + re + 'پوینتیک', p]].filter(x => x[1] > 0);
    if (l.ty === 'rscr' || l.ty === 'rabt') return [['امتحان رزین', 1]]; if (l.ty === 'cem') return [['چسب مجدد', 1]]; if (l.ty === 'fix') return [['اصلاحیه', 1]];
    if (l.ty === 'pmma' || l.ty === 'pmmail' || l.ty === 'essix') return [['قالبگیری پایه ESSIX- PMMA', 1]]; return []; }
  if (PAPER_LINE_SERVICES[l.k]) return [[PAPER_LINE_SERVICES[l.k], n]];
  if (PAPER_LINE_OTHER_SERVICES[l.k]) return [[PAPER_LINE_OTHER_SERVICES[l.k], n]];
  return l.k === 'oth' && l.txt ? [[String(l.txt), n]] : [];
}
async function buildFinancePeriodReport(db, req, role) {
  if (role !== 'manager' && role !== 'accountant') return { ok: false, error: 'این گزارش برای مدیر و حسابدار است.' };
  await initFinance(db); await backfillPaperFileShares(db); /* fa1 E: the shares of the paper files are recorded before the first report after the release */
  const td = tehranDay(), to = getValidDayOr(req.to, td), from = getValidDayOr(req.from, addDays(-29, to)); if (from > to) return { ok: false, error: 'تاریخ «از» بعد از «تا» است.' };
  const a = getTehranDayStartIso(from), b = getTehranDayStartIso(addDays(1, to));
  const [py, iv, ex, rf, mv, sv, pe, fe] = await db.batch([
    db.prepare(`SELECT p.* FROM pays p WHERE p.st<>'del' AND ((p.kind NOT IN ('chq','tr') AND p.at>=? AND p.at<?) OR (p.kind='chq' AND p.due>=? AND p.due<=?)) ORDER BY p.at`).bind(a, b, from, to),
    db.prepare(`SELECT id, no, day, plan, pname, pfile, lines, total, net, fees, doc, by FROM fin_inv WHERE st='ok' AND day>=? AND day<=? ORDER BY day, no`).bind(from, to),
    db.prepare(`SELECT id, day, cat, amount, pay, note, by FROM exp WHERE del=0 AND day>=? AND day<=? ORDER BY day`).bind(from, to),
    db.prepare(`SELECT name, amount, paidAt, method FROM refunds WHERE st='paid' AND paidAt>=? AND paidAt<?`).bind(a, b),
    prepareMaterialMovesQuery(db, from, to),
    db.prepare('SELECT id, name, rule FROM fin_svc'), db.prepare('SELECT id, name, kind FROM fin_payee'), db.prepare('SELECT svc, payee, amount FROM fin_fee')]);
  // 1) receipts
  const rcv = { total: 0, by: { cash: 0, card: 0, chq: 0, arc: 0 }, wait: 0, bounce: 0, rows: [] };
  /* the lists below are sent in part when they are very long: each carries the count (and the sums) of the whole list, so the page can say that rows are
     left out and its «جمع» row stays the figure of the card. rcv.n = the rows the loop below would list */
  rcv.n = py.results.filter(p => (Number(p.amount) || 0) && (p.kind === 'chq' || p.st === 'ok')).length;
  for (const p of py.results) { const v = Number(p.amount) || 0; if (!v) continue;
    if (p.kind === 'chq') { if (p.st === 'ok') { rcv.by.chq += v; rcv.total += v; } else if (p.st === 'bounce') { rcv.bounce += v; } else { rcv.wait += v; } }
    else if (p.st === 'ok') { const k = p.kind === 'card' ? 'card' : p.kind === 'arc' ? 'arc' : 'cash'; rcv.by[k] += v; rcv.total += v; }
    else continue;
    if (rcv.rows.length < 3000) rcv.rows.push({ day: p.kind === 'chq' ? p.due : tehranDay(p.at), name: role === 'manager' ? p.name : p.name, kind: p.kind, st: p.st, amount: v, no: p.no || '', bank: p.bank || p.payee || '', by: p.by || '' }); }
  // 2) debts (today, not period-bound)
  const { debt } = await listDebtorsAndCreditors(db, role); const dsum = debt.reduce((s, d) => s + d.rest, 0);
  // 3) doctors' shares — invoice lines; a line without a doctor falls back to the file's doctor × the tariff
  const S = {}, P = {}, PN = {}, F = {}; sv.results.forEach(s => S[s.id] = s); pe.results.forEach(p => { P[p.id] = p; if (p.kind !== 'clinic') PN[normalizeName(p.name)] = p; }); fe.results.forEach(f => F[f.svc + '|' + f.payee] = Number(f.amount) || 0);
  const docs = { total: 0, by: {}, rows: [], unmatched: 0, zero: 0, n: 0, amt: 0 };
  /* a doctor's shares by service (by[].svc), added over every row of the list, also the rows that are not sent: the page's «به تفکیک خدمت» of one doctor */
  const SV = {}, addServiceShare = (x, svc, qty, amt, fee) => { const k = svc || '—', id = x.name + '\n' + k; let g = SV[id]; if (!g) { g = SV[id] = { svc: k, qty: 0, amt: 0, fee: 0 }; (x.svc = x.svc || []).push(g); } g.qty += Number(qty) || 0; g.amt += Number(amt) || 0; g.fee += Number(fee) || 0; };
  for (const v of iv.results) { const L = parseJsonOr(v.lines, []) || [];
    for (const l of L) { const s = S[l.svc] || {}, q = Number(l.qty) || 0; let fee = Number(l.feeNet) || 0, who = (l.sp ? l.spn : l.pname) || '', note = ''; /* td4 #8: the share of a clinic-income line is its doctor's */
      const clin = !l.payee || !P[l.payee] || P[l.payee].kind === 'clinic';
      if (!fee && !l.fee0 && !l.ci && s.rule !== 'clinic' && clin) { /* td4 #8: a clinic-income line without a share has none (no fallback) */ const p = PN[normalizeName(v.doc || l.initName || '')]; if (p) { const f = F[l.svc + '|' + p.id] || 0; if (f) { fee = Math.round(f * q); who = p.name; note = 'از تعرفه (پزشک پرونده)'; } else { docs.zero++; note = 'تعرفه‌ای برای این پزشک ثبت نشده'; } } else { docs.unmatched++; note = 'پزشک مشخص نشد'; } }
      if (!fee && !note) continue;
      docs.total += fee; const k = who || '—'; docs.by[k] = docs.by[k] || { name: k, fee: 0, n: 0 }; docs.by[k].fee += fee; docs.by[k].n += 1;
      docs.n++; docs.amt += Number(l.amt) || 0; docs.by[k].amt = (docs.by[k].amt || 0) + (Number(l.amt) || 0); addServiceShare(docs.by[k], l.name || s.name || l.svc, q, l.amt, fee);
      if (docs.rows.length < 4000) docs.rows.push({ day: v.day, no: v.no, pat: v.pname, file: v.pfile || '', svc: l.name || s.name || l.svc, qty: q, amt: Number(l.amt) || 0, doc: who, fee, note }); } }
  // 3b) paper files: the same rows as «گزارش پزشکان» (listPaperFileShareRows) — the share here is its «قابل پرداخت», so the two pages give one number
  { const A = await listPaperFileShareRows(db, from, to, await loadDoctorShareContext(db));
    for (const r of A.rows) { let note = 'پرونده‌ی کاغذی';
      if (r.clinic) note += ' — خدمت کلینیک';
      else if (r.note === CLINIC_DOCTOR_NOTE) note += ' — پزشک کلینیک (بدون سهم)';
      else if (r.note === DOCTOR_NOT_FOUND_NOTE) { docs.unmatched++; note += ' — پزشک مشخص نشد'; }
      else if (r.note === DOCTOR_SHARE_MISSING_NOTE) { docs.zero++; note += ' — تعرفه‌ای برای این پزشک ثبت نشده'; }
      const fee = r.pay; docs.total += fee; const k = r.doc || '—'; docs.by[k] = docs.by[k] || { name: k, fee: 0, n: 0 }; docs.by[k].fee += fee; docs.by[k].n += 1;
      docs.n++; docs.amt += Number(r.amt) || 0; docs.by[k].amt = (docs.by[k].amt || 0) + (Number(r.amt) || 0); addServiceShare(docs.by[k], r.svc, r.qty, r.amt, fee);
      if (docs.rows.length < 4000) docs.rows.push({ day: r.day, no: '', pat: r.pat, file: r.file, svc: r.svc, qty: r.qty, amt: r.amt, doc: r.doc, fee, note }); }
    docs.arcSkip = A.skip ? Object.entries(A.skip).map(([k, n]) => ({ k, n })) : []; }
  // 4) expenses, material, profit
  const exp = { total: 0, by: {}, rows: [] };
  for (const e of ex.results) { const v = Number(e.amount) || 0; exp.total += v; exp.by[e.cat] = (exp.by[e.cat] || 0) + v; if (exp.rows.length < 3000) exp.rows.push({ day: e.day, cat: e.cat, amount: v, pay: e.pay || '', note: e.note || '', by: e.by || '' }); }
  for (const r of rf.results) { const v = Number(r.amount) || 0; exp.total += v; exp.by['استرداد به بیمار'] = (exp.by['استرداد به بیمار'] || 0) + v; if (exp.rows.length < 3000) exp.rows.push({ day: tehranDay(r.paidAt), cat: 'استرداد به بیمار', amount: v, pay: r.method || '', note: r.name || '', by: '' }); }
  exp.n = ex.results.length + rf.results.length;
  const mat = { total: 0, n: 0, noCost: 0, rows: [] };
  /* fa1 F: give-backs are netted (netMaterialReturns) — the positive 'use' row of a session edit / manager correction and a patient's 'ret' row
     lower the count and the cost; in the list they lower the line of the use they cancel, and one whose use is before the period is a minus line */
  { const N = netMaterialReturns(mv.results, from);
    for (const x of N.rows) { mat.n += x.n; mat.noCost += x.nc; mat.total += x.cost || 0; }
    mat.noCost = Math.max(0, mat.noCost);
    mat.rows = N.list.filter(r => r.n || r.cost).map(({ m, n, cost, back }) => ({ day: m.day, item: (m.kind === 'other' ? (m.name || '') : [m.b, m.sys, m.d && (m.d + (m.l ? '×' + m.l : ''))].filter(Boolean).join(' ')) + (back ? ' (برگشت به انبار)' : ''), kind: m.kind, n, cost, pat: m.refName || '' }))
      .sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
    mat.lines = mat.rows.length; mat.sum = { n: mat.rows.reduce((a, r) => a + (Number(r.n) || 0), 0), cost: mat.rows.reduce((a, r) => a + (Number(r.cost) || 0), 0) }; mat.rows = mat.rows.slice(0, 3000); }
  Object.values(docs.by).forEach(x => x.svc.sort((p, q) => q.fee - p.fee));
  const profit = rcv.total - docs.total - exp.total - mat.total;
  return { ok: true, from, to, rcv, debt: { total: dsum, n: debt.length, sum: { total: debt.reduce((s, d) => s + (Number(d.total) || 0), 0), paid: debt.reduce((s, d) => s + (Number(d.paid) || 0), 0), wait: debt.reduce((s, d) => s + (Number(d.wait) || 0), 0), rest: dsum }, rows: debt.slice(0, 500) }, docs: Object.assign(docs, { by: Object.values(docs.by).sort((x, y) => y.fee - x.fee) }), exp: Object.assign(exp, { by: Object.entries(exp.by).map(([cat, amount]) => ({ cat, amount })).sort((x, y) => y.amount - x.amount) }), mat, profit };
}
