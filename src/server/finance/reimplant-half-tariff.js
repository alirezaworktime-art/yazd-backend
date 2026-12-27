/* after a failed implant every surgery of that tooth is at half tariff */
/* Re-implant at half tariff (owner, 2026-12-20): after a failure the new fixture is free and every surgery of that tooth is at half tariff — for the
   patient (surgActual − calcReimplantReduction on the page), on the invoice and in the doctors' shares. The half units are booked as their own service
   «<service> · کاشت مجدد»: its list price and every doctor's share are half of the service's (kept in step here each time an invoice is built), so the
   shares, reports and Excel need no other rule. A session saved by this release carries rh (the page sets it when it has a re-implant; 1 and 2 are billed alike, the page's formula differs); sessions
   recorded before keep billing as they did.
   rh 3 (owner, 2026-12-26): its uncovery is charged nothing, no line; the rest stays at half (freeReimplantUncoveries). A session recorded with 1 or 2 keeps the half uncovery, corrected too.
   Units of a re-implanted tooth: its extraction («نسج سخت 1») and EXT IMPLANT, the alveoloplasty of its quadrant, the sinus of its side (upper teeth),
   GBR of the tooth (old shape) or, in the totals shape (td2, no teeth), the units typed as re-implant (gbr.gt.r of the GBR, gbr.gt.rs of the GBR*),
   the CGF and the membrane of its quadrant (a session billed by the plan rows, billsEveryPlanRow), its
   uncovery unit (not more than the number typed, ses.ucn) and its healing when ticked (ses.hlk) or counted (ses.hlr: as many of the healings charged; the return of a healing gives back what was charged: healingUnitPrices). */
const REIMPLANT_NAME_SUFFIX = ' · کاشت مجدد', REIMPLANT_KEY_PART = '.rh';
const REIMPLANT_HALF_SERVICES = ['GBR 1', 'GBR ستاره‌دار', 'سینوس باز 1', 'سینوس بسته', 'آلوئولوپلاستی', 'نسج سخت 1', 'EXT IMPLANT', 'آنکاوری', 'بستن هیلینگ', 'هیلینگ امانی', 'هیلینگ', PLAN_ROW_SERVICE_NAMES.cgf, PLAN_ROW_SERVICE_NAMES.mem];
const getReimplantServiceName = n => n + REIMPLANT_NAME_SUFFIX;
const buildReimplantWorkKey = (sk, kb) => sk + REIMPLANT_KEY_PART + String(kb || sk).slice(String(sk).length);
const QUADRANT_SECTION_KEYS = { UR: 'q1', UL: 'q2', LR: 'q4', LL: 'q3' }, QUADRANT_SINUS_SIDES = { UR: 'راست', UL: 'چپ' };
/* the re-implanted teeth of a session saved under this rule */
function reimplantTeeth(ses) { if (!ses || !Number(ses.rh)) return []; return Object.entries(ses.imp || {}).filter(([k, m]) => m && m.rs === 'redo' && /^[UL][RL][1-8]$/.test(k)).map(([k]) => k); }
/* a re-implanted base inside All on X (also «لانگ») or an overdenture, in a session whose page priced it by its rule (ses.rhb = 1): its fixture and prosthesis are free for the patient, the surgery
   of its tooth is at half, and in a jaw that has one the bases of the session are the teeth recorded on that jaw (the others are of an earlier session): a number sent for it is put right before the
   session is recorded. A session recorded without the mark keeps its cost, also when it is corrected (reimplantedBaseMark on the page) */
const listReimplantedJawBases = ses => { const R = new Set(reimplantTeeth(ses)); return ['aox', 'ovd'].flatMap(id => listSelectedKeys((((ses || {}).s || {})[id] || {}).sel).filter(k => R.has(k)).map(k => ({ id, k, jaw: k[0] === 'U' ? '0' : '1' }))); };
const chargesReimplantedJaws = ses => !!ses && !ses.arc && Number(ses.rhb) === 1;
const hasReimplantedJaws = sg => ((sg && sg.sessions) || []).some(chargesReimplantedJaws);
function normalizeReimplantedJaws(ses) { if (!ses || typeof ses !== 'object') return; const L = Number(ses.rhb) ? listReimplantedJawBases(ses) : []; if (!L.length) { delete ses.rhb; return; }
  ses.rhb = 1; ses.s = Object.assign({}, ses.s); for (const { id, jaw } of L) { const sel = listSelectedKeys(ses.s[id].sel).filter(k => !k.startsWith(jaw + ':')); ses.s[id] = Object.assign({}, ses.s[id], { sel: sel.concat(jaw + ':' + sel.filter(k => /^[UL][RL][1-8]$/.test(k) && (k[0] === 'U') === (jaw === '0')).length) }); } }
/* its sections without those bases: one off the number of the jaw, a zygoma / nasal / pterygoid one off its kind too (icnt mx:U:) */
const withoutReimplantedBases = ses => withoutJawBases(ses, chargesReimplantedJaws(ses) ? listReimplantedJawBases(ses).map(b => b.k) : []);
function withoutJawBases(ses, teeth) { const S = ses.s || {}; if (!teeth.length) return S; const T = withoutImplantBases(S, teeth), icnt = Object.assign({}, (T.aox || {}).icnt);
  teeth.filter(k => k[0] === 'U' && listSelectedKeys((S.aox || {}).sel).includes(k)).forEach(k => { const m = ses.imp[k], c = 'mx:U:' + detectFixtureKind([m.b, m.sys].filter(Boolean).join(' ')), n = parseDecimalOrZero(icnt[c]); if (n > 0) icnt[c] = String(n - 1); });
  return T.aox ? Object.assign(T, { aox: Object.assign({}, T.aox, { icnt }) }) : T; }
/* the other bases of such a jaw: one that an earlier session of the file placed (on any day) and this session has again as a new one stands there already — the page asks for all the bases of the
   jaw — so it is not charged again: no fixture, prosthesis, uncovery or healing. A base no earlier session placed is a new one. Told from the sessions each time, never stored, so a correction of
   an earlier session is right for this one too. The page: listBasesPlacedBefore */
const isFixtureLeft = m => !!m && !(m.rs === 'fail' && !Number(m.rep));
function listBasesPlacedBefore(sg, ses) { if (!chargesReimplantedJaws(ses)) return []; const S = (sg && sg.sessions) || [], before = S.slice(0, Math.max(0, S.indexOf(ses))), bases = (x, id) => listSelectedKeys((((x || {}).s || {})[id] || {}).sel).filter(k => /^[UL][RL][1-8]$/.test(k)), J = new Set(listReimplantedJawBases(ses).map(b => b.id + b.k[0]));
  return ['aox', 'ovd'].flatMap(id => bases(ses, id).filter(k => { const m = (ses.imp || {})[k]; return J.has(id + k[0]) && m && m.rs !== 'redo' && m.rs !== 'fail' && before.some(x => x && isFixtureLeft((x.imp || {})[k]) && bases(x, id).includes(k)); })); }
/* the healings ticked on them (ses.hlk) that an earlier session ticked too: not charged again. One the earlier sessions do not have is a first healing and is charged (sessionsWithChargedHealings) */
const listHealingsClosedBefore = (sg, ses) => { const S = (sg && sg.sessions) || [], ticked = x => x && Array.isArray(x.hlk) ? x.hlk : []; return listBasesPlacedBefore(sg, ses).filter(k => ticked(ses).includes(k) && S.slice(0, S.indexOf(ses)).some(x => ticked(x).includes(k))); };
/* the session without them (dropRepeatedWorks) */
function withoutBasesPlacedBefore(sg, ses) { const L = listBasesPlacedBefore(sg, ses); if (!L.length) return ses; const imp = Object.assign({}, ses.imp); L.forEach(k => delete imp[k]); return Object.assign({}, ses, { s: withoutJawBases(ses, L), imp }); }
/* the later days whose sessions charge other bases or other healings once an earlier session is corrected (before, after: the surgery record): a base, or the healing of a base, that is no longer in it
   is a new one there, and the other way round.
   [{ day, n, sk }], each day once; the automatic invoice of each is made again with the correction's (correctPastSession) */
function listDaysOfChangedJaws(before, after, day) { const out = [], notCharged = (sg, x) => JSON.stringify([listBasesPlacedBefore(sg, x), listHealingsClosedBefore(sg, x)]); ((after && after.sessions) || []).forEach((x, i) => { if (!chargesReimplantedJaws(x) || !x.at) return; const y = before.sessions[i], d = tehranDay(x.at);
  if (d !== day && !out.some(z => z.day === d) && notCharged(before, y) !== notCharged(after, x)) out.push({ day: d, n: i + 1, sk: getSurgerySessionKey(x) }); }); return out; }
/* a session with a re-implanted base sent by a page from before the rule (no ses.rhb), which charges the fixture and the whole jaw again; a correction of a session recorded so keeps its count */
const sentWithoutReimplantedBaseRule = (ses, old) => { if (Number(ses.rhb) || !listReimplantedJawBases(ses).length) return false; return !old || !!Number(old.rhb) || !listReimplantedJawBases(Object.assign({}, old, { rh: 1 })).length; };
const hasReimplantOnDay = (sg, day) => (sg.sessions || []).some(x => x && !x.arc && tehranDay(x.at) === day && reimplantTeeth(x).length);
/* the half services and their shares: price = half the service's, each doctor's share = half his share of the service */
async function reimplantHalfServices(db) {
  const [sv, fe] = await db.batch([db.prepare('SELECT * FROM fin_svc'), db.prepare('SELECT svc, payee, amount FROM fin_fee')]), ops = [];
  for (const n of REIMPLANT_HALF_SERVICES) { const b = sv.results.find(x => normalizeName(x.name) === normalizeName(n)); if (!b) continue; const hn = getReimplantServiceName(b.name), hp = Math.round((Number(b.price) || 0) / 2);
    let h = sv.results.find(x => normalizeName(x.name) === normalizeName(hn));
    if (!h) { h = { id: 'svrh' + hashText(normalizeName(n)) }; ops.push(db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,?)').bind(h.id, hn, b.cat || 's', hp, b.rule || 'doctor', (Number(b.ord) || 0) + 1, b.active === 0 ? 0 : 1)); }
    else if (Number(h.price) !== hp || Number(h.active) !== (b.active === 0 ? 0 : 1)) ops.push(db.prepare('UPDATE fin_svc SET price=?, active=? WHERE id=?').bind(hp, b.active === 0 ? 0 : 1, h.id));
    const F = fe.results.filter(f => f.svc === b.id), H = fe.results.filter(f => f.svc === h.id);
    F.forEach(f => { const a = Math.round((Number(f.amount) || 0) / 2), c = H.find(z => z.payee === f.payee); if (!c || Number(c.amount) !== a) ops.push(db.prepare('INSERT OR REPLACE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind(h.id, f.payee, a)); });
    H.filter(z => !F.some(f => f.payee === z.payee)).forEach(z => ops.push(db.prepare('DELETE FROM fin_fee WHERE svc=? AND payee=?').bind(h.id, z.payee))); }
  for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
  if (ops.length) { try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { } }
  return ops.length; }
/* rh 3: the uncovery units of the session charged nothing — those of the re-implanted bases (implant, All on X, overdenture). A number typed for the uncovery counts the other
   cover bases first, then the re-implanted cover bases, the other bases without a cover, the re-implanted ones without a cover; what is typed above all the bases is charged only
   when the session has a base that is not re-implanted. drp: the bases dropRepeatedWorks took off (coverBaseUnits); with rpo they are off every section, as there. An All on X or overdenture jaw with a re-implanted base has as many bases
   as its teeth placed in the session: the rest of its jaw count («0:4» and one tooth) was not placed, so it takes no uncovery either */
const hasFreeReimplantUncovery = ses => !!ses && !ses.arc && Number(ses.rh) > 2;
function freeReimplantUncoveries(ses, onlyTeeth) { if (!hasFreeReimplantUncovery(ses)) return 0; const S = Number(ses.rpo) ? withoutImplantBases(ses.s || {}, Object.keys(ses.drp || {})) : ses.s || {}, im = Object.assign({}, ses.drp, ses.imp), on = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]), cover = k => !Number(ses.ucv) || !im[k].ht || im[k].ht === 'cover';
  const redo = f => ['imp', 'aox', 'ovd'].reduce((a, id) => a + on((S[id] || {}).sel).filter(k => im[k] && im[k].rs === 'redo' && f(k, id)).length, 0);
  const extra = ['aox', 'ovd'].reduce((a, id) => a + ['U', 'L'].reduce((b, j) => { const K = on((S[id] || {}).sel).map(String), T = K.filter(k => new RegExp('^' + j + '[RL]\\d$').test(k)), n = K.filter(k => k.split(':')[0] === (j === 'U' ? '0' : '1')).reduce((c, k) => c + parseDecimalOrZero(k.split(':')[1]), 0);
    return b + (T.some(k => im[k] && im[k].rs === 'redo') ? Math.max(0, n - T.length) : 0); }, 0), 0), typed = ses.ucn != null && ses.ucn !== '', off = typed ? 0 : extra; /* a typed number is of the bases placed */
  const all = uncoveryUnits(S) - extra, covers = coverBaseUnits(ses, S) - extra, units = sessionUncoveryUnits(ses, S, onlyTeeth) - off;
  if (all <= redo(() => true)) return units + off;
  const n = redo((k, id) => cover(k) && (id !== 'imp' || !onlyTeeth || onlyTeeth.includes(k))), bare = redo(k => !cover(k)), other = Math.max(0, all - covers - bare);
  const left = Math.max(0, units - Math.max(0, coverBaseUnits(ses, S, onlyTeeth) - extra - n)); return off + Math.min(n, left) + Math.min(bare, Math.max(0, left - n - other)); }
/* rh 1, 2 — its uncovery units: the cover bases (all, in a session saved before ucv) among them that the session's uncovery count holds */
function reimplantUncoveryUnits(ses, onlyTeeth) { const S = ses.s || {}, v = (S.imp || {}).sel, I = Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]), cv = k => !Number(ses.ucv) || !((ses.imp || {})[k] && ses.imp[k].ht && ses.imp[k].ht !== 'cover') /* td4: cover bases only */;
  const n = reimplantTeeth(ses).filter(k => I.includes(k) && (!onlyTeeth || onlyTeeth.includes(k)) && cv(k)).length; return ses.ucn == null || ses.ucn === '' ? n : Math.min(n, sessionUncoveryUnits(ses, S, onlyTeeth)); }
/* how many units of each section of the session are the re-implanted teeth's, per doctor: [[service, doctor name, units, section, item]] */
function reimplantHalfUnits(ses, G2, X) { X = X || {}; const R = reimplantTeeth(ses); if (!R.length) return []; const S = ses.s || {}, out = [], on = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]);
  const whoOf = (id, k) => { let w = null; try { w = groupUnitsByPerformer(ses, id); } catch (e) { w = null; } const e = Object.entries(w || {}).find(([, keys]) => keys.includes(k)); return e ? e[0] : (ses.by || ''); };
  /* the extractions are billed in suggestInvoice (their own work keys): reimplantHalfKeys */
  { const sel = on((S.exi || {}).sel); R.filter(k => sel.includes(k)).forEach(k => out.push(['EXT IMPLANT', whoOf('exi', k), 1, 'exi'])); }
  const Q = [...new Set(R.map(k => k.slice(0, 2)))], alv = on((S.alv || {}).sel);
  Q.filter(q => alv.includes(QUADRANT_SECTION_KEYS[q])).forEach(q => out.push(['آلوئولوپلاستی', whoOf('alv', QUADRANT_SECTION_KEYS[q]), 1, 'alv']));
  const sin = on((S.sin || {}).isel); Q.filter(q => QUADRANT_SINUS_SIDES[q]).forEach(q => [['o', 'سینوس باز 1'], ['c', 'سینوس بسته']].forEach(([t, nm]) => { const k = t + ':' + QUADRANT_SINUS_SIDES[q]; if (sin.includes(k)) out.push([nm, whoOf('sin', k), 1, 'sin', t]); }));
  if (G2) { const take = (L, nm, n) => { let left = n; const sur = L.findIndex(([d]) => d === ses.by); const O = sur > 0 ? [L[sur]].concat(L.filter((x, i) => i !== sur)) : L; for (const [d, q] of O) { const u = Math.min(left, q); if (u > 0) { out.push([nm, d, u, 'gbr']); left -= u; } } };
    take(G2.by, 'GBR 1', Math.min(Number(G2.r) || 0, G2.n)); take(G2.sby, STARRED_GBR_SERVICE, Math.min(Number(G2.rs) || 0, G2.s)); }
  else { const gs = on((S.gbr || {}).sel); R.filter(k => gs.includes(k)).forEach(k => { const st = countStarredGbrUnits(S.gbr, [k]), u = getGbrUnitsOfTooth(S.gbr, k); if (u - st > 0) out.push(['GBR 1', whoOf('gbr', k), u - st, 'gbr']); if (st) out.push([STARRED_GBR_SERVICE, ses.by || '', st, 'gbr']); }); }
  if (billsEveryPlanRow(ses)) { const vi = on((S.vip || {}).isel), ic = ((S.vip || {}).icnt) || {}; ['cgf', 'mem'].forEach(it => Q.forEach(q => { const k = it + ':' + q; if (vi.includes(k)) out.push([PLAN_ROW_SERVICE_NAMES[it], whoOf('vip', k), parseTariffAmount(ic[k]) || 1, 'vip', it]); })); } /* as the page's calcReimplantReduction: every unit of that quadrant */
  /* its uncovery unit (a tooth with a fixture recorded, as uncoveryUnits counts it) and its healing when ticked: the session's own lines (surgeon / clinic) */
  const nu = hasFreeReimplantUncovery(ses) ? 0 : reimplantUncoveryUnits(ses, X.uncTeeth); if (nu && X.uncP !== undefined) out.push(['آنکاوری', ses.by || '', nu, 'unc', '', X.uncP]);
  if ((Number(ses.hlr) || Array.isArray(ses.hlk)) && X.hlP !== undefined) { const nh = Number(ses.hlr) ? Math.min(parseHealingCount(ses.hl), R.length) : R.filter(k => ses.hlk.includes(k)).length; if (nh) out.push([X.hlNm || HEALING_DEPOSIT_SERVICE, '', nh, 'hl', '', X.hlP, 1]); }
  return out; }
/* move those units from the session's full-price lines to the half service (suggestInvoiceLines): same doctor, the work key of the line + .rh */
function reimplantHalfMove(out, U, o) { const { add, payee, surgeon, kbOf, wpOf, sk, TP } = o;
  for (const [nm, dn, q0, sec, it, pf, clin] of U) { const w = clin ? null : (payee(dn) || surgeon), c = normalizeName(nm), kb0 = nm === 'EXT IMPLANT' ? buildExtImplantWorkKey(sk, kbOf(w)) : clin || sec === 'unc' ? sk : kbOf(w);
    let q = q0, lp = '', rec = 0; for (const l of out) { if (q <= 0) break; if (l.wkc !== c || l.payee !== (w ? w.id : '') || l.wkb !== kb0) continue; const t = Math.min(q, l.qty); l.qty -= t; q -= t; if (l.price !== undefined) lp = l.price; if (l.ofRecord) rec = 1; }
    const moved = q0 - q; if (!moved) continue; const p = pf !== undefined ? pf : sec === 'vip' ? lp /* as the line it leaves: the plan may have no tariff any more */ : it ? TP(sec, it) : TP(sec);
    add(getReimplantServiceName(nm), moved, w, nm + ' · کاشت مجدد (نصف تعرفه)', buildReimplantWorkKey(sk, kb0), clin || sec === 'unc' ? findLineRecorder(out, kb0, c) : wpOf(w), p === '' || p === 0 ? '' : Math.round(p / 2), rec); }
  for (let i = out.length - 1; i >= 0; i--) if (out[i] && out[i].qty <= 0) out.splice(i, 1); }
/* the name the line was recorded by (wkp), for the lines a session books in its own name (uncovery, healing) */
function findLineRecorder(out, kb, c) { const l = out.find(z => z && z.wkb === kb && z.wkc === c); return l ? l.wkp : ''; }
/* the price of each healing charged in a file (p: the price of the file; re-implant ones at half), highest first (a return gives back by their worth: healingReturnAmount) */
const healingUnitPrices = (sg, p) => pricesOfHealings(sessionsWithChargedHealings(sg), p);
/* the same of some of its sessions, taken from sessionsWithChargedHealings of the whole file */
function pricesOfHealings(sessions, p) { const L = []; for (const x of sessions) { if (!x || x.arc || x.hl == null) continue; const R = reimplantTeeth(x);
    if (Number(x.hlr)) for (let i = 0, n = parseHealingCount(x.hl), h = Math.min(n, R.length); i < n; i++) L.push(i < h ? Math.round(p / 2) : p);
    else if (Array.isArray(x.hlk)) x.hlk.forEach(k => L.push(R.includes(k) ? Math.round(p / 2) : p)); else for (let i = 0; i < parseHealingCount(x.hl); i++) L.push(p); }
  return L.sort((a, b) => b - a); }
