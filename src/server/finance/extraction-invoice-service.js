/* the accounting service of an extraction, and the names of shared services */
/* ---------- owner, 2026-12-17 ----------
   #2 every extraction (surgery day, paper file) is the accounting service «نسج سخت 1» (not «EXT IMPLANT»); the price stays what the patient pays
      (the plan's extraction tariff, else the settings extraction tariff); the doctor share comes from the «نسج سخت 1» fees. A day whose extractions
      were already recorded as «EXT IMPLANT» keeps that work, its recorded units, amounts and shares (getExtractionServiceForDay).
   #4 a surgery section with nobody named (no surgeon on the session, no assistant) = the default surgeon: settings «جراح», else دکتر علوی‌کیا (getDefaultSurgeon).
   #5 pontic: clinic income; the doctor gets only the share the manager sets in the share table (default 0; every other pontic fee goes, convertSharesAndPricesToToman).
   #6 «سایر خدمات» of a surgery session: one invoice line per row (service by its name, else «متفرقه»; the row's amount; its count and doctor), and the
      patient's balance owes the rows of a surgery not finished yet (after the finish the surgery difference holds them).
   #13 doctor shares and the service prices still at the Excel rial seed values: once ÷10 (convertSharesAndPricesToToman), then the automatic invoices are built again with
      today's shares (applyTomanSharesOnce, the manager's «اعمال تعرفه و سهم امروز» over every day). ---------- */
const EXTRACTION_SERVICE = 'نسج سخت 1', OLD_EXTRACTION_SERVICE = 'EXT IMPLANT', DEFAULT_SURGEON_NAME = 'دکتر علوی‌کیا', PONTIC_SERVICE = 'پوینتیک', MISC_SERVICE = 'متفرقه';

/* #2: the service of the extractions of a plan's day */
async function getExtractionServiceForDay(db, plan, day) {
  try { if (!(day >= await getWorkLinkStartDay(db))) return OLD_EXTRACTION_SERVICE; /* a day before the work identities: as it was */ await initInvoiceLinkColumns(db);
    const c = normalizeName(OLD_EXTRACTION_SERVICE), LG = await loadWorkUnits(db, plan, day);
    if (Object.entries(LG).some(([wk, W]) => !String(wk).includes(EXT_IMPLANT_KEY_PART) && Object.values(W || {}).some(u => u && u.wkc === c))) return OLD_EXTRACTION_SERVICE; /* an EXT IMPLANT work (.ei) is not an extraction */
    const ids = new Set((await db.prepare('SELECT id, name FROM fin_svc').all()).results.filter(x => normalizeName(x.name) === c).map(x => x.id));
    const V = (await db.prepare('SELECT lines, m1a FROM fin_inv WHERE plan=? AND day=? AND cr IS NULL').bind(String(plan), String(day)).all()).results;
    for (const v of V) { const m = v.m1a ? parseJsonOr(v.m1a, null) : null; const L = [].concat(parseJsonOr(v.lines, []) || [], m && Array.isArray(m.lines) ? m.lines : []);
      if (L.some(z => z && !String(z.wkb || '').includes(EXT_IMPLANT_KEY_PART) && !String(z.wk || '').includes(EXT_IMPLANT_KEY_PART) && (z.wkc === c || ids.has(z.svc)))) return OLD_EXTRACTION_SERVICE; }
    return EXTRACTION_SERVICE; } catch (e) { console.error('td2 ext', e && e.message); return OLD_EXTRACTION_SERVICE; } }
/* the extraction tariff of the settings (what the plan form prices an extraction at) */
async function readExtractionTariff(db) { try { const s = await readSettings(db); return parseSettingsPrice((((s || {}).prices || {}).ext || {}).price) || ''; } catch (e) { return ''; } }
