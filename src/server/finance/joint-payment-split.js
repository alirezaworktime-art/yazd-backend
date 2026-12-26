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

/* the other row of a part moved by a re-split: '…-a' (the giving file) ↔ '…-b' (the file that got it) */
const getTransferPairId = id => String(id).replace(/-([ab])$/, (m, x) => x === 'a' ? '-b' : '-a');
/* a re-split takes a part out of what a file still holds of a joint payment (calculateGiveableJointShare). A part cut from a cheque share follows that
   cheque (moveLinkedTransfersWithCheque). A part cut from the shares that are not cheques relies on those shares: when one of them (row) is voided, the
   re-splits go back, the newest first and whole, in both directions, until what each file gave away of these shares is covered by its shares that stay
   (after the last one is voided: all of them). So each file is back at an earlier answered split of the money that is still there.
   A cheque share never takes them back: they were not cut from it, and the money they were cut from is still received. They go back only while the other
   file still holds what it loses (its refunds and its own transfers stay covered); otherwise held = its name, short = that amount.
   → { rows: the giving rows of the parts, amt: what the file of `row` gets back by them, held, short } */
async function listResplitPartsToReturn(db, row) {
  const none = { rows: [], amt: 0, held: '', short: 0 }, jid = row.kind === 'chq' ? '' : (/^jt-(.+)-\d+[ab]$/.exec(String(row.id || '')) || [])[1] || ''; if (!jid) return none;
  const S = ((await db.prepare("SELECT id, plan, amount FROM pays WHERE st='ok' AND kind NOT IN ('chq','tr') AND id<>? AND id LIKE ?").bind(row.id, 'jt-' + jid + '-%').all()).results || []).filter(x => (/^jt-(.+)-\d+[ab]$/.exec(String(x.id)) || [])[1] === jid);
  const T = ((await db.prepare("SELECT * FROM pays WHERE kind='tr' AND st='ok' AND COALESCE(fol,'')='' AND grp LIKE ?").bind('js-' + jid + '-%').all()).results || []).filter(t => (/^js-(.+)-\d+$/.exec(String(t.grp || '')) || [])[1] === jid);
  const parts = T.filter(t => /-a$/.test(String(t.id)) && Number(t.amount) < 0).map(t => ({ t, b: T.find(x => x.id === getTransferPairId(t.id)), q: -Number(t.amount), n: Number(/\d+$/.exec(t.grp)[0]) })).filter(p => p.b && Number(p.b.amount) === p.q).sort((x, y) => y.n - x.n);
  const kept = own => S.filter(x => (x.plan === row.plan) === own).reduce((s, x) => s + (Number(x.amount) || 0), 0), mine = kept(true), theirs = kept(false), gives = p => p.t.plan === row.plan ? p.q : -p.q;
  let net = parts.reduce((s, p) => s + gives(p), 0), amt = 0; const rows = []; /* net: what the file of `row` gave the other file by the re-splits that stay */
  for (const p of parts) { if (net <= mine && -net <= theirs) break; net -= gives(p); amt += gives(p); rows.push(p.t); }
  if (amt > 0) { const o = parts[0].t.plan === row.plan ? parts[0].b : parts[0].t; if ((await refundCover(db, o.plan, amt)).short) return Object.assign(none, { held: o.name || 'پرونده‌ی دیگر', short: amt }); }
  return { rows, amt, held: '', short: 0 };
}
/* the parts picked by listResplitPartsToReturn go back with the payment they relied on: both rows of each part are voided, the first file's share of the
   joint payment follows, and the history of both files says why. → what the file of `row` got back by them */
async function returnResplitParts(db, req, role, row, st, rows) {
  const why = 'پرداختی که پشتوانه‌ی این تقسیم بود ' + (st === 'del' ? 'باطل شد' : st === 'bounce' ? 'برگشت خورد' : 'دوباره در انتظار شد'), by = getPaymentRecorderName(req), now = nowIso(); let n = 0, back = 0;
  for (const t of rows) { const id2 = getTransferPairId(t.id), b = await db.prepare('SELECT * FROM pays WHERE id=?').bind(id2).first(); if (!b) continue;
    const u = await db.prepare("UPDATE pays SET st='del', upd=? WHERE id IN (?,?) AND kind='tr' AND st='ok'").bind(now, t.id, id2).run(); if (!u.meta.changes) continue;
    const q = -Number(t.amount) || 0, jid = (/^js-(.+)-\d+$/.exec(String(t.grp || '')) || [])[1] || ''; n += t.plan === row.plan ? q : -q; back++;
    await db.batch([preparePaymentHistoryInsert(db, t, 'del', why, by, role, snapshotPayment(t), null), preparePaymentHistoryInsert(db, b, 'del', why, by, role, snapshotPayment(b), null),
      db.prepare('UPDATE joint_pay SET sa = sa + CASE WHEN a=? THEN ? ELSE ? END WHERE jid=?').bind(t.plan, q, -q, jid),
      prepareReceptionMoneyEventInsert(db, t.plan, by, role, 'تقسیم دوباره‌ی پرداخت مشترک برگشت: ' + formatPersianNumber(q) + ' تومان', why), prepareReceptionMoneyEventInsert(db, b.plan, by, role, 'تقسیم دوباره‌ی پرداخت مشترک برگشت: ' + formatPersianNumber(q) + ' تومان', why + ' (در پرونده‌ی ' + (t.name || 'دیگر') + ')'), bumpQueueVersion(db)]); }
  if (back) FIN_SYNC_AT = 0;
  return n;
}
