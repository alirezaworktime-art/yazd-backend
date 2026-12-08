/* ---------- lb1 (owner, 2026-12-08): «برگشت به مراحل قبلی» — reception or the lab supervisor sends an order in the making to any stage of its path (back, or
   forward over the stages between) and names the employee who gets that stage. Reason optional. Back: that stage and every later one of the same part wait
   again (like «باز کردن دوباره»: a row in the returns report, rets + 1, reop mark); forward: the stages between are closed «رد شد». Who did what before is kept on
   the order (labs.data.gos, last 20) and in the history; files, money, performance rows and the order sheet are not touched. op 'goto' of labStep. ---------- */
async function lb1Goto(db, req) {
  const me = await l2Me(db, req);
  if (!me.id || !(me.sup || me.recep)) return { ok: false, error: 'برگرداندن کار به مرحله‌ی دیگر با حساب پذیرش یا سرپرست لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const d = parse(l.data, {}) || {};
  if (l.st !== 'making' || d.del) return { ok: false, error: 'فقط برای کار در حال ساخت.' };
  const steps = await l2Steps(db, l.id), t = steps.find(x => x.id === String(req.sid || '')); if (!t) return { ok: false, error: 'این مرحله پیدا نشد.' };
  if (m36Fin(t)) return { ok: false, error: 'مرحله‌ی «' + t.dname + '» ارجاع ندارد؛ سفارش خودکار به «آماده‌ی خروج» می‌رود.' };
  const defs = await l2Defs(db), u = defs.staff.find(x => x.id === String(req.uid || '') && x.active); if (!u) return { ok: false, error: 'کارمندی را که این مرحله به او می‌رسد انتخاب کنید.' };
  const P = steps.filter(x => (x.part || '') === (t.part || '')).sort((a, b) => a.idx - b.idx);
  const cur = P.filter(x => !m36Fin(x) && (x.st === 'acc' || (x.st === 'pend' && l2Avail(steps, x, l.st))));
  if (cur.some(x => x.id === t.id)) return { ok: false, error: 'کار همین الان در این مرحله است؛ برای عوض کردن کارمند «تغییر انجام‌دهنده» را بزنید.' };
  const back = l2Done(t) || !cur.length || t.idx < Math.min(...cur.map(x => x.idx));
  const text = tcut(String(req.text || '').trim(), 500), now = nowIso(), ops = [], who = x => x.acc_name || x.asg_name || '';
  const fromTxt = cur.length ? cur.map(x => '«' + x.dname + '»' + (who(x) ? ' (در دست ' + who(x) + ')' : '')).join('، ') : 'پایان ساخت';
  const snap = x => ({ id: x.id, dname: x.dname, st: x.st, asg: x.asg_name || '', acc: x.acc_name || '', acc_at: x.acc_at || '', done: x.done_name || '', done_at: x.done_at || '', note: x.note || '' });
  let moved;
  if (back) {
    moved = P.filter(x => x.idx >= t.idx && !m36Fin(x));
    ops.push(await l2Ret(db, l, 'refresh', steps, t, text || 'برگشت به مرحله‌ی «' + t.dname + '»', me.name));
    P.filter(x => x.idx >= t.idx).forEach(x => ops.push(db.prepare(`UPDATE lab_step SET st='pend', acc_by=NULL, acc_name=NULL, acc_at=NULL, done_by=NULL, done_name=NULL, done_at=NULL WHERE id=?`).bind(x.id)));
    d.rets = (Number(d.rets) || 0) + 1;
    d.reop = d.reop && typeof d.reop === 'object' ? d.reop : {}; d.reop[t.id] = now; { const ks = Object.keys(d.reop); if (ks.length > 60) delete d.reop[ks[0]]; }
  } else {
    moved = P.filter(x => x.idx < t.idx && !l2Done(x) && !m36Fin(x) && !(t.grp > 0 && x.grp === t.grp));
    moved.forEach(x => ops.push(db.prepare(`UPDATE lab_step SET st='skip', done_by=?, done_name=?, done_at=?, note=? WHERE id=?`).bind(me.id, me.name, now, tcut('پرش به مرحله‌ی «' + t.dname + '»' + (text ? ': ' + text : ''), 1000), x.id)));
  }
  ops.push(db.prepare('UPDATE lab_step SET asg=?, asg_name=? WHERE id=?').bind(u.id, u.name, t.id));
  if (/طراح|design|cad/i.test(String(t.dname || ''))) d.designer = { id: u.id, name: u.name };
  if (Array.isArray(d.noauto)) d.noauto = d.noauto.filter(x => x !== t.id);
  if (d.back && moved.concat([t]).some(x => x.id === d.back.sid)) delete d.back;
  d.gos = (Array.isArray(d.gos) ? d.gos : []).concat([{ at: now, by: me.name, dir: back ? 'back' : 'fwd', from: cur.map(x => x.id), to: t.id, dname: t.dname, uid: u.id, name: u.name, text, prev: moved.map(snap) }]).slice(-20);
  await db.batch(ops);
  const note = (back ? 'برگشت کار از ' + fromTxt + ' به مرحله‌ی «' + t.dname + '»' : 'پرش کار از ' + fromTxt + ' به مرحله‌ی «' + t.dname + '»') + ' — ارجاع به ' + u.name + (text ? ': ' + text : '');
  const o2 = []; await l2SaveCur(db, l, d, o2, { st: '', at: now, by: me.name, note, lab: 1 }); o2.push(bump(db)); await db.batch(o2);
  if (!back) for (const x of moved) { try { if (d.outs && d.outs[x.id]) await m27Back(db, l.id, x.id, me.name, 1); } catch (e) { console.error('lb1 out', e && e.message); } }
  await l8Ev(db, req, l.id, back ? 'reopen' : 'skip', { step: t.dname, dept: String(t.dept), detail: note });
  try { await m36After(db, l.id, {}); } catch (e) { console.error('lb1 after', e && e.message); }
  return { ok: true, dir: back ? 'back' : 'fwd' };
}
{ const _s = labStep; labStep = async function (db, req) {
  if (String((req && req.op) || '') === 'goto') { await m36Mig(db); return lb1Goto(db, req); }
  return _s.apply(this, arguments); }; }
