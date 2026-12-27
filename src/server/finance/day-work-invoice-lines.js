/* invoice lines of the works of a day: surgery sections, uncovery, prosthesis steps, pontics */
/* fa1 N: the prosthesis-log rows a paper file's form writes (entry / edit: «the next stage is X», not work done that day) — never invoice lines */
const PAPER_FILE_LOG_NOTE = /^(ورود از پرونده‌ی کاغذی|ویرایش پرونده‌ی کاغذی|پرونده‌ی کاغذی؛)/;
/* audit2: a note-only «سایر» prosthesis session and a partial crown delivery (recordPartialDelivery) are logged at the current stage but are never a billable step */
const UNBILLED_PROSTHESIS_NOTE = /^(جلسه‌ی پروتز: سایر|تحویل روکش دندان )/;
/* the suggested invoice lines of a patient's day: the day's works, the pontics of its surgery sessions and the typed «سایر خدمات» rows */
async function suggestInvoiceLines(db, req) {
  await initDoctorShares(db); /* every brand group has its own service row */
  const r = await suggestDayWorkLines(db, req); if (!r || r.ok === false || !Array.isArray(r.lines)) return r;
  await addPonticLines(db, req, r);
  await addOtherServiceLines(db, req, r);
  return r;
}
/* surgery sessions and prosthesis steps of the day, with the patient and his balance */
async function suggestDayWorkLines(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const day = isDay(req.day) ? req.day : tehranDay(), s = await readSettings(db), d = parseJsonOr(o.data, {}), h = d.h || {}, sg = parseJsonOr(o.surg, {}) || {}, pr = parseJsonOr(o.pros, null);
  await ensurePlanRowServices(db, d, sg, day); /* the service rows of the plan rows billed by addPlanRowLines, before the half-tariff services and the catalog are read */
  const URC = await loadUncoverShareRecords(db, o.id, day), LIV = listImplantLives(sg), uncLife = r => LIV.find(z => z.k === r.tooth && z.life === r.life); /* the healings closed on this day */
  if (hasReimplantOnDay(sg, day) || URC.some(r => { const x = uncLife(r); return x && reimplantTeeth(x.ses).includes(r.tooth); })) await reimplantHalfServices(db); /* re-implant: the half-tariff services and shares, before the catalog is read */
  const [sv, pe] = await db.batch([db.prepare('SELECT * FROM fin_svc WHERE active=1'), db.prepare('SELECT * FROM fin_payee WHERE active=1')]);
  const byName = n => sv.results.find(x => normalizeName(x.name) === normalizeName(n)), payee = n => { const k = normalizeName(n); return k ? pe.results.find(p => normalizeName(p.name) === k || (k.length > 3 && (normalizeName(p.name).includes(k) || k.includes(normalizeName(p.name))))) : null; };
  /* audit2 money W3: on a day >= m1from a work of one session (or log row) is never merged with the same service of another — each keeps its own line and key */
  const M1D = day >= await getWorkLinkStartDay(db);
  /* audit2 money W6: wkp — the person's name AS RECORDED in the session / log row (normalised) that the payee was looked up by; rebuildAutoInvoice keeps a recorded
     line's payee, amount and share when only the catalog lookup changed (same work, same wkp) */
  const wkP = n => typeof n === 'string' ? normalizeName(n) : '';
  /* audit2 money W7: on a day >= m1from a work is recorded even when no ACTIVE service row has its name (svc '' here; resolveWorkServices gives it the service of its
     recorded line, or another row, or lists it as unbilled with a warning) — never dropped silently; the work code wkc is the fixed name */
  /* td1 #15: price — the patient's plan tariff of the line (tp); a line with another price is a line of its own; ofRecord: the plan has none any more (listPlanRowUnits); now: the plan's tariff of these units today (listImpactedWorks), tpNow of the line: of each unit, 0 = none */
  const TP = createPlanTariffLookup(d), out = [], add = (svc, qty, who, why, wkb, wkp, price, ofRecord, now) => { const NW = now === undefined ? [] : Array(qty).fill(now); const x = byName(svc); if (!qty || (!x && !M1D)) return; const sid = x ? x.id : '', c = normalizeName(svc), pr = price === undefined || price === null ? '' : price;
    const e = out.find(l => (M1D ? l.wkc === c : l.svc === sid) && l.payee === (who ? who.id : '') && (!M1D || (l.wkb === wkb && l.wkp === wkP(wkp))) && (l.price === undefined ? '' : l.price) === pr); if (e) { e.qty += qty; if (e.tpNow) e.tpNow.push(...NW); } else out.push(Object.assign({ svc: sid, name: x ? x.name : svc, qty, payee: who ? who.id : '', why, wkb, wkp: wkP(wkp) }, M1D ? { wkc: c } : {}, pr === '' ? {} : { price: pr, tp: 1 }, ofRecord ? { ofRecord: 1 } : {}, NW.length ? { tpNow: NW } : {})); };
  const surgeon0 = payee(s.surgeon) || payee(DEFAULT_SURGEON_NAME) /* td2: the default surgeon */ || payee(h.doc), doc = payee(h.doc) || surgeon0; let surgeon = surgeon0;
  const DD = M1D ? dropRepeatedWorks(sg, day, await countHeldWorkUnits(db, o.id, day)) : null; /* audit2 money: one tooth, one record (dropRepeatedWorks) */
  let LGP = null, stop = null; /* All on X «لانگ»: longAoxPrices; stop: a surgery the patient did not go on with (surgStop) — what is left of the price is billed on that day, as a session without works */
  if (M1D && listSelectedKeys(((d.s || {}).aox || {}).isel).concat(...(sg.sessions || []).map(x => listSelectedKeys((((x && x.s) || {}).aox || {}).isel))).includes('t:long')) { const RC = {};
    (await db.prepare("SELECT wk, amt, why FROM wk_unit WHERE plan=? AND n>0 AND (wk LIKE 't:%' OR wk LIKE 's:%.lg') AND COALESCE(wkc,'')<>?").bind(String(o.id), normalizeName(REIMPLANT_SERVICE) /* a unit recorded as a re-implant was no base of the price: corrected to a new implant it is a new one */).all()).results.forEach(u => { RC[String(u.wk).replace(/^s:.*@(.+)\.lg$/, 'rest@$1')] = { amt: Number(u.amt) || 0, lg: / \| لانگ · /.test(String(u.why || '')) }; });
    const SS = (sg.sessions || []).map(x => x && (DD.M.get(x) || withoutBasesPlacedBefore(sg, x))), m0 = await getWorkLinkStartDay(db), old = SS.filter(x => x && !x.arc && x.imp && tehranDay(x.at) < m0);
    /* a session of a day before the unit ledger: its recorded amounts are read from the invoices of that day */
    if (old.length) (await db.prepare("SELECT day, lines FROM fin_inv WHERE plan=? AND day<? AND st='ok'").bind(String(o.id), m0).all()).results.forEach(v => (parseJsonOr(v.lines, []) || []).forEach(l => { const k = (/ \| دندان (\S+)/.exec(String((l && l.why) || '')) || [])[1], x = k && old.find(z => z.imp[k] && tehranDay(z.at) === v.day); if (x) RC['t:' + k + '@' + getSurgerySessionKey(x)] = { amt: Number(l.amt) || 0, lg: false }; }));
    if (sg.stopped && sg.stopped.at && SS.length) { const i = SS.findIndex(x => x && String(x.at) > String(sg.stopped.at)); stop = { at: sg.stopped.at, by: (SS[(i < 0 ? SS.length : i) - 1] || {}).by, s: {}, imp: {} }; SS.splice(i < 0 ? SS.length : i, 0, stop); }
    LGP = longAoxPrices(d, Object.assign({}, sg, { sessions: SS }), TP, RC, day); }
  for (const ses0 of (sg.sessions || []).concat(LGP && stop || [])) { const ses = DD && ses0 && DD.M.get(ses0) || ses0;
    if (!ses || ses.arc || tehranDay(ses.at) !== day) continue; /* fa1 N: a paper-course session (ses.arc) is already in the paper file's lines with its doctor share (listPaperFileShareRows) — never on an invoice */
    surgeon =payee(ses.by) || surgeon0; const sk = getSurgerySessionKey(ses); /* audit2 money W1 R2: the session's own key (the work identity of its lines) */
    const BR = { it: 'هزینه جراحی ایتالیایی', ko: 'هزینه جراحی کره ای', sw: 'هزینه جراحی سویسی', rt: 'هزینه جراحی رووت', ir: 'هزینه جراحی ایرانی' }; /* m43c: every brand group on its own row */
    const AX = (S0 => { const x = S0.aox; return x && typeof x === 'object' ? listSelectedKeys(x.sel) : []; })(ses.s || {}); /* td2 #3: an All on X fixture without a price group (typed by hand) → getAllOnXFixtureBrand, never the plan's other brand */
    const AXP = getAllOnXFixturePrices(d, withoutReimplantedBases(ses), ses.imp || {}, TP, { failed: Number(ses.axf) === 1, had: listSelectedKeys(((d.s || {}).aox || {}).isel).includes('ko:ok') ? await readRecordedBaseAmounts(db, o.id, sk) : {} }) || {}, LX = (LGP && LGP.get(ses)) || { k: {}, rest: 0 }; /* td2 #3: «کره‌ای هم مجاز» — each Plus base at the price surgActual charges */
    const PL = billsEveryPlanRow(ses); /* a session recorded under the plan-row rules (finance/plan-row-invoice-units.js); an older one keeps its lines and prices */
    Object.entries(ses.imp || {}).forEach(([k, m0]) => { const m = AX.includes(k) && !BR[(m0 && (m0.g || m0.br)) || ''] ? Object.assign({}, m0, { g: getAllOnXFixtureBrand(d, sg) }) : m0; const pc = usesPlacedFixturePrice(ses) && m && m.rs !== 'redo' && !AX.includes(k) && listSelectedKeys(((ses.s || {}).imp || {}).sel).includes(k) ? placedImplantCharge(m, BR[sg.brand] ? sg.brand : '', TP, (s || {}).prices) : null; const nm = BR[pc ? pc.g : (m && (m.g || m.br)) || ''] || BR[sg.brand || ''] || 'هزینه جراحی کره ای', x0 = byName(nm), x = x0 || (M1D ? null : byName('هزینه جراحی کره ای')); if (!x && !M1D) return; const rs = m && IMPLANT_RESULT_LABELS[m.rs] ? m.rs : 'new';
      const g0 = (m && (m.g || m.br)) || sg.brand || '', spT = ((((d.s || {}).imp || {}).sp) || []), lb = LX.k[k], pp = lb ? lb.price : pc ? pc.price : (rs === 'new' || (rs === 'fail' && Number(ses.axf) === 1)) && !(Array.isArray(spT) ? spT.includes(k) : spT && spT[k]) ? (AXP[k] !== undefined ? AXP[k] : TP('imp', 'bp:' + g0)) : ''; /* td1 #15: an ordinary new implant at the plan's brand tariff; an All on X fixture that failed in the session too, as the patient's cost has it (sessions with axf) */
      /* audit2 money W7: the brand row asked for is the work code; without an active row of it the recorded line's service is kept (resolveWorkServices), the
         Korean row is only the last fallback (with a warning) */
      out.push(Object.assign({ svc: x ? x.id : '', name: x ? x.name : nm, qty: 1, payee: surgeon ? surgeon.id : '', ...(pp === '' ? {} : { price: pp, tp: 1 }), ...(lb ? { lg: 1 } : {}), fee0: rs === 'new' ? 0 : 1, wkb: sk, wkp: wkP(ses.by), why: IMPLANT_RESULT_LABELS[rs] + ' | ' + [m && m.b, m && m.sys].filter(Boolean).join(' ') + ' | ' + formatFixtureSize(m) + ' | دندان ' + k + (lb ? ' | لانگ · ' + lb.kind : '') }, M1D ? { wkc: normalizeName(nm) + (pc && pc.kind && !lb ? FIXTURE_KIND_MARK + pc.kind : ''), wkf: x0 ? '' : normalizeName('هزینه جراحی کره ای') } : {})); });
    if (LX.rest > 0) { add(MISC_SERVICE, 1, surgeon, 'مانده‌ی مبلغ جراحی All on X | لانگ · مانده‌ی مبلغ', sk + '.lg', ses.by, LX.rest); const e = out.find(l => l.wkb === sk + '.lg'); if (e) Object.assign(e, { fee0: 1, lg: 1 }); } /* no doctor share: every implant has its own */
    const S = ses.s || {}, cnt = k => { /* ord1 */ const x = S[k]; if (!x) return 0; const n = Array.isArray(x.sel) ? x.sel.length : Object.values(x.sel || {}).filter(Boolean).length, jc = x.jc || {}; return n + (parseInt(toEnglishDigits(jc.U), 10) || 0) + (parseInt(toEnglishDigits(jc.L), 10) || 0) + (parseInt(toEnglishDigits(x.cnt), 10) || 0); };
    /* td1 (owner, 2026-12-14) + audit2 money: each doctor's share of a section is its own work — the surgeon's share keeps the session key,
       another doctor's gets the session key + .x<his name> (as the extraction lines); wkp = the name the payee was found by */
    const kbOf = w => !M1D || !w || !surgeon || w.id === surgeon.id ? sk : sk + '.x' + hashText(normalizeName(w.name)), wpOf = w => !w || !surgeon || w.id === surgeon.id ? ses.by : w.name;
    const G2 = getGbrTotalsByDoctor(ses); /* td2: the session's GBR / GBR* totals split per doctor (no teeth); each doctor's units are his work, the starred ones «GBR ستاره‌دار» */
    if (G2) { G2.by.forEach(([nm, q]) => { const w = payee(nm) || surgeon; add('GBR 1', q, w, 'GBR', kbOf(w), wpOf(w), TP('gbr')); }); G2.sby.forEach(([nm, q]) => { const w = payee(nm) || surgeon; add(STARRED_GBR_SERVICE, q, w, 'GBR ستاره‌دار', kbOf(w), wpOf(w), TP('gbr')); }); }
    else if (cnt('gbr')) { const st = countStarredGbrUnits(S.gbr); splitUnitsByDoctor(ses, 'gbr', cnt('gbr') + countExtraGbrUnits(S.gbr) - st, surgeon, payee, K => K.length + countExtraGbrUnits({ sel: K, icnt: (S.gbr || {}).icnt }) - countStarredGbrUnits(S.gbr, K)).forEach(([w, q]) => add('GBR 1', q, w, 'GBR', kbOf(w), wpOf(w), TP('gbr'))); if (st) add(STARRED_GBR_SERVICE, st, surgeon, 'GBR ستاره‌دار (جراح)', kbOf(surgeon), wpOf(surgeon), TP('gbr')); } /* gbr1: + the extra GBR units typed per tooth on the surgery day; td1: per doctor */
    const sin = S.sin && Array.isArray(S.sin.isel) ? S.sin.isel : []; const sinW = re => { const K = sin.filter(k => re.test(k)), ses2 = Object.assign({}, ses, { s: Object.assign({}, S, { sin: Object.assign({}, S.sin, { sel: [], isel: K }) }) }); return splitUnitsByDoctor(ses2, 'sin', K.length, surgeon, payee); }; /* td1 #15 (owner, 2026-12-14): one line per side (×count), as the plan prices it */
    const td1U = id => { const x = S[id]; if (!x) return 0; const on = v => Array.isArray(v) ? v.length : Object.values(v || {}).filter(Boolean).length; return cnt(id) + on(x.isel); }; /* units of a section: teeth / quadrants / areas (+ jaw counts) */
    sinW(/^o/).forEach(([w, q]) => add('سینوس باز 1', q, w, 'سینوس', kbOf(w), wpOf(w), TP('sin', 'o'))); sinW(/^c/).forEach(([w, q]) => add('سینوس بسته', q, w, 'سینوس', kbOf(w), wpOf(w), TP('sin', 'c')));
    splitUnitsByDoctor(ses, 'alv', td1U('alv'), surgeon, payee).forEach(([w, q]) => add('آلوئولوپلاستی', q, w, 'آلوئولوپلاستی', kbOf(w), wpOf(w), TP('alv'))); splitUnitsByDoctor(ses, 'fgg', td1U('fgg'), surgeon, payee).forEach(([w, q]) => add('FGG', q, w, 'FGG', kbOf(w), wpOf(w), TP('fgg')));
    splitUnitsByDoctor(ses, 'exi', td1U('exi'), surgeon, payee).forEach(([w, q]) => add('EXT IMPLANT', q, w, 'EXT IMPLANT (کشیدن و کاشت فوری)', M1D ? buildExtImplantWorkKey(sk, kbOf(w)) : kbOf(w), wpOf(w), TP('exi'))); /* each tooth at the plan's EXT IMPLANT tariff; the implant of the tooth is its own line */
    { const x = S.surg || {}, on = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]), I = on(x.isel), rest = td1U('surg') - I.length; /* impacted canine (c:) / wisdom (w:) each at its own plan tariff */
      /* a session billed by the plan rows: each canine tooth a unit, each quadrant at its own plan tariff when it has one (listImpactedWorks) */
      if (PL) listImpactedWorks(d, ses).forEach(u => { const ses2 = Object.assign({}, ses, { s: Object.assign({}, S, { surg: Object.assign({}, x, { sel: [], isel: u.keys }) }), st: Object.assign({}, ses.st, { surg: u.marks }) }); splitUnitsByDoctor(ses2, 'surg', u.keys.length, surgeon, payee).forEach(([w, q]) => add('دندان نهفته', q, w, 'جراحی نهفته', kbOf(w) + (M1D ? u.part : ''), wpOf(w), u.price === '' ? TP('surg', u.kd) : u.price, 0, u.now)); });
      else for (const kd of ['c', 'w']) { const K = I.filter(k => k.startsWith(kd + ':')); if (!K.length) continue; const ses2 = Object.assign({}, ses, { s: Object.assign({}, S, { surg: Object.assign({}, x, { sel: [], isel: K }) }) }); splitUnitsByDoctor(ses2, 'surg', K.length, surgeon, payee).forEach(([w, q]) => add('دندان نهفته', q, w, 'جراحی نهفته', kbOf(w) + (M1D ? '.k' + kd : ''), wpOf(w), TP('surg', kd))); } /* merge review: each kind its own work (a canine never takes a wisdom tooth's recorded unit) */
      if (rest > 0) { const ses2 = Object.assign({}, ses, { s: Object.assign({}, S, { surg: Object.assign({}, x, { isel: [] }) }) }); splitUnitsByDoctor(ses2, 'surg', rest, surgeon, payee).forEach(([w, q]) => add('دندان نهفته', q, w, 'جراحی نهفته', kbOf(w), wpOf(w))); } } /* td1 #15: × the units (each quadrant / area / tooth), each doctor his own */
    const planSedation = PL && addPlanRowLines(d, ses, { add, payee, surgeon, kbOf, wpOf, sk }); /* ramus, subperiosteal, temporary crown, anesthesia / sedation and VIP at the plan's tariff (before the re-implant half takes its units) */
    const own = ownHealingPrice(d), healP = own !== null ? own : parseTariffAmount((((s || {}).prices || {}).io_heal || {}).price) || ''; /* the price of the file; 0 = the healings are charged nothing: no line */
    if (Number(ses.hl) > 0 && healP !== 0) add(healingServiceOf(d, ses), Math.round(Number(ses.hl)), null, Number(ses.hlr) ? 'هیلینگ به تعداد فیکسچر' : 'هیلینگ امانی (فقط پایه)', sk, ses.by, healP); /* td2: no plan tariff → the settings «هیلینگ · هر واحد» */ /* td1 #16: the healings closed, clinic income, refunded on return; audit2: the session's own work */
    /* td3 (owner, 2026-12-20): uncovery — one for every implant unit placed in the session (implants, All on X and overdenture bases, as the patient's
       cost counts them), at the patient's plan tariff (pay.unc); the surgeon's share for the same count. A plan without that tariff: the service
       list price (td1 #15, as every service without a plan tariff). */
    { const im = ses.imp && typeof ses.imp === 'object' ? Object.keys(ses.imp) : null, /* the implant teeth with a fixture recorded (a repeated one taken off by dropRepeatedWorks is not counted again) */ nu = sessionUncoveryUnits(ses, S, im) - freeReimplantUncoveries(ses, im);
      if (nu > 0) add('آنکاوری', nu, surgeon, 'آنکاوری', sk, ses.by, parseDecimalOrZero((d.pay || {}).unc) || '');
      /* re-implant: the surgery of that tooth at half tariff, its healing too, its uncovery free or (recorded before) at half (finance/reimplant-half-tariff.js) */
      if (M1D) reimplantHalfMove(out, reimplantHalfUnits(ses, G2, { uncTeeth: im, uncP: parseDecimalOrZero((d.pay || {}).unc) || '', hlP: healP, hlNm: healingServiceOf(d, ses) }), { add, payee, surgeon, kbOf, wpOf, sk, TP }); }
    if (ses.sa && !planSedation) add('سدیشن 1', 1, payee(ses.sa), 'سدیشن', sk, ses.sa); if (ses.sa2) add('سدیشن 2', 1, payee(ses.sa2), 'سدیشن', sk, ses.sa2);
  }
  /* td4 #8: the doctor who uncovered gets his uncovery share on that day; the patient paid the uncovery with the surgery (clinic income), so this line
     has no amount. Only teeth of the visit sessions (a paper file's uncovery is in its own lines). td4 review: read ONLY from the uncovery-share record
     of this day (one per base and life, surgery/uncovery-share-records.js) */
  { const G = new Map();
    for (const r of URC.sort((a, b) => a.tooth < b.tooth ? -1 : a.tooth > b.tooth ? 1 : 0)) { const x = uncLife(r); if (!x) continue;
      const rh = reimplantTeeth(x.ses).includes(r.tooth) ? 1 : 0, by = String(r.by || ''), sv0 = String(r.svc || 'آنکاوری') /* the share-table row the base is paid by */, g = rh + '|' + sv0 + '|' + by; /* a re-implanted base: the half service's share (td3 #15) */
      if (!G.has(g)) G.set(g, { by, rh, sv0, K: [] }); G.get(g).K.push(r.tooth); }
    G.forEach(({ by, rh, sv0, K }) => { const nm = rh && byName(getReimplantServiceName(sv0)) ? getReimplantServiceName(sv0) : sv0, uncov = sv0 === 'آنکاوری', xu = byName(nm); if (!xu && !M1D) return; const w = payee(by) || surgeon0;
      out.push(Object.assign({ svc: xu ? xu.id : '', name: xu ? xu.name : nm, qty: K.length, payee: w ? w.id : '', price: 0, amtFix: 0, shOnly: 1,
        why: (uncov ? 'سهم آنکاوری دندان ' : sv0 + ' دندان ') + K.join('، ') + (rh ? ' · کاشت مجدد' : '') + ' (هزینه با جراحی گرفته شده)', wkb: 'U' + hashText(day + '|' + normalizeName(by) + (rh ? '|rh' : '') + (uncov ? '' : '|' + normalizeName(sv0))), wkp: wkP(by) }, M1D ? { wkc: normalizeName(nm) } : {})); }); }
  /* audit2 #3 (raw 28): a pros.log row only says which stage the patient is in (an uncovery appointment done → «impr», prosSet, m61 «مرحله‌ی بعد», undo …);
     it is billed only on a day with a real prosthesis session (pr.sess, not «سایر»). A typed session (pk4) is billed by its own lines ,
     an older session without a type keeps the lines it had; a day with no session bills no prosthesis work. */
  const prReal = !!(pr && Array.isArray(pr.sess) && pr.sess.some(z => z && z.work && z.work !== 'other' && tehranDay(z.at) === day)) || (pr && day < await getWorkLinkStartDay(db)); /* audit2 M1 review: a day before this release keeps its old lines */
  if (prReal && Array.isArray(pr.log)) { const F4 = await getClinicIncomeRuleStart(db) /* td4: an older step keeps its old payee (prosthesisDoctorOf) */, map = pr.map || {}, na = Object.values(map).filter(v => v === 'a').length || 1, np = Object.values(map).filter(v => v === 'p').length;
    pr.log.filter(l => l && tehranDay(l.at) === day && !PAPER_FILE_LOG_NOTE.test(String(l.note || '')) && !UNBILLED_PROSTHESIS_NOTE.test(String(l.note || ''))).forEach(l => { const who = payee(l.by) || prosthesisDoctorOf(pr, s, payee, l.at, F4, doc) /* td4: a step of the shared account → the prosthesis doctor of that day */, re = l.rep ? 'مجدد ' : '', lk = 'L' + hashText(l.at);
      if (l.k === 'impr') { add('قالبگیری ' + re + 'پایه', na, who, 'قالب‌گیری', lk, l.by); if (np) add('قالبگیری ' + re + 'پوینتیک', np, who, 'قالب‌گیری', lk, l.by); }
      if (l.k === 'deliv') { add('تحویل ' + re + 'پایه', na, who, 'تحویل پروتز', lk, l.by); if (np) add('تحویل ' + re + 'پوینتیک', np, who, 'تحویل پروتز', lk, l.by); }
      if (l.k === 'tryin') add('امتحان رزین', 1, who, 'امتحان پروتز', lk, l.by); if (l.k === 'rabt') add('امتحان رزین اباتمنت', 1, who, 'امتحان پروتز', lk, l.by); });
    out.forEach(l => { if (!/مجدد/.test(l.name) || l.init) return; const f0 = pr.log.find(z => z.k === (/قالبگیری/.test(l.name) ? 'impr' : 'deliv') && !z.rep), w = (f0 && payee(f0.by)) || prosthesisDoctorOf(pr, s, payee, f0 && f0.at, F4, doc); if (w) l.init = w.id; }); }
  const bal = await db.prepare('SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc=? AND party=?').bind('1106', partyOfPlan(o.id)).first();
  return Object.assign({ ok: true, lines: out, patient: { plan: o.id, name: o.name || '', nid: o.nid || h.nid || '', phone: h.phone || '', doc: h.doc || '' }, balance: bal.b }, DD && DD.W.length ? { a2dup: DD.W } : {});
}
/* the pontics of the day's surgery sessions (an error adds nothing) */
async function addPonticLines(db, req, r) {
  try {
    const o = await getRow(db, req.id); if (!o) return; const day = isDay(req.day) ? req.day : tehranDay(), sg = parseJsonOr(o.surg, {}) || {}, d = parseJsonOr(o.data, {}) || {}, h = d.h || {}, s = await readSettings(db);
    let n = 0, by = '', pk = ''; const M1D = day >= await getWorkLinkStartDay(db), G = []; /* audit2 money W3: a day >= m1from — one pontic line per session (its own doctor and key) */
    const DDp = M1D ? dropRepeatedWorks(sg, day, await countHeldWorkUnits(db, o.id, day)) : null;
    for (const ses0 of (sg.sessions || [])) { const ses = DDp && ses0 && DDp.M.get(ses0) || ses0; if (!ses || ses.arc || tehranDay(ses.at) !== day) continue; /* fa1 N */ const x = (ses.s || {}).pon; if (!x) continue; const k = Array.isArray(x.sel) ? x.sel.length : Object.values(x.sel || {}).filter(Boolean).length; if (k) { n += k; by = by || ses.by || ''; pk = pk || getSurgerySessionKey(ses); G.push({ n: k, by: ses.by || '', pk: getSurgerySessionKey(ses), ses }); } }
    if (!n) return;
    const [sv, pe] = await db.batch([db.prepare("SELECT * FROM fin_svc WHERE active=1"), db.prepare('SELECT * FROM fin_payee WHERE active=1')]);
    const svc = sv.results.find(x => normalizeName(x.name) === normalizeName('پوینتیک')); if ((!svc && !M1D) || r.lines.some(l => (svc && l.svc === svc.id) || l.wkc === normalizeName('پوینتیک'))) return; /* audit2 money W7: a day >= m1from keeps the work without an active row (resolveWorkServices) */
    const payee = nm => { const k = normalizeName(nm); return k ? pe.results.find(p => normalizeName(p.name) === k || (k.length > 3 && (normalizeName(p.name).includes(k) || k.includes(normalizeName(p.name))))) : null; };
    /* td1 (owner, 2026-12-14): each doctor's pontics (splitUnitsByDoctor) at the plan's pontic tariff (td1 #15); audit2 money W3: on a day >= m1from one line per
       session and doctor (the session's own doctor keeps the session key; another doctor: key .x<his name>), before it one line per doctor for the day */
    const w0 = payee(by) || payee(s.surgeon) || payee(h.doc), ppon = createPlanTariffLookup(d)('pon'), T = new Map();
    for (const g of G) { const own = payee(g.by) || w0; for (const [w, q] of splitUnitsByDoctor(g.ses, 'pon', g.n, own, payee)) { const id = w ? w.id : '', other = !!(w && own && w.id !== own.id), kb = M1D ? (other ? g.pk + '.x' + hashText(normalizeName(w.name)) : g.pk) : pk, k = (M1D ? kb : '') + '|' + id;
      const e = T.get(k) || { w, q: 0, kb, wp: other ? w.name : (M1D ? g.by : by) }; e.q += q; T.set(k, e); } }
    for (const e of T.values()) r.lines.push(Object.assign({ svc: svc ? svc.id : '', name: svc ? svc.name : 'پوینتیک', qty: e.q, payee: e.w ? e.w.id : '', why: e.w && w0 && e.w.id !== w0.id ? 'پوینتیک' : 'پوینتیک (جراح)', wkb: e.kb, wkp: typeof e.wp === 'string' ? normalizeName(e.wp) : '' }, M1D ? { wkc: normalizeName('پوینتیک') } : {}, ppon === '' ? {} : { price: ppon, tp: 1 })); /* audit2 money W6: wkp — see suggestInvoiceLines */
  } catch (e) { }
}
