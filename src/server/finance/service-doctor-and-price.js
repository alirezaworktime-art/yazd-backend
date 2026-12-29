/* which doctor gets the units of a surgery service, and the price from the patient's plan */
/* td1 (owner, 2026-12-14): a surgery service goes to the doctor who did its units («قلم پزشک» / section assistant, groupUnitsByPerformer), not always to the
   surgeon; implants and uncovering stay with the surgeon. splitUnitsByDoctor(ses, id, total, surgeon, payee, w8) → [[payee, qty]]: units (w8 = weight of
   a doctor's keys, e.g. GBR units) go to their doctor, what is left to the surgeon; a one-per-session service (total 1) goes to the doctor with most units. */
function splitUnitsByDoctor(ses, id, total, surgeon, payee, w8) { if (!total) return []; let w = null; try { w = groupUnitsByPerformer(ses, id); } catch (e) { w = null; }
  const E = Object.entries(w || {}).filter(([, k]) => k && k.length); if (!E.length) return [[surgeon, total]];
  if (total === 1) { const top = E.slice().sort((a, b) => b[1].length - a[1].length)[0]; return [[payee(top[0]) || surgeon, 1]]; }
  const keyOf = p => p ? p.id + '|' + payeeWorkName(p) : ''; const M = new Map(); let left = total; for (const [nm, keys] of E) { const q = Math.min(left, w8 ? w8(keys) : keys.length); if (q <= 0) continue; const p = payee(nm) || surgeon, k = keyOf(p); const e = M.get(k) || [p, 0]; e[1] += q; M.set(k, e); left -= q; }
  if (left > 0) { const k = keyOf(surgeon), e = M.get(k) || [surgeon, 0]; e[1] += left; M.set(k, e); } return [...M.values()]; }
/* td1 #15 (owner, 2026-12-14): the automatic invoice prices every service at the patient's own plan tariff (what the patient was quoted), so the
   cartable's «کل هزینه‌ی درمان» follows the plan; a service the plan has no tariff for keeps the service list price. createPlanTariffLookup(d) → (sec, item) → price | '' */
const parseTariffAmount = v => Math.round(Number(String(v == null ? '' : v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[^0-9]/g, '')) || 0);
function createPlanTariffLookup(d) { const PS = (d && d.s && typeof d.s === 'object') ? d.s : {}; return (sec, it) => { const x = PS[sec]; if (!x) return '';
  const v = it === undefined ? x.price : it.startsWith('bp:') ? (x.bp || {})[it.slice(3)] : (x.ip || {})[it]; const n = parseTariffAmount(v); return n > 0 ? n : ''; }; }

/* owner, 2026-12-25: an implant (section «پایه ایمپلنت») of a session with ses.fxp is billed for the fixture really placed, at the amount the patient's file charges (the
   page's surgeryToothImplantPrice, step for step): زایگوما / نازال / تریگوئید by its name — the plan's special tariff (imp.ip.spz / spn / spt), else the settings; Root /
   Straumann by name, else its catalog group, else the session's brand — the plan's tariff of that group, else the settings (Root 21,000,000), else the plan's brand.
   Sessions recorded before keep the group price they were billed with. → { kind: 'z' | 'n' | 't' | '', g: price group, price: number | '' } */
const usesPlacedFixturePrice = ses => !!ses && Number(ses.fxp) === 1;
const detectFixtureKind = n => /زایگوما|zygoma/i.test(n) ? 'z' : /نازال|nasal/i.test(n) ? 'n' : /تریگوئید|پتریگوئید|pteryg/i.test(n) ? 't' : /root|روت/i.test(n) ? 'rt' : /stra?uman|اشترومن|استرومن/i.test(n) ? 'sw' : '';
/* an implant of an added group: the tariff of the plan, else the one it was recorded with on the surgery day (gp), else the settings */
const getAddedGroupFixturePrice = (m, g, TP, bp) => TP('imp', 'bp:' + g) || parseTariffAmount(m && m.gp) || parseTariffAmount((bp || {})[g]);
function placedImplantCharge(m, brand, TP, prices) { const P = prices || {}, set = k => parseTariffAmount((P[k] || {}).price), bp = (P.imp || {}).bp || {};
  /* a fixture of a group added in the settings has only the price of its own group, whatever its name is */
  { const a = (m && (m.g || m.br)) || ''; if (isAddedGroupKey(a)) return { kind: '', g: a, price: getAddedGroupFixturePrice(m, a, TP, bp) }; }
  const kind = detectFixtureKind([m && m.b, m && m.sys].filter(Boolean).join(' ')), named = kind === 'rt' || kind === 'sw', own = named ? kind : (m && (m.g || m.br)) || '', g = BUILT_IN_GROUP_KEYS.includes(own) ? own : brand;
  if (kind && !named) { const v = TP('imp', 'sp' + kind) || set('sp_' + kind) || set('aox_' + kind) || parseTariffAmount(bp.it); if (v) return { kind, g, price: v }; }
  return { kind: '', g, price: TP('imp', 'bp:' + g) || parseTariffAmount(bp[g]) || (g === 'rt' ? 21000000 : 0) || TP('imp', 'bp:' + brand) }; }

let SETTINGS_SURGEON_NAME = '';
/* the default surgeon: the settings surgeon (kept from the last settings read), else دکتر علوی‌کیا */
const getDefaultSurgeon = () => SETTINGS_SURGEON_NAME || DEFAULT_SURGEON_NAME;
