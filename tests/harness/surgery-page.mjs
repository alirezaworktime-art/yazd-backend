// surgery-page.mjs: the surgery day of a test file, counted by the page's own functions (page-functions.mjs) and recorded on the test server: the session is built as the page builds
// it (its automatic uncovery and healing, its marks) and sent with the amounts the page works out over all the sessions of the file.
import { start, uuid } from './audit/A.mjs';
import { pageFunctions } from './page-functions.mjs';
export async function surgeryPage() {
  const h = await start(), page = await pageFunctions(h.url), { run } = page;
  const row = id => { const p = h.sql(`select * from plans where id='${id}'`)[0]; return { ...p, total: Number(p.total), d: JSON.parse(p.data), sg: JSON.parse(p.surg || '{}') } };
  const put = (id, col, v) => h.sql(`update plans set ${col}='${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}' where id='${id}'`);
  /* a confirmed plan changed by f(data), its total and parts as the page counts them, sent to surgery; paper: the id of a paper file (paper-file.mjs) the plan is confirmed on */
  const file = async (nm, f, paper) => { const id = paper || await h.add(nm); if (!paper) await h.plan(id, nm); await h.confirm(id, nm, 'book'); const d = row(id).d; f(d);
    const t = run((id, d) => { const r = fromDoc(id, d), T = calcPlanTotals(getPlanView(r, 1)); return { total: planTotal(r), S: T.surg[getEffectiveBrand(r)], P: T.pros } }, id, d); d.parts = { S: t.total - t.P, P: t.P }; put(id, 'data', d); h.sql(`update plans set total=${t.total} where id='${id}'`);
    const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await toSurgery(id); return id };
  const toSurgery = async id => { let r = await h.call('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); if (!r.ok) { await h.call('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون', sendId: uuid() }); r = await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }) } };
  /* the sheet with the work w on it: imp = { tooth: fixture fields }, aox / ovd = { chips: ['0:4'], fx: { tooth: fixture fields } }, any other section = its teeth / areas; { ses, counts, amounts } as the page sends them */
  const sheet = (id, w, { prev = row(id).sg.sessions || [], at = new Date().toISOString() } = {}) => run((id, d, prev, w, at) => { const rec = fromDoc(id, d), s = restorePlanSections({}), imp = {}, fx = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' };
    for (const [sec, v] of Object.entries(w)) if ((sec === 'aox' || sec === 'ovd') && v.chips) { v.chips.forEach(k => { s[sec].sel[k] = true }); for (const [k, m] of Object.entries(v.fx || {})) { s[sec].sel[k] = true; imp[k] = Object.assign({}, fx, m) } } else if (sec === 'imp') for (const [k, m] of Object.entries(v)) { s.imp.sel[k] = true; imp[k] = Object.assign({}, fx, m) } else for (const k of v) s[sec][/:/.test(k) && sec !== 'fgg' ? 'isel' : 'sel'][k] = true;
    surgeryDay = { id, rec, prev, plan: rec.s, s, imp, sa: {}, sa2: {}, st: {}, hlT: null, ucT: null };
    const c = surgeryDayCounts(), rh = getReimplantRule(), ses = Object.assign({ fu: [], n: prev.length + 1, at, jalali: '', by: 'دکتر آزمون', sa: {}, sa2: {}, st: {}, unc: 0, ucv: 1, ...(typeof failedBasesTakeNoUncovery === 'function' && failedBasesTakeNoUncovery() ? { ucf: 1 } : {}), s: serializePlanSections(s), imp }, surgeryHealingSessionFields(), rh ? { rh } : {}, typeof sessionDiscountMark === 'function' ? sessionDiscountMark() : {});
    return { ses, counts: { ua: c.ua, un: c.un, ha: c.ha, hn: c.hn }, amounts: surgerySaveAmounts(rec, prev.concat([ses])) } }, id, row(id).d, prev, w, at);
  const record = async (id, w, finish, { change, ...o } = {}) => { const x = sheet(id, w, o); if (change) { change(x.ses); x.amounts = amounts(id, (row(id).sg.sessions || []).concat([x.ses])) } const r = await h.call('surgery', 'surgSave', { id, session: x.ses, finish, ...x.amounts, pm: 1, cnt: 2, exact: 1, rc: 1, brand: row(id).d.brand, dupOk: 1, sendId: uuid() }); return { r, ...x } };
  const amounts = (id, sessions) => run((id, d, S) => surgerySaveAmounts(fromDoc(id, d), S), id, row(id).d, sessions);
  /* session n corrected by the manager to the work w, with the request the page's own correction sends (sendSurgerySessionCorrection) */
  const correct = async (id, n, w, { hlT = null } = {}) => { const r = row(id), S = r.sg.sessions, x = sheet(id, w, { prev: S.slice(0, n - 1), at: S[n - 1].at });
    const q = run((id, d, S, n, ses, recorded, hlT) => { const rec = fromDoc(id, d); let sent; recordCorrectedSession = (action, p) => { sent = p; return Promise.resolve() }; surgerySessionCorrection.edit = { id, n, old: S[n - 1], after: S.slice(n), recorded, seen: { a: recorded, s: surgerySessionMarks(S), v: d.updatedAt } };
      surgeryDay = { id, rec, prev: S.slice(0, n - 1), plan: rec.s, s: restorePlanSections(ses.s), imp: ses.imp, sa: {}, sa2: {}, st: {}, hlT, ucT: null }; for (const k of ['hl', 'hlk', 'hla', 'hlr', 'hlm']) delete ses[k]; for (const k of ['ucf', 'gdp']) if (Number(S[n - 1][k])) ses[k] = 1; else delete ses[k]; Object.assign(ses, surgeryHealingSessionFields());
      sendSurgerySessionCorrection('surgSave', { id, session: ses, actual: 0 }, {}, () => null); surgerySessionCorrection.edit = null; return sent }, id, r.d, S, n, x.ses, r.sg.actual, hlT);
    return h.call('manager', 'surgFix', { ...q, rc: 1, by: 'مدیر', sendId: uuid() }) };
  /* the last session removed by the manager, with the figures the page sends (amountWithoutLastSession) */
  const drop = async (id, more) => { const r = row(id); return h.call('manager', 'surgDrop', { id, n: r.sg.sessions.length, ...run((id, j) => amountWithoutLastSession(id, j), id, { data: r.d, surg: r.sg }), ...more, why: 'آزمون', by: 'مدیر', sendId: uuid() }) };
  const lines = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]')), qty = (id, re) => lines(id).filter(l => re.test(l.name)).reduce((a, l) => a + Number(l.qty), 0), net = id => h.sql(`select coalesce(sum(net),0) n from fin_inv where plan='${id}' and st='ok'`)[0].n;
  return { h, page, run, row, put, file, toSurgery, sheet, record, amounts, correct, drop, lines, qty, net };
}
