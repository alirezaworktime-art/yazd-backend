/* ---------- xl3: «دفتر اکسل» — file numbers, day works, auto form after a session, the Excel sheets ---------- */
const XL3_LITE = { finInvSave: 1, finSuggest: 1, finInvList: 1, finCatalog: 1, finXlForm: 1, finXlWork: 1 };
let XL3_INIT = false;
async function xl3Init(db) {
  if (XL3_INIT) return; XL3_INIT = true;
  await db.batch([db.prepare(`CREATE TABLE IF NOT EXISTS xl_work (id TEXT PRIMARY KEY, plan TEXT, day TEXT, svc TEXT, qty REAL, doc TEXT, init TEXT, note TEXT, by TEXT, at TEXT, del INTEGER DEFAULT 0)`),
    db.prepare('CREATE INDEX IF NOT EXISTS xl_work_pd ON xl_work (plan, day)')]);
}
const xlNum = v => { const n = Number(String(v || '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? n : 0; };
/* the Excel's «شماره پرونده»: kept in data.h.file; new files get the next number after the biggest one in use */
async function xlFileNo(db, o) {
  if (!o) return '';
  const d = parse(o.data, {}) || {}; d.h = d.h || {};
  if (d.h.file) return String(d.h.file);
  if (!o.fxMake) return ''; /* fx1 */
  let n = xlNum(await kvGet(db, 'xl:fileno'));
  if (!n) { const { results } = await db.prepare('SELECT data FROM plans').all(); results.forEach(r => { const x = parse(r.data, {}) || {}; const f = xlNum(x.h && x.h.file); if (f > n && f < 10000000) n = f; }); if (n < 1000) n = 1000; }
  n++; d.h.file = String(n);
  await db.batch([kvSet(db, 'xl:fileno', String(n)), db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(d), o.id)]);
  return d.h.file;
}
/* «کار امروز»: a service done today that no session records (exam, suture, gel, GBR 2 …) — it flows into the day's form like the Excel's E2:E60 rows */
async function finXlWork(db, req, role) {
  await xl3Init(db);
  const op = String(req.op || 'list'), plan = tcut(req.plan, 60);
  if (!plan) return { ok: false, error: 'پرونده مشخص نیست.' };
  const o = await getRow(db, plan); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const day = role === 'accountant' && isDay(req.day) ? req.day : tehranDay(); /* sec8 X8 */
  const lk8 = (await finSet(db)).lockDay || ''; /* sec8 AR2 */
  if (op === 'add') {
    if (lk8 && day <= lk8) return { ok: false, error: 'دوره‌ی حسابداری این روز بسته شده است.' };
    if (role === 'manager') return { ok: false, error: 'ورود مدیر فقط برای دیدن است.' };
    const s = await db.prepare('SELECT id, name FROM fin_svc WHERE id=? AND active=1').bind(String(req.svc || '')).first(); if (!s) return { ok: false, error: 'خدمت را انتخاب کنید.' };
    const qty = Math.max(0, Math.min(99, Number(toEnD(req.qty)) || 0)); if (!qty) return { ok: false, error: 'تعداد را بنویسید.' };
    const id = uuid();
    await db.prepare('INSERT INTO xl_work (id,plan,day,svc,qty,doc,init,note,by,at,del) VALUES (?,?,?,?,?,?,?,?,?,?,0)').bind(id, plan, day, s.id, qty, tcut(req.doc, 40), tcut(req.init, 40), tcut(req.note, 200), tcut(req.by, 60), nowIso()).run();
    await xlAuto(db, plan, day, req.by);
  } else if (op === 'del') {
    if (role === 'manager') return { ok: false, error: 'ورود مدیر فقط برای دیدن است.' };
    const w = await db.prepare('SELECT * FROM xl_work WHERE id=? AND plan=?').bind(String(req.id || ''), plan).first(); if (!w) return { ok: false, error: 'پیدا نشد.' };
    if (lk8 && w.day <= lk8) return { ok: false, error: 'دوره‌ی حسابداری این روز بسته شده است.' }; /* sec8 AR2 */
    /* audit2 money R1 (#10): like finInvSave — reception, the consultant and the surgery login change only today's works; another day only the accountant */
    if (role !== 'accountant' && w.day !== tehranDay()) return { ok: false, error: 'کار روزهای دیگر را فقط حسابدار حذف می‌کند.' };
    await db.prepare('UPDATE xl_work SET del=1 WHERE id=?').bind(w.id).run();
    await xlAuto(db, plan, w.day, req.by);
  }
  const { results } = await db.prepare(`SELECT w.*, s.name sname FROM xl_work w LEFT JOIN fin_svc s ON s.id=w.svc WHERE w.plan=? AND w.del=0 ${req.all ? '' : 'AND w.day=?'} ORDER BY w.at`).bind(...(req.all ? [plan] : [plan, day])).all();
  return { ok: true, day, works: results };
}
/* the day's form is written automatically after a surgery / prosthesis session or a day work; the accountant's own form for that day is never overwritten.
   Recorded amounts stay fixed (owner): a line that is still there (same service, doctor, quantity) keeps its recorded tariff, amount and doctor share;
   today's tables price only new or changed lines. «reprice» (the manager's m43Apply only) prices every line with today's tables. */
/* only: what the caller changed just now — { oth: a session's key } its typed «سایر خدمات» amounts */
async function xlAuto(db, plan, day, by, reprice, restore, useTp, only) { /* td1 #15: useTp (the manager's rebuild button, td1Reshare) lets the plan tariff replace a recorded price; otherwise a recorded line keeps its numbers (fa1) */
  try {
    await finInit(db); await xl3Init(db); await m1Init(db);
    if (!isDay(day)) day = tehranDay();
    if (!(restore && restore.dry) && await dayClosed(db, day)) { console.error('xlAuto: closed period, nothing written', plan, day); return; } /* a closed period stays as it is, a day without works left too */
    const o = await getRow(db, plan); if (!o) return; await xlFileNo(db, o);
    const sug = await finSuggest(db, { id: plan, day }); if (!sug || !sug.ok) return;
    const pe = (await db.prepare('SELECT * FROM fin_payee WHERE active=1').all()).results, clinic = pe.find(p => p.kind === 'clinic');
    /* audit2 money W7: a work without a service row (sug.wkMiss, or a line left without one) is never billed silently — a lasting warning below */
    const MISS = (sug.wkMiss || []).slice(); (sug.lines || []).forEach(l => { if (l && l.qty > 0 && !l.svc) MISS.push({ wk: l.wk, wkn: l.wkn || l.name || '', qty: Number(l.qty) || 0 }); });
    const sl = (sug.lines || []).filter(l => l.qty > 0 && l.svc), sl0 = sl.slice(), lines = sl.map(l => ({ svc: l.svc, payee: l.payee || (clinic ? clinic.id : ''), qty: l.qty, price: l.tp && l.price !== undefined && l.price !== null ? l.price : '' /* td1 #15: the plan tariff (tp) of a new line */, init: l.init || l.payee || (clinic ? clinic.id : ''), fee0: l.fee0, why: (l.why || '') + (l.payee ? '' : ' · پزشک مشخص نشد'), ref: l.ref,
      ...(l.sp ? { sp: l.sp } : {}), ...(l.ci ? { ci: 1 } : {}), ...(l.shOnly ? { shOnly: 1, price: 0, amtFix: 0 } : {}) })); /* td4 #8: a clinic-income line and its doctor's share (sp); a share-only line has no amount */
    const ex = (await db.prepare(`SELECT id, no, by, discC, discD, parts, note, pfile, lines, cov, m1a, rt, fr, wkw, cd FROM fin_inv WHERE plan=? AND day=? AND st='ok' ORDER BY no`).bind(plan, day).all()).results;
    const auto = ex.find(v => v.by === 'خودکار'), human = ex.filter(v => v.by !== 'خودکار');
    /* which recorded line is which: the work link (wk) first, else a day work by its own id, an implant by its tooth — so twin lines never take each other's numbers */
    const idOf = z => (z && z.wk ? String(z.wk) : xlLineId(z));
    /* audit2 M1 review: a day before this release keeps the old rule — a person's form stops the automatic invoice (a recorded day never changes by itself) */
    const M1D = day >= await m1From(db);
    if (human.length && !M1D) { if (lines.length) console.error('xlAuto: a person\'s form holds', plan, day, '- automatic lines not written (day before m1from):', lines.length); return; }
    /* audit2 money W1 (owner decision, replaces the R1–R6 reading of line text / cover rows / rt): on a day >= m1from every automatic line carries its
       work link (wk), and a person's form holds exactly the works its lines are linked to plus its free marks (fr). For each current work: units held =
       the linked quantity of all live persons' forms + their free marks; only the rest goes on the automatic invoice. A line without a link holds nothing.
       A link (or free mark) to a work that is no longer there holds nothing either: that form gets a lasting warning (wkw) naming the work — nothing is
       moved silently; so does a work held for more units than were done. */
    if (M1D) lines.forEach((l, i) => { if (sl[i].wk) { l.wk = sl[i].wk; l.wkn = sl[i].wkn || ''; if (typeof sl[i].wkp === 'string') l.wkp = sl[i].wkp; if (sl[i].wkc) l.wkc = sl[i].wkc; } });
    const SQ = {}; if (M1D) lines.forEach(l => { if (l.wk) SQ[l.wk] = (SQ[l.wk] || 0) + (Number(l.qty) || 0); }); /* audit2 money W8: each work's whole quantity (before the forms take theirs) */
    /* audit2 money W13: the teeth of each assistant's extraction work now (finSuggest wkt) and each work's line as suggested (payee / person / label
       before any form takes units) — W14: each unit records its own tooth (wk_unit.tt) and follows it (below); every line of the day, a work
       without a service row (MISS) too */
    const TK = {}, L0M = {}; if (M1D) { (sug.lines || []).forEach(l => { if (!(l && l.qty > 0)) return; if (l && l.wk && typeof l.wkt === 'string') TK[l.wk] = l.wkt.split(',').filter(Boolean); }); lines.forEach(l => { if (l.wk && !L0M[l.wk]) L0M[l.wk] = Object.assign({}, l); }); }
    const CORW = []; /* audit2 money W13: works with units billed for a person other than the one they were first recorded for (lasting warning) */
    const HWT = []; let TTF = () => null; /* audit2 money W14: the warnings of held units whose tooth left their work; the tooth of a unit (after the hand-out) */
    const fa = s => String(s).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]);
    const MWf = () => M1D ? MISS.map(m => '«' + m.wkn + '»' + (m.qty > 1 ? ' × ' + fa(m.qty) : '') + ': خدمتِ این کار در فهرست خدمات پیدا نشد (غیرفعال، حذف یا نامش عوض شده) و هرگز ثبت نشده بود؛ روی هیچ صورتحسابی نیامد — خدمت را در فهرست خدمات درست کنید یا کار را دستی ثبت کنید') : []; let MW = [];
    let cut = false; /* audit2 money R2: a person's form took work off the automatic invoice (m1a is recorded on it, for a later void of that form) */
    const WKW = {}; /* the warnings of each person's form */
    let COV = {}; /* audit2 money W10: the units of each work covered by a sibling's extra units (wkCover) — a holder of the unit ledger */
    if (restore && restore.dry && !M1D) return lines.reduce((a, l) => a + (Number(l.qty) || 0), 0); /* audit2 money R2 (a day before m1from; W16: on a day >= m1from below, after the units were placed) */
    const pe0 = new Set(pe.filter(p => p.kind === 'clinic').map(p => p.id)), NP = ' · پزشک مشخص نشد';
    const ADO = []; /* audit2 money W6: the lines whose recorded payee was kept */
    /* audit2 money W8 (fa1-d): the per-unit price ledger (wk_unit, see wkuInit in finance/044) prices every line of a day >= m1from — one source of truth
       for a rebuild, a unit added or removed, a unit back from a person's form and a void restore (m1a / restore records are no longer read for prices).
       Which units a person's form and the automatic invoice bill: wkuAssign (W10, below; each unit records who bills it). A unit with its own record (same service
       and payee) keeps its recorded amount and share exactly; a unit without one is priced with today's tariff and share and recorded after the save; a
       unit without a record on an inactive service row (wkna) is never billed — it stays visible as unbilled with the lasting «never recorded» warning.
       «reprice» (the manager's m43Apply) prices every unit with today's tables and records those amounts. */
    const LW = [], DEL = []; /* after the save: the units of each line that the save priced (recorded from the saved line); the ledger rows to delete */
    const LZ = []; /* audit2 money W13: ledger writes built when they run (after the save), from the unit as this rebuild left it */
    const runDel = async () => { try { const S = [].concat(...LZ.map(f => f() || [])).concat(DEL); for (let i = 0; i < S.length; i += 60) await db.batch(S.slice(i, i + 60)); } catch (e) { console.error('xlAuto wk_unit delete', e && e.message); } };
    if (M1D) { const LG = await wkuGet(db, plan, day), ops = [], put = (k, n, u, src) => { ops.push(wkuPut(db, plan, day, k, n, u, src)); (LG[k] = LG[k] || {})[n] = Object.assign({ n, wk: k }, u, { fee0: u.fee0 ? 1 : 0 }); };
      const SVP = {}, FEE = {}, SNM = {}; (await db.prepare('SELECT id, price, name FROM fin_svc').all()).results.forEach(x => { SVP[x.id] = Number(x.price) || 0; SNM[x.id] = x.name || ''; }); (await db.prepare('SELECT svc, payee, amount FROM fin_fee').all()).results.forEach(x => { FEE[x.svc + '|' + x.payee] = Number(x.amount) || 0; });
      const ml = v => { const m = v && v.m1a ? parse(v.m1a, null) : null; return m && Array.isArray(m.lines) ? m.lines.filter(Boolean) : []; };
      /* a day whose works were billed before the ledger: the units of a work without any ledger row are taken from its recorded line (the live automatic
         invoice, then the records the day keeps — the one with the most units), split without losing a rial; never on a reprice */
      const miss = Object.keys(SQ).filter(k => !LG[k]);
      if (miss.length && !reprice) { const RR = [].concat(auto ? parse(auto.lines, []) || [] : [], auto ? ml(auto) : [], ...human.map(ml), restore && Array.isArray(restore.lines) ? restore.lines.filter(Boolean) : [], restore && Array.isArray(restore.rec) ? restore.rec.filter(Boolean) : []);
        (await db.prepare(`SELECT m1a FROM fin_inv WHERE plan=? AND day=? AND by='خودکار' AND st='void' AND m1a IS NOT NULL ORDER BY no DESC`).bind(plan, day).all()).results.forEach(v => RR.push(...ml(v)));
        miss.forEach(k => { const z = RR.filter(z => z && z.wk === k && z.svc && Number(z.qty) > 0).sort((a, b) => Number(b.qty) - Number(a.qty))[0]; if (!z) return; const q = Math.round(Number(z.qty)) || 0, A = wkuSplit(z.amt, q), F = wkuSplit(z.fee0 ? 0 : z.fee, q);
          for (let n = 1; n <= q; n++) put(k, n, { svc: z.svc, wkc: z.wkc || '', payee: z.payee, wkp: z.wkp, init: z.init, wkn: z.wkn, why: z.why, fee0: z.fee0, amt: A[n - 1], fee: F[n - 1] }, 'seed'); }); }
      /* audit2 money W9 (one rule): a work that left the day (no unit done any more) loses ALL its units like a LIFO shrink and keeps a marker row
         (n = 0, no service), so no older record (m1a, a voided automatic invoice) is ever read for it again — a unit done again later is a new unit
         (today's tariff and share, the active row only). A work still done but without a service row (MISS) keeps its units. The deletes run only
         after the automatic invoice was saved (or voided) — a failed save leaves the ledger as the invoice still bills it. */
      /* audit2 money W14 (verifier round 13; replaces W12's parking and W13's LIFO move — owner: a unit follows its TOOTH). The EXT IMPLANT of an
         assistant is a work whose id names the person («…@<session>.x<person>»), so giving a tooth to another assistant of the same session (a correction,
         or one tooth moved) makes one work lose a unit and another gain one. Every unit of such a work records the ONE tooth that created it (wk_unit.tt):
         (1) a row written before W14 is seeded once — its work's units in number order take the work's teeth in order (W13's tooth list t, else the
         teeth now), a tooth already owned skipped; a unit left without a tooth (more units than teeth) keeps the W9 / LIFO rule.
         (2) a unit held by a person's form line or free mark (exactly the units wkuAssign lets it keep) NEVER moves and is never deleted here: the form
         keeps billing it, the sibling's tooth is covered by the form's extra unit (W5 wkCover — billed = done) and the form and the automatic invoice get a
         lasting warning while its tooth is no longer in its work.
         (3) any other unit whose tooth left its work: done now by a sibling (same session, another assistant) that has no unit for that tooth — it MOVES
         there with its recorded service and amount (the patient's bill never changes) and the share of the new person (W6) — his own recorded share of
         this unit if he had one (pf), else today's table; done by nobody — exactly that tooth's unit is removed (today's tariff when done again).
         So the units depend only on which tooth is done by whom: one save equals any sequence of saves reaching the same state. */
      const uid = (k, n) => String(plan) + '|' + day + '|' + k + '|' + n, pfOf = wkPf, feeFor = (u, py, P) => wkFeeFor(u, py, P, FEE);
      const rowSt = (k, n) => () => { const u = LG[k] && LG[k][n]; return u ? [wkuPut(db, plan, day, k, n, u, u.src || 'move')] : []; };
      const unitsOf = k => Object.keys(LG[k] || {}).map(Number).filter(n => n >= 1).sort((x, y) => x - y);
      const DN = {}, nxt = k => Math.max(Object.keys(LG[k] || {}).map(Number).reduce((m, n) => Math.max(m, n), 0), DN[k] || 0) + 1; /* a deleted number is never reused in this rebuild */
      const delU = (k, n) => { DEL.push(db.prepare('DELETE FROM wk_unit WHERE id=?').bind(uid(k, n))); delete LG[k][n]; DN[k] = Math.max(DN[k] || 0, n); };
      const HF = wkuForms(human.map(v => ({ h: v.id, lines: parse(v.lines, []) || [], fr: parse(v.fr, []) || [] }))), AS = {};
      /* audit2 money W17: the placement (W14–W16 steps (1)–(4), held units, the cover's teeth) — wkPlace (finance/044), the same function finInvSave prices a form by */
      /* audit2 money (owner decision 2026-12-14): the kept records (wk_rec) — a work done again takes its own back before any new unit at today's tariff;
         a unit nobody bills any more in this rebuild is kept (PKP; written after the save unless its tooth is recorded again by then) */
      const PK = await wkrGet(db, plan, day), PKP = [], PKU = [];
      wkRestore(LG, PK, SQ, TK, nxt, (k, n, e) => { const g = (sug.lines || []).find(l => l && l.wk === k && l.lg); if (g) LG[k][n].amt = Number(g.price) || 0; /* a base of All on X «لانگ» done again: its part of the plan's price as it is now */ LZ.push(rowSt(k, n)); PKU.push(e.id); }, HF, (j, n, k, n2) => { DEL.push(db.prepare('DELETE FROM wk_unit WHERE id=?').bind(uid(j, n))); DN[j] = Math.max(DN[j] || 0, n); LZ.push(rowSt(k, n2)); });
      LZ.push(() => { const S = PKU.map(id => db.prepare('DELETE FROM wk_rec WHERE id=?').bind(id)); /* a kept record used: one tooth, one record */
        const live = (cd, t) => Object.keys(LG).some(j => wkCd(j) === cd && Object.values(LG[j] || {}).some(u => Number(u.n) >= 1 && u.svc && String(u.tt || '') === String(t)));
        PKP.forEach(({ k, n, u }) => { if (!u || !u.svc) return; const key = wkrKey(k, u); if (key.startsWith('T:')) { const i = key.lastIndexOf('|'); if (live(key.slice(2, i), key.slice(i + 1))) return; }
          S.push(db.prepare('INSERT OR REPLACE INTO wk_rec (id,plan,day,k,u,at) VALUES (?,?,?,?,?,?)').bind(String(plan) + '|' + day + '|' + key + '|' + k + '|' + n, String(plan), day, key, JSON.stringify(Object.assign(wkrU(u), { wk: k, n })), nowIso())); });
        return S; });
      const { HW, HS, CT, HWJ } = wkPlace(LG, { park: (k, n, u) => PKP.push({ k, n, u: Object.assign({}, u) }), TK, SQ, L0M, HF, FEE, DN, isMiss: k => MISS.some(m => m.wk === k), row: (k, n) => LZ.push(rowSt(k, n)), del: (k, n) => DEL.push(db.prepare('DELETE FROM wk_unit WHERE id=?').bind(uid(k, n))),
        mark: (k, u) => DEL.push(wkuPut(db, plan, day, k, 0, u, 'gone')) });
      /* audit2 money W16 (verifier round 15, CV): a held unit that stands for no tooth of its work covers the sibling that does ITS tooth (HWJ, wkCover's
         first choice), never whichever sibling comes first in key order — so the sibling's cover («c») takes exactly that tooth's unit (CT) and no other
         tooth's recorded unit drops off the automatic invoice. The forms' hold and cover are read here, after the units were placed (W5 below, unchanged). */
      if (human.length) {
        const W = {}; lines.forEach(l => { if (l.wk) W[l.wk] = (W[l.wk] || 0) + (Number(l.qty) || 0); });
        /* audit2 money W5 (defect 2): every unit a live form holds, gone works too (HA); extra units first cover the free units of a sibling work of the
           same session and service (wkCover, finance/044) — billed = done — and every form concerned gets a lasting warning; a gone / over-held link that
           covers nothing keeps the W1 warning */
        const HA = {}, by = {}, NM = {}, GF = {}; human.forEach(v => { WKW[v.id] = [];
          wkEach(v, (k, n, nm, fr) => { HA[k] = (HA[k] || 0) + n; (by[k] = by[k] || new Set()).add(v.id); if (!NM[k]) NM[k] = nm || k; if (W[k] === undefined && fr) GF[k] = 1; }); });
        const nmOf = k => (lines.find(l => l.wk === k) || {}).wkn || NM[k] || k;
        const C = wkCover(W, HA, j => { const i = lines.findIndex(l => l.wk === j); return i >= 0 && !wkTyped(sl[i]); }, k => HWJ[k] || [], k => HW.filter(w => w.k === k).length); COV = C.cov || {};
        /* audit2 money W20 (owner policy P1 / P2, «پیش‌فرض پیشنهادی، با دستور ادامه‌ی مالک»): a held unit covers a sibling only for its own recorded tooth
           (HWJ, wkCover); a held unit whose tooth is done by nobody (or by a sibling whose unit another form already holds) covers nothing — the form keeps
           billing it at its recorded amount, the automatic invoice bills every unheld done tooth, and the form AND the automatic invoice say so with the
           amount the patient pays too much until the form is fixed (never a silently dropped or doubled recorded amount) */
        const rl = n => fa(String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬')) + ' ریال', ORF = {};
        /* audit2 money W21 (verifier round 20): the amount the patient pays too much for such a unit is what its FORM LINE bills for it, not the ledger: a line
           that is exactly its recorded units (+ today's tariff for units not recorded yet) bills the unit's recorded amount; a line with a typed price / amount
           (P4: kept on the line only) bills its own part — the line's amount less the same line with one unit fewer */
        const orfAm = (w, u, v) => { const VL = v ? parse(v.lines, []) || [] : [], li = VL.findIndex((z, i) => z && wkuHL(v.id, z, i) === w.h), z = VL[li]; if (!z) return Number(u.amt) || 0;
          const q = Math.round(wkQ(z.qty)) || 1, a = Number(z.amt) || 0, HU = Object.keys(HS).filter(x => HS[x] === w.h).map(x => { const i = x.lastIndexOf('|'); return (LG[x.slice(0, i)] || {})[Number(x.slice(i + 1))]; }).filter(Boolean).slice(0, q);
          if (HU.reduce((t, y) => t + (Number(y.amt) || 0), 0) + (q - HU.length) * wkNewP(sl0.find(l => l.wk === w.k), z.svc, SVP) === a) return Number(u.amt) || 0;
          const pr = Number(z.price); return q <= 1 ? a : pr > 0 && Math.round(pr * q) === a ? a - Math.round(pr * (q - 1)) : a - Math.round(a * (q - 1) / q); };
        { const ix = {}; HW.forEach(w => { if (w.j) { const i = ix[w.k] || 0; ix[w.k] = i + 1; if ((C.tk[w.k] || [])[i]) return; } w.orf = 1; ORF[w.k] = (ORF[w.k] || 0) + 1;
            const u = (LG[w.k] || {})[w.n] || {}, fid = wkHOwner(w.h), v = human.find(v => String(v.id) === fid), fr = /^f:/.test(String(w.h || '')), am = fr ? 0 : orfAm(w, u, v), sv = SNM[u.svc] || nmOf(w.k);
            /* W23 (P1'): the tooth may be done now by another person (a sibling) — billed there on its own; the form's unit stays its own tooth's (orphan) */
            const dn = (lines.find(l => l.wk && l.wk !== w.k && (TK[l.wk] || []).includes(w.t)) || {}).wk || '', gone = dn ? 'دندانش دیگر در این کار انجام نشده' : 'دندانش دیگر انجام نشده';
            const why = ' (دندان ' + w.t + (dn ? '؛ این دندان را حالا «' + nmOf(dn) + '» انجام داده و جدا حساب شده' : w.j ? '؛ این دندان را «' + nmOf(w.j) + '» انجام داده و واحد آن در صورتحساب دیگری است' : '') + ')';
            const tf = (fr ? 'علامت «رایگان» این صورتحساب واحدی از «' + sv + '» را نگه داشته که ' + gone + why + '؛ فرم را اصلاح کنید'
              : 'این فرم واحدی از «' + sv + '» را نگه داشته که ' + gone + why + '؛ فرم را اصلاح کنید (بیمار فعلاً ' + rl(am) + ' بیشتر می‌پردازد)');
            if (v) { WKW[v.id] = WKW[v.id] || []; if (!WKW[v.id].includes(tf)) WKW[v.id].push(tf); }
            const ta = (fr ? 'علامت «رایگان» صورتحساب دستی شماره‌ی ' + fa(v ? v.no : '') + ' واحدی از «' + sv + '» را نگه داشته که ' + gone + why + '؛ فرم را اصلاح کنید'
              : 'صورتحساب دستی شماره‌ی ' + fa(v ? v.no : '') + ' واحدی از «' + sv + '» را نگه داشته که ' + gone + why + '؛ فرم را اصلاح کنید (بیمار فعلاً ' + rl(am) + ' بیشتر می‌پردازد)');
            if (!HWT.includes(ta)) HWT.push(ta); }); }
        C.mv.forEach(m => by[m.k].forEach(id => WKW[id].push(m.ok
          ? 'دندانِ کار در جلسه‌ی دیگری از همان دستیار یا پزشک ثبت شده: ' + fa(m.n) + ' واحد از «' + nmOf(m.j) + '» با ردیف «' + nmOf(m.k) + '» همین صورتحساب نگه داشته شده (دوباره روی صورتحساب خودکار نمی‌آید) — ردیف را از فهرست «کار» بررسی و اصلاح کنید'
          : '«' + nmOf(m.j) + '»: ' + fa(m.n) + ' واحد روی هیچ صورتحسابی نیامد — ردیف «' + nmOf(m.k) + '» واحد اضافه دارد ولی مبلغ این دو کار یکی نیست؛ بررسی و اصلاح شود')));
        Object.keys(C.left).forEach(k => { if (W[k] !== undefined && C.left[k] <= (ORF[k] || 0)) return; /* W20: each such unit has its own warning above */ if (W[k] === undefined) by[k].forEach(id => WKW[id].push('«' + NM[k] + '»' + (GF[k] ? ' (رایگان)' : '') + ' دیگر در کارهای ثبت‌شده‌ی این روز نیست؛ این ردیف کاری را نگه نمی‌دارد — بررسی و اصلاح شود'));
          else by[k].forEach(id => WKW[id].push('«' + nmOf(k) + '»: ' + HA[k] + ' واحد در صورتحساب‌های این روز نگه داشته شده ولی کار ثبت‌شده ' + W[k] + ' واحد است — بررسی و اصلاح شود')); });
        const need = lines.map(l => Math.max(0, (Number(l.qty) || 0) - (l.wk ? (C.rep[l.wk] || 0) + (C.cov[l.wk] || 0) : 0))); /* W20: only the units the forms hold for this work's own teeth (an extra held unit is billed by its form, never instead of a done tooth) */
        cut = need.some((n, i) => n < (Number(lines[i].qty) || 0));
        /* audit2 M1 review: a line with a fixed total (a typed prosthesis session amount «#pk4:amt=», the consultant's guide price) keeps only its share for
           the rest of the quantity — never the whole amount again */
        for (let i = lines.length - 1; i >= 0; i--) { const q = Number(lines[i].qty) || 0; if (need[i] > 0) { if (need[i] !== q) { lines[i].qty = need[i];
            lines[i].why = String(lines[i].why || '').replace(/#pk4:amt=(\d+)/, (m, a) => '#pk4:amt=' + Math.round(Number(a) * need[i] / q));
            if (sl[i].price !== undefined && sl[i].price !== '' && !/#pk4:/.test(String(sl[i].why || ''))) lines[i].price = sl[i].price; } } else { lines.splice(i, 1); sl.splice(i, 1); } } }
      if (restore && restore.dry) return lines.reduce((a, l) => a + (Number(l.qty) || 0), 0); /* audit2 money R2: only count the work a person's form of the day does not hold (finInvVoid's warning) */
      const NT = {}, ttOf = (k, n) => (LG[k] && LG[k][n] && LG[k][n].tt) || (NT[k] || {})[n] || null; TTF = ttOf;
      /* audit2 money W10 (verifier: positions shifted when an earlier form gave a unit back): wkuAssign (finance/044) hands each work's units out — the
         live persons' forms keep the units they hold (form no order; their free marks after), then the cover and the automatic invoice («a») take the
         units nobody keeps, lowest number first; only then new units (today's tariff); units nobody takes any more go — the highest numbers first (a
         shrink is LIFO, nothing averaged). Who bills each unit is written on its row (h) — the same hand-out finInvSave (wkuForm) priced the forms by */
      /* audit2 money W28: the recorded unit of tooth t of work k's service code in another work of the day (one tooth, one record — see the cover block
         below): the one of k's origin first (the same person and service, the same session, any other), then the highest recorded amount, the lowest share,
         the work and number — recorded data only. {u, j} or null (no service code, a reprice, or the tooth not recorded) */
      const wkRec = (k, t) => { const cd = wkCd(k); if (!cd || reprice || !t) return null; const Q = [];
        Object.keys(LG).forEach(j => { if (j === k || wkCd(j) !== cd) return; Object.values(LG[j]).forEach(u => { if (Number(u.n) >= 1 && u.svc && String(u.tt || '') === String(t)) { const o = wkOrg(j, u);
          Q.push({ j, u, r: o === k ? 0 : wkSig(o) && wkSig(o) === wkSig(k) ? 1 : wkB(o) !== o && wkB(o) === wkB(k) ? 2 : 3 }); } }); });
        if (!Q.length) { const P = PK['T:' + cd + '|' + t]; if (P && P.length) { const e = P.shift(); PKU.push(e.id); return { j: String(e.u.wk || k), u: Object.assign(wkrU(e.u), { n: Number(e.u.n) || 1 }) }; } } /* audit2 money: a tooth done again takes its kept record (owner: «مبلغ ثبت‌شده‌ی قبلی») */
        Q.sort((p, q) => p.r - q.r || (Number(q.u.amt) || 0) - (Number(p.u.amt) || 0) || (Number(p.u.fee) || 0) - (Number(q.u.fee) || 0) || (p.j < q.j ? -1 : p.j > q.j ? 1 : Number(p.u.n) - Number(q.u.n)));
        return Q[0] || null; };
      const AQ = {}; lines.forEach(l => { if (l.wk) AQ[l.wk] = (AQ[l.wk] || 0) + (Number(l.qty) || 0); });
      /* W14: in a per-tooth work the cover («c») takes the unit of the tooth a sibling's held unit stands for (pre), else a NEW unit for it (fresh) —
         never another tooth's recorded unit; each new unit of a per-tooth work is given a tooth the work's units do not own yet (the cover's tooth first) */
      /* audit2 money W26 (verifier round 25, defect 0 — P3 with the ledger rule): a NEW unit the cover takes for a covered tooth (fresh: the tooth was never
         recorded in this work) is RECORDED, exactly as the automatic invoice would have recorded it today (the work's line: its service — the active row it
         resolves to — payee, today's tariff and share), and is not billed while covered (h = «c»). So the work's ledger is the same whether the tooth was
         first billed here and covered later (several saves) or covered at once (one save): the same (person + service, tooth) has the same records, and a
         later tariff change, void or the first session doing the tooth again bills the same money on both paths. Only a work the automatic invoice would
         not bill (a typed or server-priced line, no active row of its service) keeps the W24 marker instead */
      const covNew = k => { const s0 = sl0.find(l => l.wk === k), l0 = L0M[k]; if (!s0 || !l0 || wkTyped(s0) || /^svpk/.test(String(s0.svc || ''))) return null;
        const ns = s0.wkns && SVP[s0.wkns] !== undefined ? s0.wkns : ''; if (s0.wkna && !ns) return null; const sv = ns || l0.svc; if (SVP[sv] === undefined) return null;
        let py = l0.payee || '', init = l0.init || '', wkn = l0.wkn || '';
        if (typeof l0.wkp === 'string') { const C = Object.values(LG[k] || {}).filter(u => Number(u.n) >= 1 && u.svc === l0.svc && typeof u.wkp === 'string' && u.wkp === l0.wkp).sort((x, y) => x.n - y.n);
          if (C.length && !C.some(u => u.payee === py)) { py = C[0].payee; if (C[0].init) init = C[0].init; if (C[0].wkn) wkn = C[0].wkn; } } /* W6: the recorded payee kept, as the automatic line */
        const f0 = !!l0.fee0; return { svc: sv, wkc: l0.wkc || '', payee: py, wkp: typeof l0.wkp === 'string' ? l0.wkp : null, init, wkn, why: tcut(l0.why || '', 160), fee0: f0 ? 1 : 0, amt: wkNewP(s0, sv, SVP), fee: f0 || pe0.has(py) ? 0 : FEE[sv + '|' + py] || 0 }; };
      Object.keys(SQ).forEach(k => { if (!(SQ[k] > 0)) return; const U0 = LG[k] || {}, ct = CT[k] || [];
        const H = (HF[k] || []).concat([wkCovH(U0, ct, COV[k] || 0), { h: 'a', d: AQ[k] || 0 }]), r = wkuAssign(U0, H, nxt(k), TK[k]); AS[k] = r;
        r.drop.forEach(n => { PKP.push({ k, n, u: Object.assign({}, LG[k][n]) }); delU(k, n); }); /* audit2 money: the record is kept (wk_rec) */
        /* audit2 money W27 (verifier round 26): a line saved before the cover arose gives the covered tooth's unit up (wkuAssign) and takes another recorded
           unit of its work — the form is never rewritten, so when that unit's record differs the line keeps billing the given-up record: the replacement unit
           notes it (pf.lx: the line and the given-up amount / share) and the form and the automatic invoice carry a lasting warning with the difference
           until the line is priced again (below) */
        /* audit2 money W28 (verifier round 27, a2 / o3 / V3b: G saved AFTER the cover arose was marked as having given the covered unit up — r0 would have
           handed it the cover's unit as a free one — so when the cover ended G took that unit «back», its stored line still billed UR8 and the automatic
           invoice billed UR8 again, silently): a line gives up only a unit it OWNS (wkOwn: its own h, or a unit a replacement of it already stands in for) —
           never a unit the hand-out without the cover would only have offered it as free. A line saved during the cover never held the covered unit, so its
           unit is its own and stays its own when the cover ends */
        { const r0 = wkuAssign(U0, HF[k] || [], nxt(k), TK[k]), B0 = wkLxB(U0); /* the units each line owns — the same hand-out without the cover */
          H.forEach(x => { if (!x.keep || !/#/.test(String(x.h))) return; const b = (r0.A[x.h] || []).filter(n => LG[k][n] && (wkOwn(U0, B0, n, x.h) || (!!x.f && wkOwn(U0, B0, n, x.f)))), c = (r.A[x.h] || []).filter(n => LG[k][n]), gv = b.filter(n => !c.includes(n)), nw = c.filter(n => !b.includes(n));
            c.forEach(n => { const u = LG[k][n], X = wkLx(u), i = nw.indexOf(n), g = i >= 0 ? gv[i] : undefined;
              if (g !== undefined) { if (!X || X.h !== x.h || Number(X.n) !== g) { const P = wkPf(u); P.lx = { h: x.h, n: g, a: Number(LG[k][g].amt) || 0, f: Number(LG[k][g].fee) || 0 }; u.pf = JSON.stringify(P); LZ.push(rowSt(k, n)); } }
              else if (X) { const P = wkPf(u); delete P.lx; u.pf = wkPfS(P, k, u.payee, Number(u.fee) || 0) === '' ? '' : JSON.stringify(P); LZ.push(rowSt(k, n)); } }); }); } /* W28: a link gone leaves no trace where nothing else is recorded */
        /* audit2 money W23 / W25 (owner policy P1'; verifier round 24, D1): the only cover left is identity — a held unit whose tooth the SAME person now
           does for the same service in another work row of the day. That work's own recorded unit of the tooth (pre) is only NOT BILLED while the held unit
           covers it (the form bills the tooth): it stays in the ledger with its own recorded amount and share (W23 deleted it, so a later rebuild or a void
           billed that tooth at today's tariff or at the form's amount — a recorded amount silently changed). A ledger unit is never deleted because of
           another unit: when the cover ends (the first work does the tooth again, the form is voided or let go) it is billed again at its own record */
        /* audit2 money W24 (verifier round 23, H1 vs H1b): a per-tooth work the cover leaves without any ledger row (its duplicate unit went above, or its
           covered tooth was never recorded) keeps the W9 marker row (n = 0, no service) — W26: only when the cover's new unit cannot be recorded (covNew: a
           typed / server-priced line, no active row) — so a later rebuild never seeds it from an older record (the automatic invoice's lines / m1a, a void
           restore). W26: when the form lets go of the held unit, the tooth's own recorded unit there is billed (the released unit goes: an unheld unit
           never moves to another session) */
        H.forEach(x => (r.A[x.h] || []).forEach(n => { const u = LG[k] && LG[k][n]; if (u && String(u.h || '') !== x.h) { ops.push(db.prepare('UPDATE wk_unit SET h=? WHERE id=?').bind(x.h, uid(k, n))); u.h = x.h; } }));
        if (TK[k]) { const own = new Set(unitsOf(k).map(n => LG[k][n].tt).filter(Boolean)), F = TK[k].filter(t => !own.has(t)), nw = [].concat(...H.map(x => r.A[x.h] || [])).filter(n => !LG[k] || !LG[k][n]);
          const C = (r.A.c || []).filter(n => nw.includes(n)), M = NT[k] = {}, take = t => { const i = F.indexOf(t); if (i >= 0) F.splice(i, 1); return t; };
          C.forEach(n => { const t = ct.find(t => F.includes(t)); if (t) M[n] = take(t); }); nw.filter(n => !M[n]).sort((x, y) => x - y).forEach(n => { if (F.length) M[n] = F.shift(); });
          /* W26: each new cover unit recorded at once (above), with its covered tooth */
          /* audit2 money W27 (verifier round 26, H1b): the new cover unit is the record of the SAME (person + service, tooth) as the held unit that stands for
             it — its recorded amount and share (identity, P1'), never today's tariff: the tooth was recorded once, at the form's unit, and a later void or the
             first session doing it again bills that record (W26 recorded today's tariff, so H1b billed the tooth again at a raised tariff). Only when no held
             unit with a record stands for it: today's tariff as the automatic invoice (covNew); none of these: the W24 marker below */
          const covOf = t => { const w = HW.find(w => w.j === k && String(w.t) === String(t)), u = w && LG[w.k] && LG[w.k][w.n]; if (!u || !u.svc || !(Number(u.n) >= 1)) return null; const P = wkPfK(wkPf(u), u); if (!P.k) P.k = String(w.k); delete P.lx; /* W28: the origin kept (the same record as the held unit released and moved here — O4) */
            return { svc: u.svc, wkc: u.wkc || '', payee: u.payee || '', wkp: typeof u.wkp === 'string' ? u.wkp : null, init: u.init || '', wkn: u.wkn || '', why: u.why || '', fee0: Number(u.fee0) ? 1 : 0, amt: Number(u.amt) || 0, fee: Number(u.fee) || 0, pf: wkPfS(P, k, u.payee, Number(u.fee) || 0) }; };
          /* audit2 money W28 (one tooth, one record — P3 when two works do the same tooth on the way): the record of a tooth is (service code, tooth) — a NEW
             unit of tooth t (the automatic invoice's, or the cover's when no held unit stands for it) while the ledger of the day already records t with that
             service code in another work (a unit of another session or person: a held unit whose work no longer does t, a work that still does it too) is that
             tooth's record: recorded at once as that unit stands here (wkAt: its recorded amount, the share of this work's person — his own recorded share of
             it, else today's table), never at today's tariff. W27 recorded today's tariff here, so the same final state cost other money by the order of the
             saves: «session 2 also does UR8, then session 1 drops it» kept today's price while the direct move kept the record (no form); «move, then void
             the form» kept the new price while «void, then move» moved the form's record; the identity cover's copy (P) vs both sessions doing it at once
             (today's price). Several recorded units of t: the one of this work's origin first (the same person and service, the same session, any other),
             then the highest recorded amount, the lowest share, the work and number — recorded data only */
          const recAt = (t, n) => { const q = wkRec(k, t); return q ? wkAt(q.u, q.j, k, L0M[k], t, n, FEE) : null; };
          const cu = C.filter(n => M[n]); let u0n = null; cu.forEach(n => { const u1 = covOf(M[n]) || recAt(M[n], n) || (u0n = u0n || covNew(k)); if (u1) { LG[k] = LG[k] || {}; LG[k][n] = Object.assign({ n, wk: k }, u1, { id: uid(k, n), n, wk: k, h: 'c', tt: M[n], src: 'cover' }); LZ.push(rowSt(k, n)); } });
          const AN = new Set((r.A.a || []).filter(n => nw.includes(n)));
          Object.keys(M).map(Number).filter(n => AN.has(n) && !(LG[k] && LG[k][n])).forEach(n => { const u1 = recAt(M[n], n); if (!u1) return; LG[k] = LG[k] || {}; LG[k][n] = Object.assign(u1, { id: uid(k, n), n, wk: k, h: 'a', src: 'tooth' }); LZ.push(rowSt(k, n)); }); }
        if (TK[k] && (r.A.c || []).length && !unitsOf(k).length && !(LG[k] && LG[k][0])) { const u0 = { svc: '', amt: 0, fee: 0, fee0: 0 }; DEL.push(wkuPut(db, plan, day, k, 0, u0, 'gone')); (LG[k] = LG[k] || {})[0] = Object.assign({ n: 0, wk: k }, u0); }
      });
      /* a unit a person's form line holds that nothing recorded yet (the form billed it first): recorded from that form's own line — when the line is
         exactly its recorded units + today's tariff for the new ones (wkuForm) the new units get the rest of its amount and share; otherwise (a typed
         price / amount) each new unit its own part of the line (never averaged over several forms or lines); a unit only marked free is billed nowhere,
         so it is not recorded */
      human.forEach(v => { const VL = parse(v.lines, []) || [], NL = wkuLines(VL, AS, v.id);
        VL.forEach((z, li) => { const N = NL[li]; if (!N || !N.length) return; const k = z.wk, U = LG[k] || {}, nw = N.filter(n => !U[n]);
          { const t = wkSvcChg(z, N.filter(n => U[n]).map(n => U[n]), sl0.find(l => l.wk === k), SNM, SVP); /* audit2 money W20 (P6): the work's service changed under this line */
            if (t) { WKW[v.id] = WKW[v.id] || []; if (!WKW[v.id].includes(t)) WKW[v.id].push(t); const ta = 'صورتحساب دستی شماره‌ی ' + fa(v.no) + ' — ' + t; if (!HWT.includes(ta)) HWT.push(ta); } }
          { const hl = wkuHL(v.id, z, li), LX = N.filter(n => U[n] && (wkLx(U[n]) || {}).h === hl); /* W27: a line still billing the record a cover took from it */
            if (LX.length) { const was = N.reduce((t, n) => t + (U[n] ? (LX.includes(n) ? wkLx(U[n]).a : Number(U[n].amt) || 0) : 0), 0), now = N.reduce((t, n) => t + (U[n] ? Number(U[n].amt) || 0 : 0), 0);
              const wf = N.reduce((t, n) => t + (U[n] ? (LX.includes(n) ? Number(wkLx(U[n]).f) || 0 : Number(U[n].fee) || 0) : 0), 0), nf = N.reduce((t, n) => t + (U[n] ? Number(U[n].fee) || 0 : 0), 0), sf = !z.fee0 && Number(z.fee) === wf && wf !== nf;
              if (N.every(n => U[n]) && Number(z.amt) === was && (was !== now || sf)) { const d = now - was, tt = LX.map(n => U[n].tt).filter(Boolean).join('، ');
                const t = '«' + (z.wkn || (sl0.find(l => l.wk === k) || {}).wkn || '') + '»: دندانی که این ردیف حساب می‌کرد حالا در جلسه‌ی دیگری از همان دستیار با صورتحساب دیگری حساب می‌شود؛ این ردیف حالا دندان ' + tt + ' را حساب می‌کند که با ' + wkRl(now) + ' ثبت شده، ولی مبلغ ردیف هنوز ' + wkRl(was) + ' است' + (sf ? ' (سهم ثبت‌شده ' + wkRl(nf) + '، سهم ردیف ' + wkRl(wf) + ')' : '') + ' — قیمت ردیف را پاک و دوباره ذخیره کنید' + (d ? ' (بیمار فعلاً ' + wkRl(Math.abs(d)) + (d > 0 ? ' کمتر' : ' بیشتر') + ' می‌پردازد)' : '');
                WKW[v.id] = WKW[v.id] || []; if (!WKW[v.id].includes(t)) WKW[v.id].push(t); const ta = 'صورتحساب دستی شماره‌ی ' + fa(v.no) + ' — ' + t; if (!HWT.includes(ta)) HWT.push(ta); }
              /* the link (pf.lx) stays while the cover takes the line's own unit — the line takes that unit back when the cover ends */ } }
          const ex = N.filter(n => U[n]), fT = FEE[z.svc + '|' + z.payee] || 0, q = N.length, L0 = lines.find(l => l.wk === k) || sl0.find(l => l.wk === k) || {};
          const RX = ex.map(n => wkuOn(U[n], z, sl0.find(l => l.wk === k), FEE)), all = RX.every(Boolean); /* audit2 money W17: the units the form took priced as finInvSave priced them (wkuOn) */
          const ra = all ? RX.reduce((t, r) => t + r.a, 0) : 0, rf = all ? RX.reduce((t, r) => t + r.f, 0) : 0;
          const S = wkuSplit(z.amt, q), SF = wkuSplit(z.fee0 ? 0 : z.fee, q), la = all && Number(z.amt) === ra + nw.length * wkNewP(sl0.find(l => l.wk === k), z.svc, SVP), lf = all && !z.fee0 && Number(z.fee) === rf + nw.length * fT;
          /* audit2 money W20 (owner policy P4): a NEW unit is recorded at today's tariff and share of the line's service — a typed amount (or share) on a
             person's form line stays on that line only, never in the ledger (after a void the automatic invoice bills the tariff); a work whose own price is
             typed (guide, re-implant, a typed prosthesis session) or a server-priced service keeps its part of the line, as before */
          const tw = /^svpk/.test(String(z.svc || '')) || SVP[z.svc] === undefined || wkTyped(sl0.find(l => l.wk === k));
          const A = !tw ? nw.map(() => wkNewP(sl0.find(l => l.wk === k), z.svc, SVP)) : la ? wkuSplit(Number(z.amt) - ra, nw.length) : nw.map(n => S[N.indexOf(n)]), F = z.fee0 ? nw.map(() => 0) : !tw ? nw.map(() => pe0.has(z.payee) ? 0 : fT) : lf ? wkuSplit(Number(z.fee) - rf, nw.length) : nw.map(n => SF[N.indexOf(n)]);
          /* audit2 money W28 (one tooth, one record; W26-3 seed 15): a NEW unit this line takes for a tooth the day already records in another work (the
             cover took the line's own unit, so it bills another tooth of its work whose record is a held orphan's) is that tooth's record — as the automatic
             invoice's new unit (wkAt, this line's person's share), never today's tariff or the line's part; a tooth recorded nowhere: as before */
          nw.forEach((n, j) => { const t = TK[k] ? ttOf(k, n) : null, q = t ? wkRec(k, t) : null;
            if (q && !tw) { const c = wkAt(q.u, q.j, k, { payee: z.payee, wkp: L0.wkp, init: z.init, wkn: z.wkn, why: z.why }, t, n, FEE); delete c.id; delete c.n; delete c.wk; if (z.fee0) { c.fee = 0; c.fee0 = z.fee0; } put(k, n, Object.assign(c, { h: wkuHL(v.id, z, li), tt: t }), 'form'); return; }
            put(k, n, { svc: z.svc, wkc: L0.wkc || z.wkc || '', payee: z.payee, wkp: L0.wkp, init: z.init, wkn: z.wkn, why: z.why, fee0: z.fee0, amt: A[j], fee: F[j], h: wkuHL(v.id, z, li), tt: ttOf(k, n) }, 'form'); });
          /* audit2 money W18 (verifier round 17, C2): a recorded unit this line bills for a person it was never recorded for (another payee, no share of
             his in pf) — the first time, his share as this line billed it is recorded on the unit (pf), so a later list / Excel re-save (no feeFix) or any
             rebuild takes exactly that share (wkuOn), never today's table again */
          const X = all ? ex.filter(n => U[n].payee !== z.payee && !Number(U[n].fee0) && !(String(z.payee) in wkPf(U[n]).f)) : [];
          if (X.length && z.payee && !z.fee0 && !pe0.has(z.payee)) { const K = ex.reduce((t, n, j) => t + (X.includes(n) ? 0 : RX[j].f), 0), tf = Number(z.fee) - K - (z.fee0 ? 0 : F.reduce((t, x) => t + (Number(x) || 0), 0));
            if (tf >= 0) { const SX = wkuSplit(tf, X.length); X.forEach((n, j) => { const P = wkPf(U[n]); P.f[String(z.payee)] = SX[j]; U[n].pf = JSON.stringify(P); LZ.push(rowSt(k, n)); }); } } }); });
      for (let i = lines.length - 1; i >= 0; i--) { const l = lines[i], k = l.wk; if (!k) continue; const U = LG[k] || {}, AA = AS[k] && AS[k].A.a ? AS[k].A.a : []; /* audit2 money W10: the units handed to the automatic invoice */
        /* audit2 money W6 (fa1-d): a work's payee is looked up by name over the ACTIVE payees, so deactivating, renaming or adding a payee (m14Sync too)
           can change it while the work did not change. When units of this work were recorded for the same service and the same person as recorded in the
           session / log row (wkp) and none of them has the new payee, the recorded payee is kept (amount and share with it, never moved to the clinic) and
           the automatic invoice gets a lasting warning. W7 (Q4): only units of the SAME recorded person count; a corrected person (another wkp) is a
           changed work — priced as new (new doctor, new share) and recorded again. */
        if (typeof l.wkp === 'string') { const C = Object.values(U).filter(u => u.svc === l.svc && typeof u.wkp === 'string' && u.wkp === l.wkp).sort((x, y) => x.n - y.n);
          if (C.length && !C.some(u => u.payee === l.payee)) { const z = C[0]; l.payee = z.payee; if (z.init) l.init = z.init; l.why = String(l.why || '').split(NP).join('') + (String(z.why || '').includes(NP) ? NP : ''); if (z.wkn) l.wkn = z.wkn; ADO.push({ wkn: l.wkn || '', payee: z.payee }); } }
        /* audit2 money W9: every unit is billed on its own row — a recorded unit (same payee; same service, or the same work code on a row that still
           exists) on the row it was recorded with, at its recorded amount and share; a unit the ledger lacks on the line's row, or on the ACTIVE row the
           work resolves to when that is another row (wkns: a replaced row) at today's tariff and share; only when no active row resolves (wkna without
           wkns) is it kept off the invoice (MISS). One line per row, the recorded row first — usually one line, as before. A typed / server-priced line
           (pk1 guide, pk2, pk4, a typed price) keeps the W8 rule (one row). */
        const typed = wkTyped(sl[i]), ns = !typed && sl[i].wkns && SVP[sl[i].wkns] !== undefined ? sl[i].wkns : '', fk = l.sp && pe0.has(l.payee) ? l.sp : l.payee /* td4 #8: whose share */, fx = !l.fee0 && !pe0.has(fk), G = [], gOf = sv => G.find(g => g.svc === sv) || (G.push({ svc: sv, idx: [], P: [], ra: 0, rf: 0, rec: 0 }), G[G.length - 1]);
        const same = u => !!u && Number(u.n) >= 1 && !!u.svc && u.payee === l.payee && (u.svc === l.svc || (!typed && !!l.wkc && u.wkc === l.wkc && SVP[u.svc] !== undefined));
        /* audit2 money W13 (verifier R1): a recorded unit whose person was corrected in the session (another payee on the same work, same recorded
           service) keeps its recorded amount — the patient's bill never changes by a correction — and takes the new person's share (W6), his own
           recorded share of this unit if he had it before (pf); the ledger row is rewritten after the save and the invoice gets a lasting warning */
        const cor = u => !!u && Number(u.n) >= 1 && !!u.svc && u.payee !== l.payee && (u.svc === l.svc || (!!l.wkc && u.wkc === l.wkc && SVP[u.svc] !== undefined));
        /* td1 #15: a new unit of the line's own service is priced at the patient's plan tariff (tp), else today's list price; useTp (the manager's rebuild)
           prices a recorded unit of it at the plan tariff too (recorded again, with today's share) */
        const tpP = sl[i].tp && (Number(sl[i].price) > 0 || sl[i].lg) ? Math.round(Number(sl[i].price)) : null, PRC = sv => sv === l.svc && tpP !== null ? tpP : (SVP[sv] || 0);
        /* td1 #15 useTp (the manager's rebuild): a recorded unit of the line's own service takes the plan tariff in place — its recorded share is kept (as td1) */
        if ((useTp || (sl[i].lg && /\.lg$/.test(k)) /* the rest of an All on X «لانگ» follows the bases of its day */ || (only && only.oth && String(k).includes('@' + only.oth + '.o')) /* the amount typed in the session just corrected */) && tpP !== null && !reprice) AA.forEach(n => { const u = U[n]; if (u && Number(u.n) >= 1 && u.svc === l.svc && (u.payee === l.payee || (only && only.oth)) && Number(u.amt) !== tpP) { u.amt = tpP; LZ.push(rowSt(k, n)); } });
        let blk = 0; gOf(l.svc);
        for (const n of AA) { const u = U[n];
          if (!reprice && !typed && cor(u)) { const g = gOf(u.svc), P = wkPfK(pfOf(u), u), f = feeFor(u, l.payee, P); /* W28: the shares kept — the first person's and the current one's (wkPfK) */ g.ra += Number(u.amt) || 0; g.rf += Number(u.fee0) ? FEE[u.svc + '|' + fk] || 0 : f; g.P.push(Number(u.amt) || 0); g.rec++;
            Object.assign(u, { payee: l.payee, wkp: typeof l.wkp === 'string' ? l.wkp : null, init: l.init || '', fee: f, pf: wkPfS(P, k, l.payee, f) || '' }); LZ.push(rowSt(k, n)); }
          else if (same(u)) { const g = gOf(u.svc); if (!reprice) { g.ra += Number(u.amt) || 0;
              /* td4 review: a clinic-income line — the unit's recorded share is kept only for the doctor it was recorded for (sp); another doctor gets his share */
              if (fk !== l.payee && !Number(u.fee0) && String(u.sp || '') !== String(fk)) { Object.assign(u, { sp: fk, fee: FEE[u.svc + '|' + fk] || 0 }); LZ.push(rowSt(k, n)); }
              g.rf += Number(u.fee0) ? FEE[u.svc + '|' + fk] || 0 : Number(u.fee) || 0; g.P.push(Number(u.amt) || 0); g.rec++; } else { g.idx.push(n); g.P.push(PRC(u.svc)); } }
          else if (ns) { const g = gOf(ns); g.idx.push(n); g.P.push(PRC(ns)); }
          else if (sl[i].wkna && !(reprice && u)) blk++; else { const g = gOf(l.svc); g.idx.push(n); g.P.push(PRC(l.svc)); } }
        if (blk) MISS.push({ wk: k, wkn: l.wkn || sl[i].wkn || l.name || '', qty: blk });
        const GL = G.filter(g => g.P.length), az = auto ? (parse(auto.lines, []) || []).find(z => z && z.wk === k) : null;
        const out = GL.map((g, j) => { const m = g.svc === l.svc ? l : Object.assign({}, l, { svc: g.svc }), sv = g.svc === l.svc ? sl[i] : Object.assign({}, sl[i], { svc: g.svc, wkv: g.svc === sl[i].wkcur ? 0 : g.rec ? 1 : 2 });
          m.qty = g.P.length; const own = !reprice && !typed && !(/^svpk/.test(g.svc) && g.idx.length), fT = FEE[g.svc + '|' + fk] || 0;
          if (own) { m.amtFix = g.ra + g.idx.reduce(a => a + PRC(g.svc), 0); m.price = g.P.every(x => x === g.P[0]) ? g.P[0] : Math.round(m.amtFix / (Number(m.qty) || 1)); }
          if (!reprice && fx) m.feeFix = g.rf + g.idx.length * fT;
          if (az && !az.ref) delete m.ref; /* a row recorded without an id stays as it is, so an unchanged rebuild is still unchanged */
          if (g.idx.length) LW.push({ k, svc: g.svc, idx: g.idx, ra: own ? g.ra : null, rf: fx ? g.rf : 0, q: Number(m.qty) || 0, wkc: l.wkc || '', wkp: l.wkp, wkn: l.wkn });
          return [m, sv]; });
        lines.splice(i, 1, ...out.map(x => x[0])); sl.splice(i, 1, ...out.map(x => x[1])); }
      if (ops.length) for (let i = 0; i < ops.length; i += 60) await db.batch(ops.slice(i, i + 60));
      /* audit2 money W13: the lasting warning — every unit of a work done today that is billed for another person than the one it was first recorded for */
      Object.keys(LG).forEach(k => { if (!(SQ[k] > 0)) return; const C = Object.values(LG[k]).filter(u => Number(u.n) >= 1 && u.pf && (parse(u.pf, {}) || {}).o !== undefined && (parse(u.pf, {}) || {}).o !== u.payee);
        if (C.length) CORW.push({ wkn: (L0M[k] || {}).wkn || C[0].wkn || '', n: C.length, o: (parse(C[0].pf, {}) || {}).o || '', p: C[0].payee || '' }); });
      /* audit2 money W14: a unit a person's form holds whose tooth left its work and that stands for no tooth of it — never moved; a lasting warning on the
         automatic invoice (the form itself carries the W5 cover / W1 «held more than done» warning for the same unit) */
      HW.forEach(w => { if (w.orf) return; /* W20: its own warning (with the amount) above */ const t = '«' + w.wkn + '»: دندان ' + w.t + ' حالا در جلسه‌ی دیگری از همان دستیار یا پزشک («' + ((L0M[w.j] || {}).wkn || '') + '») ثبت شده، ولی واحد ثبت‌شده‌ی آن در یک صورتحساب دستی نگه داشته شده است؛ این واحد جابه‌جا نشد و مبلغ و سهم ثبت‌شده‌ی آن بدون تغییر ماند — ردیف صورتحساب دستی را بررسی و اصلاح کنید';
        if (!HWT.includes(t)) HWT.push(t); }); }
    MW = MWf(); if (MW.length) human.forEach(v => (WKW[v.id] = WKW[v.id] || []).push(...MW)); /* audit2 money W7: a work without a service row, on every form of the day too */
    /* audit2 money W1: the lasting warnings of the persons' forms of the day (only written when they change) */
    { const ops = human.map(v => { const t = WKW[v.id] && WKW[v.id].length ? JSON.stringify(WKW[v.id]) : null; return (v.wkw || null) === t ? null : db.prepare('UPDATE fin_inv SET wkw=? WHERE id=?').bind(t, v.id); }).filter(Boolean); if (ops.length) await db.batch(ops); }
    /* audit2 money R2: the automatic invoice as recorded before a person's form first reduced it, and which forms did (by); xv: xlAuto voided it */
    const m1a = (xv) => { if (!auto) return null; const m = (auto.m1a ? parse(auto.m1a, null) : null) || { by: [], lines: parse(auto.lines, []) || [], discC: Number(auto.discC) || 0, discD: Number(auto.discD) || 0, parts: Number(auto.parts) || 0, note: auto.note || '', pfile: auto.pfile || '', cd: auto.cd || null };
      if (!Array.isArray(m.by)) m.by = []; if (!Array.isArray(m.lines)) m.lines = [];
      if (cut) { human.forEach(v => { if (!m.by.includes(v.id)) m.by.push(v.id); }); /* a line written after the first record is kept too, as recorded */
        const sig = z => [idOf(z), z.svc, z.payee, z.qty, z.amt, z.fee].join('|'), S = new Set(m.lines.filter(Boolean).map(sig)); (parse(auto.lines, []) || []).forEach(z => { if (z && !S.has(sig(z))) m.lines.push(z); }); }
      if (xv) m.xv = 1; return JSON.stringify(m); };
    if (!lines.length) { if (!auto) { await runDel(); return; } await db.batch([db.prepare(`UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: کارهای روز حذف شد', m1a=? WHERE id=?`).bind(m1a(1), auto.id), ...((await db.prepare('SELECT doc FROM fin_inv WHERE id=?').bind(auto.id).first()).doc ? finVoidOps(db, (await db.prepare('SELECT doc FROM fin_inv WHERE id=?').bind(auto.id).first()).doc, 'خودکار', 'کارهای روز حذف شد') : [])]); FX7_X = null; /* fa1: the voided invoice leaves the cache of invoices outside the plan at once (no 60 s stale debt) */ await runDel(); return; }
    const rs = restore && Array.isArray(restore.lines) ? restore.lines.filter(Boolean) : [];
    /* audit2 money W1 R2 (fa1-d): on a day >= m1from a work that comes back on the automatic invoice (removed «back to the automatic invoice», a free mark
       taken off, a linked quantity lowered, a form moved away, a void restore) keeps the amounts it was recorded with — audit2 money W8: unit by unit,
       from the unit ledger above (m1a and the restore records only seed a work billed before the ledger) */
    /* a day before m1from (the old rules; no work links, no unit ledger): the recorded numbers of the lines that did not change are kept (audit2 money R2:
       on a restore, a line a person's form had taken gets its recorded line back — the restored invoice keeps its recorded tariff, amount and doctor share) */
    if (!M1D && (auto || rs.length)) {
      /* audit2 money R3 (b): the live automatic invoice's own lines come first (a line still on it keeps exactly what it has now — a later re-pricing or a
         corrected doctor is never undone by a restore), then the record newest first (the version a person's form took off last) */
      const old = (auto ? parse(auto.lines, []) || [] : []).concat(rs.slice().reverse()), key = l => [l.svc, l.payee, Number(l.qty)].join('|'), cl = new Set(pe.filter(p => p.kind === 'clinic').map(p => p.id)), why = l => tcut(l.why, 160);
      const pick = f => { const i = old.findIndex(z => z && f(z)); return i < 0 ? null : old.splice(i, 1)[0]; };
      /* a line with an identity takes only its own recorded line; if its service, doctor or quantity changed it is priced as new (false).
         audit2 money R4 (b): the same identity with the same service, doctor and quantity is taken first — a live line that holds only part of a day
         work's quantity never hides the recorded line with the whole quantity (that one keeps its recorded tariff and share) */
      const M = lines.map(l => { const id = idOf(l); if (!id) return null; const z = pick(z => idOf(z) === id && key(z) === key(l) && z.why === why(l)) || pick(z => idOf(z) === id && key(z) === key(l)) || pick(z => idOf(z) === id && z.why === why(l)) || pick(z => idOf(z) === id); return z ? (key(z) === key(l) ? z : false) : null; });
      /* the rest (and rows recorded before identities were kept): the same text first, then the same service, doctor and quantity */
      lines.forEach((l, i) => { if (M[i] === null) M[i] = pick(z => !idOf(z) && key(z) === key(l) && z.why === why(l)); });
      lines.forEach((l, i) => { if (M[i] === null) M[i] = pick(z => !idOf(z) && key(z) === key(l)); });
      lines.forEach((l, i) => { if (M[i] === null && !l.ref) M[i] = pick(z => !z.ref && key(z) === key(l)); }); /* a corrected tooth number: still the same service, doctor and quantity (never the line of another day work) */
      lines.forEach((l, i) => { const z = M[i];
        if (z && !z.ref) delete l.ref; /* a row recorded without an id stays as it is, so an unchanged rebuild is still unchanged */
        if (!z || reprice) return;
        if (sl[i].price === undefined || sl[i].price === '' || (sl[i].tp && !useTp)) { l.price = z.price; l.amtFix = z.amt; } /* a typed price (guide, re-implant) is put back by finInvSave as before */
        if (!z.fee0 && !l.fee0 && (!cl.has(l.payee) || (l.sp && String(l.sp) === String(z.sp || '')))) l.feeFix = z.fee; /* a share is carried only when both the recorded and the new line have one (td4: a clinic-income line, of the same doctor) */ });
    }
    const d = parse(o.data, {}) || {}, h = d.h || {};
    const R0 = !auto && restore && Array.isArray(restore.lines) ? restore : null; /* audit2 money R2: restoring a voided automatic invoice: its recorded discounts, parts and note */
    /* td2 #8: the clinic discount without the cash discount the invoice (or the restored record) held — finInvSave's td2 part puts it back, never twice;
       only the manager's rebuild (useTp) lets a recorded invoice without one get it (_cdRe; a discount given or changed just now: cashDiscountInvoices); a re-pricing (m43, td2feeApply) keeps it as recorded */
    const r = await finInvSave(db, { by: 'خودکار', _cdRe: !!useTp, inv: { id: auto ? auto.id : '', day, plan, lines, discC: Math.max(0, (auto ? Number(auto.discC) || 0 : R0 ? Number(R0.discC) || 0 : 0) - td2CdA(auto || R0)), discD: auto ? auto.discD : R0 ? Number(R0.discD) || 0 : 0, parts: auto ? auto.parts : R0 ? Number(R0.parts) || 0 : 0, pays: [],
      note: auto ? auto.note : R0 ? tcut(String(R0.note || 'ثبت خودکار از کارهای روز') + ' · بازگردانده پس از ابطال صورتحساب دستی', 500) : 'ثبت خودکار از کارهای روز' + (human.length ? ' (کارهایی که در فرم دستی این روز نیست)' : ''), pfile: auto ? auto.pfile : R0 && R0.pfile ? R0.pfile : (h.file || ''), nid: o.nid || h.nid || '', phone: h.phone || '' } }, 'accountant');
    if (!r.ok) console.error('xlAuto', plan, day, r.error);
    else { await runDel(); if (auto && cut) await db.prepare('UPDATE fin_inv SET m1a=? WHERE id=?').bind(m1a(0), auto.id).run(); } /* audit2 money R2 record (kept for the void restore’s discounts / note and finance/076); W8: never tied to the unit ledger below */
    /* audit2 money W8: the units this save priced (new, a changed service / payee, or reprice) are recorded from the saved line — each new unit's part of
       what the save added to the recorded units (split without losing a rial); a line the save did not keep as sent is not recorded (logged) */
    if (r.ok && LW.length) { try { const v = await db.prepare('SELECT lines FROM fin_inv WHERE id=?').bind(r.id).first(), SL = v ? parse(v.lines, []) || [] : [], ops = [];
      LW.forEach(w => { const z = SL.find(x => x && x.wk === w.k && x.svc === w.svc); if (!z || Number(z.qty) !== w.q) { console.error('xlAuto wk_unit: line not saved as sent', plan, day, w.k); return; } const n = w.idx.length;
        const A = w.ra === null ? wkuSplit(z.amt, w.q).slice(w.q - n) : wkuSplit((Number(z.amt) || 0) - w.ra, n), F = wkuSplit(Math.max(0, (Number(z.fee) || 0) - w.rf), n);
        w.idx.forEach((k, j) => ops.push(wkuPut(db, plan, day, w.k, k, { svc: z.svc, wkc: w.wkc, payee: z.payee, wkp: w.wkp, init: z.init, wkn: z.wkn || w.wkn, why: z.why, fee0: z.fee0, amt: A[j], fee: z.fee0 ? 0 : F[j], h: 'a', tt: TTF(w.k, k), sp: z.sp || '' }, reprice ? 'reprice' : 'auto'))); });
      for (let i = 0; i < ops.length; i += 60) await db.batch(ops.slice(i, i + 60)); } catch (e) { console.error('xlAuto wk_unit', e && e.message); } }
    /* audit2 money W6: the automatic invoice's lasting warning — a recorded payee kept although the catalog lookup now names another (or none) */
    if (r.ok && M1D) { const P = {}; (ADO.length || CORW.length ? (await db.prepare('SELECT id, name, kind FROM fin_payee').all()).results : []).forEach(p => P[p.id] = p);
      /* audit2 money W7: a line whose service row is not the active row of its name — its recorded service kept (wkv 1) or another row used (wkv 2) */
      const SW = []; lines.forEach((l, i) => { if (sl[i] && sl[i].wkv) SW.push({ wkn: l.wkn || sl[i].wkn || sl[i].name || '', svc: l.svc, v: sl[i].wkv }); });
      const S = {}; (SW.length ? (await db.prepare('SELECT id, name, active FROM fin_svc').all()).results : []).forEach(x => S[x.id] = x);
      const T = ADO.map(a => '«' + a.wkn + '»: پزشک یا دستیارِ ثبت‌شده‌ی این کار در فهرست پزشکان و همکاران غیرفعال شده، نامش عوض شده یا نام دیگری با آن جور است؛ پرداخت‌گیرنده‌ی ثبت‌شده' + (P[a.payee] && P[a.payee].kind !== 'clinic' ? ' («' + P[a.payee].name + '»)' : ' (کلینیک)') + '، مبلغ و سهم ثبت‌شده بدون تغییر ماند — بررسی شود')
        .concat(SW.map(a => '«' + a.wkn + '»: ' + (a.v === 1 ? 'خدمتِ ثبت‌شده‌ی این کار' : 'خدمتِ این کار') + ' در فهرست خدمات غیرفعال شده، نامش عوض شده یا ردیف دیگری جای آن آمده؛ ' + (a.v === 1 ? 'خدمت ثبت‌شده' : 'ردیف') + ' «' + ((S[a.svc] || {}).name || '') + '»' + (S[a.svc] && !Number(S[a.svc].active) ? ' (غیرفعال)' : '') + (a.v === 1 ? '، مبلغ و سهم ثبت‌شده بدون تغییر ماند' : ' با تعرفه و سهم همان ردیف به کار رفت') + ' — بررسی شود'))
        .concat(CORW.map(a => '«' + a.wkn + '»' + (a.n > 1 ? ' × ' + fa(a.n) : '') + ': دستیار یا پزشکِ این کار در جلسه عوض شده (ثبت اول: ' + (P[a.o] && P[a.o].kind !== 'clinic' ? '«' + P[a.o].name + '»' : 'کلینیک') + '، حالا: ' + (P[a.p] && P[a.p].kind !== 'clinic' ? '«' + P[a.p].name + '»' : 'کلینیک') + ')؛ مبلغ ثبت‌شده‌ی بیمار بدون تغییر ماند و سهم با سهم پرداخت‌گیرنده‌ی تازه حساب شد — بررسی شود'))
        .concat(HWT).concat(MW).concat(sug.a2dup || []) /* audit2 money: one tooth, one record */, t = T.length ? JSON.stringify(T) : null;
      const cur = await db.prepare(`SELECT wkw FROM fin_inv WHERE id=? AND by='خودکار' AND st='ok'`).bind(r.id).first(); if (cur && (cur.wkw || null) !== t) await db.prepare('UPDATE fin_inv SET wkw=? WHERE id=?').bind(t, r.id).run(); }
  } catch (e) { console.error('xlAuto', e && e.message); }
}
/* what a patient owes in the ledger at the end of a day; what one invoice adds to it */
const patientDayLedger = async (db, party, day) => Number((await db.prepare("SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc='1106' AND party=? AND day<=?").bind(party, day).first()).b) || 0;
const invoiceNet = v => (Number(v.total) || 0) - (Number(v.discC) || 0) - (Number(v.discD) || 0) + (Number(v.parts) || 0);
/* the Excel form «1» for one file and one day */
async function finXlForm(db, req, role) {
  await xl3Init(db);
  const plan = tcut(req.id, 60), day = isDay(req.day) ? req.day : tehranDay();
  const o = await getRow(db, plan); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const file = role === 'manager' ? (((parse(o.data, {}) || {}).h || {}).file || '') : await xlFileNo(db, o), d = parse(o.data, {}) || {}, h = d.h || {}, sg = parse(o.surg, {}) || {}; /* sec8 XL1 */
  const bal = await db.prepare('SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc=? AND party=? AND day<?').bind('1106', partyOfPlan(o.id), day).first();
  const inv = (await db.prepare(`SELECT * FROM fin_inv WHERE plan=? AND day=? AND st='ok' ORDER BY no`).bind(plan, day).all()).results.map(v => { v.lines = parse(v.lines, []); if (role !== 'accountant' && role !== 'manager') { delete v.fees; v.lines.forEach(l => { delete l.fee; delete l.feeNet; delete l.xfee; }); } return v; }); /* sec8 X5 */
  const pays = (await db.prepare(`SELECT kind, amount, st, due, no, bank FROM pays WHERE plan=? AND st<>'del' AND kind<>'tr' AND at>=? AND at<?`).bind(plan, tehStart(day), tehStart(addDays(1, day))).all()).results; /* sec8 X6 */
  /* what moved the patient's account that day besides the invoices and payments shown: refund, bounced cheque, credit moved, healing returned */
  const adj = await patientDayLedger(db, partyOfPlan(o.id), day) - bal.b - inv.reduce((a, v) => a + invoiceNet(v), 0) + pays.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const imps = []; (sg.sessions || []).forEach(ses => { if (tehranDay(ses.at || ses.savedAt) !== day) return; const S = ses.s || {}, aox = S.aox && S.aox.sel ? S.aox.sel : {};
    Object.entries(ses.imp || {}).forEach(([k, m]) => { if (!m) return; imps.push({ tooth: k, kind: aox[k] ? 'All on X' : 'ایمپلنت', rs: XL_RS[m.rs] || XL_RS.new, brand: [m.b, m.sys].filter(Boolean).join(' '), size: xlSize(m), note: m.ht ? baseCoverLabel(m.ht) : '' }); }); });
  const works = (await db.prepare(`SELECT w.*, s.name sname FROM xl_work w LEFT JOIN fin_svc s ON s.id=w.svc WHERE w.plan=? AND w.day=? AND w.del=0 ORDER BY w.at`).bind(plan, day).all()).results;
  const sug = await finSuggest(db, { id: plan, day }); if (role !== 'accountant' && role !== 'manager' && sug && Array.isArray(sug.lines)) sug.lines.forEach(l => { if (l) [l.wku, l.wkf].forEach(A => { if (Array.isArray(A)) A.forEach(u => { delete u.f; delete u.g; (Array.isArray(u.hu) ? u.hu : []).forEach(x => { delete x.f; delete x.g; }); }); /* W18: hu too */ }); }); /* audit2 money W9: shares only for the accountant / manager (W17: wkf and g too) */
  return { ok: true, day, patient: { plan: o.id, name: o.name || h.name || '', nid: o.nid || h.nid || '', phone: h.phone || '', file, doc: h.doc || '', graphy: h.graphy || '' }, prev: bal.b, adj, inv, pays, imps, works, sug: sug && sug.ok ? sug.lines : [], wkOn: !!(sug && sug.wkOn), wkHeld: (sug && sug.wkHeld) || [], wkMiss: (sug && sug.wkMiss) || [], wkSvcW: (sug && sug.wkSvcW) || [] }; /* audit2 money W1; W7: works without a service row */
}
/* the other sheets: «2», «محاسبات پزشکان», «محاسبات بیماران», BANK, «اطلاعات ايمپلنت» */
async function finXlSheet(db, req) {
  await xl3Init(db);
  const kind = String(req.kind || ''), from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay();
  if (kind === 'bank') {
    const { results } = await db.prepare('SELECT id, name, nid, data, createdAt FROM plans ORDER BY createdAt').all();
    const rows = results.map(r => { const d = parse(r.data, {}) || {}, h = d.h || {}; return { plan: r.id, name: r.name || h.name || '', file: h.file || '', nid: r.nid || h.nid || '', graphy: h.graphy || '', phone: h.phone || '', since: r.createdAt }; });
    rows.sort((a, b) => (xlNum(a.file) || 1e12) - (xlNum(b.file) || 1e12));
    return { ok: true, rows };
  }
  if (kind === 'info') { const s = await settings(db); return { ok: true, catalog: s.catalog || [] }; }
  const inv = (await db.prepare(`SELECT * FROM fin_inv WHERE st='ok' AND day>=? AND day<=? ORDER BY day, no`).bind(from, to).all()).results;
  const plans = {}; for (const v of inv) { if (v.plan && !plans[v.plan] && !v.plan.startsWith('x:')) { const o = await getRow(db, v.plan); if (o) { const d = parse(o.data, {}) || {}; plans[v.plan] = { h: d.h || {}, nid: o.nid || '' }; } } }
  const hdr = v => { const p = plans[v.plan] || { h: {} }; return { file: v.pfile || p.h.file || '', nid: v.nid || p.nid || p.h.nid || '', name: v.pname || p.h.name || '', phone: v.phone || p.h.phone || '' }; };
  if (kind === 'docs' || kind === 'pats') {
    const rows = []; inv.forEach(v => parse(v.lines, []).forEach(l => { const H = hdr(v), fee = Number(l.xfee !== undefined ? l.xfee : l.fee) || 0;
      rows.push({ day: v.day, no: v.no, inv: v.id, name: H.name, file: H.file, nid: H.nid, doc: (l.sp && l.spn) || l.pname || 'کلینیک' /* td4 #8 */, svc: l.name, qty: l.qty, tariff: l.qty ? Math.round(fee / l.qty) : 0, fee, init: l.initName || '', discD: fee - (l.xfee === undefined && l.feeNet !== undefined && l.feeNet !== null ? Number(l.feeNet) || 0 : fee), final: (l.xfee === undefined && l.feeNet !== undefined && l.feeNet !== null ? Number(l.feeNet) || 0 : fee), bill: l.amt, note: l.why || '', phone: H.phone, by: v.by }); }));
    return { ok: true, from, to, rows };
  }
  if (kind === 's2') {
    const svcs = (await db.prepare('SELECT id, name FROM fin_svc ORDER BY ord, name').all()).results.map(s => s.name);
    const pays = (await db.prepare(`SELECT plan, kind, amount, at FROM pays WHERE st<>'del' AND kind<>'tr' AND at>=? AND at<?`).bind(tehStart(from), tehStart(addDays(1, to))).all()).results; /* sec8 X6 */
    const rows = [];
    const PD8 = new Set(); /* sec8 X7 */
    for (const v of inv) { const H = hdr(v), L = parse(v.lines, []), byDoc = {};
      L.forEach(l => { const dn = (l.sp && l.spn) || l.pname || 'کلینیک' /* td4 #8 */; const m = byDoc[dn] = byDoc[dn] || {}; m[l.name] = (m[l.name] || 0) + (Number(l.qty) || 0); });
      const pd8 = v.plan + '|' + v.day, once = !PD8.has(pd8) && Object.keys(byDoc).length > 0, P = once ? pays.filter(p => p.plan === v.plan && tehranDay(p.at) === v.day) : []; if (once) PD8.add(pd8); const cash = P.filter(p => p.kind !== 'chq').reduce((a, p) => a + (Number(p.amount) || 0), 0), chq = P.filter(p => p.kind === 'chq').reduce((a, p) => a + (Number(p.amount) || 0), 0);
      const bal = v.plan && once ? await db.prepare('SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc=? AND party=? AND day<?').bind('1106', v.party, v.day).first() : { b: 0 };
      const prevD = bal.b > 0 ? bal.b : 0, prevC = bal.b < 0 ? -bal.b : 0; /* audit2-money R2 #8: the balance before the day and the day's payments once per patient per day (on its first invoice with rows); later invoices of that day carry 0, so «مانده نسیه» sums right */
      /* «مانده نسیه» is the patient's ledger balance at the end of the day; adj = what moved it besides the columns shown (refund, bounced cheque, credit
         moved, healing returned). An invoice without rows is not on the sheet: its amount is in adj too */
      const shown = inv.filter(z => z.plan === v.plan && z.day === v.day && parse(z.lines, []).length).reduce((a, z) => a + invoiceNet(z), 0);
      const adj = v.plan && once ? await patientDayLedger(db, v.party, v.day) - bal.b - shown + cash + chq : 0;
      let first = true;
      Object.entries(byDoc).forEach(([dn, m]) => { const r = { day: v.day, no: v.no, inv: v.id, plan: v.plan, file: H.file, nid: H.nid, name: H.name, phone: H.phone, doc: dn, c: m, by: v.by };
        if (first) Object.assign(r, { total: v.total, discC: v.discC, discD: v.discD, remC: 0, parts: v.parts, prevD, prevC, cash, chq, adj, rem: v.total - v.discC - 0 - v.discD + v.parts + prevD - prevC - cash - chq + adj }); first = false; rows.push(r); }); }
    return { ok: true, from, to, svcs, rows };
  }
  return { ok: false, error: 'نوع شیت ناشناخته' };
}
/* who may do what in the accounting panel */
const FIN_READ = { finCatalog: 1, finInvList: 1, finSuggest: 1, finJournal: 1, finTrial: 1, finLedger: 1, finParties: 1, finPayee: 1, finStatements: 1, finDash: 1, finProfit: 1, finXl: 1, finXlForm: 1, finXlSheet: 1, finBudget: 1, finTax: 1, finPayroll: 1, finChqoList: 1 };
const FIN_WRITE = { finCatSave: 1, finInvSave: 1, finInvVoid: 1, finMove: 1, finChqo: 1, finDocVoid: 1, finRec: 1, finPayrollSave: 1, finSync: 1 };
/* layers: xl3 (accounting panel dispatcher) + m35 (the manager may save services and doctor tariffs: finCatSave with t svc / fees, before the role checks) */
async function finHandle(db, req, role) {
  if (role === 'manager' && req && req.action === 'finCatSave' && (req.t === 'svc' || req.t === 'fees')) { await finInit(db); return finCatSave(db, req); }
  await finInit(db);
  const a = req.action;
  if ((role === 'staff' || role === 'consultant') && !XL3_LITE[a]) return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (role === 'surgery' && a !== 'finXlWork' && a !== 'finCatalog') return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (!['staff', 'consultant', 'surgery', 'accountant', 'manager'].includes(role)) return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' };
  if (role === 'manager' && FIN_WRITE[a]) return { ok: false, error: 'ورود مدیر فقط برای دیدن گزارش‌هاست.' };
  if (a === 'finXlForm' || a === 'finXlSheet') FIN_SYNC_AT = 0; /* they compare the payments of the day with the ledger: a payment recorded a moment ago must be posted first */
  if (FIN_READ[a] && a !== 'finCatalog' && a !== 'finSuggest') await finSync(db, false);
  switch (a) {
    case 'finSync': await finSync(db, true); return { ok: true };
    case 'finCatalog': { const r = await finCatalog(db); if (role !== 'accountant' && role !== 'manager') { r.fees = []; r.emps = []; r.accs = []; r.costs = []; r.users = []; } return r; }
    case 'finCatSave': return finCatSave(db, req);
    case 'finSuggest': { const r = await finSuggest(db, req); if (role === 'manager' && r && r.ok && r.patient) { r.patient.phone = ''; r.patient.nid = ''; } if (role !== 'accountant' && role !== 'manager' && r && Array.isArray(r.lines)) r.lines.forEach(l => { if (l) [l.wku, l.wkf].forEach(A => { if (Array.isArray(A)) A.forEach(u => { delete u.f; delete u.g; (Array.isArray(u.hu) ? u.hu : []).forEach(x => { delete x.f; delete x.g; }); }); /* W18: hu too */ }); }); /* audit2 money W9: the shares only for the accountant / manager (W17: wkf and g too) */ return r; }
    case 'finInvSave': return finInvSave(db, req && req.by === 'خودکار' ? Object.assign({}, req, { by: role === 'staff' ? 'منشی' : role === 'consultant' ? 'مشاور' : 'حسابدار' }) : req, role); /* audit2 money W1: only the server itself writes «خودکار» (xlAuto) */
    case 'finInvVoid': return fx4InvVoid(db, req);
    case 'finInvList': return finInvList(db, req, role);
    case 'finMove': return once(db, req.sendId, () => finMove(db, req), 'finMove');
    case 'finChqo': return req.op === 'new' ? once(db, req.sendId, () => finChqo(db, req), 'finChqo') : finChqo(db, req);
    case 'finChqoList': { const r = await db.prepare(`SELECT c.*, b.name bname FROM fin_chqo c LEFT JOIN fin_bank b ON b.id=c.bank ORDER BY c.due DESC LIMIT 3000`).all(); const p = await db.prepare(`SELECT * FROM pays WHERE kind='chq' AND st<>'del' ORDER BY due DESC LIMIT 5000`).all(); return { ok: true, out: r.results, in: p.results }; }
    case 'finDocVoid': return finDocVoid(db, req);
    case 'finRec': return finRec(db, req);
    case 'finJournal': return finJournal(db, req);
    case 'finTrial': return finTrial(db, req);
    case 'finLedger': return finLedger(db, req);
    case 'finParties': return finParties(db, req);
    case 'finPayee': return finPayee(db, req);
    case 'finStatements': return finStatements(db, req);
    case 'finDash': return finDash(db, req);
    case 'finProfit': return finProfit(db, req);
    case 'finXl': return finXl(db, req);
    case 'finXlForm': return finXlForm(db, req, role);
    case 'finXlWork': return req.op === 'add' ? once(db, req.sendId, () => finXlWork(db, req, role), 'finXlWork') : finXlWork(db, req, role);
    case 'finXlSheet': if (role !== 'accountant' && role !== 'manager') return { ok: false, error: 'این کار فقط با ورود حسابدار ممکن است.' }; return finXlSheet(db, req);
    case 'finBudget': if (role === 'manager' && req.op === 'save') return { ok: false, error: 'ورود مدیر فقط برای دیدن گزارش‌هاست.' }; return finBudget(db, req);
    case 'finTax': return finTax(db, req);
    case 'finPayroll': return finPayroll(db, req);
    case 'finPayrollSave': return finPayrollSave(db, req);
  }
  return { ok: false, error: 'عملیات ناشناخته' };
}
const FIN_TB = { fin_acc: ['code', 'name', 'type', 'parent', 'sys', 'active'], fin_doc: ['id', 'no', 'day', 'desc', 'src', 'ref', 'sig', 'by', 'at', 'st', 'vby', 'vat', 'vnote'], fin_line: ['id', 'doc', 'day', 'acc', 'party', 'pname', 'dr', 'cr', 'note', 'live', 'rec'],
  fin_svc: ['id', 'name', 'cat', 'price', 'rule', 'ord', 'active'], fin_payee: ['id', 'name', 'kind', 'ord', 'active'], fin_fee: ['svc', 'payee', 'amount'], fin_inv: ['id', 'no', 'day', 'plan', 'party', 'pname', 'nid', 'phone', 'pfile', 'lines', 'total', 'discC', 'discD', 'parts', 'net', 'fees', 'note', 'by', 'at', 'st', 'doc'],
  fin_bank: ['id', 'name', 'kind', 'accno', 'acc', 'active'], fin_chqo: ['id', 'no', 'bank', 'payee', 'party', 'acc', 'amount', 'day', 'due', 'st', 'note', 'by', 'at', 'doc', 'pdoc'], fin_emp: ['id', 'name', 'uid', 'base', 'hourly', 'allow', 'insured', 'active', 'note'],
  fin_payroll: ['id', 'month', 'emp', 'data', 'gross', 'net', 'st', 'doc', 'at', 'by'], fin_budget: ['month', 'acc', 'amount'], fin_cost: ['k', 'cost'] };

/* handle — the dispatcher of every POST request (this function is the base). Six later files still wrap it; they are left as separate layers on
   purpose (one long chain over six features — not merged into one giant function). Outermost first, i.e. in the order a request passes them:
     m42d  surgery/151     surgSave / surgEdit of the surgery login: a snapshot of the patient before, the surg_snap row after (errors only logged)
     m42   auth/150        ping: the answer also carries the roles and the id of a personal account
     m41b  archive/149     any request with a password: the one-time paper-file migration m41bMig runs first (errors swallowed)
     m40   lab/148         a plain lab employee: req._m40in is dropped first; afterwards labList shows only his own open orders, without money
     fix7c prosthesis/066  bookLost / undecidedSet / undecided / bookUndo / queueReopen / confirm, when ok: f7cLostSync of that patient (errors only logged)
     fix7b surgery/065     any request: what fx4Gate collected in req._fx7acks (note + «collect» task) is written by fx4AckLog when the answer is ok, dropped otherwise */
async function handle__0(req, env) {
  const db = env.DB;
  await init(db);
  if (req.action === 'backup') {
    const bip = tcut(req._ip, 60) || 'x'; if (await bkChk(db, bip)) return { ok: false, error: 'auth' }; if (typeof BACKUP_HASH === 'undefined' || !BACKUP_HASH || (await sha('ipk-bk|' + String(req.key || ''))) !== BACKUP_HASH) { await bkAdd(db, bip); await new Promise(r => setTimeout(r, 600)); return { ok: false, error: 'auth' }; }
    if (req.part === 'fchunk') { await bkInit(db); const C = await bkChunks(db, tcut(req.after, 120), Math.min(FX5_FILE_BUDGET, Math.max(1e6, Number(req.max) || 20e6))); return { ok: true, at: nowIso(), part: 'fchunk', tables: { lab_fchunk: C.rows }, next: C.next }; } /* audit2 #9 */
    if (req.part === 'trash') { await bkInit(db); const C = await bkTrash(db, tcut(req.after, 120), Math.min(FX5_FILE_BUDGET, Math.max(1e6, Number(req.max) || 20e6))); return { ok: true, at: nowIso(), part: 'trash', tables: { m33_trash: C.rows }, next: C.next }; } /* audit2 #9 */
    return req.part === 'files' ? fx5BackupFiles(db, req) : backupAll(db);
  }
  if (req.action === 'patient') return patientView(db, req);
  if (req.action === 'intakeGet') return intakeGet(db, req);
  if (req.action === 'intakeSubmit') return intakeSubmit(db, req);
  if (req.action === 'import') { const iip = tcut(req._ip, 60) || 'x'; if (!IMPORT_KEY || await bkChk(db, iip)) return { ok: false, error: 'auth' };
    if ((await sha('imp|' + String(req.key || ''))) !== (await sha('imp|' + IMPORT_KEY))) { await bkAdd(db, iip); await new Promise(r => setTimeout(r, 600)); return { ok: false, error: 'auth' }; }
    await arc6Init(db); return importAll(db, req); }
  const ip = tcut(req._ip, 60) || 'x', ik = ipKey(ip), pw0 = String(req.password || '');
  const pc = pw0 ? PW_CACHE.get(pw0) : null; let role = pc ? pc.role : '', user = pc ? pc.user : null;
  if (!role) {
    if (!pw0) return { ok: false, error: 'auth' };
    if ((AUTH_PEND.get(ik) || 0) >= 20 || await failChk(db, ip)) return { ok: false, error: 'تلاش ناموفق زیاد بود؛ ۱۵ دقیقه بعد دوباره امتحان کنید.' };
    AUTH_PEND.set(ik, (AUTH_PEND.get(ik) || 0) + 1);
    try {
      const g8 = PW_GEN; /* sec8 AR3 */
      { const L7 = await p7Login(db, pw0); role = L7.role; user = L7.user; }
      if (!role) { const gl = await failGlob(db, ip); await failAdd(db, ip); await new Promise(r => setTimeout(r, gl ? 2000 : 600)); return { ok: false, error: 'auth' }; }
      if (PW_GEN === g8) { if (PW_CACHE.size > 50) PW_CACHE.clear(); PW_CACHE.set(pw0, { role, user }); }
    } finally { const n = (AUTH_PEND.get(ik) || 1) - 1; if (n > 0) AUTH_PEND.set(ik, n); else AUTH_PEND.delete(ik); }
  }
  if (user && Array.isArray(user.roles) && typeof req.as === 'string' && req.as !== role && user.roles.includes(req.as)) role = req.as; /* m42: the cartable this person chose */ req._role = role; req._user = user; if (user) { req.by = user.name; for (const k of ['pay', 'order', 'appt']) if (req[k] && typeof req[k] === 'object') req[k].by = user.name; }
  const has = (m, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(m, k);
  if (req.id !== undefined && req.id !== null && typeof req.id === 'object') return { ok: false, error: 'درخواست نامعتبر' };
  if (['save', 'confirm', 'toConsult', 'undecided'].includes(req.action) && req.record && req.record.id) { try { const p = await getRow(db, String(req.record.id)); if (p) { const pd = parse(p.data, {}) || {}; req._prev = { total: Number(p.total) || 0, status: p.status, brand: pd.brand, pay: pd.pay || {}, s: pd.s || {} }; if (pd.h && pd.h.pOnly && req.record.data && typeof req.record.data === 'object') { req.record.data.h = Object.assign({}, req.record.data.h || {}, { pOnly: 1 }); } } } catch (e) { } }
  if (['save', 'confirm', 'toConsult', 'undecided'].includes(req.action)) { const g = await healingMarkGuard(db, req); if (g) return g; } /* td4: the healing mark stays once the surgery recorded healing */
  if (role === 'doctor' && !has(DOC_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود پزشک طرح درمان ممکن نیست.' };
  if (role === 'doctor' && (req.action === 'save' || req.action === 'toConsult') && req.record && req.record.data && typeof req.record.data === 'object' && req._prev && req._prev.pay && Object.keys(req._prev.pay).length) req.record.data.pay = req._prev.pay;
  if (role === 'doctor' && (req.action === 'save' || req.action === 'toConsult') && req.record && req._prev && (req._prev.status === 'confirmed' || req._prev.status === 'modified')) req.record.total = req._prev.total; /* fx4: the doctor does not see the payment terms (discount) */
  if (role === 'staff' && !has(STAFF_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود منشی ممکن نیست.' };
  if (role === 'surgery' && !has(SURG_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود پزشک ممکن نیست.' };
  if (role === 'inventory' && !has(INV_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود انباردار ممکن نیست.' };
  if (role === 'lab' && !has(LAB_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود لابراتوار ممکن نیست.' };
  if (role === 'accountant' && !has(ACC_ACTIONS, req.action) && !/^fin[A-Z]/.test(String(req.action))) return { ok: false, error: 'این کار با ورود حسابدار ممکن نیست.' };
  if (role === 'manager' && !has(MGR_ACTIONS, req.action) && !/^fin[A-Z]/.test(String(req.action))) return { ok: false, error: 'ورود مدیر فقط برای دیدن گزارش‌هاست.' };
  const ONLY = { lab5: ['lab', 'manager'], lab4New: ['lab'], lab4Pats: ['lab'], lab4Find: ['lab'], mgrReport: ['manager'], invReport: ['inventory', 'manager', 'accountant'], inv3: ['inventory', 'manager', 'accountant'], invPo: ['inventory', 'manager', 'accountant'], invBudget: ['inventory', 'manager', 'accountant'], invRecv: ['inventory'], invCount: ['inventory'], invSup: ['inventory'], settings: ['consultant', 'doctor', 'manager'], patLink: ['consultant', 'staff'], intakeNew: ['staff', 'consultant'], intakeDel: ['staff', 'consultant'], posList: ['consultant', 'staff', 'manager', 'accountant'], posSave: ['manager', 'accountant'], surgStop: ['staff'], rxGet: ['doctor', 'consultant', 'surgery', 'staff'], rxSave: ['doctor', 'consultant'], rxGive: ['surgery', 'doctor', 'staff'], discharge: ['staff'], bookLost: ['staff'], bookUndo: ['staff'], winback: ['staff', 'consultant'], wbSnooze: ['staff', 'consultant'], attIps: ['manager'], attReport: ['manager'], perf: ['manager'], expAdd: ['consultant', 'manager', 'accountant'], expDel: ['consultant', 'manager', 'accountant'], cashDay: ['manager', 'accountant'], cashClose: ['accountant'], accReport: ['consultant', 'manager', 'accountant'], attReport: ['manager', 'accountant'], surgSave: ['surgery'], settleDone: ['consultant', 'staff'], refundPay: ['consultant', 'accountant'], refundList: ['consultant', 'accountant', 'manager', 'staff'], fileAdd: ['consultant', 'staff'], fileDel: ['consultant', 'staff'], userList: ['manager'], userSave: ['manager'], auditList: ['manager'], prosMap: ['doctor', 'surgery', 'staff', 'consultant'], prosAct: ['doctor', 'surgery', 'staff', 'consultant'], payAdd: ['consultant', 'accountant', 'staff'], paySet: ['consultant', 'accountant', 'staff'], undecided: ['consultant'], undecidedSet: ['consultant', 'staff'], stats: ['manager'], labNew: ['doctor', 'surgery'], prosRef: ['staff', 'surgery'], prosSess: ['surgery', 'doctor'], labStart: ['lab'], labStep: ['lab'], labRet: ['lab', 'manager'], labOrder: ['lab', 'manager', 'staff', 'surgery', 'doctor', 'consultant'], labFile: ['lab', 'manager', 'staff', 'surgery', 'doctor', 'consultant'], labDefs: ['lab', 'manager', 'staff', 'surgery', 'doctor', 'consultant'] };
  if (req.action === 'apptSave' && role !== 'staff') return { ok: false, error: 'نوبت را منشی ثبت می‌کند.' }; /* bk1 */ if (has(ONLY, req.action) && !ONLY[req.action].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
  if ((req.action === 'invGet') && !INV_READ[role]) return { ok: false, error: 'دسترسی به انبار ندارید.' };
  if ((req.action === 'invMove' || req.action === 'invItem') && role !== 'inventory') return { ok: false, error: 'ثبت ورود و خروج انبار فقط با ورود انباردار ممکن است.' };
  { const a6 = await arc6Route(db, req, role); if (a6) return a6; } /* arc6 */
  req._r5 = role; if (FX3_G[req.action]) { const g = await fx4Gate(db, req, role); if (g) return g; } /* fx4 */
  switch (req.action) {
    case 'ping': { const noQ = role === 'inventory' || role === 'lab' || role === 'accountant';
      const [s, q] = await Promise.all([settings(db), noQ ? { ok: true, ver: '0', items: [] } : queue(db, '', role).then(r => fx4Post(db, r, 'queue', role)).then(r => queueReply(r))]); /* the same answer as «queue» */
      if (role === 'inventory' || role === 'surgery' || role === 'lab') { s.prices = {}; } if (role === 'lab' || role === 'inventory') { s.recep = []; s.consent = ''; s.recipient = ''; s.docs = []; s.assts = []; s.surgeon = ''; if (role === 'lab') s.catalog = []; } return { ok: true, role, user: req._user ? req._user.name : '', settings: s, sender: (role === 'doctor' || role === 'consultant' || role === 'staff') ? SENDER : '', queue: q }; }
    case 'invGet': return invGet(db, req.ver, role);
    case 'invFin': return invFin(db, req, role);
    case 'invCat': return fx6bInvCat(db, req, role); /* fix6b A7 */
    case 'invReport': return invReport(db, req, role);
    case 'mgrReport': return mgrReport(db, req);
    case 'invRecv': return once(db, req.sendId, () => invRecv(db, req), 'invRecv');
    case 'invCount': return once(db, req.sendId, () => invCount(db, req), 'invCount');
    case 'invSup': return invSup(db, req);
    case 'invBudget': return invBudget(db, req);
    case 'invPo': return req.op === 'new' ? once(db, req.sendId, () => invPo(db, req, role), 'invPo') : invPo(db, req, role);
    case 'invMove': return once(db, req.sendId, () => invMove(db, req), 'invMove');
    case 'inv3': return INV3_READ[String(req.op || 'list')] ? inv3(db, req, role) : once(db, req.sendId, () => inv3(db, req, role), 'inv3');
    case 'invItem': return invItem(db, req);
    case 'list': { if (['staff', 'consultant', 'manager', 'accountant'].includes(role)) { try { await a17Tick(db, req.by); } catch (e) { console.error('a17 tick', e && e.message); } await m35Back(db); /* fa1 E: once after the release (reports/143); never throws */ } return list(db, role); }
    case 'get': return fx4Post(db, await get(db, req.id, role), 'get', role);
    case 'pdfFull': return fx4Post(db, await pdfFull(db, req.id, role), 'pdfFull', role);
    case 'queue': return queueReply(await fx4Post(db, await queue(db, req.ver, role), 'queue', role), typeof req.qhash === 'string' ? req.qhash : '');
    case 'queueAdd': { const r = await queueAdd(db, req.patient, req.id); if (r.ok && req.intake) await intakeUse(db, req.intake, r.id, req.by); if (r.ok) { try { await xlFileNo(db, await getRow(db, r.id)); } catch (e) { } } return r; }
    case 'queueUpdate': return queueUpdate(db, req.id, req.patient, req, role);
    case 'queueReopen': return queueReopen(db, req.id, req.patient, req, role);
    case 'queueDelete': return queueDelete(db, req.id);
    case 'queueOpen': return fx4Post(db, await queueOpen(db, req.id, role), 'get', role);
    case 'toConsult': return once(db, req.sendId, () => toConsult(db, req.record), 'toConsult');
    case 'save': return save(db, req.record);
    case 'confirm': return once(db, req.sendId, () => confirm(db, req), 'confirm');
    case 'setFile': return setFile(db, req);
    case 'fxFile': return fxFile(db, req, role);
    case 'fxNote': return req.op === 'add' ? once(db, req.sendId, () => fxNote(db, req, role), 'fxNote') : fxNote(db, req, role);
    case 'fx5SurgCancel': return once(db, req.sendId, () => fx5SurgCancel(db, req, role), 'fx5SurgCancel');
    case 'fxArc': { if (req.id) { const c = await fx4ArcCheck(db, req, role); if (c && c.error) return { ok: false, error: c.error }; req._arcSame = !!(c && !c.changed); const r = await fxArc(db, req, role); if (r && r.ok && c && c.changed) r.money = c.txt; return r; } return once(db, req.sendId, () => fxArc(db, req, role), 'fxArc'); }
    case 'settings': return req.settings && typeof req.settings === 'object' && role !== 'doctor' ? setSettings(db, req.settings, role) /* fx3: the manager edits the settings too */ : { ok: true, settings: await settings(db) };
    case 'toSurgery': return toSurgery(db, req.id);
    case 'taskDone': if (role === 'surgery' || role === 'doctor') { /* fix6b A5 */ const tk = await db.prepare('SELECT kind FROM tasks WHERE id=?').bind(String(req.id || '')).first(); if (!tk || !['numb', 'week', 'suture', 'uncover'].includes(tk.kind)) return { ok: false, error: role === 'doctor' ? 'این کار با پذیرش یا مشاور است؛ با ورود پزشک طرح درمان بسته نمی‌شود.' : 'این کار با ورود دستیار جراحی ممکن نیست.' }; } return taskDone(db, req);
    case 'setPhoto': if (role !== 'consultant' && role !== 'doctor') return { ok: false, error: 'فقط مشاور عکس بیمار را ثبت می‌کند.' }; return setPhoto(db, req);
    case 'surgSave': { const r = await once(db, req.sendId, () => surgSave(db, req), 'surgSave'); if (r && r.ok) await xlAuto(db, String(req.id || ''), tehranDay(req.session && req.session.at), req.by);
      if (r && r.ok && r[SG_OUT] && r[SG_OUT].cd) { const w = await cashDiscountInvoices(db, String(req.id || ''), tcut(req.by, 60), req._role || ''); if (w) r.warn = w; } /* the surgery goes on after a stop: the discount given is back */ return r; }
    case 'refundList': return refundList(db);
    case 'refundPay': return refundPay(db, req);
    case 'q9Allow': return once(db, req.sendId, () => q9Allow(db, req, role), 'q9Allow'); case 'm14Cat': return m14Cat(db, req, role); case 'm14Save': return m14Save(db, req, role); case 'q7Plan': return q7Plan(db, req, role); case 'pl10Brand': return pl10Brand(db, req, role); case 'fx4Allow': return once(db, req.sendId, () => fx4Allow(db, req, role), 'fx4Allow');
    case 'fx4Refund': return once(db, req.sendId, () => fx4Refund(db, req, role), 'fx4Refund');
    case 'fx4RefundCancel': return fx4RefundCancel(db, req, role);
    case 'bookUndo': return bookUndo(db, req);
    case 'posList': return posList(db);
    case 'posSave': return posSave(db, req);
    case 'events': return events(db, req, role);
    case 'evUndo': return evUndo(db, req);
    case 'surgStop': return surgStop(db, req);
    case 'settleDone': req._role = role; return once(db, req.sendId, () => settleDone(db, req), 'settleDone');
    case 'payAdd': return payAddOnce(db, req, () => payAdd(db, req));
    case 'paySet': return fx4PaySet(db, req, role);
    case 'prosSet': return prosSet(db, req);
    case 'prosMap': return prosMap(db, req);
    case 'prosAct': return req.sendId ? once(db, req.sendId, () => prosAct(db, req), 'prosAct') : prosAct(db, req); /* audit2 #32: a retried «ادامه درمان» */
    case 'fileAdd': return once(db, req.sendId, () => fileAdd(db, req), 'fileAdd');
    case 'fileGet': return fileGet(db, req);
    case 'fileDel': return fileDel(db, req);
    case 'userList': return userList(db);
    case 'userSave': return userSave(db, req);
    case 'auditList': return auditList(db, req);
    case 'prosList': { const r = await prosList(db); if (role === 'manager') r.items.forEach(x => { x.phone = ''; }); return r; }
    case 'labNew': return once(db, req.sendId, () => labNew(db, req), 'labNew');
    case 'labSet': { const r5 = await labSet(db, req, role); if (r5 && r5.ok && req.st === 'ready') { try { await l5AutoInv(db, req.lid); } catch (e) { } } return r5; }
    case 'lab4New': return once(db, req.sendId || req.lid, () => lab4New(db, req), 'lab4New');
    case 'lab4Pats': return lab4Pats(db, req);
    case 'lab4Find': return lab4Find(db, req);
    case 'lab5': return LAB5_ONCE[String(req.op || '')] ? once(db, req.sendId, () => lab5(db, req, role), 'lab5:' + req.op) : lab5(db, req, role);
    case 'labList': { try { await lab4Init(db); } catch (e) { } if (role === 'lab') { try { await l6Init(db); } catch (e) { } } const r = await labList(db, req.ver, role); if (role === 'lab' && r.ok) { r.me = await l2Me(db, req); r.dv = (await kvGet(db, 'l2ver')) || '0'; } return r; }
    case 'prosRef': return prosRef(db, req, role);
    case 'apptRef': return apptRef(db, req, role);
    case 'sendDoc': return sendDoc(db, req, role);
    case 'prosSess': { const r = await once(db, req.sendId || req.lid, async () => (await prosDup(db, req)) || prosSess(db, req), 'prosSess'); if (r && r.ok && !r.dup1) await xlAuto(db, String(req.id || ''), tehranDay(), req.by); return r; }
    case 'labStart': return lab4Start(db, req);
    case 'labStep': return labStep(db, req);
    case 'labOrder': return labOrder(db, req, role);
    case 'labFile': return labFile(db, req, role);
    case 'labDefs': try { await lab4Init(db); } catch (e) { } return labDefs(db, req, role);
    case 'labRet': return labRet(db, req);
    case 'apptSave': return once(db, req.sendId, () => apptSave(db, req), 'apptSave');
    case 'apptSet': if (role === 'surgery') { const ap = await db.prepare('SELECT kind FROM appts WHERE id=?').bind(String(req.aid || '')).first(); if (!ap || (!req.sms && (ap.kind === 'visit' || ap.kind === 'other' || !['done', 'noshow', 'set'].includes(req.st) || (req.doc !== undefined && req.st !== 'done')))) return { ok: false, error: 'این کار با ورود پزشک ممکن نیست.' }; } { const r3 = await apptSet(db, req); if (r3 && r3.ok !== false && ['done', 'noshow', 'cancel'].includes(req.st)) await l3ClearAppt(db, req.aid); return r3; }
    case 'discharge': return discharge(db, req);
    case 'bookLost': { const r = await bookLost(db, req); if (r && r.ok !== false) { try { await fx3LostPay(db, req.id); } catch (e) { } } return r; }
    case 'apptList': { const r = await apptList(db, req); if (role === 'manager') r.items.forEach(x => { x.phone = ''; }); return r; }
    case 'undecided': { const u = await fx4UndCheck(db, req); if (u) return u; return once(db, req.sendId, () => undecided(db, req), 'undecided'); }
    case 'undecidedSet': { const r = await undecidedSet(db, req); if (r && r.ok !== false) { try { await fx3LostPay(db, req.id); } catch (e) { } } return r; }
    case 'patLink': return patLink(db, req);
    case 'stats': { if (S_CACHE.r && Date.now() - S_CACHE.t < 60000) return S_CACHE.r; const r = await stats(db); S_CACHE.t = Date.now(); S_CACHE.r = r; return r; }
    case 'intakeNew': return intakeNew(db, req);
    case 'intakeDel': return intakeDel(db, req);
    case 'rxGet': return rxGet(db);
    case 'rxSave': return rxSave(db, req, role);
    case 'rxGive': return rxGive(db, req);
    case 'winback': return winback(db);
    case 'wbSnooze': return wbSnooze(db, req);
    case 'attMe': return attMe(db, req);
    case 'attMark': return attMark(db, req);
    case 'attIps': return attIps(db, req);
    case 'attReport': return attReport(db, req);
    case 'perf': return perf(db, req);
    case 'expAdd': return once(db, req.sendId, () => expAdd(db, req, role), 'expAdd');
    case 'expDel': return expDel(db, req, role);
    case 'cashDay': return cashDay(db, req);
    case 'cashClose': return cashClose(db, req, role);
    case 'm1Rep': return m1Rep(db, req, role);
    case 'accReport': return accReport(db, req, role);
    default: if (/^fin[A-Z]/.test(String(req.action))) return finHandle(db, req, role); return { ok: false, error: 'عملیات ناشناخته' };
  }
}
/* handle: patch removal — the 7 later layers follow in run order (innermost first) as handle__1 … handle__6; the last (outermost) keeps the name handle */
/* handle layer 1: fix7b W1 (was surgery/discharge-and-follow-ups.js) */
async function handle__1(req, env) {
  if (req && typeof req === 'object') req._fx7acks = [];
  const out = await handle__0.apply(this, arguments);
  if (req && Array.isArray(req._fx7acks) && req._fx7acks.length) { const A = req._fx7acks; req._fx7acks = [];
    if (out && typeof out === 'object' && out.ok !== false) for (const a of A) { try { await fx4AckLog(env.DB, a[0], a[1], a[2], a[3], req, a[4]); } catch (e) { console.error('fix7b ack', e && e.message); } } }
  return out;
}
/* handle layer 2: fix7c (was prosthesis/prosthesis-lab-flow.js) */
async function handle__2(req, env) {
  const out = await handle__1.apply(this, arguments);
  try { if (out && out.ok !== false && req && ['bookLost', 'undecidedSet', 'undecided', 'bookUndo', 'queueReopen', 'confirm'].includes(req.action)) { const id = String(req.id || (req.record && req.record.id) || (out && out.id) || ''); if (id) await f7cLostSync(env.DB, id); } } catch (e) { console.error('fix7c lost', e && e.message); }
  return out;
}
/* handle layer 3: m40 (was lab/employee-order-access.js) */
/* work list: only my open orders, without money */
async function handle__3(req, env) {
  if (req && typeof req === 'object') delete req._m40in;
  const r = await handle__2.apply(this, arguments);
  try { if (req && req.action === 'labList' && r && r.ok && Array.isArray(r.items) && m40Plain(r.me)) { const id = r.me.id;
    r.items = r.items.filter(x => !['done', 'cancel'].includes(x.st) && ((r.me.nw && L15_NEW.includes(x.st)) || (x.steps || []).some(s => (s.st === 'pend' || s.st === 'acc') && (s.asg === id || s.acc_by === id)))).map(x => Object.assign({}, x, { data: m40Data(x.data), log: m40Log(x.log) })); r.m40 = 1; } }
  catch (e) { console.error('m40 list', e && e.message); if (req && req.action === 'labList' && r && m40Plain(r.me)) return { ok: false, error: 'فهرست کارها آماده نشد. دوباره تلاش کنید.' }; }
  return r; }
/* handle layer 4: m41b (was archive/paper-file-credit-balance.js) */
async function handle__4(req, env) { try { if (env && env.DB && req && req.password) await m41bMig(env.DB); } catch (e) { } return handle__3.apply(this, arguments); }
/* handle layer 5: m42 (was auth/multi-role-login.js) */
/* ping tells the page which roles this person holds */
async function handle__5(req, env) { const r = await handle__4.apply(this, arguments);
  try { if (req && req.action === 'ping' && r && r.ok && req._user && Array.isArray(req._user.roles)) { r.roles = req._user.roles; r.uid = req._user.id; } } catch (e) { }
  return r; }
/* handle layer 6: m42d (was surgery/assistant-correction.js) */
async function handle__6(req, env) { let pre = null, id = '';
  try { if (req && (req.action === 'surgSave' || req.action === 'surgEdit') && env && env.DB && typeof req.id === 'string' && req.id && req.id.length < 80) { id = req.id; await m42dInit(env.DB); pre = await m42dSnap(env.DB, id); } } catch (e) { console.error('m42d pre', e && e.message); pre = null; }
  const r = await handle__5.apply(this, arguments);
  try { if (pre && r && r.ok && req._role === 'surgery') { const db = env.DB, post = await m42dSnap(db, id), now = nowIso();
    if (post && req._m42dEdit) { if (req._m42dEdit.before) await db.prepare('UPDATE surg_snap SET before=?, after=?, edits=COALESCE(edits,0)+1 WHERE pid=? AND n=?').bind(JSON.stringify(req._m42dEdit.before), JSON.stringify(post), id, req._m42dEdit.n).run(); else await db.prepare('UPDATE surg_snap SET after=?, edits=COALESCE(edits,0)+1 WHERE pid=? AND n=?').bind(JSON.stringify(post), id, req._m42dEdit.n).run(); }
    else if (post && Number(post.plan.surgN) === Number(pre.plan.surgN) + 1) await db.batch([
      db.prepare('INSERT OR REPLACE INTO surg_snap (pid,n,at,day,by,name,edits,before,after) VALUES (?,?,?,?,?,?,0,?,?)').bind(id, Number(post.plan.surgN), now, tehranDay(), tcut(req.by || (req.session && req.session.by), 60), tcut(post.plan.name, 80), JSON.stringify(pre), JSON.stringify(post)),
      db.prepare('DELETE FROM surg_snap WHERE at<?').bind(new Date(Date.now() - 7 * 864e5).toISOString())]); } }
  catch (e) { console.error('m42d snap', e && e.message); }
  return r; }
/* handle layer 7 (last, keeps the name): who1 (was auth/record-author-stamp.js) */
/* outermost layer of handle: drop session keys sent in the body, refuse «خودکار» from the page, keep the page's own name as a claim */
async function handle(req, env) {
  if (req && typeof req === 'object') { delete req._role; delete req._user; delete req._whoClaim;
    for (const o of [req, req.pay, req.order, req.appt]) if (o && typeof o === 'object' && typeof o.by === 'string' && o.by.trim() === WHO_AUTO) o.by = '';
    if (typeof req.by === 'string') req._whoClaim = req.by; }
  if (!env || !env.DB) return handle__6.apply(this, arguments);
  try { await init(env.DB); await whoInit(env.DB); } catch (e) { console.error('who1', e && e.message); }
  let S = null; try { S = await whoSnap(env.DB, req); if (S) S.bw = whoBodyW(req); } catch (e) { console.error('who1 snap', e && e.message); }
  const out = await handle__6.call(this, req, Object.assign({}, env, { DB: whoDb(env.DB, req) }));
  if (S && out && out.ok !== false && req._role) { try { await whoStamp(env.DB, req, S); } catch (e) { console.error('who1 stamp', e && e.message); } }
  return out; }

