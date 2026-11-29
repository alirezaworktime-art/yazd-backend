/* ---- fx3: payment gate (warning + logged reason + collection task), payment fixes ---- */
const FX3_G = { toSurgery: 1, discharge: 1, prosSet: 1, prosSess: 1, apptSet: 1 };
const FX3_SL = { surg: 'ارجاع به جراحی', dis: 'ترخیص', deliv: 'تحویل پروتز' };
const FX3_OPEN = pr => pr && pr.stage && !['done', 'tmpd', 'heal', 'tmpx', 'fail', 'pause'].includes(pr.stage);
/* fx3Step — which gated step (surg / dis / deliv) this request is, or null. One definition, contains layers: fx3 (the base) + fix7a A12 (plans/064)
   + fix7b A5 (surgery/065); the two later parts read the row again by themselves, as the old chain did. */
async function fx3Step(db, req) {
  const n = await (async () => { /* fx3 (base) */
  const a = req.action, id = String(req.id || '');
  if (a === 'toSurgery' || (a === 'sendDoc' && req.kind === 'surg' && id)) return { id, step: 'surg' }; /* fx5 */
  if (a === 'discharge') return { id, step: 'dis' };
  if (a === 'prosSet') return req.stage === 'done' ? { id, step: 'deliv' } : null;
  if (a === 'prosSess') { if (req.work !== 'deliv') return null; const o = await getRow(db, id); return o && FX3_OPEN(parse(o.pros, null)) ? { id, step: 'deliv', o } : null; }
  if (a === 'apptSet') { if (req.st !== 'done' || !req.aid) return null; const ap = await db.prepare('SELECT plan, kind FROM appts WHERE id=?').bind(String(req.aid)).first(); if (!ap || ap.kind !== 'deliv' || !ap.plan) return null;
    const o = await getRow(db, ap.plan); return o && FX3_OPEN(parse(o.pros, null)) ? { id: ap.plan, step: 'deliv', o } : null; }
  return null;
  })();
  /* fix7a A12: the payment question is not asked when the referral itself is impossible (lost, prosthesis-only, not confirmed, still in a cartable) */
  if (n && n.step === 'surg') { const o = n.o || await getRow(db, n.id);
    if (!o || o.queue === 'lost' || fx7aPOnly(o) || !fx7aConf(o) || FX7A_CART.includes(o.queue || '') || o.queue === 'undecided') return null; }
  if (!n) return n;
  /* fix7b A5: the gate asks only for a step that can happen (fx7bRefBad / fx7bDisBad); an error here is only logged */
  try { if (n.step === 'surg' || n.step === 'dis') { const o = n.o || await getRow(db, n.id); if (!o) return null; if (n.step === 'surg' ? fx7bRefBad(o) : await fx7bDisBad(db, o)) return null; } } catch (e) { console.error('fix7b step', e && e.message); }
  return n;
}
/* what the agreement asks for by this step: the surgery part before surgery / discharge, everything (and any extra surgery work) before the prosthesis is delivered */
async function fx3Short(db, o, step) {
  const d = parse(o.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, sg = parse(o.surg, {}) || {};
  const S = pt ? Math.max(0, Number(pt.S) || 0) : 0, T = Math.max(0, Number(o.total) || 0);
  const need = step === 'deliv' ? T + Math.max(0, Number(sg.diff) || 0) : Math.min(S, T || S);
  if (!(need > 0)) return 0;
  const p = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st IN ('ok','wait')").bind(o.id).first();
  const r = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st='paid'").bind(o.id).first();
  return Math.max(0, need - ((Number(p && p.s) || 0) - (Number(r && r.s) || 0)));
}
async function fx3Collect(db, planId, info) {
  const o = await getRow(db, planId); if (!o) return;
  if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='collect' AND done=0").bind(o.id).first()) return;
  await db.batch([taskIns(db, o, 'collect', tehranDay(), tcut(info, 300)), bump(db)]);
}
async function fx3LostPay(db, id) {
  const o = await getRow(db, String(id || '')); if (!o || o.queue !== 'lost') return;
  const p = await db.prepare("SELECT COALESCE(SUM(CASE WHEN st='ok' THEN amount ELSE 0 END),0) ok, COALESCE(SUM(CASE WHEN st='wait' THEN amount ELSE 0 END),0) w FROM pays WHERE plan=?").bind(o.id).first();
  if (!(Number(p.ok) > 0 || Number(p.w) > 0)) return;
  if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='paylost' AND done=0").bind(o.id).first()) return;
  await db.batch([taskIns(db, o, 'paylost', tehranDay(), 'دریافتی ' + p.ok + (Number(p.w) ? ' · چک منتظر وصول ' + p.w : '')), bump(db)]);
}
