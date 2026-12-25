/* recorded automatic invoices built again with the doctors' shares of today (once, and by the manager) */
/* ---------- owner, 2026-12-14: accounting of the surgery days recorded before — every service to the doctor who did it (splitUnitsByDoctor).
   rebuildAllAutoInvoices {op: 'dry' | 'run'} (manager): goes over every recorded (non-paper) surgery day; where the automatic invoice («خودکار») of that day has
   other doctors / quantities than the rebuilt suggestion, 'run' rebuilds it through rebuildAutoInvoice (prices of unchanged lines kept). A day that has an invoice
   made by hand is never changed: it is only counted, for the accountant. Answers counts only. ---------- */
async function rebuildAllAutoInvoices(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'این کار با مدیر است.' };
  const run = req.op === 'run', by = trimToLength(req.by, 60) || 'مدیر'; await initFinance(db); await initDayWorkTable(db); await initInvoiceLinkColumns(db);
  const { results } = await db.prepare("SELECT id FROM plans WHERE surg IS NOT NULL AND json_valid(surg) AND json_array_length(json_extract(surg,'$.sessions'))>0").all();
  const key = L => (L || []).filter(l => l && Number(l.qty) > 0).map(l => [l.svc, l.payee || '', l.sp || '', Number(l.qty), l.price === undefined || l.price === null || l.price === '' ? (SP[l.svc] || 0) : Number(String(l.price).replace(/[^0-9]/g, ''))].join('|')) /* td1 #15: a count or plan-tariff change is a change too */.sort().join(';');
  const SP = Object.fromEntries(((await db.prepare('SELECT id, price FROM fin_svc').all()).results || []).map(x => [x.id, Number(x.price) || 0])); /* a line without a plan tariff = the list price */
  const out = { ok: true, plans: results.length, days: 0, same: 0, change: 0, human: 0, done: 0, failed: 0 };
  for (const { id } of results) { const o = await getRow(db, id); const sg = parseJsonOr(o && o.surg, null) || {};
    const days = [...new Set((sg.sessions || []).filter(s => s && !s.arc && s.at).map(s => tehranDay(s.at)))];
    for (const day of days) { out.days++;
      const ex = (await db.prepare("SELECT id, by, lines, cd FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND cr IS NULL").bind(id, day).all()).results;
      if (ex.some(v => v.by !== 'خودکار')) { out.human++; continue; }
      const sug = await suggestInvoice(db, { id, day }); if (!sug || !sug.ok) { out.failed++; continue; }
      const auto = ex.find(v => v.by === 'خودکار'), pe = (await db.prepare("SELECT id FROM fin_payee WHERE active=1 AND kind='clinic'").all()).results, cl = pe.length ? pe[0].id : '';
      const want = key((sug.lines || []).map(l => Object.assign({}, l, { payee: l.payee || cl }, l.tpNow && l.price ? { price: Math.round(l.tpNow.reduce((t, p) => t + (p || l.price), 0) / l.qty) } : {}) /* impacted teeth: at the plan tariff of each today */));
      /* td2 #8: an automatic invoice of surgery services of a plan with the cash discount, recorded without it, is a change too */
      const CK = await clinicIncomeKeys(db, id), cdOff = !!(auto && getInvoiceCashDiscount(auto) > 0 && !(await getPlanCashDiscountTerms(db, id))) /* the discount was taken off since */, cdMiss = !!(auto && !auto.cd && (parseJsonOr(auto.lines, []) || []).some(l => l && l.cat === 's' && !isHealingDepositLine(l, CK) && Number(l.amt) > 0) && await getPlanCashDiscountTerms(db, id));
      if (auto && key(parseJsonOr(auto.lines, [])) === want && !cdMiss && !cdOff) { out.same++; continue; }
      out.change++; if (!run) continue;
      try { await rebuildAutoInvoice(db, id, day, by, false, null, true); await settlePostedDiscount(db, id, by, ''); out.done++; } catch (e) { out.failed++; console.error('td1 reshare', e && e.message); } } }
  if (run && out.done) try { await db.batch([kvSet(db, 'td1reshare', JSON.stringify({ at: nowIso(), by, done: out.done, human: out.human }))]); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { }
  return out;
}

/* td1 (owner, 2026-12-14: «خودکار یک بار بعد از انتشار»): the rebuild runs by itself once per database, right after the server starts
   (the deploy takes a database backup just before); manual invoices and payments are never touched; the counts are kept in kv td1reshare. */
let SHARE_REBUILD_STARTED = false;
const isShareRebuildDone = async db => { try { const v = parseJsonOr(await kvGet(db, 'td1rsAuto'), null); return !!(v && (v.st === 'done' || v.st === 'empty')); } catch (e) { return false; } }; /* 'start' alone (stopped half way) runs again */
async function rebuildDoctorSharesOnce(db) { if (SHARE_REBUILD_STARTED) return; SHARE_REBUILD_STARTED = true;
  try { if (await isShareRebuildDone(db)) return; await db.batch([kvSet(db, 'td1rsAuto', JSON.stringify({ at: nowIso(), st: 'start' }))]);
    const r = await rebuildAllAutoInvoices(db, { op: 'run', by: 'خودکار (بعد از انتشار)' }, 'manager');
    await db.batch([kvSet(db, 'td1rsAuto', JSON.stringify({ at: nowIso(), st: 'done', days: r.days, same: r.same, change: r.change, done: r.done, human: r.human, failed: r.failed }))]);
    console.log('td1 reshare auto: days', r.days, 'changed', r.done, 'manual kept', r.human, 'failed', r.failed); } catch (e) { SHARE_REBUILD_STARTED = false; SHARE_REBUILD_SCHEDULED = false; console.error('td1 reshare auto (tried again on the next request)', e && e.message); } }
let SHARE_REBUILD_SCHEDULED = false; /* a database with no automatic invoice yet (a new or test database) has nothing to rebuild: it is marked at once */

/* a database whose finance tables are seeded now gets toman seeds: marked, never divided */

/* every share read goes through initDoctorShares: the change is made before any invoice is priced (one run at a time) */

/* then, once: the automatic invoices of every open day are built again with today's shares (as «اعمال تعرفه و سهم امروز»); a person's form and a
   closed cash day are left; the counts and totals are kept in kv td2feeApply */
let SHARE_UPDATE_STARTED = false;
async function applyTomanSharesOnce(db) { if (SHARE_UPDATE_STARTED) return; SHARE_UPDATE_STARTED = true;
  try { if (await kvGet(db, 'td2feeApply')) return; await initDoctorShares(db); const T = { done: 0, skip: 0, changed: 0, notes: [] }; let after = '';
    for (let i = 0; i < 2000; i++) { const r = await reapplySharesToAutoInvoices(db, { from: '2000-01-01', after }); T.done += r.done || 0; T.skip += r.skip || 0; T.changed += r.changed || 0; if (r.note) T.notes.push(r.note); if (!r.next) break; after = r.next; }
    await db.batch([kvSet(db, 'td2feeApply', JSON.stringify(Object.assign({ at: nowIso(), st: 'done' }, T, { notes: T.notes.slice(0, 40) })))]);
    console.log('td2 fee apply: automatic invoices', T.done, 'changed', T.changed, 'skipped', T.skip); } catch (e) { SHARE_UPDATE_STARTED = false; console.error('td2 fee apply (tried again on the next request)', e && e.message); return; }
  await rebuildInvoicesOnce(db); }
/* td2 (owner: every change follows everywhere, nothing fixed by hand): once after the fee change, every automatic invoice is rebuilt as the manager's
   «بازسازی سهم هر پزشک» does (services, plan tariffs, GBR split, hard tissue, cash discount); a person's form and a closed day are left (rebuildAllAutoInvoices);
   the counts are kept in kv td2rs; 'start' without 'done' runs again */
let INVOICE_REBUILD_STARTED = false;
async function rebuildInvoicesOnce(db) { if (INVOICE_REBUILD_STARTED) return; INVOICE_REBUILD_STARTED = true;
  try { const v = parseJsonOr(await kvGet(db, 'td2rs'), null); if (v && v.st === 'done') return;
    await db.batch([kvSet(db, 'td2rs', JSON.stringify({ at: nowIso(), st: 'start' }))]);
    const r = await rebuildAllAutoInvoices(db, { op: 'run', by: 'خودکار (td2)' }, 'manager');
    await db.batch([kvSet(db, 'td2rs', JSON.stringify({ at: nowIso(), st: 'done', days: r.days, same: r.same, change: r.change, done: r.done, human: r.human, failed: r.failed }))]);
    console.log('td2 rebuild: days', r.days, 'changed', r.done, 'manual kept', r.human, 'failed', r.failed); } catch (e) { INVOICE_REBUILD_STARTED = false; console.error('td2 rebuild (tried again on the next request)', e && e.message); } }
let SHARE_UPDATE_SCHEDULED = false;
