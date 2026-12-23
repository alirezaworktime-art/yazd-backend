/* ---- fx4: one balance for every place (file, debtors / creditors, gate, refund cap), approvals, refunds, cheques ---- */
const FX4_ACK = { staff: 1, consultant: 1, manager: 1 };
const FX4_MONEYR = { staff: 1, consultant: 1, manager: 1, accountant: 1 };
const FX4_TREATQ = ['surgdone', 'surgpart'];
const fx4Treated = o => Number(o.surgN) > 0 || !!(o.pros && o.pros !== '' && !fx5PonlyNew(o.pros)) || FX4_TREATQ.includes(o.queue || '');
/* the patient's balance from the plan row, its payments and its refunds: fx4BalCalc is in outside-plan-invoices.js */
/* layers: fx4 + M4 (finance/075: the cache of invoices outside the plan is loaded first) */
/* o._money = [payments, refunds] of a row whose money was read already with many others (rcmBalMap) */
async function fx4Bal(db, o) {
  await fx7XLoad(db);
  const [p, r] = o._money || await db.batch([db.prepare("SELECT kind, amount, st FROM pays WHERE plan=? AND st<>'del'").bind(o.id), db.prepare('SELECT amount, st FROM refunds WHERE plan=?').bind(o.id)]);
  { const d = typeof o.data === 'string' ? (parse(o.data, {}) || {}) : (o.data || {}); if (j1Need(d)) o = Object.assign({}, o, { _j1ev: (await j1Ev(db, [o.id]))[o.id] || [] }); } /* fa1 J (plans/100): an older accepted amount read from the history */
  return fx4BalCalc(o, p.results, r.results);
}
/* what has to be paid (or promised by cheque) before this step */
/* fx4Short — one definition, contains layers (in the order they run): o3s (finance/183) and pl10 (plans/100) for option 3, M4 (finance/075), fx4 (the
   base), fix6b A2 (finance/057). It is only called while a request is handled, so pl10Opt3 / pl10Pct (plans/100) exist by then. */
/* td2 #7 (owner, 2026-12-17): full = 1 asks what is still owed of the WHOLE surgery part (option 3 too): option 3's agreed % only gates the referral to
   surgery and the discharge; the rest of the surgery part is still owed and is shown (sheet, cards, badges), never «settled» */
async function fx4Short(db, o, step, full) {
  /* option 3 (pl10Opt3): before surgery / discharge only the agreed % (pl10Pct, default 70) is asked for, plus an open surgery cost difference at discharge */
  try { if (o && step !== 'deliv' && !full) { const d = parse(o.data, {}) || {}; if (pl10Opt3(d)) {
    /* o3s: the % is taken of the SURGERY part (rescaled to the plan total exactly as the base does below; plans without parts: the whole plan), rounded to 100,000 like the page */
    const b = await fx4Bal(db, o), T = Math.max(0, Number(o.total) || 0), pt = d.parts && typeof d.parts === 'object' ? d.parts : null;
    const pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0;
    const S = pt && pS + pP > 0 && T ? Math.round(pS * T / (pS + pP)) : T;
    const need = Math.min(T, Math.round(S * pl10Pct(d) / 100 / 1e5) * 1e5), got = b.paid + b.wait, done = step === 'dis' ? surgeryDoneCost(o, S) : null;
    return Math.max(0, (step === 'dis' ? (done !== null ? Math.min(need, done) : need + Math.max(0, (b.diff || 0) - (b.waived || 0) - (b.hlBack || 0))) : need) - got); } } }
  catch (e) { console.error('o3s short', e && e.message);
    /* pl10 (the rule before o3s: the % of the whole plan) still answers when the o3s calculation above threw — as the old chain did */
    try { if (o && step !== 'deliv' && !full) { const d = parse(o.data, {}) || {}; if (pl10Opt3(d)) { const b = await fx4Bal(db, o), T = Math.max(0, Number(o.total) || 0), got = b.paid + b.wait, need = Math.min(T, Math.round(T * pl10Pct(d) / 100)); return Math.max(0, (step === 'dis' ? need + Math.max(0, (b.diff || 0) - (b.waived || 0) - (b.hlBack || 0)) : need) - got); } } } catch (e) { console.error('pl10 short', e && e.message); } }
  /* M4: the balance is asked with the step (_fx7gate, on a copy of the row), so money paid for services outside the plan does not count for the plan's gate */
  const og = o ? Object.assign({}, o, { _fx7gate: step }) : o;
  /* fx4 (base) */
  const b = await fx4Bal(db, og), d = parse(og.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(og.total) || 0);
  const got = b.paid + b.wait - (d.arc && d.fx4c && d.arc.vt != null && step !== 'deliv' ? Math.min(b.arcOk, Number(d.arc.vt) || 0) : 0); /* fx5: paper-file payments paid the paper visits */
  if (step === 'deliv') return Math.max(0, b.total - got);
  let S = pt ? Math.max(0, Number(pt.S) || 0) : T; /* plans confirmed before fx3 have no parts: the whole plan is asked for */
  if (pt && (Number(pt.S) || 0) + (Number(pt.P) || 0) > 0 && T) S = Math.round(S * T / ((Number(pt.S) || 0) + (Number(pt.P) || 0)));
  const done = step === 'dis' ? surgeryDoneCost(og, S) : null; /* td3 #12: a surgery not finished yet asks for the session(s) done */
  const need = step === 'dis' ? (done !== null ? done : Math.max(0, S + b.diff - b.waived - (b.hlBack || 0))) : Math.min(S, T || S);
  const s = Math.max(0, need - got);
  /* fix6b A2: plans confirmed before fix6b — a rounding gap of up to 1,000,000 toman does not stop surgery / discharge */
  if (s > 0 && s <= 1e6 && (step === 'surg' || step === 'dis')) { const d6 = parse(og.data, {}) || {}; if (!d6.fx6b) return 0; }
  return s;
}
/* td3 #12 (owner, 2026-12-20): while a surgery is not finished, the discharge and the settlement of that day ask for the cost of the session(s) done —
   the surgery-day amount without the prosthesis part the sessions carry (sg.prs, stored by the surgery page), never more than the surgery part (+ the
   «سایر خدمات» rows of the open sessions); the rest of the surgery part waits for the next session. null: before surgery, after the finish, a paper
   course, or sessions saved before td3 (no sg.prs) — those keep the whole surgery part as before. */
function surgeryDoneCost(o, S) {
  const sg = typeof (o && o.surg) === 'string' ? (parse(o.surg, {}) || {}) : ((o && o.surg) || {});
  if (!Array.isArray(sg.sessions) || !sg.sessions.length || sg.finished || sg.arc || sg.prs === undefined) return null;
  const a = Number(sg.actual), p = Number(sg.prs); if (!Number.isFinite(a) || !Number.isFinite(p)) return null;
  return Math.max(0, Math.min(Math.max(0, Number(S) || 0) + td2OthOpen(sg), a - Math.max(0, p) - Math.max(0, Number(sg.hlBack) || 0) /* healings given back in an earlier course */));
}
/* fx4Gate — the payment gate before a step (fx3Step: referral to surgery, discharge, prosthesis delivery). One definition, contains layers, in the
   order they run: q7 (plans/119), pl10 (plans/100), fix7c (prosthesis/066), fix7b (surgery/065), fix6a (prosthesis/056), fx4 (the base).
   Each part reads the step and the row again by itself, exactly as the old chain did; an error in the q7 / pl10 / fix7c / fix6a part is only logged. */
async function fx4Gate(db, req, role) {
  /* q7: reception cannot refer to the surgeon while the patient's plan is not chosen yet */
  try { const n = await fx3Step(db, req);
    if (n && n.step === 'surg' && role === 'staff') { const o = n.o || await getRow(db, n.id); if (o) { const d = parse(o.data, {}) || {}; if (d.pay && d.pay.plater && d.alt && d.alt.mode !== 'none') return { ok: false, error: 'طرح درمان بیمار هنوز انتخاب نشده (مشاور به پذیرش ارجاع داده)؛ از «تعیین تکلیف مالی» طرح انتخابی بیمار را ثبت کنید.' }; } } } catch (e) { console.error('q7 gate', e && e.message); }
  /* pl10: referral to the surgeon by reception — the brand must be chosen, and a short payment stops it unless the consultant / manager allowed it (fx4ok) */
  try { const n = await fx3Step(db, req);
    if (n && n.step === 'surg' && role === 'staff') { const o = n.o || await getRow(db, n.id);
      if (o) { const d = parse(o.data, {}) || {};
        if (d.pay && d.pay.blater && d.brand === 'ref') return { ok: false, error: 'برند ایمپلنت بیمار هنوز انتخاب نشده؛ از «تعیین تکلیف مالی» برند را بپرسید و ثبت کنید.' };
        const short = await fx4Short(db, o, 'surg');
        if (short > 0) { const k = 'fx4ok:' + o.id + ':surg'; if (!(await kvGet(db, k))) return { ok: false, error: 'تسویه‌ی مالی بیمار انجام نشده (' + ux2N(short) + ' تومان مانده)؛ اول از «تعیین تکلیف مالی» نقد و چک‌ها را طبق طرح ثبت کنید. استثنا فقط با اجازه‌ی مشاور یا مدیر.' }; if (tcut(req.payAck, 300).length < 3) req.payAck = 'با اجازه‌ی مشاور / مدیر'; } } } } catch (e) { console.error('pl10 gate', e && e.message); }
  /* fix7c: delivery without any lab order asks «really delivered?» (answered with noLabAck) */
  if (!req.noLabAck) { try { const ask = await f7cNoLabAsk(db, req); if (ask) return ask; } catch (e) { console.error('fix7c nolab', e && e.message); } }
  /* fix7b W1: from here on fx4AckLog only collects its note / «collect» task (req._fx7acks); handle writes them after the step succeeded */
  req._fx7defer = 1;
  try {
  /* fix6a: delivery while lab orders are still open asks first (answered with labAck) */
  if (!req.labAck) { try { const ask = await f6DelivAsk(db, req); if (ask) return ask; } catch (e) { console.error('fix6a deliv', e && e.message); } }
  /* fx4 (base) */
  const n = await fx3Step(db, req); if (!n) return null;
  const o = n.o || await getRow(db, n.id); if (!o) return null;
  const d = parse(o.data, {}) || {};
  if ((n.step === 'surg' || n.step === 'deliv') && o.status === 'modified' && d.fx4chg) return { ok: false, error: 'طرح درمان این بیمار بعد از تأیید تغییر کرده است؛ ' + (n.step === 'surg' ? 'قبل از جراحی' : 'قبل از تحویل پروتز') + ' مشاور باید طرح تازه را تأیید کند و از بیمار امضا بگیرد.' };
  const short = await fx4Short(db, o, n.step); if (!(short > 0)) return null;
  if (!FX4_ACK[role]) { /* doctor, surgery, accountant: reception or the consultant decides */
    const k = 'fx4ok:' + o.id + ':' + n.step;
    if (await kvGet(db, k)) { req._fx4ok = k; return null; } /* fx5: removed after the step succeeds */
    if (!(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='payok' AND done=0").bind(o.id).first())) await db.batch([taskIns(db, o, 'payok', tehranDay(), n.step), bump(db)]);
    return { ok: false, error: 'پرداخت بیمار طبق قرار کامل نیست؛ «' + FX3_SL[n.step] + '» منتظر تأیید پذیرش یا مشاور است. برای پذیرش کار «تأیید ادامه با پرداخت ناقص» ساخته شد؛ بعد از تأیید دوباره بزنید.' };
  }
  const ack = tcut(req.payAck, 300);
  if (ack.length < 3) return { ok: false, needAck: 1, error: 'ACK|' + short + '|' + n.step + '|پرداخت بیمار طبق قرار کامل نیست.' };
  await fx4AckLog(db, o, n.step, short, ack, req, role);
  return null;
  } finally { req._fx7defer = 0; }
}
/* layers: fx4 + fix7b W1 (surgery/065: while the gate runs, req._fx7defer, the note is only collected in req._fx7acks; handle writes it after the step succeeded) */
async function fx4AckLog(db, o, step, short, why, req, role) {
  if (req && req._fx7defer) { (req._fx7acks = req._fx7acks || []).push([o, step, short, why, role]); return; }
  const who = (req._user && req._user.name) || tcut(req.by, 60) || '';
  const ops = [db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, nowIso(), tcut(who, 60), role, 'fxAck', 'fin', 'ادامه بدون پرداخت کامل · ' + FX3_SL[step], tcut('مانده ' + short + ' تومان — دلیل: ' + why, 500))];
  if (!(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='collect' AND done=0").bind(o.id).first())) ops.push(taskIns(db, o, 'collect', tehranDay(), tcut(FX3_SL[step] + ' با ' + ux2N(short) + ' تومان مانده — ' + why, 300)));
  ops.push(bump(db)); await db.batch(ops);
}
/* reception / consultant / manager allows the doctor or the surgery room to go on although the payment is short */
/* layers: fx4 + pl10 (plans/100: reception cannot allow a referral to the surgeon itself — checked first) */
async function fx4Allow(db, req, role) {
  if (role === 'staff' && String(req.step || '') === 'surg') return { ok: false, error: 'اجازه‌ی ارجاع به جراح بدون تسویه فقط با مشاور یا مدیر است.' };
  if (!FX4_ACK[role]) return { ok: false, error: 'این تأیید با پذیرش، مشاور یا مدیر است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const step = ['surg', 'dis', 'deliv'].includes(req.step) ? req.step : ''; if (!step) return { ok: false, error: 'مرحله نامعتبر است.' };
  const why = tcut(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل را بنویسید.' };
  const short = await fx4Short(db, o, step);
  if (short > 0) await fx4AckLog(db, o, step, short, why, req, role);
  await db.batch([kvSet(db, 'fx4ok:' + o.id + ':' + step, JSON.stringify({ at: nowIso(), why })), closeTasks(db, o.id, ['payok'], 'ادامه تأیید شد: ' + why), bump(db)]);
  return { ok: true, short };
}
/* a refund outside the surgery settlement: a lost patient, a plan confirmed again for less, an over-payment
   layers: fx4 + W2 (finance/073: the amount is digits only, checked first) */
async function fx4Refund(db, req, role) {
  { const e = fx7AmtErr(req.amount, 'استرداد'); if (e) return { ok: false, error: e }; }
  if (!['consultant', 'accountant'].includes(role)) return { ok: false, error: 'استرداد را مشاور یا حسابدار ثبت می‌کند.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const a = Math.max(0, Math.min(1e13, parseInt(String(req.amount || '').replace(/[^\d]/g, ''), 10) || 0)), note = tcut(req.note, 300);
  if (!a) return { ok: false, error: 'مبلغ استرداد را وارد کنید.' };
  if (note.length < 3) return { ok: false, error: 'علت استرداد را بنویسید.' };
  const b = await fx4Bal(db, o);
  if (a > b.credit) return { ok: false, error: b.credit > 0 ? 'بستانکاری قابل استرداد این بیمار ' + b.credit + ' تومان است.' : 'این بیمار بستانکار نیست' + (b.rfOpen ? ' (استرداد باز ' + b.rfOpen + ' تومان قبلاً ثبت شده)' : '') + '.' };
  const now = nowIso(), id = 'rf4-' + o.id.slice(0, 40) + '-' + Date.now().toString(36);
  await db.batch([db.prepare('INSERT INTO refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, o.id, o.name || '', a, note, 'open', tcut(req.by, 60), now, '', '', '', now),
    closeTasks(db, o.id, ['paylost'], 'استرداد ثبت شد'), bump(db)]);
  return { ok: true, id };
}
async function fx4RefundCancel(db, req, role) {
  if (!['consultant', 'accountant'].includes(role)) return { ok: false, error: 'لغو استرداد با مشاور یا حسابدار است.' };
  const x = await db.prepare('SELECT * FROM refunds WHERE id=?').bind(String(req.rid || '')).first(); if (!x) return { ok: false, error: 'مورد استرداد پیدا نشد.' };
  if (x.st === 'cancel') return { ok: true }; if (x.st !== 'open') return { ok: false, error: 'این استرداد پرداخت شده و لغو نمی‌شود.' };
  const note = tcut(req.note, 300); if (note.length < 3) return { ok: false, error: 'علت لغو را بنویسید.' };
  await db.batch([db.prepare(`UPDATE refunds SET st='cancel', note=COALESCE(note,'')||' — لغو: '||?, upd=? WHERE id=? AND st='open'`).bind(note, nowIso(), x.id), bump(db)]);
  return { ok: true, plan: x.plan, amount: Number(x.amount) || 0 };
}
/* doctor and surgery do not see money: parts, surgery amounts and money task texts are removed */
const FX4_SGM = ['planned', 'actual', 'diff', 'refund', 'settledDiff', 'waived', 'waiveNote', 'settleNote', 'fx4ac', 'm52d', 'fixd', 'fixl'];
function fx4Strip(r) {
  if (!r || typeof r !== 'object') return r;
  if (r.data && typeof r.data === 'object') { r.data = Object.assign({}, r.data); delete r.data.parts; delete r.data.fx4chg; delete r.data.ctot; delete r.data.ctotAt; delete r.data.q7t; if (r.data.arc && typeof r.data.arc === 'object') { r.data.arc = Object.assign({}, r.data.arc); delete r.data.arc.vt; if (Array.isArray(r.data.arc.visits)) r.data.arc.visits = r.data.arc.visits.map(v => Object.assign({}, v, { cost: 0, paid: 0 })); } }
  if (r.surg && typeof r.surg === 'object') { r.surg = Object.assign({}, r.surg); FX4_SGM.forEach(k => delete r.surg[k]); }
  if (Array.isArray(r.tasks)) r.tasks = r.tasks.map(t => ['collect', 'paylost', 'payok'].includes(t.kind) ? Object.assign({}, t, { info: '' }) : t);
  delete r.bal; delete r.owe;
  return r;
}
/* layers: fx4 (money stripped for doctor / surgery, balance added for the money roles) + fix6b (finance/057: every answer's data gets its version tag _v; an error there is ignored) */
async function fx4Post(db, r, action, role) {
  if (!r || r.ok === false) return r;
  if (role === 'surgery' || role === 'doctor') {
    if (action === 'queue') { (r.items || []).forEach(fx4Strip); if (Array.isArray(r.tasks)) fx4Strip(r); }
    else fx4Strip(r);
  }
  else if ((action === 'get' || action === 'pdfFull') && FX4_MONEYR[role] && r.id) { const o = await getRow(db, r.id); if (o) { r.bal = await fx4Bal(db, o); try { r.owe = await td2Owe(db, o, r.bal); } catch (e) { console.error('td2 owe', e && e.message); } } } /* td2 #9: owed now / credit for the file header (finance/186) */
  if (action === 'get' && FX4_MONEYR[role] && r.id) { try { r.payHist = await payHistOf(db, r.id); r.joint = await rcmJointList(db, r.id); } catch (e) { console.error('pay hist get', e && e.message); } } /* corrections of payments, joint payments (finance/payment-corrections, reception-money-requests) */
  try { if (r && r.ok !== false) { const tag = d => { if (d && typeof d === 'object') d._v = String(d.updatedAt || ''); };
    if (action === 'queue') (r.items || []).forEach(it => tag(it.data)); else tag(r.data); } } catch (e) { }
  return r;
}
/* debtors and creditors from the same balance — layers: fx4 + M4 (finance/075: the cache of invoices outside the plan is loaded first) */
async function fx4Lists(db, role) {
  await fx7XLoad(db);
  const [pl, pa, rf] = await db.batch([db.prepare(`SELECT id, name, total, data, settle, surg, queue, surgN, pros, status FROM plans`), db.prepare(`SELECT plan, kind, amount, st FROM pays WHERE st<>'del'`), db.prepare('SELECT plan, amount, st FROM refunds')]);
  const P = {}, R = {}; pa.results.forEach(p => (P[p.plan] = P[p.plan] || []).push(p)); rf.results.forEach(x => (R[x.plan] = R[x.plan] || []).push(x));
  const debt = [], cred = [];
  { const need = pl.results.filter(o => String(o.data || '').includes('"fx4chg"') && j1Need(parse(o.data, {}) || {})); if (need.length) { const E = await j1Ev(db, need.map(o => o.id)); need.forEach(o => { o._j1ev = E[o.id] || []; }); } } /* fa1 J (plans/100) */
  for (const o of pl.results) {
    const ps = P[o.id] || [], rs = R[o.id] || []; if (!ps.length && !rs.length && !['confirmed', 'modified'].includes(o.status || '')) continue;
    const d = parse(o.data, {}) || {}, b = fx4BalCalc(Object.assign({}, o, { data: d, surg: parse(o.surg, {}) || {} }), ps, rs), ph = role === 'manager' ? '' : (((d.h) || {}).phone || '');
    const started = b.paid > 0 || b.wait > 0 || b.treated;
    if (b.rest > 0 && started && b.total > 0 && !b.hold) debt.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, wait: b.wait, rest: b.rest, q: o.queue || '' });
    if (b.credit > 0) cred.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, credit: b.credit, rfOpen: b.rfOpen, q: o.queue || '' });
  }
  debt.sort((x, y) => y.rest - x.rest); cred.sort((x, y) => y.credit - x.credit);
  return { debt, cred };
}
/* the status written on the row itself. The period lock and the receipt-day cash close do not stop a cheque from being cashed or bounced later */
async function writePaymentStatus(db, req, role) {
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req.st) ? req.st : '';
  const row = st ? await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first() : null;
  if (row && row.kind !== 'chq' && (st === 'wait' || st === 'bounce')) return { ok: false, error: 'فقط چک وضعیت «در انتظار» یا «برگشتی» دارد.' };
  if (!row || row.kind !== 'chq' || st === 'del' || row.st === 'del' || row.st === st) return paySet(db, req, role);
  const set = await finSet(db); if (set.lockDay && tehranDay() <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
  await payFixInit(db);
  const r = await db.prepare('UPDATE pays SET st=?, upd=?, cday=?, note=CASE WHEN ?<>\'\' THEN ? ELSE note END WHERE id=? AND st<>\'del\'').bind(st, nowIso(), tehranDay(), tcut(req.note, 300), tcut(req.note, 300), row.id).run();
  if (!r.meta.changes) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (st === 'bounce') { try { await fx3Collect(db, row.plan, 'چک برگشتی ' + (Number(row.amount) || 0) + ' تومان' + (row.no ? ' (شماره ' + row.no + ')' : '')); } catch (e) { } }
  await bump(db).run();
  return { ok: true, pay: { patient: tcut(row.name, 60), kind: row.kind, amount: Number(row.amount) || 0, day: tehranDay(row.at), from: row.st, to: st } };
}
/* the parts of a cheque moved between two files by a joint re-split (their fol names the cheque) change with it: their sum in the file of the cheque */
const followSum = async (db, row) => row.kind !== 'chq' ? 0 : Number((await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND kind='tr' AND st='ok' AND fol<>'' AND fol IN (?,?)").bind(row.plan, row.grp || row.id, row.id).first()).s) || 0;
/* deleting / bouncing a received payment that a refund relies on: the page asks first (rfAck), then the open refund is cancelled by the missing amount;
   a payment whose money was already paid back cannot be deleted → { stop: the answer } or { cut: the amount to cancel } */
async function checkRefundsBackedByPayment(db, req, row, st) {
  if (!(row && row.st === 'ok' && st && st !== 'ok')) return { cut: 0 };
  const ok = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(row.plan).first()).s) || 0, after = ok - (Number(row.amount) || 0) - await followSum(db, row);
  const R = (await db.prepare(`SELECT st, COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid') GROUP BY st`).bind(row.plan).all()).results, rp = Number((R.find(r => r.st === 'paid') || {}).s) || 0, ro = Number((R.find(r => r.st === 'open') || {}).s) || 0;
  if (!(rp + ro > 0 && rp + ro > after)) return { cut: 0 };
  if (st === 'del' && rp > after) return { stop: { ok: false, error: 'از پول این پرداخت ' + Math.min(rp, Number(row.amount) || 0) + ' تومان به بیمار پس داده شده است؛ حذف آن ممکن نیست. اگر اشتباه ثبت شده، با حسابدار هماهنگ کنید.' } };
  const cut = Math.min(ro, rp + ro - after);
  if (!req.rfAck) return { stop: { ok: false, rfAck: 1, error: 'FX7RF|' + (rp + ro - after) + '|این پرداخت پشتوانه‌ی استرداد ثبت‌شده‌ی این بیمار است.' + (cut ? ' با ادامه، ' + cut + ' تومان از استرداد باز لغو می‌شود.' : '') + (rp > after ? ' چون ' + (rp - Math.max(0, after)) + ' تومان قبلاً به بیمار پس داده شده، بیمار به همین اندازه بدهکار می‌شود.' : '') } };
  return { cut };
}
/* a part of this cheque moved to another file by a joint re-split follows the cheque's status (both of its linked rows) */
async function moveLinkedTransfersWithCheque(db, req, role, row, st) {
  try { const F = (await db.prepare("SELECT * FROM pays WHERE kind='tr' AND fol<>'' AND fol IN (?,?) AND st<>'del' AND st<>?").bind(row.grp || row.id, row.id, st).all()).results || [], now = nowIso();
    if (F.length) { await db.batch(F.map(t => db.prepare('UPDATE pays SET st=?, upd=? WHERE id=?').bind(st, now, t.id)).concat(F.map(t => payHistOp(db, t, st, 'همراه چک ' + (row.no || ''), payWho(req), role, paySnap(t), Object.assign(paySnap(t), { st }))), [bump(db)])); FIN_SYNC_AT = 0; } } catch (e) { console.error('tr follow', e && e.message); }
}
/* the newest open refunds first, until the amount is cancelled */
async function cancelOpenRefunds(db, req, role, row, st, cut) {
  const rfs = (await db.prepare(`SELECT id, amount FROM refunds WHERE plan=? AND st='open' ORDER BY at DESC, id DESC`).bind(row.plan).all()).results, now = nowIso(), ops = []; let left = cut;
  for (const r of rfs) { if (left <= 0) break; const a = Number(r.amount) || 0, x = Math.min(a, left); left -= x;
    ops.push(x === a ? db.prepare(`UPDATE refunds SET st='cancel', note=COALESCE(note,'')||?, upd=? WHERE id=? AND st='open'`).bind(' — لغو: پرداخت پشتوانه ' + (st === 'del' ? 'حذف شد' : st === 'bounce' ? 'برگشت خورد' : 'به انتظار برگشت'), now, r.id)
      : db.prepare(`UPDATE refunds SET amount=amount-?, note=COALESCE(note,'')||?, upd=? WHERE id=? AND st='open'`).bind(x, ' — ' + x + ' تومان لغو (پرداخت پشتوانه تغییر کرد)', now, r.id)); }
  ops.push(fx7Ev(db, row.plan, 'fx7rf', 'استرداد باز کم شد', cut + ' تومان از استرداد باز لغو شد چون پرداخت پشتوانه‌ی آن ' + (st === 'del' ? 'حذف شد' : st === 'bounce' ? 'برگشت خورد' : 'دوباره در انتظار شد') + '.', req.by, role), bump(db));
  await db.batch(ops);
}
/* one payment row: the refund check, the status, its history, the transfers that follow a cheque and the refunds it backed */
async function setOnePaymentStatus(db, req, role) {
  await fx7Init(db);
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req.st) ? req.st : '';
  const row = st ? await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first() : null;
  if (row && row.kind === 'tr') return { ok: false, error: 'انتقال بستانکاری با دکمه‌ی «برگرداندن انتقال» برمی‌گردد.' };
  const { stop, cut } = await checkRefundsBackedByPayment(db, req, row, st); if (stop) return stop;
  const out = await writePaymentStatus(db, req, role);
  if (!out || !out.ok) return out;
  /* owner 2026-12-20: every status change (وصول / برگشت / «باطل») keeps the row as it was, who, when and the reason in pay_hist (the note typed with the
     change replaces the row's note; the earlier one stays there) */
  if (row && row.st !== st) { try { await payFixInit(db); await payHistOp(db, row, st, req.note, payWho(req), role, paySnap(row), Object.assign(paySnap(row), { st })).run(); } catch (e) { console.error('pay hist', e && e.message); } }
  if (row && row.kind === 'chq' && row.st !== st) await moveLinkedTransfersWithCheque(db, req, role, row, st);
  if (cut > 0) { await cancelOpenRefunds(db, req, role, row, st, cut); out.fx7rf = cut; }
  return out;
}
/* the status of a payment (paySet). One cheque, two shares: a change on one share does the other share too, or nothing changes */
async function fx4PaySet(db, req, role) {
  await rcmInit(db);
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req.st) ? req.st : '';
  const row = st ? await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first() : null;
  const sib = row && row.grp && row.kind === 'chq' ? (await db.prepare("SELECT * FROM pays WHERE grp=? AND id<>? AND kind='chq'").bind(row.grp, row.id).all()).results.filter(x => x.st !== st && x.st !== 'del') : [];
  if (!sib.length) return setOnePaymentStatus(db, req, role);
  /* the other share must be able to follow without a question of its own (a refund it backs); otherwise nothing changes */
  for (const x of sib) { if (x.st !== 'ok' || st === 'ok') continue;
    const okS = Number((await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'").bind(x.plan).first()).s) || 0, after = okS - (Number(x.amount) || 0) - await followSum(db, x);
    const rf = Number((await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid')").bind(x.plan).first()).s) || 0;
    if (rf > 0 && rf > after) { const o = await getRow(db, x.plan); return { ok: false, error: 'این چک مشترک است و سهم پرونده‌ی دیگرش (' + ((o && o.name) || 'بیمار') + ') پشتوانه‌ی استرداد آن پرونده است؛ اول استرداد آن پرونده را بررسی کنید. چیزی تغییر نکرد.' }; } }
  const r = await setOnePaymentStatus(db, req, role);
  if (!r || r.ok === false) return r;
  const back = [];
  for (const x of sib) {
    const q = Object.assign({}, req, { pid: x.id }); delete q.rfAck;
    const r2 = await setOnePaymentStatus(db, q, role);
    if (r2 && r2.ok === false) { /* undo: the first share and any share already moved go back to where they were */
      for (const y of [row].concat(back)) { if (y.st === 'del') continue; try { await setOnePaymentStatus(db, { pid: y.id, st: y.st, note: 'برگشت خودکار: سهم دیگر چک مشترک تغییر نکرد', by: req.by }, role); } catch (e) { console.error('rcm1 undo', e && e.message); } }
      const now = await db.prepare('SELECT st FROM pays WHERE id=?').bind(row.id).first();
      return { ok: false, error: 'سهم پرونده‌ی دیگر این چک مشترک تغییر نکرد (' + (r2.error || 'خطا') + ')' + (now && now.st === row.st ? '؛ هیچ چیز تغییر نکرد.' : '؛ با حسابدار هماهنگ کنید.') };
    }
    back.push(x);
  }
  return r; }
/* a voided invoice takes its counter payments with it: fx4InvVoid (with the M5 layer) is defined in finance/076-m5 */
/* paper-file money edits: never inside a closed period, and the change is written into the history */
function fx4ArcKeys(vs) { return (vs || []).map(v => [v.day, Number(v.cost) || 0, Number(v.paid) || 0, v.method || 'cash'].join('|')); }
async function fx4ArcCheck(db, req, role) {
  if (!req.id) return null;
  const o = await getRow(db, String(req.id)); if (!o) return null; const d = parse(o.data, {}) || {}; if (!(d.h && d.h.arc)) return null;
  const a = req.arc && typeof req.arc === 'object' ? req.arc : {}, td = tehranDay();
  const fx2amt = v => Math.max(0, Math.min(1e12, parseInt(fxNum(v).replace(/[^\d]/g, ''), 10) || 0));
  const nv = (Array.isArray(a.visits) ? a.visits : []).slice(0, 100).filter(x => x && typeof x === 'object' && isDay(x.day) && x.day <= td).map(x => ({ day: x.day, cost: fx2amt(x.cost), paid: fx2amt(x.paid), method: FX2_M[x.method] ? x.method : 'cash' }));
  const ov = ((d.arc || {}).visits) || [];
  const A = fx4ArcKeys(ov), B = fx4ArcKeys(nv), cnt = {}; A.forEach(k => cnt[k] = (cnt[k] || 0) + 1); const ch = [];
  B.forEach(k => { if (cnt[k]) cnt[k]--; else ch.push(k); }); Object.keys(cnt).forEach(k => { for (let i = 0; i < cnt[k]; i++) ch.push(k); });
  if (!ch.length) return { o, changed: 0 };
  const set = await finSet(db); if (set.lockDay && (ch.some(k => k.split('|')[0] <= set.lockDay) || ov.concat(nv).some(v => v.day <= set.lockDay))) return { error: 'مبلغ مراجعه‌های قبل از ' + set.lockDay + ' (دوره‌ی بسته‌شده‌ی حسابداری) تغییر نمی‌کند؛ با حسابدار هماهنگ کنید.' };
  const s = (L, i) => L.reduce((t, v) => t + (Number(v[i]) || 0), 0);
  return { o, changed: 1, txt: 'مبالغ پرونده‌ی کاغذی: جمع هزینه ' + s(ov, 'cost') + ' ← ' + s(nv, 'cost') + ' · جمع پرداخت ' + s(ov, 'paid') + ' ← ' + s(nv, 'paid') };
}
/* a treated patient is not «undecided»: that would take the debt out of every list */
/* layers: fx4 (a treated patient) + fix7a A9 (plans/064: a confirmed and signed plan). Each part reads the row by itself, as before. */
async function fx4UndCheck(db, req) {
  const id = req.record && req.record.id; if (!id) return null;
  { const o = await getRow(db, String(id)); if (o && fx4Treated(o)) return { ok: false, error: 'این بیمار درمان را شروع کرده است؛ «بیمار مردد است» برای او ممکن نیست. برای درمان تازه طرح جدید بسازید.' }; } /* fx4 */
  /* fix7a A9 */
  const o = await getRow(db, String(id)); if (!o) return null;
  if (o.status === 'confirmed' || (o.status === 'modified' && !(parse(o.data, {}) || {}).fx4chg)) return { ok: false, error: 'طرح این بیمار تأیید و امضا شده است؛ «بیمار مردد است» برای او ممکن نیست. اگر منصرف شده، از صف نوبت‌دهی «انصراف داد» را بزنید.' };
  return null;
}

