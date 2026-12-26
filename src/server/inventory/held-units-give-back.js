/* the very units a patient or a loan still holds of a stock item, and their return to the store at the value they left with */
const getMoveTooth = note => (/دندان (\S+)/.exec(note || '') || [])[1] || ''; /* the tooth the note of a stock row names */
const getMoveSession = note => (/جلسه‌ی (?:تکراری )?(\d+) جراحی/.exec(note || '') || [])[1] || ''; /* the surgery session it names (a correction, an edit, a removed session) */
/* The rows of a ref (a patient, «loan:…») on one item, in write order, become a list of units, in the order they were taken:
   { row, at, day, note, tooth: of the row it left by, cu: 1 = the supplier's (consigned), val: what it left with (null = no price then), free: 1 = taken beyond the stock before a
   shortage had a cost, so it left without a value (such a row of several units holds only the value of those that were there), alone: 1 = the item is short of such units now, so each unit
   comes back by a move of its own }.
   - a give-back takes off the unit with its value, of the tooth it names if it names one, the one a correction of the same session took before that of another session (what came back at another figure, by the rule before this one or onto a shortage without a value: a unit
     without a value, otherwise the one of that tooth, otherwise the last one);
   - a unit taken again before another row of the item is the same unit, the last one given back first (buildStockMoveOps costs it so). What it came back with and what it cost again cancel;
   - a restored file takes back the units its deletion gave, each with its own row again; when the item moved meanwhile, at the value of the new row.
   A loan is read over all items: a brand merge moves an open loan to the listed item. The supplier's units still owed for move with it by rows of their own; one that stayed on the old item
   (settled, or the listed item held another lot) comes back as our own, at the average. */
async function listHeldUnits(db, item, ref) {
  const r = trimToLength(ref, 60), loan = r.startsWith('loan:'), held = [], back = [], RS = /بازگردانی پرونده‌ی حذف‌شده/;
  const { results } = await db.prepare(`SELECT id, item, at, day, note, delta, qty, COALESCE(cu,0) cu, val, cost, COALESCE(ref,'')=? mine, (type='adj' AND note=?) cover FROM inv_moves WHERE ${loan ? 'ref' : 'item'}=? ORDER BY at, rowid`).bind(r, RETURN_COVER_NOTE, loan ? r : item).all();
  const last = (L, ok) => { for (let i = L.length - 1; i >= 0; i--) if (ok(L[i])) return L.splice(i, 1)[0]; return null; };
  const alone = (await db.prepare('SELECT 1 y FROM inv_items WHERE id=? AND COALESCE(qty,0)<COALESCE(cq,0) AND avg>0 AND ROUND(-COALESCE(val,0)*1.0/avg)<COALESCE(cq,0)-COALESCE(qty,0)').bind(item).first()) ? 1 : 0;
  const share = (v, n) => Array.from({ length: Math.max(0, n) }, (_, i) => Math.round(v * (i + 1) / n) - Math.round(v * i / n));
  let seq = 0;
  for (const m of results) { seq++;
    if (!m.mine) { if (!m.cover) back.forEach(u => { u.moved = 1; }); continue; }
    const d = Number(m.delta) || 0, cu = Number(m.cu) || 0, note = m.note || '', known = m.val !== null && m.val !== undefined;
    if (d < 0) {
      const restored = RS.test(note), row = { seq, row: m.id, at: m.at || '', day: m.day || '', note, tooth: getMoveTooth(note) }, again = c => last(back, u => u.cu === c && (!u.moved || restored));
      const unit = (o, c, val, free) => held.push(Object.assign({}, restored && o ? { seq: o.seq, row: o.row, at: o.at, day: o.day, note: o.note, tooth: o.tooth } : row, { item: m.item, cu: c, val, free: free ? 1 : 0, alone }));
      for (let i = 0; i < cu; i++) unit(again(1), 1, 0);
      const own = Array.from({ length: Math.max(0, -d - cu) }, () => again(0)), same = own.filter(o => o && !o.moved && o.val !== null && o.came !== null);
      const left = known ? -Number(m.val) - same.reduce((a, o) => a + o.came, 0) : 0, fresh = own.length - same.length, cost = Number(m.cost) || 0;
      const none = !known || !fresh || cost <= 0 ? 0 : left <= 0 ? fresh : Math.min(fresh, Math.max(0, -(Number(m.qty) || 0)), Math.max(0, fresh - Math.round(left / cost))); /* taken beyond the stock without a value */
      const S = share(left, fresh ? fresh - none : own.length);
      own.forEach(o => { const kept = same.includes(o), v = kept ? o.val + (fresh ? 0 : S.shift()) : S.length ? S.shift() : 0; unit(o, 0, !known ? null : Math.max(0, v), kept ? o.free && v <= 0 : known && cost > 0 && v <= 0); });
      if (restored) held.sort((a, b) => a.seq - b.seq);
    } else if (d > 0) {
      for (let i = 0; i < -cu; i++) { const u = last(held, x => x.cu); if (u) back.push(Object.assign(u, { came: 0, moved: 0 })); }
      const n = d + Math.min(0, cu), S = known ? share(Number(m.val), n) : null, t = getMoveTooth(note);
      for (let i = 0; i < n; i++) { const v = S ? S[i] : null, is = x => !x.cu && (v === null ? x.val === null : x.val !== null && Math.abs(x.val - v) <= 1), sn = getMoveSession(note);
        const pick = ok => (sn && (last(held, x => ok(x) && getMoveSession(x.note) === sn) || last(held, x => ok(x) && !getMoveSession(x.note)))) || last(held, ok);
        const u = (t && (pick(x => is(x) && x.tooth === t) || pick(x => is(x) && !x.tooth))) || pick(is) || last(held, x => x.free) || (t && last(held, x => !x.cu && x.tooth === t)) || last(held, x => !x.cu); if (u) back.push(Object.assign(u, { came: v, moved: 0 })); }
    }
  }
  return held.map(u => u.cu && u.item !== item ? Object.assign({}, u, { cu: 0, val: null }) : u);
}
/* the units a surgery session gives back of an item, first those that left with it (own), then one of the same tooth. had: the teeth of the recorded session with that item, one entry per unit; leave: the teeth that
   give theirs back, in the order they do (of: the tooth, for the note of the move). A tooth holds the last unit taken for it: when it took one again, the fixture before it had been moved to another tooth. A unit without a tooth of the session now (a fixture moved to another tooth moved nothing in the store) is,
   in the order they were taken, the unit of a tooth no other unit names. The units of a correction recorded before its rows named their tooth: the tooth that leaves gives the last one back */
function pickSessionUnits(held, n, own, had, leave) {
  const mine = held.filter(own).map(u => ({ u, t: '' })), rest = had.slice(), out = [], others = held.filter(u => !own(u));
  for (const x of mine.slice().reverse()) { const i = rest.indexOf(x.u.tooth); if (i >= 0) x.t = rest.splice(i, 1)[0]; }
  const bare = mine.filter(x => !x.t && !x.u.tooth);
  if (bare.length) for (const t of leave) { const i = rest.indexOf(t); if (i >= 0 && bare.length) bare.pop().t = rest.splice(i, 1)[0]; }
  for (const x of mine) if (!x.t) x.t = rest.shift() || '';
  for (const t of leave) { const i = mine.map(x => x.t).lastIndexOf(t); if (i >= 0) { out.push(Object.assign({}, mine.splice(i, 1)[0].u, { of: t })); continue; }
    const j = others.map(u => u.tooth).lastIndexOf(t); if (j >= 0) out.push(Object.assign({}, others.splice(j, 1)[0], { of: t })); }
  others.push(...mine.map(x => x.u));
  while (out.length < n && others.length) out.push(others.pop());
  while (out.length < n) out.push({ cu: 0, val: null });
  return out.slice(0, n);
}
/* n units of the list for a return that names none (a whole file, a loan): those without a value first, so they cover a shortage; then the supplier's; then our own. More than the ref
   holds come back as units without a known value (at the average) */
function pickUnitsToReturn(held, n) {
  const L = held.filter(u => u.free).concat(held.filter(u => u.cu), held.filter(u => !u.free && !u.cu)).slice(0, n);
  while (L.length < n) L.push({ cu: 0, val: null });
  return L;
}
/* those units back into the store, in this order: one move for neighbours of one value; a unit without a value always has a move of its own (the next one may find no shortage any more),
   and so has one that names its tooth, and every unit while the item is short of units without a value */
function buildGiveBackOps(db, item, units, type, by, note, ref, refName, x) {
  const ops = [];
  for (let i = 0; i < units.length;) { const u = units[i]; let n = 1, val = u.val;
    while (!u.free && !u.of && !u.alone && i + n < units.length) { const w = units[i + n]; if (w.free || w.cu !== u.cu || (w.val === null) !== (u.val === null) || Math.abs((w.val || 0) - (u.val || 0)) > 1) break; if (val !== null) val += w.val; n++; }
    ops.push(...buildStockMoveOps(db, item, n, type, by, note + (u.of ? ' — دندان ' + u.of : ''), ref, refName, Object.assign({}, x, { unit: { cu: u.cu ? n : 0, val: u.cu ? null : val, free: u.free } }))); i += n; }
  return ops;
}
