/* what the automatic invoice bills for the plan rows a surgery session did, as the surgery-day sheet charges them: the kind of each placed implant */
/* The surgery-day sheet charges every row of the plan a session did at the patient's own plan tariff (surgActual on the page), and the automatic
   invoice bills the same figure (owner, 2026-12-14: the price of an invoice line is the plan tariff, so the invoice follows what the patient was
   charged). Recorded invoices never change by themselves: only a session recorded under these rules carries ses.pl = 1 (recordSurgerySession; a
   correction keeps the stored value, like ses.ci) and is billed this way; an older session keeps the lines and prices it was billed with. */
const billsEveryPlanRow = ses => !!ses && Number(ses.pl) === 1;
/* the kind of an implant by its name — the page's detectSpecialImplantType: zygoma, nasal, pterygoid, Root, Straumann */
const detectSpecialImplantKind = b => { b = String(b || ''); return /زایگوما|zygoma/i.test(b) ? 'z' : /نازال|nasal/i.test(b) ? 'n' : /تریگوئید|پتریگوئید|pteryg/i.test(b) ? 't' : /root|روت/i.test(b) ? 'rt' : /stra?uman|اشترومن|استرومن/i.test(b) ? 'sw' : ''; };
const SPECIAL_IMPLANT_KIND_LABELS = { z: 'زایگوما', n: 'نازال', t: 'تریگوئید' }, SPECIAL_IMPLANT_SETTINGS_KEYS = { z: 'aox_z', n: 'aox_n', t: 'aox_t' };
/* a new fixture of the implant row priced by its kind, as the page's surgeryToothImplantPrice: the kind is the name of the fixture placed (m.b, m.sys); a
   fixture without a name keeps the plan's «موارد خاص» row of the tooth. Zygoma / nasal / pterygoid → { price, kind }: the plan's tariff of that kind
   (imp.ip.spz / spn / spt; empty: today's settings, the page's getDefaultSpecialImplantTariff). Root / Straumann → { price, g }: its own price group, also
   when the fixture was typed by hand (the plan's tariff of that group, else today's settings, Root 21,000,000). null: an ordinary fixture (its catalog
   group, else the plan's brand). */
function findSpecialImplant(d, settings, m, k) {
  const P = (d && d.s && d.s.imp && typeof d.s.imp === 'object') ? d.s.imp : {}, ip = P.ip || {}, nm = m ? String(m.b || '') + ' ' + String(m.sys || '') : '';
  let ty = m && nm.trim() ? detectSpecialImplantKind(nm) : '';
  if (!ty && !(m && m.b) && ip.m43) { const r = (Array.isArray(P.sp) ? P.sp : []).find(x => x && x.k === k); ty = r ? detectSpecialImplantKind(r.b) : ''; }
  const T = (settings && settings.prices) || {};
  if (ty === 'rt' || ty === 'sw') { const v = parseTariffAmount((P.bp || {})[ty]) || parseTariffAmount(((T.imp || {}).bp || {})[ty]) || (ty === 'rt' ? 21000000 : 0); return v ? { price: v, g: ty } : null; }
  if (!SPECIAL_IMPLANT_KIND_LABELS[ty]) return null;
  const price = parseTariffAmount(ip['sp' + ty]) || parseTariffAmount((T['sp_' + ty] || {}).price || (T[SPECIAL_IMPLANT_SETTINGS_KEYS[ty]] || {}).price || ((T.imp || {}).bp || {}).it);
  return price ? { price, kind: SPECIAL_IMPLANT_KIND_LABELS[ty] } : null; }
