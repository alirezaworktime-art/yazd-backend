/* the split of a joint payment asked again when the first file's surgery part changed */
/* the joint payments of a file (or one, jid) with the re-split question: when the first file's surgery part is no longer the one the split was last
   answered for, the first file's share would be min(whole, max(0, what it owed then + the change)); the difference to its share now is the move
   (> 0: from the second file to the first). Asked only while every share is still live (received or a cheque in hand). A move to the first file is at most
   what it still owes of its surgery part, a move from it at most what it holds beyond that part, and every move at most what the giving file still holds of this payment (calculateGiveableJointShare). */
async function listJointPayments(db, plan, jid) {
  await initJointPayments(db);
  const L = jid ? (await db.prepare('SELECT * FROM joint_pay WHERE jid=?').bind(jid).all()).results : (await db.prepare('SELECT * FROM joint_pay WHERE a=? OR b=? ORDER BY at').bind(plan, plan).all()).results;
  const out = [];
  for (const j of L || []) {
    const S = (await db.prepare("SELECT st, amount FROM pays WHERE id LIKE ?").bind('jt-' + j.jid + '-%').all()).results || [];
    const live = S.filter(x => x.st === 'ok' || x.st === 'wait').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const oa = await getRow(db, j.a), ob = await getRow(db, j.b); if (!oa || !ob) continue;
    const x = { jid: j.jid, a: j.a, b: j.b, an: oa.name || '', bn: ob.name || '', af: getFileNumber(oa), bf: getFileNumber(ob), total: Number(j.total) || 0, sa: Number(j.sa) || 0, at: j.at, by: j.by || '', live, log: parseJsonOr(j.log, []) || [] };
    x.sb = x.total - x.sa;
    if (live === x.total) { const s = await getSurgeryPartOwed(db, oa), ideal = Math.min(x.total, Math.max(0, (Number(j.oa) || 0) + s.need - (Number(j.need0) || 0))), d = ideal > x.sa ? Math.min(ideal - x.sa, s.owed) : Math.max(ideal - x.sa, Math.min(0, s.need - s.got));
      x.need = s.need; x.nack = Number(j.nack) || 0;
      const move = s.need !== x.nack && d !== 0 ? Math.sign(d) * (await calculateGiveableJointShare(db, j.jid, d > 0 ? j.b : j.a, d > 0 ? 'b' : 'a', Math.abs(d))).amt : 0;
      if (move !== 0) x.ask = { from: x.nack, to: s.need, move, sa: x.sa + move, sb: x.sb - move }; }
    out.push(x);
  }
  return out;
}
/* up to `want` toman that file `plan` can give out of its shares of a joint payment (side 'a' | 'b', with the earlier re-splits): received money first, at most
   what is left of the file's received money after its refunds, then cheques still in hand; a part taken from a cheque keeps the cheque's status and follows
   it (never booked as received while the cheque has not cleared) */
async function calculateGiveableJointShare(db, jid, plan, side, want) {
  const sum = async (t, st) => Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM ${t} WHERE plan=? AND st IN (${st})`).bind(plan).first()).s) || 0;
  let ok = await sum('pays', "'ok'") - await sum('refunds', "'open','paid'"), left = Math.min(want, Math.max(0, ok + await sum('pays', "'wait'"))); ok = Math.max(0, ok);
  const S = ((await db.prepare("SELECT * FROM pays WHERE id LIKE ? AND plan=? AND st IN ('ok','wait') ORDER BY id").bind('jt-' + jid + '-%', plan).all()).results || []).filter(x => String(x.id).endsWith(side));
  const T = (await db.prepare("SELECT fol, amount, st FROM pays WHERE kind='tr' AND grp LIKE ? AND plan=? AND st IN ('ok','wait') ORDER BY at, id").bind('js-' + jid + '-%', plan).all()).results || [];
  const src = [], of = (fol, st) => { let z = src.find(y => y.fol === fol); if (!z) src.push(z = { fol, st, amt: 0 }); return z; };
  for (const x of S) of(x.kind === 'chq' ? x.grp || x.id : '', x.st).amt += Number(x.amount) || 0;
  for (const t of T) { const x = t.fol && S.find(y => y.id === t.fol && y.grp); of(x ? x.grp : t.fol || '', t.st).amt += Number(t.amount) || 0; }
  const ord = z => z.st === 'wait' ? 2 : z.fol ? 1 : 0; src.sort((x, y) => ord(x) - ord(y));
  const parts = []; let amt = 0;
  for (const z of src) { const q = Math.min(left, Math.max(0, z.amt), z.st === 'ok' ? ok : Infinity); if (q <= 0) continue; left -= q; amt += q; if (z.st === 'ok') ok -= q; parts.push({ amt: q, st: z.st, fol: z.fol }); }
  return { amt, parts };
}
/* the answer to the re-split question: yes = the difference moves between the two files (two linked rows, today); no = the split stays */
async function resplitJointPayment(db, req, role) {
  await initPaymentHistory(db);
  const jid = String(req.jid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24); if (jid.length < 8) return { ok: false, error: 'پرداخت مشترک پیدا نشد.' };
  const P = (await listJointPayments(db, '', jid))[0]; if (!P) return { ok: false, error: 'پرداخت مشترک پیدا نشد.' };
  if (!P.ask) return { ok: true, same: 1 };
  const yes = !!req.yes, mv = P.ask.move;
  if (Number(req.move) !== mv) return { ok: false, error: 'مبلغ‌ها عوض شده است؛ پرونده را دوباره باز کنید. چیزی تغییر نکرد.' };
  const by = trimToLength(req.by, 60) || ((req._user && req._user.name) || ''), n = P.log.length + 1, now = nowIso();
  const G = yes ? await calculateGiveableJointShare(db, jid, mv > 0 ? P.b : P.a, mv > 0 ? 'b' : 'a', Math.abs(mv)) : null;
  if (G && G.amt !== Math.abs(mv)) return { ok: false, error: 'پرونده‌ای که این مبلغ از آن کم می‌شود دیگر این پول را ندارد؛ استرداد و انتقال آن را بررسی کنید و پرونده را دوباره باز کنید. چیزی تغییر نکرد.' };
  const log = P.log.concat([{ at: now, by, role, from: P.ask.from, to: P.ask.to, move: yes ? mv : 0, yes: yes ? 1 : 0 }]).slice(-30);
  const u = await db.prepare('UPDATE joint_pay SET sa=?, nack=?, log=? WHERE jid=? AND sa=? AND nack=?').bind(yes ? P.ask.sa : P.sa, P.ask.to, JSON.stringify(log), jid, P.sa, P.nack).run();
  if (!u.meta.changes) return { ok: false, error: 'همین پرسش هم‌زمان جواب داده شد؛ پرونده را دوباره باز کنید.' };
  const oa = await getRow(db, P.a), ob = await getRow(db, P.b), ch = 'پارت جراحی «' + (oa.name || '') + '» از ' + formatPersianNumber(P.ask.from) + ' به ' + formatPersianNumber(P.ask.to) + ' تومان';
  if (yes) {
    const r = await moveMoney(db, { id: 'js-' + jid + '-' + n, from: mv > 0 ? ob : oa, to: mv > 0 ? oa : ob, amt: Math.abs(mv), parts: G.parts, by, role, label: 'تقسیم دوباره‌ی پرداخت مشترک', why: ch });
    return { ok: true, moved: mv, sa: P.ask.sa, sb: P.ask.sb, id: r.id }; }
  await db.batch([prepareReceptionMoneyEventInsert(db, P.a, by, role, 'تقسیم دوباره‌ی پرداخت مشترک انجام نشد', ch + '؛ سهم‌ها همان ماند'), prepareReceptionMoneyEventInsert(db, P.b, by, role, 'تقسیم دوباره‌ی پرداخت مشترک انجام نشد', ch + '؛ سهم‌ها همان ماند'), bumpQueueVersion(db)]);
  return { ok: true, moved: 0 };
}

/* a re-split takes a part out of what a file still holds of a joint payment (calculateGiveableJointShare). A part cut from a cheque share follows that
   cheque (moveLinkedTransfersWithCheque). A part cut from the shares that are not cheques relies on those shares: when one of them (row) is voided, the
   newest such parts the file gave go back, whole, until the shares that stay (with the parts the file got the same way) cover the parts that stay.
   A cheque share never takes them back: they were not cut from it, and the money they were cut from is still received. A part goes back only while the
   file that got it still holds it (its refunds and its own transfers stay covered); held = the name of a file that does not.
   → { rows: the giving file's rows, amt: their sum, held } */
async function listResplitPartsToReturn(db, row) {
  const none = { rows: [], amt: 0, held: '' }, jid = row.kind === 'chq' ? '' : (/^jt-(.+)-\d+[ab]$/.exec(String(row.id || '')) || [])[1] || ''; if (!jid) return none;
  const S = ((await db.prepare("SELECT id, amount FROM pays WHERE plan=? AND st='ok' AND kind NOT IN ('chq','tr') AND id<>? AND id LIKE ?").bind(row.plan, row.id, 'jt-' + jid + '-%').all()).results || []).filter(x => (/^jt-(.+)-\d+[ab]$/.exec(String(x.id)) || [])[1] === jid);
  const T = ((await db.prepare("SELECT * FROM pays WHERE plan=? AND kind='tr' AND st='ok' AND COALESCE(fol,'')='' AND grp LIKE ? ORDER BY at DESC, id DESC").bind(row.plan, 'js-' + jid + '-%').all()).results || []).filter(t => (/^js-(.+)-\d+$/.exec(String(t.grp || '')) || [])[1] === jid);
  const short = -S.concat(T).reduce((s, x) => s + (Number(x.amount) || 0), 0); if (!(short > 0)) return none;
  const rows = [], took = {}; let amt = 0, held = '';
  for (const t of T) { if (amt >= short) break; const q = -Number(t.amount) || 0; if (!(q > 0)) continue;
    const b = /-a$/.test(String(t.id)) ? await db.prepare("SELECT plan, name, amount, st FROM pays WHERE id=? AND kind='tr'").bind(String(t.id).replace(/-a$/, '-b')).first() : null;
    if (!b || b.st !== 'ok' || Number(b.amount) !== q) continue;
    if ((await refundCover(db, b.plan, (took[b.plan] || 0) + q)).short) { held = held || b.name || 'پرونده‌ی دیگر'; continue; }
    took[b.plan] = (took[b.plan] || 0) + q; rows.push(t); amt += q; }
  return { rows, amt, held: amt >= short ? '' : held };
}
/* the parts picked by listResplitPartsToReturn go back with the payment they relied on: both rows of each part are voided, the first file's share of the
   joint payment follows, and the history of both files says why */
async function returnResplitParts(db, req, role, row, st, rows) {
  const why = 'پرداختی که پشتوانه‌ی این تقسیم بود ' + (st === 'del' ? 'باطل شد' : st === 'bounce' ? 'برگشت خورد' : 'دوباره در انتظار شد'), by = getPaymentRecorderName(req), now = nowIso(); let n = 0;
  for (const t of rows) { const id2 = String(t.id).replace(/-a$/, '-b'), b = await db.prepare('SELECT * FROM pays WHERE id=?').bind(id2).first(); if (!b) continue;
    const u = await db.prepare("UPDATE pays SET st='del', upd=? WHERE id IN (?,?) AND kind='tr' AND st='ok'").bind(now, t.id, id2).run(); if (!u.meta.changes) continue;
    const q = -Number(t.amount) || 0, jid = (/^js-(.+)-\d+$/.exec(String(t.grp || '')) || [])[1] || ''; n += q;
    await db.batch([preparePaymentHistoryInsert(db, t, 'del', why, by, role, snapshotPayment(t), null), preparePaymentHistoryInsert(db, b, 'del', why, by, role, snapshotPayment(b), null),
      db.prepare('UPDATE joint_pay SET sa = sa + CASE WHEN a=? THEN ? ELSE ? END WHERE jid=?').bind(t.plan, q, -q, jid),
      prepareReceptionMoneyEventInsert(db, t.plan, by, role, 'تقسیم دوباره‌ی پرداخت مشترک برگشت: ' + formatPersianNumber(q) + ' تومان', why), prepareReceptionMoneyEventInsert(db, b.plan, by, role, 'تقسیم دوباره‌ی پرداخت مشترک برگشت: ' + formatPersianNumber(q) + ' تومان', why + ' (در پرونده‌ی ' + (t.name || 'دیگر') + ')'), bumpQueueVersion(db)]); }
  if (n) FIN_SYNC_AT = 0;
  return n;
}
