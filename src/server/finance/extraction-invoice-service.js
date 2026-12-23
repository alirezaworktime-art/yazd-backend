/* ---------- td2b (owner, 2026-12-17) ----------
   #2 every extraction (surgery day, paper file) is the accounting service «نسج سخت 1» (not «EXT IMPLANT»); the price stays what the patient pays
      (the plan's extraction tariff, else the settings extraction tariff); the doctor share comes from the «نسج سخت 1» fees. A day whose extractions
      were already recorded as «EXT IMPLANT» keeps that work, its recorded units, amounts and shares (td2Ext).
   #4 a surgery section with nobody named (no surgeon on the session, no assistant) = the default surgeon: settings «جراح», else دکتر علوی‌کیا (td2Surg).
   #5 pontic: clinic income; the doctor gets only the share the manager sets in the share table (default 0; every other pontic fee goes, td2Fee).
   #6 «سایر خدمات» of a surgery session: one invoice line per row (service by its name, else «متفرقه»; the row's amount; its count and doctor), and the
      patient's balance owes the rows of a surgery not finished yet (after the finish the surgery difference holds them).
   #13 doctor shares and the service prices still at the Excel rial seed values: once ÷10 (td2Fee), then the automatic invoices are built again with
      today's shares (td2FeeApply, the manager's «اعمال تعرفه و سهم امروز» over every day). ---------- */
const TD2_EXT = 'نسج سخت 1', TD2_EXT_OLD = 'EXT IMPLANT', TD2_SURG0 = 'دکتر علوی‌کیا', TD2_PON = 'پوینتیک', TD2_MISC = 'متفرقه';

/* #2: the service of the extractions of a plan's day */
async function td2Ext(db, plan, day) {
  try { if (!(day >= await m1From(db))) return TD2_EXT_OLD; /* a day before the work identities: as it was */
    const c = normN(TD2_EXT_OLD), LG = await wkuGet(db, plan, day);
    if (Object.entries(LG).some(([wk, W]) => !String(wk).includes(EXI_K) && Object.values(W || {}).some(u => u && u.wkc === c))) return TD2_EXT_OLD; /* an EXT IMPLANT work (.ei) is not an extraction */
    const ids = new Set((await db.prepare('SELECT id, name FROM fin_svc').all()).results.filter(x => normN(x.name) === c).map(x => x.id));
    const V = (await db.prepare('SELECT lines, m1a FROM fin_inv WHERE plan=? AND day=?').bind(String(plan), String(day)).all()).results;
    for (const v of V) { const m = v.m1a ? parse(v.m1a, null) : null; const L = [].concat(parse(v.lines, []) || [], m && Array.isArray(m.lines) ? m.lines : []);
      if (L.some(z => z && !String(z.wkb || '').includes(EXI_K) && !String(z.wk || '').includes(EXI_K) && (z.wkc === c || ids.has(z.svc)))) return TD2_EXT_OLD; }
    return TD2_EXT; } catch (e) { console.error('td2 ext', e && e.message); return TD2_EXT_OLD; } }
/* the extraction tariff of the settings (what the plan form prices an extraction at) */
async function td2ExtP(db) { try { const s = await settings(db); return m14N((((s || {}).prices || {}).ext || {}).price) || ''; } catch (e) { return ''; } }
