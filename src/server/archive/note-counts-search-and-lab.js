/* who sees which notes: the lab, the number of notes on a card, the search of the storekeeper */
/* puts the notes addressed to the lab on its order cards (listFilteredLabOrders and listLabOfficeOrders call it) */
async function attachNotesForLab(db, items) {
  await initNotesTable(db); const plans = [...new Set(items.map(x => x && x.plan).filter(Boolean))].slice(0, 400); if (!plans.length) return;
  const q = `SELECT id, plan, at, stage, by, kind, text, img, author, tos FROM fx_note WHERE del=0 AND tos LIKE '%"lab"%' AND plan IN (${plans.map(() => '?').join(',')}) ORDER BY at DESC`;
  const N = (await db.prepare(q).bind(...plans).all()).results, by = {}; N.forEach(n => { (by[n.plan] = by[n.plan] || []).push(n); });
  items.forEach(x => { if (x && x.plan) x.notes = (by[x.plan] || []).slice(0, 8).map(n => ({ id: n.id, at: n.at, stage: n.stage, by: n.by, author: n.author, kind: n.kind, text: n.text, img: n.kind === 'pen' ? n.img : '' })); });
}

/* ---------- «بخش توضیحات در تمام کارتابل‌ها برای تمام نقش‌ها»
   (1) every role reads and writes the stage notes (fx_note): the manager and the storekeeper too (NOTE_WRITER_ROLES).
   (2) the writer is the logged-in person: with a personal account the server puts that account's name as the author of a new note; with a
       shared role password the typed name stays (required, as before). An edit never changes the writer (the editor goes to updBy), and a note
       is edited / deleted only from the cartable that wrote it, or by the manager (review 1).
       The cartable the note was written from is the note's role column (already stored), shown next to the writer.
   (3) the lab sees only notes addressed to the lab or written by the lab (checked here, not only hidden in the page); a plain lab employee (m40)
       only for patients that have an order referred to him.
   (4) runNoteLookupOp: op 'counts' = notes per patient for the «📝 توضیحات (n)» button on cartable cards; op 'find' = the storekeeper's patient search
       (name or file number; id, name and file number only). ---------- */
const getNoteRecipients = n => { try { const t = JSON.parse((n && n.tos) || '[]'); return Array.isArray(t) ? t : []; } catch (e) { return []; } };
const isNoteForLab = n => !!n && (n.role === 'lab' || getNoteRecipients(n).includes('lab'));
async function canLabUserSeePlan(db, req, plan) { const me = await getPlainLabEmployee(db, req); if (!me) return true; if (!plan) return false;
  return !!(await db.prepare('SELECT 1 AS y FROM lab_step s JOIN labs l ON l.id=s.lab WHERE l.plan=? AND (s.asg=? OR s.acc_by=? OR s.done_by=?) LIMIT 1').bind(plan, me.id, me.id, me.id).first()); }

async function runNoteLookupOp(db, req, role) {
  const op = String((req && req.op) || '');
  if (op === 'counts') {
    if (role === 'lab') return { ok: true, n: {} };
    const ids = [...new Set((Array.isArray(req.ids) ? req.ids : []).filter(x => typeof x === 'string').map(x => trimToLength(x, 80)).filter(Boolean))].slice(0, 400), out = {};
    if (!ids.length) return { ok: true, n: out };
    await initNotesTable(db);
    for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90);
      const { results } = await db.prepare(`SELECT plan, COUNT(*) AS c FROM fx_note WHERE del=0 AND plan IN (${part.map(() => '?').join(',')}) GROUP BY plan`).bind(...part).all();
      results.forEach(x => { out[x.plan] = Number(x.c) || 0; }); }
    return { ok: true, n: out };
  }
  if (op === 'find') {
    if (!['inventory', 'manager', 'accountant'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
    const q = trimToLength(toTrimmedEnglishDigits(String(req.q || '')).replace(/\s+/g, ' '), 60); if (q.length < 2) return { ok: true, items: [] };
    const like = '%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%', F = "CASE WHEN json_valid(data) THEN json_extract(data,'$.h.file') END AS f";
    let byFile = []; /* the file number through its index (pf1), the name with LIKE: no JSON scan of every plan */
    try { byFile = (await db.prepare(`SELECT id, name, ${F} FROM plans INDEXED BY plans_hfile WHERE json_valid(data) AND CAST(json_extract(data,'$.h.file') AS TEXT)=? LIMIT 5`).bind(q).all()).results; } catch (e) { byFile = []; }
    const { results } = await db.prepare(`SELECT id, name, ${F} FROM plans WHERE name LIKE ? ESCAPE '\\' ORDER BY updatedAt DESC LIMIT 20`).bind(like).all();
    const seen = new Set(), L = []; for (const x of byFile.concat(results)) if (!seen.has(x.id) && L.length < 20) { seen.add(x.id); L.push(x); }
    return { ok: true, items: L.map(x => ({ id: x.id, name: x.name || '', file: x.f == null ? '' : String(x.f) })) };
  }
  return { ok: false, error: 'درخواست نامعتبر' };
}
