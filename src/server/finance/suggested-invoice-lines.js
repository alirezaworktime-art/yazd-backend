/* the suggested invoice of one day of a patient: a line for every work recorded that day */
/* assistants' extractions are per assistant; sedation only when recorded as a name.
   The suggested invoice lines (suggestInvoiceLines) and the parts that complete them. Each part reads the row again by itself and an error in it is only logged;
   a part that has nothing to add leaves by «break». */
async function suggestInvoice(db, req) {
  const r = await suggestInvoiceLines(db, req); if (!r || r.ok === false) return r;
  try {
    const o = await getRow(db, req.id), day = isDay(req.day) ? req.day : tehranDay(), sg = o ? parseJsonOr(o.surg, {}) || {} : {};
    const pe = (await db.prepare('SELECT * FROM fin_payee WHERE active=1').all()).results, sv = (await db.prepare('SELECT * FROM fin_svc WHERE active=1').all()).results;
    const payee = n => { const k = normalizeName(n); return k ? pe.find(p => normalizeName(p.name) === k || (k.length > 3 && (normalizeName(p.name).includes(k) || k.includes(normalizeName(p.name))))) : null; };
    const byName = n => sv.find(x => normalizeName(x.name) === normalizeName(n));
    /* audit2 money W6: on a day >= m1from a sedation recorded with an assistant's name stays a work even when no active payee has that name (billed to the
       clinic, like sedation 1) — deactivating or renaming a payee never takes a recorded work (and its amount) off the invoice */
    const M1S = day >= await getWorkLinkStartDay(db);
    r.lines = (r.lines || []).filter(l => !(/^سدیشن/.test(l.name) && l.why === 'سدیشن' && !l.payee && !(M1S && l.wkp)));
    await initDayWorkTable(db); const W = (await db.prepare('SELECT w.*, s.name sname FROM xl_work w LEFT JOIN fin_svc s ON s.id=w.svc WHERE w.plan=? AND w.day=? AND w.del=0 ORDER BY w.at').bind(String(req.id), day).all()).results;
    W.forEach(w => { if (!w.sname) return; r.lines.push({ svc: w.svc, name: w.sname, qty: Number(w.qty) || 1, payee: w.doc || '', init: w.init || '', why: 'کار امروز' + (w.note ? ' · ' + w.note : ''), ref: 'w:' + w.id /* the work's own id: the automatic invoice finds its recorded line by it */ }); });
    /* owner (2026-12-17: «اسم همه رو بذار نسج سخت»): an extraction is the service «نسج سخت 1» (getExtractionServiceForDay) — a day whose extractions were
       already recorded as «EXT IMPLANT» keeps that work (its recorded units, amounts and shares) */
    const XN = await getExtractionServiceForDay(db, String(req.id || ''), day), ext = byName(XN);
    /* audit2 money W3: on a day >= m1from the sedation and the extractions of each session stay that session's own lines (never merged with another
       session's, never only the first session's).
       audit2 money W4: an extraction line's key is its session and its payee (the assistant's payee id; an unknown name by its normalised text) — never
       its teeth, so adding / removing a tooth keeps the work (only the extra unit is billed, like GBR / pontic). Moving a tooth to another assistant is
       a change of who is paid: that assistant's work is new and an over-held line of the first gets the lasting warning. Days before m1from keep the old lines.
       audit2 money W5 (defect 1): the key is the assistant's name AS RECORDED in the session (normalised, normalizeName) — never a fin_payee row found by the
       fuzzy lookup: deactivating, renaming or adding a payee (syncSettingsToAccounting too) never renames a work that did not change (no false «gone» warning, no second
       bill). The payee lookup only says who the line pays, never which work it is. (defect 2: a tooth moved to another assistant — see coverSiblingWorks.) */
    const M1D = day >= await getWorkLinkStartDay(db);
    const DD = M1D ? dropRepeatedWorks(sg, day, await countHeldWorkUnits(db, String(req.id || ''), day)) : null; /* audit2 money: one tooth, one record */
    for (const ses0 of (sg.sessions || [])) { const ses = DD && ses0 && DD.M.get(ses0) || ses0;
      if (!ses || ses.arc || tehranDay(ses.at) !== day) continue; /* fa1 N: not a paper-course session */
      const sk = getSurgerySessionKey(ses);
      /* audit2 money W7: on a day >= m1from the work stays even without an active service row of its name (svc '' — resolveWorkServices); its code is the fixed name */
      const cS = normalizeName('سدیشن 1'), cE = normalizeName(XN);
      if (typeof ses.sa === 'string' && ses.sa) { const x = byName('سدیشن 1'), p = payee(ses.sa); if ((x || M1D) && !r.lines.some(l => M1D ? l.wkc === cS && l.wkb === sk : l.svc === x.id)) r.lines.push(Object.assign({ svc: x ? x.id : '', name: x ? x.name : 'سدیشن 1', qty: 1, payee: p ? p.id : '', why: 'سدیشن', wkb: sk, wkp: normalizeName(ses.sa) }, M1D ? { wkc: cS } : {})); }
      const w = groupUnitsByPerformer(ses, 'ext'); if (!w || (!ext && !M1D)) continue;
      const pe1 = createPlanTariffLookup(parseJsonOr(o && o.data, {}) || {})('ext') || (XN === EXTRACTION_SERVICE ? await readExtractionTariff(db) : ''); /* td1 #15: at the plan's extraction tariff; td2: else the settings extraction tariff (what the patient pays), never the hard-tissue list price */
      const RT = M1D ? reimplantTeeth(ses) : [], xh = RT.length ? byName(getReimplantServiceName(XN)) : null; /* re-implant: the extraction of a re-implanted tooth at half tariff, its own work (finance/reimplant-half-tariff.js) */
      Object.entries(w).forEach(([name, keys0]) => { const hk = keys0.filter(k => RT.includes(k)), keys = keys0.filter(k => !RT.includes(k)), p = payee(name), kb = M1D ? sk + '.x' + hashText(normalizeName(name)) : sk + '.' + hashText(name);
        if (hk.length) r.lines.push({ svc: xh ? xh.id : '', name: xh ? xh.name : getReimplantServiceName(XN), qty: hk.length, payee: p ? p.id : '', why: XN + ' · کاشت مجدد (نصف تعرفه) (' + name + ')', wkb: buildReimplantWorkKey(sk, kb), wkp: normalizeName(name), wkc: normalizeName(getReimplantServiceName(XN)), wkt: hk.map(String).sort().join(','), ...(pe1 === '' ? {} : { price: Math.round(pe1 / 2), tp: 1 }) });
        if (!keys.length) return; const e = r.lines.find(l => M1D ? l.wkc === cE && l.wkb === kb : l.svc === ext.id && l.payee === (p ? p.id : '')); if (e) { e.qty += keys.length; if (M1D) e.wkt = [...new Set(String(e.wkt || '').split(',').filter(Boolean).concat(keys.map(String)))].sort().join(','); } else r.lines.push(Object.assign({ svc: ext ? ext.id : '', name: ext ? ext.name : XN, qty: keys.length, payee: p ? p.id : '', why: (XN === EXTRACTION_SERVICE ? 'نسج سخت — کشیدن دندان (' : 'کشیدن دندان (') + name + ')', wkb: kb, wkp: normalizeName(name) }, M1D ? { wkc: cE, wkt: keys.map(String).sort().join(',') /* audit2 money W13: the teeth of this work (rebuildAutoInvoice: a tooth that moved to another assistant takes its recorded unit with it) */ } : {}, pe1 === '' ? {} : { price: pe1, tp: 1 })); });
    }
  } catch (e) { console.error('p5 finSuggest', e && e.message); }
  /* pk1: the surgical guide — one line on the day of the first surgery session (qty = jaws, price per jaw as typed by the consultant) */
  try { pk1: { const o = await getRow(db, req.id); if (!o) break pk1; const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, {}) || {}, g = readSurgicalGuide(d);
    if (!g) break pk1; const day = isDay(req.day) ? req.day : tehranDay(), first = (sg.sessions || []).filter(x => x && !x.arc)[0] /* fa1 N: the first surgery on the site, not the paper course */; if (!first || tehranDay(first.at) !== day) break pk1;
    const id = await findOrCreateSurgicalGuideService(db); const S = (sg.sessions || []).filter(x => x && !x.arc && tehranDay(x.at) === day), had = S.flatMap(x => (Array.isArray(x.oth) ? x.oth : []).filter(y => y && Number(y.amt) > 0 && String(y.t || '').trim().startsWith(SURGICAL_GUIDE_LABEL)).flatMap(y => guideRowJaws(y.t)));
    if ((r.lines || []).some(l => l.svc === id) && (!had.length || planGuideJaws(d).some(j => had.includes(j)))) break pk1; /* a guide row of the day for another jaw is its own line */
    const s = await readSettings(db), pe = (await db.prepare('SELECT id, name FROM fin_payee WHERE active=1').all()).results, nm = normalizeName(first.by || s.surgeon || (d.h || {}).doc || ''), who = pe.find(p => normalizeName(p.name) === nm) || pe.find(p => nm && nm.length > 3 && (normalizeName(p.name).includes(nm) || nm.includes(normalizeName(p.name)))) || null;
    r.lines = (r.lines || []).concat([{ svc: id, name: SURGICAL_GUIDE_SERVICE, qty: g.n, price: g.a, payee: who ? who.id : '', wkb: 'G', wkc: day >= await getWorkLinkStartDay(db) ? normalizeName(SURGICAL_GUIDE_SERVICE) : undefined /* audit2 money W7 */, wkp: typeof first.by === 'string' ? normalizeName(first.by) : '', why: 'گاید جراحی — ' + ({ U: 'فک بالا', L: 'فک پایین', B: 'هر دو فک' })[g.j] + ' (مبلغ مشاور)' }]);
  } } catch (e) { console.error('pk1 finSuggest', e && e.message); }
  /* pk2: a re-implant = service line at the tariff typed on the surgery day, doctor fee 0 */
  try { pk2: { const o = await getRow(db, req.id); if (!o) break pk2; const sg = parseJsonOr(o.surg, {}) || {}, day = isDay(req.day) ? req.day : tehranDay(), R = listReimplantsOfDay(sg, day), keys = Object.keys(R); if (!keys.length) break pk2;
    const id = await findOrCreateReimplantService(db), base = (r.lines || []).filter(l => !(l && /^کاشت مجدد \|/.test(String(l.why || ''))));
    const sur = (r.lines || []).find(l => l && /^کاشت مجدد \|/.test(String(l.why || ''))), src = sur || (r.lines || []).find(l => l && l.payee) || {}, payee = src.payee || '', wkp = typeof src.wkp === 'string' ? src.wkp : undefined;
    const c2 = day >= await getWorkLinkStartDay(db) ? normalizeName(REIMPLANT_SERVICE) : undefined; /* audit2 money W7 */
    keys.forEach(k => { const x = R[k]; base.push({ svc: id, name: REIMPLANT_SERVICE, qty: 1, price: x.rp, payee, wkp, fee0: 1, wkb: x.sk /* audit2 money W3: the re-implant's own session */, wkc: c2, why: REIMPLANT_ROUND_LABELS[x.ri] + ' | ' + [x.m.b, x.m.sys].filter(Boolean).join(' ') + ' | ' + formatFixtureSize(x.m) + ' | دندان ' + k + ' | #pk2:' + k }); });
    r.lines = base;
  } } catch (e) { console.error('pk2 finSuggest', e && e.message); }
  /* one line per typed prosthesis session of the day, instead of the impression / delivery / try-in lines of that day */
  try { pk4: { const o = await getRow(db, req.id); if (!o) break pk4; const pr = parseJsonOr(o.pros, null); const day = isDay(req.day) ? req.day : tehranDay();
    const S = (pr && Array.isArray(pr.sess) ? pr.sess : []).filter(s => s && s.ty && PROSTHESIS_STEP_LABELS[s.ty] && tehranDay(s.at) === day); if (!S.length) break pk4;
    const old = new Set(['قالبگیری پایه', 'قالبگیری پوینتیک', 'قالبگیری مجدد پایه', 'قالبگیری مجدد پوینتیک', 'تحویل پایه', 'تحویل پوینتیک', 'تحویل مجدد پایه', 'تحویل مجدد پوینتیک', 'امتحان رزین', 'امتحان رزین اباتمنت']);
    const lines = (r.lines || []).filter(l => !old.has(l.name) && !/#pk4/.test(String(l.why || '')));
    const pe = (await db.prepare('SELECT id, name, kind FROM fin_payee WHERE active=1').all()).results, s0 = await readSettings(db);
    const payee = n => { const k = normalizeName(n); return k ? pe.find(p => normalizeName(p.name) === k || (k.length > 3 && (normalizeName(p.name).includes(k) || k.includes(normalizeName(p.name))))) : null; };
    const clinic = pe.find(p => p.kind === 'clinic'), M4 = day >= await getWorkLinkStartDay(db) /* audit2 money W7 */, F = await getClinicIncomeRuleStart(db), docOld = payee(s0.prosDoc) || payee(((parseJsonOr(o.data, {}) || {}).h || {}).doc) || null; /* an older step keeps its payee */
    const listPriceOf = async name => { const v = name ? await db.prepare('SELECT price FROM fin_svc WHERE name=?').bind(name).first() : null; return v ? Number(v.price) || 0 : 0; };
    for (const s of S) { const who = payee(s.by) || prosthesisDoctorOf(pr, s0, payee, s.at, F, docOld) /* td4: the shared account → the prosthesis doctor of that day */, pt = s.pt || {}, na = Object.values(pt).filter(v => v === 'a').length, np = Object.values(pt).filter(v => v === 'p').length, N = PROSTHESIS_STEP_SERVICES[s.ty] || [], tag = '#pk4:' + (s.amt ? 'amt=' + s.amt : s.redo ? 'amt=0' : 'cat');
      const why = PROSTHESIS_STEP_LABELS[s.ty] + (Object.keys(pt).length ? ' | ' + describeToothRoles(pt) : '') + (s.redo ? ' | مجدد' : '') + (s.cem ? ' | چسب ' + (CEMENT_BRANDS[s.cem] || s.cem) : '') + ' | ' + tag;
      const first = (pr.sess || []).find(z => z && z.ty === s.ty && !z.redo), init = first ? (payee(first.by) || prosthesisDoctorOf(pr, s0, payee, first.at, F, docOld)) : null;
      const push = async (name, qty, rule, part /* this line's part of a typed amount divided over two lines */) => { if (!qty) return; const sv = await findOrCreateProsthesisService(db, name, 'p', rule), amt = part || s.amt; const l = { svc: sv.id, name: sv.name, qty, payee: who ? who.id : '', why: part ? why.replace(tag, '#pk4:amt=' + part) : why, wkb: 'P' + hashText(s.at || s.dk || ''), wkp: typeof s.by === 'string' ? normalizeName(s.by) : '' }; if (M4) l.wkc = normalizeName(name); /* audit2 money W7 */ /* audit2 money W1 R2: the session's own key */ if (rule === 'clinic') l.init = (init || who || clinic || {}).id || ''; if (amt) { l.price = Math.round(amt / qty); l.amtFix = amt; } if (s.redo && !(s.re2 && s.amt)) { l.price = 0; l.amtFix = 0; l.fee0 = 1; } lines.push(l); };
      /* a typed amount for abutments and pontics: a session recorded under the typed-amount rules keeps its pontic line (and the doctor's pontic
         share) — the two lines add up to the typed amount; a session recorded before stays one line of the abutments, as it was invoiced */
      const two = N[1] && s.amt && np && followsTypedAmountRules(s) && !(s.redo && !s.re2) ? splitTypedAmount(s.amt, Math.max(1, na), await listPriceOf(N[0]), np, await listPriceOf(N[1])) : null;
      if (s.ty === 'impr' || s.ty === 'deliv' || s.ty === 'deliv2') { if (two && two[1]) { await push(N[0], Math.max(1, na), 'doctor', two[0]); await push(N[1], np, 'doctor', two[1]); } else if (s.amt) await push(N[0], Math.max(1, na) , 'doctor'); else { await push(s.redo ? N[2] : N[0], Math.max(1, na), s.redo ? 'clinic' : 'doctor'); await push(s.redo ? N[3] : N[1], np, s.redo ? 'clinic' : 'doctor'); } }
      else await push(N[0], 1, 'doctor'); }
    r.lines = lines;
  } } catch (e) { console.error('pk4 finSuggest', e && e.message); }
  /* audit2 money W1: every suggested line is one work of the day with its identity (wk) and Persian label (wkn); on a day >= m1from a person's form links
     its lines to these (wkOn), and wkHeld says what the live persons' forms of the day already hold ({inv, wk, qty, fr}) — the page shows what is free */
  try { const pe = (await db.prepare('SELECT id, name, kind FROM fin_payee').all()).results, CK = await clinicIncomeKeys(db, String(req.id || '')), NL = new Set((r.lines || []).filter(l => clinicIncomeNew(CK, l))); /* td4: before tagLinesWithWorkIds drops wkb */
    tagLinesWithWorkIds(r.lines, pe); clinicIncomeLines(r.lines, pe, l => NL.has(l)); const day = isDay(req.day) ? req.day : tehranDay();
    r.wkOn = day >= await getWorkLinkStartDay(db); r.wkHeld = [];
    if (r.wkOn) await resolveWorkServices(db, r, req.id, day); /* audit2 money W7: the service of each work from its record, never only the active catalog row */
    if (r.wkOn) { await initInvoiceLinkColumns(db); (await db.prepare(`SELECT id, no, lines, fr FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no`).bind(String(req.id || ''), day).all()).results
      .forEach(v => forEachHeldWork(v, (k, n, nm, fr, hl) => r.wkHeld.push(Object.assign({ inv: v.id, no: Number(v.no) || 0, wk: k, qty: n, fr }, fr ? {} : { l: hl }))));
      /* audit2 money W9: the recorded units of each work (the unit ledger: n, amount a, share f, no-share z, service s, payee p, work code c; W10: h who bills it — a form id, «f:» + form id, «c», «a») — the page
         shows a form line taking recorded units with their recorded amount and share, exactly as saveInvoice (priceFormLinesFromWorkUnits) saves it */
      const LG = await loadWorkUnits(db, String(req.id || ''), day);
      /* audit2 money W24 (verifier round 23): wkHu — every unit a person's form line holds (h = «<form>#<line key>»), with its recorded amount, gone works
         too: when a line is relinked the page tells a stored price that was only its units' recorded amount (re-priced from the new work) from a TYPED one
         (kept) — read only, no money computed here */
      r.wkHu = []; Object.keys(LG).forEach(k => Object.values(LG[k]).forEach(u => { if (Number(u.n) >= 1 && u.svc && /#/.test(String(u.h || ''))) r.wkHu.push({ k, n: Number(u.n), h: String(u.h), a: Number(u.amt) || 0 }); })); { (r.lines || []).forEach(l => { if (!l || !l.wk || !LG[l.wk]) return; const U = Object.values(LG[l.wk]).filter(u => Number(u.n) >= 1 && u.svc).sort((a, b) => a.n - b.n);
        const ct = typeof l.wkt === 'string' ? l.wkt.split(',') : null; /* W20: o — a unit on a tooth its work no longer does (a line keeps such units last: assignWorkUnits) */
        if (U.length) l.wku = U.map(u => Object.assign({ n: Number(u.n), a: Number(u.amt) || 0, f: Number(u.fee) || 0, z: Number(u.fee0) ? 1 : 0, s: u.svc, p: u.payee, c: u.wkc || '', h: u.h || '' }, u.pf ? { g: readUnitShares(u).f } : {}, getReplacedUnit(u) ? { x: { h: String(getReplacedUnit(u).h), n: Number(getReplacedUnit(u).n) } } : {} /* W27: x — the unit a line's replacement stands in for (isUnitOwnedByHolder) */, ct && u.tt && !ct.includes(u.tt) ? { o: 1 } : {}, u.tt ? { t: String(u.tt) } : {})); }); } /* W23: t — the unit's tooth (the page orders units as sortUnitsForHolding) */ /* W17: g — the unit's recorded share per person (pf; getRecordedUnitPricing) */
      /* audit2 money W5 (defect 2): a sibling work's units covered by a form's extra units (coverSiblingWorks) are held too — by the first form holding the extra
         (cov: the work whose line covers it) — so the page never offers them as free */
      const WQ = {}, HA = {}, F1 = {}; (r.lines || []).forEach(l => { if (l && l.wk) WQ[l.wk] = (WQ[l.wk] || 0) + (Number(l.qty) || 0); }); r.wkHeld.forEach(z => { HA[z.wk] = (HA[z.wk] || 0) + z.qty; if (!F1[z.wk]) F1[z.wk] = z.inv; });
      const WL = {}; (r.lines || []).forEach(l => { if (l && l.wk && !WL[l.wk]) WL[l.wk] = l; }); /* audit2 money W16 (CV): the tooth-aware cover, as saveInvoice */
      /* audit2 money W17 (verifier round 16, D2): only units a live form holds count, and each cover is shown on the form whose unit stands for that tooth
         (the page of that form sees it as its own; every other form sees it held) — the first form holding the work only for the rest */
      const FI = new Set(r.wkHeld.map(z => String(z.inv))), HU = new Set();
      /* W20: the placement rebuildAutoInvoice makes (previewUnitPlacement / placeUnitsByTooth on a copy of the ledger with every live form): HO — the extra held units with the sibling that does
         exactly their tooth (P1) */
      const FV = (await db.prepare(`SELECT id, no, lines, fr FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no`).bind(String(req.id || ''), day).all()).results.map(v => ({ h: String(v.id), no: Number(v.no) || 0, lines: parseJsonOr(v.lines, []) || [], fr: parseJsonOr(v.fr, []) || [] }));
      const VW = Object.keys(LG).length ? await previewUnitPlacement(db, LG, r, collectFormUnitHolders(FV), { plan: String(req.id || ''), day }) : { P: { HW: [] } }, HWA = VW.P.HW.filter(w => FI.has(getFormIdOfHolder(w.h)));
      /* audit2 money W26 (verifier round 25, defect 1): v — a recorded unit the cover reserves (its tooth is what a person's held unit stands for, identity
         P1'): no line of a form takes it as free (assignWorkUnits reserves it first); vf / vk — the form and the work of that held unit (the form itself, releasing
         it, frees it) */
      VW.P.HW.forEach(w => { if (!w.j || w.orf) return; (r.lines || []).forEach(l => { if (!l || l.wk !== w.j || !Array.isArray(l.wku)) return; const u = l.wku.find(x => x.t === String(w.t)); /* W27: also a unit a line of that work holds — the cover takes it from the line (assignWorkUnits) */
        if (u) Object.assign(u, { v: 1, vf: getFormIdOfHolder(w.h), vk: w.k }); }); });
      const HO = HWA.filter(w => w.j).map(w => ({ k: w.k, j: w.j, n: Number(w.n), h: String(w.h || ''), f: getFormIdOfHolder(w.h), t: w.t }));
      /* W20 (owner policy P1): only the exact-tooth cover, as saveInvoice / rebuildAutoInvoice */
      coverSiblingWorks(WQ, HA, j => !hasTypedPrice((r.lines || []).find(l => l && l.wk === j)), k => HO.filter(x => x.k === k).map(x => x.j), k => HWA.filter(w => w.k === k).length).mv.forEach(m => { let n = m.n; const by = {};
        HO.forEach((x, i) => { if (n > 0 && !HU.has(i) && x.k === m.k && x.j === m.j) { HU.add(i); n--; by[x.f] = (by[x.f] || 0) + 1; } }); if (n > 0) by[F1[m.k]] = (by[F1[m.k]] || 0) + n;
        Object.keys(by).forEach(inv => r.wkHeld.push({ inv, wk: m.j, qty: by[inv], fr: 0, cov: m.k })); });
      /* audit2 money W17 (D1): a held unit on a tooth its work no longer does follows that tooth when its form releases it (its line relinked to the
         person who now does the tooth) — wkf on that person's work: the unit's recorded amount, the share it will take (readUnitShares / getUnitShareForPayee, as rebuildAutoInvoice) and
         the holder, so the page of THAT form prices the relinked line exactly as saveInvoice (previewWorkUnitsAfterSave) saves it */
      if (HO.length) { const FEE = {}; (await db.prepare('SELECT svc, payee, amount FROM fin_fee').all()).results.forEach(x => { FEE[x.svc + '|' + x.payee] = Number(x.amount) || 0; });
        HO.forEach(x => { const u = (LG[x.k] || {})[x.n], l = WL[x.j]; if (!u || !l || !u.svc) return; const py = l.payee || '';
          /* audit2 money W27 (verifier round 26, page == server): the released unit follows its tooth only to a work that has no unit of that tooth (placeUnitsByTooth) —
             a work that already records it (its own unit, or the cover's record) keeps its own; the page then prices from that work's units (wku) */
          if (Object.values((VW.LP || {})[x.j] || {}).some(w => Number(w.n) >= 1 && String(w.tt || '') === String(u.tt || ''))) return;
          const P = readUnitShares(u), f = getUnitShareForPayee(u, py, P, FEE), one = w => { const Q = readUnitShares(w), e = getUnitShareForPayee(w, py, Q, FEE); return { n: Number(w.n), a: Number(w.amt) || 0, f: e, g: Object.assign({}, Q.f, { [py]: e }), z: Number(w.fee0) ? 1 : 0, s: w.svc, c: w.wkc || '' }; };
          /* audit2 money W18 (verifier round 17, Q1): n — this held unit; hu — every unit its holder (the form line / free mark) has of that work, number order,
             priced for this person: a line that keeps FEWER units than it held keeps its lowest numbers (placeUnitsByTooth), so the highest go — a held unit on a
             gone tooth goes itself, or (a kept one) swaps teeth with a released unit that then follows the tooth with ITS recorded amount (the page's getRecordedUnitAmounts) */
          /* W20: in the order the holder keeps them (assignWorkUnits / placeUnitsByTooth: the units on a tooth the work still does first, then number order) */
          const ct = String((WL[x.k] || {}).wkt || '').split(','), hu = Object.values(LG[x.k] || {}).filter(w => Number(w.n) >= 1 && w.svc && String(w.h || '') === x.h).sort((p, q) => (ct.includes(p.tt) ? 0 : 1) - (ct.includes(q.tt) ? 0 : 1) || (!p.tt || !q.tt ? p.n - q.n : (Number(p.amt) || 0) - (Number(q.amt) || 0) || (Number(p.fee) || 0) - (Number(q.fee) || 0) || (String(p.tt) < String(q.tt) ? -1 : String(p.tt) > String(q.tt) ? 1 : p.n - q.n))).map(one); /* W23: sortUnitsForHolding */
          (l.wkf = l.wkf || []).push({ k: x.k, h: x.h, n: Number(x.n), t: String(u.tt || ''), hu, inv: x.f, a: Number(u.amt) || 0, f, g: Object.assign({}, P.f, { [py]: f }), z: Number(u.fee0) ? 1 : 0, s: u.svc, p: py, c: u.wkc || '' }); }); }
      /* audit2 money W20 (owner policy P6): wkSvcW — [{inv, no, wk, t}] a person's form line that still bills its recorded unit with the work's OLD service
         (the work's service / brand changed in the session); the page shows it on that form until the line is saved with the work's service */
      r.wkSvcW = []; if (FI.size) { const SN = {}, SP = {}; (await db.prepare('SELECT id, name, price FROM fin_svc').all()).results.forEach(x => { SN[x.id] = x.name || ''; SP[x.id] = Number(x.price) || 0; });
        (await db.prepare(`SELECT id, no, lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no`).bind(String(req.id || ''), day).all()).results.forEach(v => (parseJsonOr(v.lines, []) || []).forEach((z, i) => {
          if (!z || !z.wk || !WL[z.wk]) return; const hl = getLineHolderId(v.id, z, i), t = getServiceChangeWarning(z, Object.values(LG[z.wk] || {}).filter(u => Number(u.n) >= 1 && String(u.h || '') === hl), WL[z.wk], SN, SP);
          if (t) r.wkSvcW.push({ inv: v.id, no: Number(v.no) || 0, wk: z.wk, t }); })); } }
  } catch (e) { console.error('wk finSuggest', e && e.message); }
  return r;
}
