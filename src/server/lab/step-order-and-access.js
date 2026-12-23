/* the steps of a lab order: their order, which one is open now and who may work on it */
/* who is acting in the lab view */
async function getLabActor(db, req) {
  const u = req._user;
  if (req._role !== 'lab') return { id: '', name: trimToLength(req.by, 60), role: req._role, clinic: 1 };
  if (!u || !u.id) return { id: 'shared', name: 'لابراتوار', shared: 1, depts: [], sup: 1, recep: 1, designer: 0, free: await listUnstaffedDepartments(db) };
  const r = await db.prepare('SELECT name, lab FROM users WHERE id=?').bind(u.id).first(); const L = parseJsonOr(r && r.lab, {}) || {};
  /* lab15 #1 (owner, 2026-12-13): a designer (not supervisor) sees only the works referred to him, like a plain employee, even when «پذیرش» is ticked;
     #2: nw («پذیرش کار تازه») = a plain employee who also sees, opens and starts the new works (no money, not the supervisor) */
  return { id: u.id, name: (r && r.name) || u.name, depts: (Array.isArray(L.depts) ? L.depts : []).map(Number), sup: L.sup ? 1 : 0, recep: L.sup || (L.recep && !L.designer) ? 1 : 0, designer: L.designer ? 1 : 0, nw: L.nw && !L.sup ? 1 : 0, free: await listUnstaffedDepartments(db) };
}
/* lab15 #3 (owner, 2026-12-13): the file a department must leave before «پایان کار» is of its own kind: اسکن → scan, طراحی → design (flags.fk overrides; other departments with «فایل لازم»: any file of that person). The supervisor may finish without it. */
const LAB_FILE_KIND_LABELS = { scan: 'اسکن', design: 'طراحی', photo: 'عکس', other: 'سایر' };
function getRequiredLabFileKind(dp) { const f = (dp && dp.flags) || {}; if (f.fk && LAB_FILE_KIND_LABELS[f.fk]) return f.fk; const n = String((dp && (dp.name || dp.dname)) || ''); return /اسکن|scan/i.test(n) ? 'scan' : /طراح|design|cad/i.test(n) ? 'design' : ''; }
const isLabStepFinished = s => s.st === 'done' || s.st === 'skip';
/* availability is per part */
function isLabStepAvailable(steps, s, lst) {
  if (s && s.part) steps = steps.filter(t => (t.part || '') === s.part);
  if (s.st !== 'pend' || lst !== 'making') return false;
  for (const t of steps) { if (t.idx >= s.idx) continue; if (t.grp > 0 && t.grp === s.grp) continue; if (!isLabStepFinished(t)) return false; }
  return true;
}
const canWorkOnLabStep = (me, s) => !!me.id && (me.sup || (s.asg ? s.asg === me.id : (me.depts.includes(Number(s.dept)) || (me.free || []).includes(Number(s.dept)))));
/* the current step is per part when the order has parts */
function getCurrentLabSteps(steps) {
  if (steps.some(s => s.part)) {
    const t = steps.length, n = steps.filter(isLabStepFinished).length, cur = [], by = [];
    for (const p of [...new Set(steps.map(s => s.part || ''))]) { const ss = steps.filter(s => (s.part || '') === p), acc = ss.filter(s => s.st === 'acc'); cur.push(...(acc.length ? acc : ss.filter(s => s.st === 'pend' && isLabStepAvailable(steps, s, 'making')))); by.push(...acc.map(s => s.acc_name)); }
    return { t, n, d: [...new Set(cur.map(s => s.dname))].join('، '), all: t > 0 && n === t ? 1 : 0, by: [...new Set(by.filter(Boolean))].join('، ') };
  }
  const t = steps.length, n = steps.filter(isLabStepFinished).length, acc = steps.filter(s => s.st === 'acc'), pend = steps.filter(s => s.st === 'pend');
  const cur = acc.length ? acc : pend.filter(s => isLabStepAvailable(steps, s, 'making'));
  return { t, n, d: cur.map(s => s.dname).join('، '), all: t > 0 && n === t ? 1 : 0, by: acc.map(s => s.acc_name).filter(Boolean).join('، ') };
}
const listLabSteps = async (db, lid) => (await db.prepare('SELECT * FROM lab_step WHERE lab=? ORDER BY idx').bind(lid).all()).results;
async function queueCurrentLabStepSave(db, l, data, ops, extraLog) {
  const steps = await listLabSteps(db, l.id); data.cur = getCurrentLabSteps(steps);
  const log = parseJsonOr(l.log, []) || []; if (extraLog) log.push(extraLog);
  ops.push(db.prepare('UPDATE labs SET data=?, log=?, upd=? WHERE id=?').bind(JSON.stringify(data), JSON.stringify(log.slice(-80)), nowIso(), l.id), bumpLabVersion(db));
  return data.cur;
}
/* steps of the open orders, for the lab workbench */
async function attachOpenOrderSteps(db, items) {
  const ids = items.filter(x => !['done', 'cancel'].includes(x.st)).map(x => x.id), S = {};
  for (let i = 0; i < ids.length; i += 90) { const ch = ids.slice(i, i + 90);
    (await db.prepare(`SELECT id, lab, idx, dept, dname, grp, st, asg, asg_name, acc_by, acc_name, acc_at, done_at, done_name, part, dc FROM lab_step WHERE lab IN (${ch.map(() => '?').join(',')}) ORDER BY idx`).bind(...ch).all()).results.forEach(s => (S[s.lab] = S[s.lab] || []).push(s)); }
  items.forEach(x => { x.steps = S[x.id] || []; });
}
