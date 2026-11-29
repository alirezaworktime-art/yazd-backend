/* ---- manager dashboard ---- */
async function stats(db) {
  const [pl, py, lb, ap, tk] = await db.batch([
    db.prepare('SELECT id, status, createdAt, doneAt, total, queue, surgN, settle, data, surg, pros, lost FROM plans'),
    db.prepare('SELECT plan, kind, amount, due, st, at FROM pays'),
    db.prepare('SELECT plan, st, due, created, upd, name FROM labs'),
    db.prepare(`SELECT day, kind, st FROM appts WHERE day>=?`).bind(addDays(-400)),
    db.prepare(`SELECT kind, due, done FROM tasks WHERE done=0`)]);
  const plans = pl.results.map(o => {
    const d = parse(o.data, {}), h = d.h || {}, sg = parse(o.surg, null) || {}, pr = parse(o.pros, null) || {}, lost = parse(o.lost, null);
    const imp = (sg.sessions || []).reduce((a, s) => a + Object.keys(s.imp || {}).length, 0);
    return { id: o.id, st: o.status, c: o.createdAt || '', d: o.doneAt || '', t: Number(o.total) || 0, q: o.queue || '', b: d.brand || '', doc: h.doc || '', asst: h.asst || '', city: h.city || '', ref: h.ref || '',
      sn: Number(o.surgN) || 0, sf: sg.finishedAt || '', s1: ((sg.sessions || [])[0] || {}).savedAt || '', diff: Number(sg.diff) || 0, imp, ps: pr.stage || '', pa: pr.at || '', lr: lost ? (lost.cr || lost.r || '') : '', la: lost ? lost.at : '' };
  });
  return { ok: true, at: nowIso(), today: tehranDay(), plans, pays: py.results, labs: lb.results, appts: ap.results, tasks: tk.results };
}

