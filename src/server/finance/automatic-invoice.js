/* the automatic invoice of a day: built again after every change of the works of that day */
/* the day's form is written automatically after a surgery / prosthesis session or a day work; the accountant's own form for that day is never overwritten.
   Recorded amounts stay fixed (owner): a line that is still there (same service, doctor, quantity) keeps its recorded tariff, amount and doctor share;
   today's tables price only new or changed lines. «reprice» (the manager's reapplySharesToAutoInvoices only) prices every line with today's tables. */
/* only: what the caller changed just now — { oth: a session's key } its typed «سایر خدمات» amounts; { late: 1 } counts the row beside a closed day (countClosedDayInvoice),
   never the invoice recorded there; { session: 1 } a new surgery session: its day is billed in a closed period too (isFirstInvoiceOfDay); { gd: 1 } the general discount another day let go of (moveGeneralDiscount). Returns true when the invoice was built */
async function rebuildAutoInvoice(db, plan, day, by, reprice, restore, useTp, only) { /* td1 #15: useTp (the manager's rebuild button, rebuildAllAutoInvoices) lets the plan tariff replace a recorded price; otherwise a recorded line keeps its numbers (fa1) */
  try {
    await initFinance(db); await initDayWorkTable(db); await initInvoiceLinkColumns(db); const late = !!(only && only.late);
    if (!isDay(day)) day = tehranDay();
    const closed = !late && !(restore && restore.dry) && await isDayInClosedPeriod(db, day), first = closed && !!(only && only.session) && await isFirstInvoiceOfDay(db, plan, day);
    if (closed && !first) { console.error('xlAuto: closed period, nothing written', plan, day); return; } /* a closed period stays as it is, a day without works left too */
    const o = await getRow(db, plan); if (!o) return; await ensureFileNumber(db, o);
    const sug = await suggestInvoice(db, { id: plan, day }); if (!sug || !sug.ok) return;
    const gd0 = late || (only && only.gd) || (restore && restore.dry) ? null : await readHeldGeneralDiscount(db, plan);
    const payees = (await preparePayeeList(db).all()).results, pe = payees.filter(p => Number(p.active) === 1), clinic = pe.find(p => p.kind === 'clinic');
    /* audit2 money W7: a work without a service row (sug.wkMiss, or a line left without one) is never billed silently — a lasting warning below */
    const MISS = (sug.wkMiss || []).slice(); (sug.lines || []).forEach(l => { if (l && l.qty > 0 && !l.svc) MISS.push({ wk: l.wk, wkn: l.wkn || l.name || '', qty: Number(l.qty) || 0 }); });
    const sl = (sug.lines || []).filter(l => l.qty > 0 && l.svc), sl0 = sl.slice(), lines = sl.map(l => ({ svc: l.svc, payee: l.payee || (clinic ? clinic.id : ''), qty: l.qty, price: l.tp && l.price !== undefined && l.price !== null ? l.price : '' /* td1 #15: the plan tariff (tp) of a new line */, init: l.init || l.payee || (clinic ? clinic.id : ''), fee0: l.fee0, why: (l.why || '') + (l.payee ? '' : ' · پزشک مشخص نشد'), ref: l.ref,
      ...(l.sp ? { sp: l.sp } : {}), ...(l.ci ? { ci: 1 } : {}), ...(l.shOnly ? { shOnly: 1, price: 0, amtFix: 0 } : {}) })); /* td4 #8: a clinic-income line and its doctor's share (sp); a share-only line has no amount */
    const ex = (await db.prepare(`SELECT id, no, by, discC, discD, parts, note, pfile, lines, cov, m1a, rt, fr, wkw, cd FROM fin_inv WHERE plan=? AND day=? AND cr IS NULL AND (CASE WHEN by='خودکار' THEN ? ELSE 'ok' END)=st ORDER BY no`).bind(plan, day, late ? 'now' : 'ok').all()).results;
    const auto = ex.find(v => v.by === 'خودکار'), human = ex.filter(v => v.by !== 'خودکار');
    /* which recorded line is which: the work link (wk) first, else a day work by its own id, an implant by its tooth — so twin lines never take each other's numbers */
    const idOf = z => (z && z.wk ? String(z.wk) : getInvoiceLineIdentity(z));
    /* audit2 M1 review: a day before this release keeps the old rule — a person's form stops the automatic invoice (a recorded day never changes by itself) */
    const M1D = day >= await getWorkLinkStartDay(db);
    if (human.length && !M1D) { if (lines.length) console.error('xlAuto: a person\'s form holds', plan, day, '- automatic lines not written (day before m1from):', lines.length); return; }
    /* audit2 money W1 (owner decision): on a day >= m1from every automatic line carries its
       work link (wk), and a person's form holds exactly the works its lines are linked to plus its free marks (fr). For each current work: units held =
       the linked quantity of all live persons' forms + their free marks; only the rest goes on the automatic invoice. A line without a link holds nothing.
       A link (or free mark) to a work that is no longer there holds nothing either: that form gets a lasting warning (wkw) naming the work — nothing is
       moved silently; so does a work held for more units than were done. */
    if (M1D) lines.forEach((l, i) => { if (sl[i].wk) { l.wk = sl[i].wk; l.wkn = sl[i].wkn || ''; if (typeof sl[i].wkp === 'string') l.wkp = sl[i].wkp; if (sl[i].wkc) l.wkc = sl[i].wkc; } });
    const SQ = {}; if (M1D) lines.forEach(l => { if (l.wk) SQ[l.wk] = (SQ[l.wk] || 0) + (Number(l.qty) || 0); }); /* audit2 money W8: each work's whole quantity (before the forms take theirs) */
    /* audit2 money W13: the teeth of each assistant's extraction work now (suggestInvoice wkt) and each work's line as suggested (payee / person / label
       before any form takes units) — W14: each unit records its own tooth (wk_unit.tt) and follows it (below); every line of the day, a work
       without a service row (MISS) too */
    const TK = {}, L0M = {}; if (M1D) { (sug.lines || []).forEach(l => { if (!(l && l.qty > 0)) return; if (l && l.wk && typeof l.wkt === 'string') TK[l.wk] = l.wkt.split(',').filter(Boolean); }); lines.forEach(l => { if (l.wk && !L0M[l.wk]) L0M[l.wk] = Object.assign({}, l); }); }
    const CORW = []; /* audit2 money W13: works with units billed for a person other than the one they were first recorded for (lasting warning) */
    const HWT = []; let TTF = () => null; /* audit2 money W14: the warnings of held units whose tooth left their work; the tooth of a unit (after the hand-out) */
    const fa = s => String(s).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]);
    const MWf = () => M1D ? MISS.map(m => '«' + m.wkn + '»' + (m.qty > 1 ? ' × ' + fa(m.qty) : '') + ': خدمتِ این کار در فهرست خدمات پیدا نشد (غیرفعال، حذف یا نامش عوض شده) و هرگز ثبت نشده بود؛ روی هیچ صورتحسابی نیامد — خدمت را در فهرست خدمات درست کنید یا کار را دستی ثبت کنید') : []; let MW = [];
    let cut = false; /* audit2 money R2: a person's form took work off the automatic invoice (m1a is recorded on it, for a later void of that form) */
    const WKW = {}; /* the warnings of each person's form */
    let COV = {}; /* audit2 money W10: the units of each work covered by a sibling's extra units (coverSiblingWorks) — a holder of the unit ledger */
    if (restore && restore.dry && !M1D) return lines.reduce((a, l) => a + (Number(l.qty) || 0), 0); /* audit2 money R2 (a day before m1from; W16: on a day >= m1from below, after the units were placed) */
    const pe0 = new Set(pe.filter(p => p.kind === 'clinic').map(p => p.id)), NP = ' · پزشک مشخص نشد';
    const ADO = []; /* audit2 money W6: the lines whose recorded payee was kept */
    /* audit2 money W8 (fa1-d): the per-unit price ledger (wk_unit, see initWorkUnitTables) prices every line of a day >= m1from — one source of truth
       for a rebuild, a unit added or removed, a unit back from a person's form and a void restore (m1a / restore records are no longer read for prices).
       Which units a person's form and the automatic invoice bill: assignWorkUnits (W10, below; each unit records who bills it). A unit with its own record (same service
       and payee) keeps its recorded amount and share exactly; a unit without one is priced with today's tariff and share and recorded after the save; a
       unit without a record on an inactive service row (wkna) is never billed — it stays visible as unbilled with the lasting «never recorded» warning.
       «reprice» (the manager's reapplySharesToAutoInvoices) prices every unit with today's tables and records those amounts. */
    const LW = [], DEL = []; /* after the save: the units of each line that the save priced (recorded from the saved line); the ledger rows to delete */
    const LZ = []; /* audit2 money W13: ledger writes built when they run (after the save), from the unit as this rebuild left it */
    const runDel = async () => { try { const S = [].concat(...LZ.map(f => f() || [])).concat(DEL); for (let i = 0; i < S.length; i += 60) await db.batch(S.slice(i, i + 60)); } catch (e) { console.error('xlAuto wk_unit delete', e && e.message); } };
    if (M1D) { const LG = await loadWorkUnits(db, plan, day), ops = [], put = (k, n, u, src) => { ops.push(prepareWorkUnitSave(db, plan, day, k, n, u, src)); (LG[k] = LG[k] || {})[n] = Object.assign({ n, wk: k }, u, { fee0: u.fee0 ? 1 : 0 }); };
      const SVP = {}, FEE = {}, SNM = {}; (await db.prepare('SELECT id, price, name FROM fin_svc').all()).results.forEach(x => { SVP[x.id] = Number(x.price) || 0; SNM[x.id] = x.name || ''; }); (await db.prepare('SELECT svc, payee, amount FROM fin_fee').all()).results.forEach(x => { FEE[x.svc + '|' + x.payee] = Number(x.amount) || 0; }); fillSamePersonShares(FEE, payees); const PERSON = listSamePersonPayees(payees), samePerson = (a, b) => !!a && !!b && a !== b && PERSON.has(a) && PERSON.get(a) === PERSON.get(b);
      const ml = v => { const m = v && v.m1a ? parseJsonOr(v.m1a, null) : null; return m && Array.isArray(m.lines) ? m.lines.filter(Boolean) : []; };
      /* a day whose works were billed before the ledger: the units of a work without any ledger row are taken from its recorded line (the live automatic
         invoice, then the records the day keeps — the one with the most units), split without losing a rial; never on a reprice */
      const miss = Object.keys(SQ).filter(k => !LG[k]);
      if (miss.length && !reprice) { const RR = [].concat(auto ? parseJsonOr(auto.lines, []) || [] : [], auto ? ml(auto) : [], ...human.map(ml), restore && Array.isArray(restore.lines) ? restore.lines.filter(Boolean) : [], restore && Array.isArray(restore.rec) ? restore.rec.filter(Boolean) : []);
        (await db.prepare(`SELECT m1a FROM fin_inv WHERE plan=? AND day=? AND by='خودکار' AND st='void' AND m1a IS NOT NULL ORDER BY no DESC`).bind(plan, day).all()).results.forEach(v => RR.push(...ml(v)));
        miss.forEach(k => { const z = RR.filter(z => z && z.wk === k && z.svc && Number(z.qty) > 0).sort((a, b) => Number(b.qty) - Number(a.qty))[0]; if (!z) return; const q = Math.round(Number(z.qty)) || 0, A = splitAmountOverUnits(z.amt, q), F = splitAmountOverUnits(z.fee0 ? 0 : z.fee, q);
          for (let n = 1; n <= q; n++) put(k, n, { svc: z.svc, wkc: z.wkc || '', payee: z.payee, wkp: z.wkp, init: z.init, wkn: z.wkn, why: z.why, fee0: z.fee0, amt: A[n - 1], fee: F[n - 1] }, 'seed'); }); }
      /* audit2 money W9 (one rule): a work that left the day (no unit done any more) loses ALL its units like a LIFO shrink and keeps a marker row
         (n = 0, no service), so no older record (m1a, a voided automatic invoice) is ever read for it again — a unit done again later is a new unit
         (today's tariff and share, the active row only). A work still done but without a service row (MISS) keeps its units. The deletes run only
         after the automatic invoice was saved (or voided) — a failed save leaves the ledger as the invoice still bills it. */
      /* audit2 money W14 (owner: a unit follows its TOOTH). The EXT IMPLANT of an
         assistant is a work whose id names the person («…@<session>.x<person>»), so giving a tooth to another assistant of the same session (a correction,
         or one tooth moved) makes one work lose a unit and another gain one. Every unit of such a work records the ONE tooth that created it (wk_unit.tt):
         (1) a row written before W14 is seeded once — its work's units in number order take the work's teeth in order (W13's tooth list t, else the
         teeth now), a tooth already owned skipped; a unit left without a tooth (more units than teeth) keeps the W9 / LIFO rule.
         (2) a unit held by a person's form line or free mark (exactly the units assignWorkUnits lets it keep) NEVER moves and is never deleted here: the form
         keeps billing it, the sibling's tooth is covered by the form's extra unit (W5 coverSiblingWorks — billed = done) and the form and the automatic invoice get a
         lasting warning while its tooth is no longer in its work.
         (3) any other unit whose tooth left its work: done now by a sibling (same session, another assistant) that has no unit for that tooth — it MOVES
         there with its recorded service and amount (the patient's bill never changes) and the share of the new person (W6) — his own recorded share of
         this unit if he had one (pf), else today's table; done by nobody — exactly that tooth's unit is removed (today's tariff when done again).
         So the units depend only on which tooth is done by whom: one save equals any sequence of saves reaching the same state. */
      const uid = (k, n) => String(plan) + '|' + day + '|' + k + '|' + n, pfOf = readUnitShares, feeFor = (u, py, P) => getUnitShareForPayee(u, py, P, FEE);
      const rowSt = (k, n) => () => { const u = LG[k] && LG[k][n]; return u ? [prepareWorkUnitSave(db, plan, day, k, n, u, u.src || 'move')] : []; };
      const unitsOf = k => Object.keys(LG[k] || {}).map(Number).filter(n => n >= 1).sort((x, y) => x - y);
      const DN = {}, nxt = k => Math.max(Object.keys(LG[k] || {}).map(Number).reduce((m, n) => Math.max(m, n), 0), DN[k] || 0) + 1; /* a deleted number is never reused in this rebuild */
      const delU = (k, n) => { DEL.push(db.prepare('DELETE FROM wk_unit WHERE id=?').bind(uid(k, n))); delete LG[k][n]; DN[k] = Math.max(DN[k] || 0, n); };
      const HF = collectFormUnitHolders(human.map(v => ({ h: v.id, lines: parseJsonOr(v.lines, []) || [], fr: parseJsonOr(v.fr, []) || [] }))), AS = {};
      /* audit2 money W17: the placement (W14–W16 steps (1)–(4), held units, the cover's teeth) — placeUnitsByTooth, the same function saveInvoice prices a form by */
      /* audit2 money (owner decision 2026-12-14): the kept records (wk_rec) — a work done again takes its own back before any new unit at today's tariff;
         a unit nobody bills any more in this rebuild is kept (PKP; written after the save unless its tooth is recorded again by then) */
      const PK = await loadKeptUnitRecords(db, plan, day), PKP = [], PKU = [];
      restoreKeptUnits(LG, PK, SQ, TK, nxt, (k, n, e) => { const g = (sug.lines || []).find(l => l && l.wk === k && l.lg); if (g) LG[k][n].amt = Number(g.price) || 0; /* a base of All on X «لانگ» done again: its part of the plan's price as it is now */ LZ.push(rowSt(k, n)); PKU.push(e.id); }, HF, (j, n, k, n2) => { DEL.push(db.prepare('DELETE FROM wk_unit WHERE id=?').bind(uid(j, n))); DN[j] = Math.max(DN[j] || 0, n); LZ.push(rowSt(k, n2)); });
      LZ.push(() => { const S = PKU.map(id => db.prepare('DELETE FROM wk_rec WHERE id=?').bind(id)); /* a kept record used: one tooth, one record */
        const live = (cd, t) => Object.keys(LG).some(j => getWorkServiceKey(j) === cd && Object.values(LG[j] || {}).some(u => Number(u.n) >= 1 && u.svc && String(u.tt || '') === String(t)));
        PKP.forEach(({ k, n, u }) => { if (!u || !u.svc) return; const key = getKeptUnitRecordKey(k, u); if (key.startsWith('T:')) { const i = key.lastIndexOf('|'); if (live(key.slice(2, i), key.slice(i + 1))) return; }
          S.push(db.prepare('INSERT OR REPLACE INTO wk_rec (id,plan,day,k,u,at) VALUES (?,?,?,?,?,?)').bind(String(plan) + '|' + day + '|' + key + '|' + k + '|' + n, String(plan), day, key, JSON.stringify(Object.assign(pickKeptUnitFields(u), { wk: k, n })), nowIso())); });
        return S; });
      const { HW, HS, CT, HWJ } = placeUnitsByTooth(LG, { park: (k, n, u) => PKP.push({ k, n, u: Object.assign({}, u) }), TK, SQ, L0M, HF, FEE, DN, isMiss: k => MISS.some(m => m.wk === k), row: (k, n) => LZ.push(rowSt(k, n)), del: (k, n) => DEL.push(db.prepare('DELETE FROM wk_unit WHERE id=?').bind(uid(k, n))),
        mark: (k, u) => DEL.push(prepareWorkUnitSave(db, plan, day, k, 0, u, 'gone')) });
      /* audit2 money W16 (verifier round 15, CV): a held unit that stands for no tooth of its work covers the sibling that does ITS tooth (HWJ, the first choice of coverSiblingWorks), never whichever sibling comes first in key order — so the sibling's cover («c») takes exactly that tooth's unit (CT) and no other
         tooth's recorded unit drops off the automatic invoice. The forms' hold and cover are read here, after the units were placed (W5 below, unchanged). */
      if (human.length) {
        const W = {}; lines.forEach(l => { if (l.wk) W[l.wk] = (W[l.wk] || 0) + (Number(l.qty) || 0); });
        /* audit2 money W5 (defect 2): every unit a live form holds, gone works too (HA); extra units first cover the free units of a sibling work of the
           same session and service (coverSiblingWorks) — billed = done — and every form concerned gets a lasting warning; a gone / over-held link that
           covers nothing keeps the W1 warning */
        const HA = {}, by = {}, NM = {}, GF = {}; human.forEach(v => { WKW[v.id] = [];
          forEachHeldWork(v, (k, n, nm, fr) => { HA[k] = (HA[k] || 0) + n; (by[k] = by[k] || new Set()).add(v.id); if (!NM[k]) NM[k] = nm || k; if (W[k] === undefined && fr) GF[k] = 1; }); });
        const nmOf = k => (lines.find(l => l.wk === k) || {}).wkn || NM[k] || k;
        const C = coverSiblingWorks(W, HA, j => { const i = lines.findIndex(l => l.wk === j); return i >= 0 && !hasTypedPrice(sl[i]); }, k => HWJ[k] || [], k => HW.filter(w => w.k === k).length); COV = C.cov || {};
        /* audit2 money W20 (owner policy P1 / P2, «پیش‌فرض پیشنهادی، با دستور ادامه‌ی مالک»): a held unit covers a sibling only for its own recorded tooth
           (HWJ, coverSiblingWorks); a held unit whose tooth is done by nobody (or by a sibling whose unit another form already holds) covers nothing — the form keeps
           billing it at its recorded amount, the automatic invoice bills every unheld done tooth, and the form AND the automatic invoice say so with the
           amount the patient pays too much until the form is fixed (never a silently dropped or doubled recorded amount) */
        const ORF = {};
        /* audit2 money W21 (verifier round 20): the amount the patient pays too much for such a unit is what its FORM LINE bills for it, not the ledger: a line
           that is exactly its recorded units (+ today's tariff for units not recorded yet) bills the unit's recorded amount; a line with a typed price / amount
           (P4: kept on the line only) bills its own part — the line's amount less the same line with one unit fewer */
        const orfAm = (w, u, v) => { const VL = v ? parseJsonOr(v.lines, []) || [] : [], li = VL.findIndex((z, i) => z && getLineHolderId(v.id, z, i) === w.h), z = VL[li]; if (!z) return Number(u.amt) || 0;
          const q = Math.round(parseQuantity(z.qty)) || 1, a = Number(z.amt) || 0, HU = Object.keys(HS).filter(x => HS[x] === w.h).map(x => { const i = x.lastIndexOf('|'); return (LG[x.slice(0, i)] || {})[Number(x.slice(i + 1))]; }).filter(Boolean).slice(0, q);
          if (HU.reduce((t, y) => t + (Number(y.amt) || 0), 0) + (q - HU.length) * getNewUnitPrice(sl0.find(l => l.wk === w.k), z.svc, SVP) === a) return Number(u.amt) || 0;
          const pr = Number(z.price); return q <= 1 ? a : pr > 0 && Math.round(pr * q) === a ? a - Math.round(pr * (q - 1)) : a - Math.round(a * (q - 1) / q); };
        { const ix = {}; HW.forEach(w => { if (w.j) { const i = ix[w.k] || 0; ix[w.k] = i + 1; if ((C.tk[w.k] || [])[i]) return; } w.orf = 1; ORF[w.k] = (ORF[w.k] || 0) + 1;
            const u = (LG[w.k] || {})[w.n] || {}, fid = getFormIdOfHolder(w.h), v = human.find(v => String(v.id) === fid), fr = /^f:/.test(String(w.h || '')), am = fr ? 0 : orfAm(w, u, v), sv = SNM[u.svc] || nmOf(w.k);
            /* W23 (P1'): the tooth may be done now by another person (a sibling) — billed there on its own; the form's unit stays its own tooth's (orphan) */
            const dn = (lines.find(l => l.wk && l.wk !== w.k && (TK[l.wk] || []).includes(w.t)) || {}).wk || '', gone = dn ? 'دندانش دیگر در این کار انجام نشده' : 'دندانش دیگر انجام نشده';
            const why = ' (دندان ' + w.t + (dn ? '؛ این دندان را حالا «' + nmOf(dn) + '» انجام داده و جدا حساب شده' : w.j ? '؛ این دندان را «' + nmOf(w.j) + '» انجام داده و واحد آن در صورتحساب دیگری است' : '') + ')';
            const tf = (fr ? 'علامت «رایگان» این صورتحساب واحدی از «' + sv + '» را نگه داشته که ' + gone + why + '؛ فرم را اصلاح کنید'
              : 'این فرم واحدی از «' + sv + '» را نگه داشته که ' + gone + why + '؛ فرم را اصلاح کنید (بیمار فعلاً ' + formatTomanAmount(am) + ' بیشتر می‌پردازد)');
            if (v) { WKW[v.id] = WKW[v.id] || []; if (!WKW[v.id].includes(tf)) WKW[v.id].push(tf); }
            const ta = (fr ? 'علامت «رایگان» صورتحساب دستی شماره‌ی ' + fa(v ? v.no : '') + ' واحدی از «' + sv + '» را نگه داشته که ' + gone + why + '؛ فرم را اصلاح کنید'
              : 'صورتحساب دستی شماره‌ی ' + fa(v ? v.no : '') + ' واحدی از «' + sv + '» را نگه داشته که ' + gone + why + '؛ فرم را اصلاح کنید (بیمار فعلاً ' + formatTomanAmount(am) + ' بیشتر می‌پردازد)');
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
      if (restore && restore.dry) return lines.reduce((a, l) => a + (Number(l.qty) || 0), 0); /* audit2 money R2: only count the work a person's form of the day does not hold (voidInvoice's warning) */
      const NT = {}, ttOf = (k, n) => (LG[k] && LG[k][n] && LG[k][n].tt) || (NT[k] || {})[n] || null; TTF = ttOf;
      /* audit2 money W10 (verifier: positions shifted when an earlier form gave a unit back): assignWorkUnits hands each work's units out — the
         live persons' forms keep the units they hold (form no order; their free marks after), then the cover and the automatic invoice («a») take the
         units nobody keeps, lowest number first; only then new units (today's tariff); units nobody takes any more go — the highest numbers first (a
         shrink is LIFO, nothing averaged). Who bills each unit is written on its row (h) — the same hand-out saveInvoice (priceFormLinesFromWorkUnits) priced the forms by */
      /* audit2 money W28: the recorded unit of tooth t of work k's service code in another work of the day (one tooth, one record — see the cover block
         below): the one of k's origin first (the same person and service, the same session, any other), then the highest recorded amount, the lowest share,
         the work and number — recorded data only. {u, j} or null (no service code, a reprice, or the tooth not recorded) */
      const wkRec = (k, t) => { const cd = getWorkServiceKey(k); if (!cd || reprice || !t) return null; const Q = [];
        Object.keys(LG).forEach(j => { if (j === k || getWorkServiceKey(j) !== cd) return; Object.values(LG[j]).forEach(u => { if (Number(u.n) >= 1 && u.svc && String(u.tt || '') === String(t)) { const o = getOriginalWorkOfUnit(j, u);
          Q.push({ j, u, r: o === k ? 0 : getWorkServicePersonKey(o) && getWorkServicePersonKey(o) === getWorkServicePersonKey(k) ? 1 : stripWorkPerson(o) !== o && stripWorkPerson(o) === stripWorkPerson(k) ? 2 : 3 }); } }); });
        if (!Q.length) { const P = PK['T:' + cd + '|' + t]; if (P && P.length) { const e = P.shift(); PKU.push(e.id); return { j: String(e.u.wk || k), u: Object.assign(pickKeptUnitFields(e.u), { n: Number(e.u.n) || 1 }) }; } } /* audit2 money: a tooth done again takes its kept record (owner: «مبلغ ثبت‌شده‌ی قبلی») */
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
      const covNew = k => { const s0 = sl0.find(l => l.wk === k), l0 = L0M[k]; if (!s0 || !l0 || hasTypedPrice(s0) || /^svpk/.test(String(s0.svc || ''))) return null;
        const ns = s0.wkns && SVP[s0.wkns] !== undefined ? s0.wkns : ''; if (s0.wkna && !ns) return null; const sv = ns || l0.svc; if (SVP[sv] === undefined) return null;
        let py = l0.payee || '', init = l0.init || '', wkn = l0.wkn || '';
        if (typeof l0.wkp === 'string') { const C = Object.values(LG[k] || {}).filter(u => Number(u.n) >= 1 && u.svc === l0.svc && typeof u.wkp === 'string' && u.wkp === l0.wkp).sort((x, y) => x.n - y.n);
          if (C.length && !C.some(u => u.payee === py)) { py = C[0].payee; if (C[0].init) init = C[0].init; if (C[0].wkn) wkn = C[0].wkn; } } /* W6: the recorded payee kept, as the automatic line */
        const f0 = !!l0.fee0; return { svc: sv, wkc: l0.wkc || '', payee: py, wkp: typeof l0.wkp === 'string' ? l0.wkp : null, init, wkn, why: trimToLength(l0.why || '', 160), fee0: f0 ? 1 : 0, amt: getNewUnitPrice(s0, sv, SVP), fee: f0 || pe0.has(py) ? 0 : FEE[sv + '|' + py] || 0 }; };
      Object.keys(SQ).forEach(k => { if (!(SQ[k] > 0)) return; const U0 = LG[k] || {}, ct = CT[k] || [];
        const H = (HF[k] || []).concat([buildCoverHolder(U0, ct, COV[k] || 0), { h: 'a', d: AQ[k] || 0 }]), r = assignWorkUnits(U0, H, nxt(k), TK[k]); AS[k] = r;
        r.drop.forEach(n => { PKP.push({ k, n, u: Object.assign({}, LG[k][n]) }); delU(k, n); }); /* audit2 money: the record is kept (wk_rec) */
        /* audit2 money W27 (verifier round 26): a line saved before the cover arose gives the covered tooth's unit up (assignWorkUnits) and takes another recorded
           unit of its work — the form is never rewritten, so when that unit's record differs the line keeps billing the given-up record: the replacement unit
           notes it (pf.lx: the line and the given-up amount / share) and the form and the automatic invoice carry a lasting warning with the difference
           until the line is priced again (below) */
        /* audit2 money W28 (verifier round 27, a2 / o3 / V3b: G saved AFTER the cover arose was marked as having given the covered unit up — r0 would have
           handed it the cover's unit as a free one — so when the cover ended G took that unit «back», its stored line still billed UR8 and the automatic
           invoice billed UR8 again, silently): a line gives up only a unit it OWNS (isUnitOwnedByHolder: its own h, or a unit a replacement of it already stands in for) —
           never a unit the hand-out without the cover would only have offered it as free. A line saved during the cover never held the covered unit, so its
           unit is its own and stays its own when the cover ends */
        { const r0 = assignWorkUnits(U0, HF[k] || [], nxt(k), TK[k]), B0 = groupReplacedUnitsByHolder(U0); /* the units each line owns — the same hand-out without the cover */
          H.forEach(x => { if (!x.keep || !/#/.test(String(x.h))) return; const b = (r0.A[x.h] || []).filter(n => LG[k][n] && (isUnitOwnedByHolder(U0, B0, n, x.h) || (!!x.f && isUnitOwnedByHolder(U0, B0, n, x.f)))), c = (r.A[x.h] || []).filter(n => LG[k][n]), gv = b.filter(n => !c.includes(n)), nw = c.filter(n => !b.includes(n));
            c.forEach(n => { const u = LG[k][n], X = getReplacedUnit(u), i = nw.indexOf(n), g = i >= 0 ? gv[i] : undefined;
              if (g !== undefined) { if (!X || X.h !== x.h || Number(X.n) !== g) { const P = readUnitShares(u); P.lx = { h: x.h, n: g, a: Number(LG[k][g].amt) || 0, f: Number(LG[k][g].fee) || 0 }; u.pf = JSON.stringify(P); LZ.push(rowSt(k, n)); } }
              else if (X) { const P = readUnitShares(u); delete P.lx; u.pf = serializeUnitShares(P, k, u.payee, Number(u.fee) || 0) === '' ? '' : JSON.stringify(P); LZ.push(rowSt(k, n)); } }); }); } /* W28: a link gone leaves no trace where nothing else is recorded */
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
          const covOf = t => { const w = HW.find(w => w.j === k && String(w.t) === String(t)), u = w && LG[w.k] && LG[w.k][w.n]; if (!u || !u.svc || !(Number(u.n) >= 1)) return null; const P = trimUnitShares(readUnitShares(u), u); if (!P.k) P.k = String(w.k); delete P.lx; /* W28: the origin kept (the same record as the held unit released and moved here — O4) */
            return { svc: u.svc, wkc: u.wkc || '', payee: u.payee || '', wkp: typeof u.wkp === 'string' ? u.wkp : null, init: u.init || '', wkn: u.wkn || '', why: u.why || '', fee0: Number(u.fee0) ? 1 : 0, amt: Number(u.amt) || 0, fee: Number(u.fee) || 0, pf: serializeUnitShares(P, k, u.payee, Number(u.fee) || 0) }; };
          /* audit2 money W28 (one tooth, one record — P3 when two works do the same tooth on the way): the record of a tooth is (service code, tooth) — a NEW
             unit of tooth t (the automatic invoice's, or the cover's when no held unit stands for it) while the ledger of the day already records t with that
             service code in another work (a unit of another session or person: a held unit whose work no longer does t, a work that still does it too) is that
             tooth's record: recorded at once as that unit stands here (moveUnitToWork: its recorded amount, the share of this work's person — his own recorded share of
             it, else today's table), never at today's tariff. W27 recorded today's tariff here, so the same final state cost other money by the order of the
             saves: «session 2 also does UR8, then session 1 drops it» kept today's price while the direct move kept the record (no form); «move, then void
             the form» kept the new price while «void, then move» moved the form's record; the identity cover's copy (P) vs both sessions doing it at once
             (today's price). Several recorded units of t: the one of this work's origin first (the same person and service, the same session, any other),
             then the highest recorded amount, the lowest share, the work and number — recorded data only */
          const recAt = (t, n) => { const q = wkRec(k, t); return q ? moveUnitToWork(q.u, q.j, k, L0M[k], t, n, FEE) : null; };
          const cu = C.filter(n => M[n]); let u0n = null; cu.forEach(n => { const u1 = covOf(M[n]) || recAt(M[n], n) || (u0n = u0n || covNew(k)); if (u1) { LG[k] = LG[k] || {}; LG[k][n] = Object.assign({ n, wk: k }, u1, { id: uid(k, n), n, wk: k, h: 'c', tt: M[n], src: 'cover' }); LZ.push(rowSt(k, n)); } });
          const AN = new Set((r.A.a || []).filter(n => nw.includes(n)));
          Object.keys(M).map(Number).filter(n => AN.has(n) && !(LG[k] && LG[k][n])).forEach(n => { const u1 = recAt(M[n], n); if (!u1) return; LG[k] = LG[k] || {}; LG[k][n] = Object.assign(u1, { id: uid(k, n), n, wk: k, h: 'a', src: 'tooth' }); LZ.push(rowSt(k, n)); }); }
        if (TK[k] && (r.A.c || []).length && !unitsOf(k).length && !(LG[k] && LG[k][0])) { const u0 = { svc: '', amt: 0, fee: 0, fee0: 0 }; DEL.push(prepareWorkUnitSave(db, plan, day, k, 0, u0, 'gone')); (LG[k] = LG[k] || {})[0] = Object.assign({ n: 0, wk: k }, u0); }
      });
      /* a unit a person's form line holds that nothing recorded yet (the form billed it first): recorded from that form's own line — when the line is
         exactly its recorded units + today's tariff for the new ones (priceFormLinesFromWorkUnits) the new units get the rest of its amount and share; otherwise (a typed
         price / amount) each new unit its own part of the line (never averaged over several forms or lines); a unit only marked free is billed nowhere,
         so it is not recorded */
      human.forEach(v => { const VL = parseJsonOr(v.lines, []) || [], NL = listUnitsPerInvoiceLine(VL, AS, v.id);
        VL.forEach((z, li) => { const N = NL[li]; if (!N || !N.length) return; const k = z.wk, U = LG[k] || {}, nw = N.filter(n => !U[n]);
          /* the accountant wrote the amount of the fixture kind recorded now over the earlier one: the units are recorded as that kind */
          { const w = sl0.find(l => l.wk === k), X = N.filter(n => U[n] && !sameFixtureKind(U[n], w)), p = getNewUnitPrice(w, z.svc, SVP); if (X.length && z.svc === w.svc && Number(z.amt) === p * N.length) { const F = splitAmountOverUnits(z.fee0 ? 0 : z.fee, N.length);
            X.forEach(n => put(k, n, { svc: z.svc, wkc: w.wkc, payee: z.payee, wkp: w.wkp, init: z.init, wkn: w.wkn, why: w.why, fee0: z.fee0, amt: p, fee: F[N.indexOf(n)], h: U[n].h, tt: U[n].tt, sp: z.sp || '' }, 'form')); } }
          { const t = getServiceChangeWarning(z, N.filter(n => U[n]).map(n => U[n]), sl0.find(l => l.wk === k), SNM, SVP); /* audit2 money W20 (P6): the work's service changed under this line */
            if (t) { WKW[v.id] = WKW[v.id] || []; if (!WKW[v.id].includes(t)) WKW[v.id].push(t); const ta = 'صورتحساب دستی شماره‌ی ' + fa(v.no) + ' — ' + t; if (!HWT.includes(ta)) HWT.push(ta); } }
          { const hl = getLineHolderId(v.id, z, li), LX = N.filter(n => U[n] && (getReplacedUnit(U[n]) || {}).h === hl); /* W27: a line still billing the record a cover took from it */
            if (LX.length) { const was = N.reduce((t, n) => t + (U[n] ? (LX.includes(n) ? getReplacedUnit(U[n]).a : Number(U[n].amt) || 0) : 0), 0), now = N.reduce((t, n) => t + (U[n] ? Number(U[n].amt) || 0 : 0), 0);
              const wf = N.reduce((t, n) => t + (U[n] ? (LX.includes(n) ? Number(getReplacedUnit(U[n]).f) || 0 : Number(U[n].fee) || 0) : 0), 0), nf = N.reduce((t, n) => t + (U[n] ? Number(U[n].fee) || 0 : 0), 0), sf = !z.fee0 && Number(z.fee) === wf && wf !== nf;
              if (N.every(n => U[n]) && Number(z.amt) === was && (was !== now || sf)) { const d = now - was, tt = LX.map(n => U[n].tt).filter(Boolean).join('، ');
                const t = '«' + (z.wkn || (sl0.find(l => l.wk === k) || {}).wkn || '') + '»: دندانی که این ردیف حساب می‌کرد حالا در جلسه‌ی دیگری از همان دستیار با صورتحساب دیگری حساب می‌شود؛ این ردیف حالا دندان ' + tt + ' را حساب می‌کند که با ' + formatRialAmount(now) + ' ثبت شده، ولی مبلغ ردیف هنوز ' + formatRialAmount(was) + ' است' + (sf ? ' (سهم ثبت‌شده ' + formatRialAmount(nf) + '، سهم ردیف ' + formatRialAmount(wf) + ')' : '') + ' — قیمت ردیف را پاک و دوباره ذخیره کنید' + (d ? ' (بیمار فعلاً ' + formatRialAmount(Math.abs(d)) + (d > 0 ? ' کمتر' : ' بیشتر') + ' می‌پردازد)' : '');
                WKW[v.id] = WKW[v.id] || []; if (!WKW[v.id].includes(t)) WKW[v.id].push(t); const ta = 'صورتحساب دستی شماره‌ی ' + fa(v.no) + ' — ' + t; if (!HWT.includes(ta)) HWT.push(ta); }
              /* the link (pf.lx) stays while the cover takes the line's own unit — the line takes that unit back when the cover ends */ } }
          const ex = N.filter(n => U[n]), fT = FEE[z.svc + '|' + z.payee] || 0, q = N.length, L0 = lines.find(l => l.wk === k) || sl0.find(l => l.wk === k) || {};
          const RX = ex.map(n => getRecordedUnitPricing(U[n], z, sl0.find(l => l.wk === k), FEE)), all = RX.every(Boolean); /* audit2 money W17: the units the form took priced as saveInvoice priced them (getRecordedUnitPricing) */
          const ra = all ? RX.reduce((t, r) => t + r.a, 0) : 0, rf = all ? RX.reduce((t, r) => t + r.f, 0) : 0;
          const S = splitAmountOverUnits(z.amt, q), SF = splitAmountOverUnits(z.fee0 ? 0 : z.fee, q), la = all && Number(z.amt) === ra + nw.length * getNewUnitPrice(sl0.find(l => l.wk === k), z.svc, SVP), lf = all && !z.fee0 && Number(z.fee) === rf + nw.length * fT;
          /* audit2 money W20 (owner policy P4): a NEW unit is recorded at today's tariff and share of the line's service — a typed amount (or share) on a
             person's form line stays on that line only, never in the ledger (after a void the automatic invoice bills the tariff); a work whose own price is
             typed (guide, re-implant, a typed prosthesis session) or a server-priced service keeps its part of the line, as before */
          const tw = /^svpk/.test(String(z.svc || '')) || SVP[z.svc] === undefined || hasTypedPrice(sl0.find(l => l.wk === k));
          const A = !tw ? nw.map(() => getNewUnitPrice(sl0.find(l => l.wk === k), z.svc, SVP)) : la ? splitAmountOverUnits(Number(z.amt) - ra, nw.length) : nw.map(n => S[N.indexOf(n)]), F = z.fee0 ? nw.map(() => 0) : !tw ? nw.map(() => pe0.has(z.payee) ? 0 : fT) : lf ? splitAmountOverUnits(Number(z.fee) - rf, nw.length) : nw.map(n => SF[N.indexOf(n)]);
          /* audit2 money W28 (one tooth, one record; W26-3 seed 15): a NEW unit this line takes for a tooth the day already records in another work (the
             cover took the line's own unit, so it bills another tooth of its work whose record is a held orphan's) is that tooth's record — as the automatic
             invoice's new unit (moveUnitToWork, this line's person's share), never today's tariff or the line's part; a tooth recorded nowhere: as before */
          nw.forEach((n, j) => { const t = TK[k] ? ttOf(k, n) : null, q = t ? wkRec(k, t) : null;
            if (q && !tw) { const c = moveUnitToWork(q.u, q.j, k, { payee: z.payee, wkp: L0.wkp, init: z.init, wkn: z.wkn, why: z.why }, t, n, FEE); delete c.id; delete c.n; delete c.wk; if (z.fee0) { c.fee = 0; c.fee0 = z.fee0; } put(k, n, Object.assign(c, { h: getLineHolderId(v.id, z, li), tt: t }), 'form'); return; }
            put(k, n, { svc: z.svc, wkc: L0.wkc || z.wkc || '', payee: z.payee, wkp: L0.wkp, init: z.init, wkn: z.wkn, why: z.why, fee0: z.fee0, amt: A[j], fee: F[j], h: getLineHolderId(v.id, z, li), tt: ttOf(k, n) }, 'form'); });
          /* audit2 money W18 (verifier round 17, C2): a recorded unit this line bills for a person it was never recorded for (another payee, no share of
             his in pf) — the first time, his share as this line billed it is recorded on the unit (pf), so a later list / Excel re-save (no feeFix) or any
             rebuild takes exactly that share (getRecordedUnitPricing), never today's table again */
          const X = all ? ex.filter(n => U[n].payee !== z.payee && !Number(U[n].fee0) && !(String(z.payee) in readUnitShares(U[n]).f)) : [];
          if (X.length && z.payee && !z.fee0 && !pe0.has(z.payee)) { const K = ex.reduce((t, n, j) => t + (X.includes(n) ? 0 : RX[j].f), 0), tf = Number(z.fee) - K - (z.fee0 ? 0 : F.reduce((t, x) => t + (Number(x) || 0), 0));
            if (tf >= 0) { const SX = splitAmountOverUnits(tf, X.length); X.forEach((n, j) => { const P = readUnitShares(U[n]); P.f[String(z.payee)] = SX[j]; U[n].pf = JSON.stringify(P); LZ.push(rowSt(k, n)); }); } } }); });
      for (let i = lines.length - 1; i >= 0; i--) { const l = lines[i], k = l.wk; if (!k) continue; const U = LG[k] || {}, AA = AS[k] && AS[k].A.a ? AS[k].A.a : []; /* audit2 money W10: the units handed to the automatic invoice */
        /* owner, 2026-12-28: the same doctor recorded in another spelling of his name is no other person — the recorded payee stays, without a warning */
        { const V = Object.values(U).filter(u => Number(u.n) >= 1 && u.svc), P = V.map(u => u.payee), D = V.map(u => u.sp); if (!P.includes(l.payee)) { const p = P.find(x => samePerson(x, l.payee)); if (p) { if (l.init === l.payee) l.init = p; l.payee = p; } } if (l.sp && !D.includes(l.sp)) l.sp = D.find(x => samePerson(x, l.sp)) || l.sp; }
        /* audit2 money W6 (fa1-d): a work's payee is looked up by name over the ACTIVE payees, so deactivating, renaming or adding a payee (syncSettingsToAccounting too)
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
        const typed = hasTypedPrice(sl[i]), ns = !typed && sl[i].wkns && SVP[sl[i].wkns] !== undefined ? sl[i].wkns : '', fk = l.sp && pe0.has(l.payee) ? l.sp : l.payee /* td4 #8: whose share */, fx = !l.fee0 && !pe0.has(fk), G = [], gOf = sv => G.find(g => g.svc === sv) || (G.push({ svc: sv, idx: [], P: [], ra: 0, rf: 0, rec: 0 }), G[G.length - 1]);
        const same = u => !!u && sameFixtureKind(u, l) && Number(u.n) >= 1 && !!u.svc && u.payee === l.payee && (u.svc === l.svc || (!typed && !!l.wkc && u.wkc === l.wkc && SVP[u.svc] !== undefined));
        /* audit2 money W13 (verifier R1): a recorded unit whose person was corrected in the session (another payee on the same work, same recorded
           service) keeps its recorded amount — the patient's bill never changes by a correction — and takes the new person's share (W6), his own
           recorded share of this unit if he had it before (pf); the ledger row is rewritten after the save and the invoice gets a lasting warning */
        const cor = u => !!u && sameFixtureKind(u, l) && Number(u.n) >= 1 && !!u.svc && u.payee !== l.payee && (u.svc === l.svc || (!!l.wkc && u.wkc === l.wkc && SVP[u.svc] !== undefined));
        /* td1 #15: a new unit of the line's own service is priced at the patient's plan tariff (tp), else today's list price; useTp (the manager's rebuild)
           prices a recorded unit of it at the plan tariff too (recorded again, with today's share) */
        const tpP = sl[i].tp && (Number(sl[i].price) > 0 || sl[i].lg || sl[i].free) ? Math.round(Number(sl[i].price)) : null, PRC = sv => sv === l.svc && tpP !== null ? tpP : (SVP[sv] || 0);
        /* td1 #15 useTp (the manager's rebuild): a recorded unit of the line's own service takes the plan tariff in place — its recorded share is kept (as td1) */
        if ((useTp || (sl[i].lg && /\.lg$/.test(k)) /* the rest of an All on X «لانگ» follows the bases of its day */ || (only && only.oth && String(k).includes('@' + only.oth + '.o')) /* the amount typed in the session just corrected */) && tpP !== null && !reprice) AA.forEach(n => { const u = U[n]; if (u && sameFixtureKind(u, l) && Number(u.n) >= 1 && u.svc === l.svc && (u.payee === l.payee || (only && only.oth)) && Number(u.amt) !== tpP) { u.amt = tpP; LZ.push(rowSt(k, n)); } });
        let blk = 0; gOf(l.svc);
        for (const n of AA) { const u = U[n];
          if (!reprice && !typed && cor(u)) { const g = gOf(u.svc), P = trimUnitShares(pfOf(u), u), f = feeFor(u, l.payee, P); /* W28: the shares kept — the first person's and the current one's (trimUnitShares) */ g.ra += Number(u.amt) || 0; g.rf += Number(u.fee0) ? FEE[u.svc + '|' + fk] || 0 : f; g.P.push(Number(u.amt) || 0); g.rec++;
            Object.assign(u, { payee: l.payee, wkp: typeof l.wkp === 'string' ? l.wkp : null, init: l.init || '', fee: f, pf: serializeUnitShares(P, k, l.payee, f) || '' }); LZ.push(rowSt(k, n)); }
          else if (same(u)) { const g = gOf(u.svc); if (!reprice) { g.ra += Number(u.amt) || 0;
              /* td4 review: a clinic-income line — the unit's recorded share is kept only for the doctor it was recorded for (sp); another doctor gets his share */
              if (fk !== l.payee && !Number(u.fee0) && String(u.sp || '') !== String(fk)) { Object.assign(u, { sp: fk, fee: FEE[u.svc + '|' + fk] || 0 }); LZ.push(rowSt(k, n)); }
              g.rf += Number(u.fee0) ? FEE[u.svc + '|' + fk] || 0 : Number(u.fee) || 0; g.P.push(Number(u.amt) || 0); g.rec++; } else { g.idx.push(n); g.P.push(PRC(u.svc)); } }
          else if (ns) { const g = gOf(ns); g.idx.push(n); g.P.push(PRC(ns)); }
          else if (sl[i].wkna && !(reprice && u)) blk++; else { const g = gOf(l.svc); g.idx.push(n); g.P.push(PRC(l.svc)); } }
        if (blk) MISS.push({ wk: k, wkn: l.wkn || sl[i].wkn || l.name || '', qty: blk });
        const GL = G.filter(g => g.P.length), az = auto ? (parseJsonOr(auto.lines, []) || []).find(z => z && z.wk === k) : null;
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
      Object.keys(LG).forEach(k => { if (!(SQ[k] > 0)) return; const C = Object.values(LG[k]).filter(u => Number(u.n) >= 1 && u.pf && (parseJsonOr(u.pf, {}) || {}).o !== undefined && (parseJsonOr(u.pf, {}) || {}).o !== u.payee);
        if (C.length) CORW.push({ wkn: (L0M[k] || {}).wkn || C[0].wkn || '', n: C.length, o: (parseJsonOr(C[0].pf, {}) || {}).o || '', p: C[0].payee || '' }); });
      /* audit2 money W14: a unit a person's form holds whose tooth left its work and that stands for no tooth of it — never moved; a lasting warning on the
         automatic invoice (the form itself carries the W5 cover / W1 «held more than done» warning for the same unit) */
      HW.forEach(w => { if (w.orf) return; /* W20: its own warning (with the amount) above */ const t = '«' + w.wkn + '»: دندان ' + w.t + ' حالا در جلسه‌ی دیگری از همان دستیار یا پزشک («' + ((L0M[w.j] || {}).wkn || '') + '») ثبت شده، ولی واحد ثبت‌شده‌ی آن در یک صورتحساب دستی نگه داشته شده است؛ این واحد جابه‌جا نشد و مبلغ و سهم ثبت‌شده‌ی آن بدون تغییر ماند — ردیف صورتحساب دستی را بررسی و اصلاح کنید';
        if (!HWT.includes(t)) HWT.push(t); }); }
    MW = MWf(); if (MW.length) human.forEach(v => (WKW[v.id] = WKW[v.id] || []).push(...MW)); /* audit2 money W7: a work without a service row, on every form of the day too */
    /* audit2 money W1: the lasting warnings of the persons' forms of the day (only written when they change) */
    human.forEach(v => { const T = listOtherServiceWarnings(v); if (T.length) (WKW[v.id] = WKW[v.id] || []).push(...T); }); /* «سایر خدمات» corrected in the session since the form was saved */
    { const ops = human.map(v => { const t = WKW[v.id] && WKW[v.id].length ? JSON.stringify(WKW[v.id]) : null; return (v.wkw || null) === t ? null : db.prepare('UPDATE fin_inv SET wkw=? WHERE id=?').bind(t, v.id); }).filter(Boolean); if (ops.length) await db.batch(ops); }
    /* audit2 money R2: the automatic invoice as recorded before a person's form first reduced it, and which forms did (by); xv: rebuildAutoInvoice voided it */
    const m1a = (xv) => { if (!auto) return null; const m = (auto.m1a ? parseJsonOr(auto.m1a, null) : null) || { by: [], lines: parseJsonOr(auto.lines, []) || [], discC: Number(auto.discC) || 0, discD: Number(auto.discD) || 0, parts: Number(auto.parts) || 0, note: auto.note || '', pfile: auto.pfile || '', cd: auto.cd || null };
      if (!Array.isArray(m.by)) m.by = []; if (!Array.isArray(m.lines)) m.lines = [];
      if (cut) { human.forEach(v => { if (!m.by.includes(v.id)) m.by.push(v.id); }); /* a line written after the first record is kept too, as recorded */
        const sig = z => [idOf(z), z.svc, z.payee, z.qty, z.amt, z.fee].join('|'), S = new Set(m.lines.filter(Boolean).map(sig)); (parseJsonOr(auto.lines, []) || []).forEach(z => { if (z && !S.has(sig(z))) m.lines.push(z); }); }
      if (xv) m.xv = 1; return JSON.stringify(m); };
    if (!lines.length && late) { await db.prepare("UPDATE fin_inv SET lines='[]', total=0, discC=0, discD=0, parts=0, net=0, fees=0, gdT=NULL, cd=NULL WHERE id=?").bind(auto.id).run(); await runDel(); return true; }
    if (!lines.length) { if (!auto) { await runDel(); await dropPostedDifferences(db, plan, day); return true; } await db.batch([db.prepare(`UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: کارهای روز حذف شد', m1a=? WHERE id=?`).bind(m1a(1), auto.id), ...((await db.prepare('SELECT doc FROM fin_inv WHERE id=?').bind(auto.id).first()).doc ? buildVoucherVoidStatements(db, (await db.prepare('SELECT doc FROM fin_inv WHERE id=?').bind(auto.id).first()).doc, 'خودکار', 'کارهای روز حذف شد') : [])]); OUTSIDE_PLAN_TOTALS = null; /* fa1: the voided invoice leaves the cache of invoices outside the plan at once (no 60 s stale debt) */ await runDel(); await dropPostedDifferences(db, plan, day); await moveGeneralDiscount(db, plan, gd0, day, by, ''); return true; }
    const rs = restore && Array.isArray(restore.lines) ? restore.lines.filter(Boolean) : [];
    /* audit2 money W1 R2 (fa1-d): on a day >= m1from a work that comes back on the automatic invoice (removed «back to the automatic invoice», a free mark
       taken off, a linked quantity lowered, a form moved away, a void restore) keeps the amounts it was recorded with — audit2 money W8: unit by unit,
       from the unit ledger above (m1a and the restore records only seed a work billed before the ledger) */
    /* a day before m1from (the old rules; no work links, no unit ledger): the recorded numbers of the lines that did not change are kept (audit2 money R2:
       on a restore, a line a person's form had taken gets its recorded line back — the restored invoice keeps its recorded tariff, amount and doctor share) */
    if (!M1D && (auto || rs.length)) {
      /* audit2 money R3 (b): the live automatic invoice's own lines come first (a line still on it keeps exactly what it has now — a later re-pricing or a
         corrected doctor is never undone by a restore), then the record newest first (the version a person's form took off last) */
      const old = (auto ? parseJsonOr(auto.lines, []) || [] : []).concat(rs.slice().reverse()), key = l => [l.svc, l.payee, Number(l.qty)].join('|'), cl = new Set(pe.filter(p => p.kind === 'clinic').map(p => p.id)), why = l => trimToLength(l.why, 160);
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
        if (sl[i].price === undefined || sl[i].price === '' || (sl[i].tp && !useTp)) { l.price = z.price; l.amtFix = z.amt; } /* a typed price (guide, re-implant) is put back by saveInvoice */
        if (!z.fee0 && !l.fee0 && (!cl.has(l.payee) || (l.sp && String(l.sp) === String(z.sp || '')))) l.feeFix = z.fee; /* a share is carried only when both the recorded and the new line have one (td4: a clinic-income line, of the same doctor) */ });
    }
    const d = parseJsonOr(o.data, {}) || {}, h = d.h || {};
    const R0 = !auto && restore && Array.isArray(restore.lines) ? restore : null; /* audit2 money R2: restoring a voided automatic invoice: its recorded discounts, parts and note */
    /* td2 #8: the clinic discount without the cash discount the invoice (or the restored record) held — saveInvoice puts it back, never twice;
       only the manager's rebuild (useTp) lets a recorded invoice without one get it (_cdRe; a discount given or changed just now: cashDiscountInvoices); a re-pricing (m43, td2feeApply) keeps it as recorded */
    const r = await saveInvoice(db, { by: 'خودکار', [CLOSED_DAY_INVOICE_MARK]: late, [LATE_SESSION_INVOICE_MARK]: first, _cdRe: !!useTp || (late && auto.lines === '[]'), inv: { id: auto ? auto.id : '', day, plan, lines, discC: Math.max(0, (auto ? Number(auto.discC) || 0 : R0 ? Number(R0.discC) || 0 : 0) - getInvoiceCashDiscount(auto || R0)), discD: auto ? auto.discD : R0 ? Number(R0.discD) || 0 : 0, parts: auto ? auto.parts : R0 ? Number(R0.parts) || 0 : 0, pays: [],
      note: auto ? auto.note : R0 ? trimToLength(String(R0.note || 'ثبت خودکار از کارهای روز') + ' · بازگردانده پس از ابطال صورتحساب دستی', 500) : 'ثبت خودکار از کارهای روز' + (human.length ? ' (کارهایی که در فرم دستی این روز نیست)' : ''), pfile: auto ? auto.pfile : R0 && R0.pfile ? R0.pfile : (h.file || ''), nid: o.nid || h.nid || '', phone: h.phone || '' } }, 'accountant');
    if (!r.ok) console.error('xlAuto', plan, day, r.error);
    else { await runDel(); if (auto && cut) await db.prepare('UPDATE fin_inv SET m1a=? WHERE id=?').bind(m1a(0), auto.id).run(); } /* audit2 money R2 record (kept for the void restore’s discounts / note and); W8: never tied to the unit ledger below */
    /* audit2 money W8: the units this save priced (new, a changed service / payee, or reprice) are recorded from the saved line — each new unit's part of
       what the save added to the recorded units (split without losing a rial); a line the save did not keep as sent is not recorded (logged) */
    if (r.ok && LW.length) { try { const v = await db.prepare('SELECT lines FROM fin_inv WHERE id=?').bind(r.id).first(), SL = v ? parseJsonOr(v.lines, []) || [] : [], ops = [];
      LW.forEach(w => { const z = SL.find(x => x && x.wk === w.k && x.svc === w.svc); if (!z || Number(z.qty) !== w.q) { console.error('xlAuto wk_unit: line not saved as sent', plan, day, w.k); return; } const n = w.idx.length;
        const A = w.ra === null ? splitAmountOverUnits(z.amt, w.q).slice(w.q - n) : splitAmountOverUnits((Number(z.amt) || 0) - w.ra, n), F = splitAmountOverUnits(Math.max(0, (Number(z.fee) || 0) - w.rf), n);
        w.idx.forEach((k, j) => ops.push(prepareWorkUnitSave(db, plan, day, w.k, k, { svc: z.svc, wkc: w.wkc, payee: z.payee, wkp: w.wkp, init: z.init, wkn: z.wkn || w.wkn, why: z.why, fee0: z.fee0, amt: A[j], fee: z.fee0 ? 0 : F[j], h: 'a', tt: TTF(w.k, k), sp: z.sp || '' }, reprice ? 'reprice' : 'auto'))); });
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
    if (r.ok && !late) { await dropPostedDifferences(db, plan, day); await moveGeneralDiscount(db, plan, gd0, day, by, ''); } return !!r.ok;
  } catch (e) { console.error('xlAuto', e && e.message); }
}
