/* the supervision log «نظارت» of the lab: recording an event with its actor, and the list */
const ROLE_LABELS_FOR_LAB = { staff: 'منشی', doctor: 'پزشک طرح درمان', consultant: 'مشاور', surgery: 'پزشک', lab: 'لابراتوار', manager: 'مدیر' };

/* owner, 2026-11-04: every change in the lab leaves an event the supervisor can read */
let LAB_SUPERVISION_READY = false;
const SHARED_LAB_LOGIN_NAME = 'رمز مشترک لاب';
async function initLabSupervisionTables(db) {
  if (LAB_SUPERVISION_READY) return; await initLabOfficeTables(db); await initLabWorkflowTables(db); await initLabLedgerTables(db);
  for (const c of ['parent TEXT', 'hid INTEGER']) { try { await db.prepare('ALTER TABLE lab_acct ADD COLUMN ' + c).run(); } catch (e) { } }
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS lab_ev (id TEXT PRIMARY KEY, at TEXT, day TEXT, lab TEXT, no INTEGER, pname TEXT, acct TEXT, acctName TEXT, doc TEXT, uid TEXT, uname TEXT, role TEXT, act TEXT, step TEXT, dept TEXT, detail TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS lab_ev_at ON lab_ev (at)'), db.prepare('CREATE INDEX IF NOT EXISTS lab_ev_lab ON lab_ev (lab)')]);
  LAB_SUPERVISION_READY = true;
}
/* who did it: personal lab account name, «رمز مشترک لاب» for the shared lab password, the person / role for clinic logins */
async function getLabEventActor(db, req) {
  const role = req._role || '';
  if (role === 'lab') { const me = await getLabActor(db, req); return { id: me.shared ? 'shared' : (me.id || ''), name: me.shared ? SHARED_LAB_LOGIN_NAME : (me.name || SHARED_LAB_LOGIN_NAME), role }; }
  const u = req._user; return { id: (u && u.id) || '', name: (u && u.name) || trimToLength(req.by, 60) || ROLE_LABELS_FOR_LAB[role] || role, role };
}
async function recordLabEvent(db, req, lid, act, o) {
  o = o || {};
  try {
    await initLabSupervisionTables(db);
    const l = lid ? await db.prepare('SELECT id, no, name, data FROM labs WHERE id=?').bind(String(lid)).first() : null, d = l ? parseJsonOr(l.data, {}) || {} : {}, w = o.who || await getLabEventActor(db, req);
    await db.prepare('INSERT INTO lab_ev (id,at,day,lab,no,pname,acct,acctName,doc,uid,uname,role,act,step,dept,detail) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(uuid(), nowIso(), tehranDay(), l ? l.id : trimToLength(lid, 60), l ? l.no : null, l ? (l.name || '') : '', o.acct !== undefined ? o.acct : d.acct || '', o.acct !== undefined ? o.acctName || '' : d.acctName || '' /* o.acct: the account a money event is about */, d.doc || '', trimToLength(w.id, 60), trimToLength(w.name, 60), w.role || '', act, trimToLength(o.step, 80), trimToLength(o.dept, 80), trimToLength(o.detail, 500)).run();
  } catch (e) { console.error('lab8 ev', e && e.message); }
}

/* the money operations of the lab office leave an event too (owner, 2026-11-04: every change in the lab): the ledger row of an order made or priced again
   from the list, a ledger row changed, added or voided, an invoice issued, changed or cancelled, a payment recorded or deleted — who, when, and the amount
   before and after */
const LAB_MONEY_OPS = { inv: 1, mset: 1, invSet: 1, mdel: 1, madd: 1, facMake: 1, facDel: 1, facUnrow: 1, facSt: 1, pay: 1, pay6: 1, payDel: 1 };
/* the order's own ledger rows (not its manual rows): how many, their total, their account and all their accounts */
const readLabOrderRowTotals = (db, lid) => lid ? db.prepare("SELECT COUNT(*) n, COALESCE(SUM(total),0) s, MAX(acct) acct, GROUP_CONCAT(DISTINCT acct) accts FROM lab_inv WHERE lab=? AND st<>'void' AND COALESCE(kind,'')=''").bind(String(lid)).first() : null;
/* the ledger rows of an order went to another account: from which to which, by name (the debt of both changes, also when the amount is the same) */
async function describeLabRowsAccountChange(db, own0, own1) {
  const L = o => String((o && o.accts) || '').split(',').filter(Boolean).sort(), a = L(own0), b = L(own1); if (!a.length || !b.length || a.join() === b.join()) return '';
  const nm = Object.fromEntries((await listLabAccounts(db)).map(x => [x.id, x.name])), say = X => X.map(i => '«' + (nm[i] || '؟') + '»').join('، ');
  return 'طرف حساب ردیف سفارش در «دفتر معین»: ' + say(a) + ' ← ' + say(b);
}
const getLabMoneyRecord = (db, table, id) => id ? db.prepare('SELECT * FROM ' + table + ' WHERE id=?').bind(String(id)).first() : null;
/* what a money operation is about, as it is before the operation runs */
async function readLabMoneyBefore(db, req, op) {
  if (op === 'mset' || op === 'invSet' || op === 'mdel') return { row: await getLabMoneyRecord(db, 'lab_inv', req.id) };
  if (op === 'facDel' || op === 'facSt') return { fac: await getLabMoneyRecord(db, 'lab_fac', req.id) };
  if (op === 'facUnrow') return { fac: await getLabMoneyRecord(db, 'lab_fac', req.id), row: await getLabMoneyRecord(db, 'lab_inv', req.row) };
  if (op === 'payDel') return { pay: await getLabMoneyRecord(db, 'lab_pay', req.id) };
  if (op === 'inv') return { own: await readLabOrderRowTotals(db, req.lid) };
  return {};
}
async function recordLabMoneyEvent(db, req, op, before, r) {
  try {
    const n = formatPersianNumber, change = (label, o, v) => (Number(o) || 0) === (Number(v) || 0) ? '' : label + ' ' + n(o) + ' ← ' + n(v), b = before || {};
    let lid = '', acct = '', act = '', detail = '';
    if (op === 'mset' || op === 'invSet' || op === 'mdel') { const o = b.row, i = o ? await getLabMoneyRecord(db, 'lab_inv', o.id) : null; if (!o || !i) return; lid = i.lab || ''; acct = i.acct || '';
      if (i.st === 'void') { if (o.st === 'void') return; act = 'mrowDel'; detail = 'ردیف ' + n(i.no) + ' «دفتر معین» باطل شد: ' + n(o.total); }
      else { const L0 = parseJsonOr(o.lines, []) || [], L1 = parseJsonOr(i.lines, []) || [], a = L0[0] || {}, c = L1[0] || {};
        const parts = [change('مبلغ', o.total, i.total), change('تعداد', a.q, c.q), change('فی', a.p, c.p), change('تعداد سطرهای برگه', L0.length, L1.length), change('متریال', o.mat, i.mat), change('تخفیف', o.disc, i.disc), (o.note || '') !== (i.note || '') ? 'توضیح عوض شد' : ''].filter(Boolean);
        if (!parts.length) { if (o.lines === i.lines) return; parts.push('شرح سطرها عوض شد'); }
        act = 'mrow'; detail = 'ردیف ' + n(i.no) + ' «دفتر معین»: ' + parts.join('، '); } }
    else if (op === 'inv') { const o = b.own, i = await readLabOrderRowTotals(db, req.lid); const went = await describeLabRowsAccountChange(db, o, i), moved = (r && r.moved) || ''; if (!o || !i || !i.n || (o.n === i.n && o.s === i.s && !went && !moved)) return; lid = String(req.lid || ''); acct = i.acct || '';
      act = o.n ? 'mrow' : 'mrowNew'; detail = o.n ? 'ردیف سفارش در «دفتر معین» از لیست قیمت دوباره حساب شد: ' + (change('مبلغ', o.s, i.s) || 'مبلغ ' + n(i.s)) + [went, moved].filter(Boolean).map(t => '؛ ' + t).join('') : 'ردیف سفارش در «دفتر معین» ساخته شد: ' + n(i.s); }
    else if (op === 'madd') { const i = await db.prepare("SELECT * FROM lab_inv WHERE lab=? AND kind='manual' AND st<>'void' ORDER BY no DESC LIMIT 1").bind(String(req.lid || '')).first(); if (!i) return;
      lid = i.lab; acct = i.acct || ''; act = 'mrowAdd'; detail = 'ردیف دستی ' + n(i.no) + ' «دفتر معین»: ' + n(i.total) + (i.note ? ' — ' + i.note : ''); }
    else if (op === 'facMake') { const fc = await getLabMoneyRecord(db, 'lab_fac', r && r.id); if (!fc) return; const k = await db.prepare("SELECT COUNT(*) n FROM lab_inv WHERE fac=? AND st<>'void' AND COALESCE(kind,'')<>'fdisc'").bind(fc.id).first();
      acct = fc.acct || ''; act = 'fac'; detail = 'فاکتور شماره‌ی ' + n(fc.no) + ' صادر شد: ' + n(k.n) + ' ردیف، جمع ' + n(fc.sum) + (Number(fc.disc) ? '، تخفیف ' + n(fc.disc) : '') + '، قابل پرداخت ' + n(fc.total); }
    else if (op === 'facDel') { const fc = b.fac; if (!fc || fc.del) return; acct = fc.acct || ''; act = 'facDel'; detail = 'فاکتور شماره‌ی ' + n(fc.no) + ' باطل شد (قابل پرداخت ' + n(fc.total) + ')؛ ردیف‌هایش به «صادرنشده» برگشت'; }
    else if (op === 'facUnrow') { const fc = b.fac, o = b.row; if (!fc || !o || o.fac !== fc.id) return; const f1 = await getLabMoneyRecord(db, 'lab_fac', fc.id);
      lid = o.lab || ''; acct = fc.acct || ''; act = 'facRow'; detail = 'ردیف ' + n(o.no) + ' (' + n(o.total) + ') از فاکتور شماره‌ی ' + n(fc.no) + ' برگشت؛ ' + (change('قابل پرداخت فاکتور', fc.total, f1 && f1.total) || 'قابل پرداخت فاکتور ' + n(fc.total)); }
    else if (op === 'facSt') { const fc = b.fac, f1 = fc ? await getLabMoneyRecord(db, 'lab_fac', fc.id) : null; if (!fc || !f1) return; const ST = { open: 'باز', paid: 'تسویه‌شده' };
      const parts = [fc.st !== f1.st ? 'وضعیت «' + (ST[fc.st] || fc.st) + '» ← «' + (ST[f1.st] || f1.st) + '»' : '', change('تخفیف', fc.disc, f1.disc), change('قابل پرداخت', fc.total, f1.total), (fc.title || '') !== (f1.title || '') ? 'عنوان عوض شد' : ''].filter(Boolean); if (!parts.length) return;
      acct = fc.acct || ''; act = 'facSet'; detail = 'فاکتور شماره‌ی ' + n(fc.no) + ': ' + parts.join('، '); }
    else if (op === 'pay' || op === 'pay6') { const T = { cash: 'نقد', card: 'کارت به کارت', pos: 'پوز', cheque: 'چک', other: 'سایر' }, how = op === 'pay6' ? T[T[req.type] ? req.type : 'cash'] : trimToLength(req.method, 30);
      acct = String(req.acct || ''); act = 'pay'; detail = 'دریافتی ' + n(parseRoundedNumber(req.amount)) + (how ? ' (' + how + ')' : '') + ' به تاریخ ' + formatJalaliDateOrText(isDay(req.day) ? req.day : tehranDay()) + (req.note ? ' — ' + trimToLength(req.note, 200) : ''); }
    else if (op === 'payDel') { const p = b.pay; if (!p || p.del) return; acct = p.acct || ''; act = 'payDel'; detail = 'دریافتی ' + n(p.amount) + (p.method ? ' (' + p.method + ')' : '') + ' به تاریخ ' + formatJalaliDateOrText(p.day) + ' حذف شد'; }
    else return;
    const a = acct ? await db.prepare('SELECT name FROM lab_acct WHERE id=?').bind(acct).first() : null;
    await recordLabEvent(db, req, lid, act, { detail, acct, acctName: a ? a.name : '' });
  } catch (e) { console.error('lab money event', e && e.message); }
}

/* ---- «نظارت» ---- */
async function listLabEvents(db, req) {
  const W = ['1=1'], B = [];
  if (isDay(req.from)) { W.push('at>=?'); B.push(getTehranDayStartIso(req.from)); }
  if (isDay(req.to)) { W.push('at<?'); B.push(getTehranDayStartIso(addDays(1, req.to))); }
  if (req.user) { W.push('uname=?'); B.push(trimToLength(req.user, 60)); }
  const acts = (Array.isArray(req.acts) ? req.acts : (req.act ? [req.act] : [])).map(a => trimToLength(a, 20)).filter(Boolean).slice(0, 30);
  if (acts.length) { W.push(`act IN (${acts.map(() => '?').join(',')})`); B.push(...acts); }
  const q = trimToLength(String(req.q || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/^#/, ''), 60);
  if (q) { if (/^\d+$/.test(q)) { W.push('(no=? OR pname LIKE ?)'); B.push(Number(q), '%' + q + '%'); } else { W.push('(pname LIKE ? OR acctName LIKE ? OR doc LIKE ? OR detail LIKE ?)'); B.push(...Array(4).fill('%' + q + '%')); } }
  const lim = Math.min(3000, Math.max(50, Number(req.limit) || 1000));
  const items = (await db.prepare(`SELECT * FROM lab_ev WHERE ${W.join(' AND ')} ORDER BY at DESC LIMIT ?`).bind(...B, lim).all()).results;
  const people = (await db.prepare('SELECT DISTINCT uname FROM lab_ev WHERE uname<>\'\' ORDER BY uname').all()).results.map(r => r.uname);
  return { ok: true, items, people, lim };
}
