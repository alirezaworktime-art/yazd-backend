/* ---------- td1 (owner, 2026-12-14): accounting of the surgery days recorded before — every service to the doctor who did it (finance/044 td1Shares).
   td1Reshare {op: 'dry' | 'run'} (manager): goes over every recorded (non-paper) surgery day; where the automatic invoice («خودکار») of that day has
   other doctors / quantities than the rebuilt suggestion, 'run' rebuilds it through xlAuto (prices of unchanged lines kept). A day that has an invoice
   made by hand is never changed: it is only counted, for the accountant. Answers counts only. ---------- */
async function td1Reshare(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'این کار با مدیر است.' };
  const run = req.op === 'run', by = tcut(req.by, 60) || 'مدیر'; await finInit(db); await xl3Init(db);
  const { results } = await db.prepare("SELECT id FROM plans WHERE surg IS NOT NULL AND json_valid(surg) AND json_array_length(json_extract(surg,'$.sessions'))>0").all();
  const key = L => (L || []).filter(l => l && Number(l.qty) > 0).map(l => [l.svc, l.payee || '', Number(l.qty), l.price === undefined || l.price === null || l.price === '' ? (SP[l.svc] || 0) : Number(String(l.price).replace(/[^0-9]/g, ''))].join('|')) /* td1 #15: a count or plan-tariff change is a change too */.sort().join(';');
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
{ const _artd1r = arc6Route; arc6Route = async function (db, req, role) { if (req && req.action === 'td1Reshare') return td1Reshare(db, req, role); return _artd1r.apply(this, arguments); }; }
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
{ const _ei = extInit; extInit = async function (db) { const r = await _ei.apply(this, arguments); if (TD1_RS_SCHED) return r; TD1_RS_SCHED = true;
  try { if (!(await td1RsDone(db))) { let n = 0; try { const x = await db.prepare("SELECT count(*) AS n FROM fin_inv WHERE by='خودکار' AND st='ok'").first(); n = Number(x && x.n) || 0; } catch (e) { n = 0; }
    if (!n) { TD1_RS_AUTO = true; await db.batch([kvSet(db, 'td1rsAuto', JSON.stringify({ at: nowIso(), st: 'empty' }))]); } else { console.log('td1 reshare auto: scheduled'); setTimeout(() => { td1ReshareAuto(db).catch(() => { }); }, 20000); } } } catch (e) { TD1_RS_SCHED = false; console.error('td1 reshare auto check (tried again on the next request)', e && e.message); } return r; }; }
