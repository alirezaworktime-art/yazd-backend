/* ---------- td1 (owner, 2026-12-14): accounting of the surgery days recorded before — every service to the doctor who did it (finance/044 td1Shares).
   td1Reshare {op: 'dry' | 'run'} (manager): goes over every recorded (non-paper) surgery day; where the automatic invoice («خودکار») of that day has
   other doctors / quantities than the rebuilt suggestion, 'run' rebuilds it through xlAuto (prices of unchanged lines kept). A day that has an invoice
   made by hand is never changed: it is only counted, for the accountant. Answers counts only. ---------- */
async function td1Reshare(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'این کار با مدیر است.' };
  const run = req.op === 'run', by = tcut(req.by, 60) || 'مدیر'; await finInit(db); await xl3Init(db);
  const { results } = await db.prepare("SELECT id FROM plans WHERE surg IS NOT NULL AND json_valid(surg) AND json_array_length(json_extract(surg,'$.sessions'))>0").all();
  const key = L => (L || []).filter(l => l && Number(l.qty) > 0).map(l => [l.svc, l.payee || '', l.sp || '' /* td4 #8 */, Number(l.qty), l.price === undefined || l.price === null || l.price === '' ? (SP[l.svc] || 0) : Number(String(l.price).replace(/[^0-9]/g, ''))].join('|')) /* td1 #15: a count or plan-tariff change is a change too */.sort().join(';');
  const SP = Object.fromEntries(((await db.prepare('SELECT id, price FROM fin_svc').all()).results || []).map(x => [x.id, Number(x.price) || 0])); /* a line without a plan tariff = the list price */
  const out = { ok: true, plans: results.length, days: 0, same: 0, change: 0, human: 0, done: 0, failed: 0 };
  for (const { id } of results) { const o = await getRow(db, id); const sg = parse(o && o.surg, null) || {};
    const days = [...new Set((sg.sessions || []).filter(s => s && !s.arc && s.at).map(s => tehranDay(s.at)))];
    for (const day of days) { out.days++;
      const ex = (await db.prepare("SELECT id, by, lines, cd FROM fin_inv WHERE plan=? AND day=? AND st='ok'").bind(id, day).all()).results;
      if (ex.some(v => v.by !== 'خودکار')) { out.human++; continue; }
      const sug = await finSuggest(db, { id, day }); if (!sug || !sug.ok) { out.failed++; continue; }
      const auto = ex.find(v => v.by === 'خودکار'), pe = (await db.prepare("SELECT id FROM fin_payee WHERE active=1 AND kind='clinic'").all()).results, cl = pe.length ? pe[0].id : '';
      const want = key((sug.lines || []).map(l => Object.assign({}, l, { payee: l.payee || cl })));
      /* td2 #8: an automatic invoice of surgery services of a plan with the cash discount, recorded without it, is a change too */
      const cdMiss = !!(auto && !auto.cd && (parse(auto.lines, []) || []).some(l => l && l.cat === 's' && l.name !== TD2_HL() && Number(l.amt) > 0) && await td2CdPlan(db, id));
      if (auto && key(parse(auto.lines, [])) === want && !cdMiss) { out.same++; continue; }
      out.change++; if (!run) continue;
      try { await xlAuto(db, id, day, by, false, null, true); out.done++; } catch (e) { out.failed++; console.error('td1 reshare', e && e.message); } } }
  if (run && out.done) try { await db.batch([kvSet(db, 'td1reshare', JSON.stringify({ at: nowIso(), by, done: out.done, human: out.human }))]); FIN_FP = ''; FIN_SYNC_AT = 0; } catch (e) { }
  return out;
}
MGR_ACTIONS.td1Reshare = 1;

/* td1 (owner, 2026-12-14: «خودکار یک بار بعد از انتشار»): the rebuild runs by itself once per database, right after the server starts
   (the deploy takes a database backup just before); manual invoices and payments are never touched; the counts are kept in kv td1reshare. */
let TD1_RS_AUTO = false;
const td1RsDone = async db => { try { const v = parse(await kvGet(db, 'td1rsAuto'), null); return !!(v && (v.st === 'done' || v.st === 'empty')); } catch (e) { return false; } }; /* 'start' alone (stopped half way) runs again */
async function td1ReshareAuto(db) { if (TD1_RS_AUTO) return; TD1_RS_AUTO = true;
  try { if (await td1RsDone(db)) return; await db.batch([kvSet(db, 'td1rsAuto', JSON.stringify({ at: nowIso(), st: 'start' }))]);
    const r = await td1Reshare(db, { op: 'run', by: 'خودکار (بعد از انتشار)' }, 'manager');
    await db.batch([kvSet(db, 'td1rsAuto', JSON.stringify({ at: nowIso(), st: 'done', days: r.days, same: r.same, change: r.change, done: r.done, human: r.human, failed: r.failed }))]);
    console.log('td1 reshare auto: days', r.days, 'changed', r.done, 'manual kept', r.human, 'failed', r.failed); } catch (e) { TD1_RS_AUTO = false; TD1_RS_SCHED = false; console.error('td1 reshare auto (tried again on the next request)', e && e.message); } }
let TD1_RS_SCHED = false; /* a database with no automatic invoice yet (a new or test database) has nothing to rebuild: it is marked at once */


/* td4 #8 (owner, 2026-12-21): once per database, after the td2 rebuild — the automatic invoices recorded before this release that bill pontic, crowns,
   uncovery or healing to a doctor are rebuilt so the line is the clinic's and the share is the doctor's who did the work, from today's share table
   (none → 0); the days on which a visit patient's implants were uncovered get the uncovering doctor's share. The amounts the patient was billed stay as
   recorded (the units of those works move to the clinic with their amounts; their share is read again from the table). A day with an invoice made by
   hand, a closed cash day or a closed period, and a day before the work identities are left as they are and only counted. Counts in kv td4ci. */
let TD4_CI = false, TD4_CI_SCHED = false;
async function clinicIncomeRebuild(db) { if (TD4_CI) return; TD4_CI = true;
  try { const v = parse(await kvGet(db, 'td4ci'), null); if (v && (v.st === 'done' || v.st === 'empty')) return;
    await db.batch([kvSet(db, 'td4ci', JSON.stringify({ at: nowIso(), st: 'start' }))]); await finInit(db); await xl3Init(db); await m1Init(db); await wkuInit(db);
    const [sv, pe] = await db.batch([db.prepare('SELECT id, name FROM fin_svc'), db.prepare('SELECT id, kind, active FROM fin_payee')]);
    const ids = sv.results.filter(s => clinicIncomeService(s.name)).map(s => s.id), I = new Set(ids), clinic = pe.results.find(p => p.kind === 'clinic' && Number(p.active) !== 0) || pe.results.find(p => p.kind === 'clinic');
    const out = { days: 0, done: 0, human: 0, closed: 0, old: 0, failed: 0 }; if (!clinic || !ids.length) { await db.batch([kvSet(db, 'td4ci', JSON.stringify(Object.assign({ at: nowIso(), st: 'done' }, out)))]); return; }
    const D = new Map(), m1 = await m1From(db), set = await finSet(db), lock = (set && set.lockDay) || '', P = new Set();
    for (const x of (await db.prepare("SELECT plan, day, lines FROM fin_inv WHERE st='ok' AND by='خودکار'").all()).results) if ((parse(x.lines, []) || []).some(l => l && I.has(l.svc) && !l.ci)) { D.set(x.plan + '|' + x.day, [x.plan, x.day]); P.add(x.plan); }
    (await db.prepare(`SELECT id FROM plans WHERE pros LIKE '%"unc"%'`).all()).results.forEach(p => P.add(p.id));
    /* td4 review: every base's uncovery-share record is decided BEFORE any day is rebuilt (from the old shape as it is now) and kept for good — an
       old-shape share on a day left as it is, or whose uncovery day is left as it is, stays on its surgery day; the uncovery days paid get rebuilt */
    for (const id of P) { const p = await getRow(db, id); if (!p) continue;
      for (const r of await uncRecs(db, p, parse(p.pros, null) || {}, parse(p.surg, null) || {})) if (r.src === 'unc') D.set(id + '|' + r.day, [id, r.day]); }
    for (const [plan, day] of [...D.values()].sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)) { out.days++; /* by date */
      if (day < m1) { out.old++; continue; }
      if ((lock && day <= lock) || await fx7Closed(db, day)) { out.closed++; continue; }
      if (await db.prepare("SELECT id FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار'").bind(plan, day).first()) { out.human++; continue; }
      /* td4 review: the units move to the clinic and keep their doctor (sp) and the share recorded at the time of the work — a later share-table change
         never touches them (as a unit billed by the td4 code); a unit already the clinic's stays as it is */
      try { await db.prepare(`UPDATE wk_unit SET sp=payee, payee=? WHERE plan=? AND day=? AND COALESCE(payee,'')<>'' AND payee<>? AND svc IN (${ids.map(() => '?').join(',')})`).bind(clinic.id, plan, day, clinic.id, ...ids).run();
        await xlAuto(db, plan, day, 'خودکار (درآمد کلینیک)', false, null, false); out.done++; } catch (e) { out.failed++; console.error('td4 clinic income', e && e.message); } }
    await db.batch([kvSet(db, 'td4ci', JSON.stringify(Object.assign({ at: nowIso(), st: 'done' }, out)))]); try { FIN_FP = ''; FIN_SYNC_AT = 0; } catch (e) { }
    console.log('td4 clinic income rebuild: days', out.days, 'rebuilt', out.done, 'manual kept', out.human, 'closed', out.closed, 'failed', out.failed); }
  catch (e) { TD4_CI = false; console.error('td4 clinic income rebuild (tried again on the next request)', e && e.message); } }
/* started from extInit: after the td2 rebuild is done; a database without any automatic invoice is only marked */
async function clinicIncomeRebuildSchedule(db) { if (TD4_CI_SCHED) return; TD4_CI_SCHED = true;
  try { const v = parse(await kvGet(db, 'td4ci'), null); if (v && (v.st === 'done' || v.st === 'empty')) return;
    const x = await db.prepare("SELECT count(*) AS n FROM fin_inv WHERE by='خودکار' AND st='ok'").first();
    if (!(Number(x && x.n) > 0) && !(await db.prepare(`SELECT id FROM plans WHERE pros LIKE '%"unc"%' LIMIT 1`).first())) { TD4_CI = true; await db.batch([kvSet(db, 'td4ci', JSON.stringify({ at: nowIso(), st: 'empty' }))]); return; }
    const t = parse(await kvGet(db, 'td2rs'), null); if (!(t && (t.st === 'done' || t.st === 'empty'))) { TD4_CI_SCHED = false; return; } /* the td2 rebuild first */
    console.log('td4 clinic income rebuild: scheduled'); setTimeout(() => { clinicIncomeRebuild(db).catch(() => { }); }, 30000); } catch (e) { TD4_CI_SCHED = false; console.error('td4 clinic income check', e && e.message); } }
