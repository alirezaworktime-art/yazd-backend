/* the service row and the price of a work line, also when the catalog changed since it was recorded */
/* a work line whose price is typed (not the service tariff) — never covered by another work's units (coverSiblingWorks okJ) */
/* audit2 money W20 (owner policy P6): the service / brand of a work changed in the session (an implant's brand, …) while a person's form line still bills
   its recorded unit with the old service — the line is not changed (its recorded amount and share stay), but the form, the automatic invoice and
   suggestInvoice say so with both services and the difference to today's tariff of the new one, until the line is saved again with the work's service.
   z: the form line, U: the recorded units it holds, w: the work's line now (svc, wkc), SN: {svc id: name}, SP: {svc id: tariff}. A unit the form itself
   recorded first (src «form») counts only when its work code differs (the accountant may bill a work with another service on purpose — W1). The same when
   the implant was corrected to another kind on the same service row (isUnitOfLineKind), as long as the line bills the amount recorded for the old kind. */
const formatRialAmount = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬').replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]) + ' ریال';
const getImplantKindLabel = x => SPECIAL_IMPLANT_KIND_LABELS[(x && x.kd) || ''] || 'ایمپلنت معمولی';
function getServiceChangeWarning(z, U, w, SN, SP) { if (!z || !w || !z.svc || !w.svc) return '';
  if (z.svc === w.svc) { const R = (U || []).filter(u => u && u.svc === z.svc && Number(u.n) >= 1), o = R.find(u => !isUnitOfLineKind(u, w)), q = parseQuantity(z.qty) || 1, a = Number(z.amt) || 0, d = getNewUnitPrice(w, w.svc, SP) * q - a;
    if (!o || !d || R.length !== q || R.reduce((t, u) => t + (Number(u.amt) || 0), 0) !== a) return '';
    return '«' + (w.wkn || z.wkn || '') + '»: نوع ایمپلنت این کار در جلسه از «' + getImplantKindLabel(o) + '» به «' + getImplantKindLabel(w) + '» عوض شده، ولی ردیف صورتحساب دستی هنوز ' + formatRialAmount(a) + ' حساب می‌کند (با تعرفه‌ی نوع تازه '
      + formatRialAmount(Math.abs(d)) + (d > 0 ? ' بیشتر' : ' کمتر') + ' می‌شود) — قیمت ردیف را پاک و دوباره ذخیره کنید'; }
  const o = SN[z.svc] || '', n = SN[w.svc] || ''; if (!n || o === n) return '';
  if (!(U || []).some(u => u && u.svc === z.svc && (String(u.src || '') !== 'form' || (!!u.wkc && !!w.wkc && u.wkc !== w.wkc)))) return '';
  const q = parseQuantity(z.qty) || 1, d = Math.round((Number(SP[w.svc]) || 0) * q) - (Number(z.amt) || 0);
  return '«' + (w.wkn || z.wkn || '') + '»: خدمتِ این کار در جلسه از «' + o + '» به «' + n + '» عوض شده، ولی ردیف صورتحساب دستی هنوز «' + o + '» را با ' + formatRialAmount(z.amt) + ' حساب می‌کند'
    + (d ? ' (با تعرفه‌ی امروز «' + n + '» ' + formatRialAmount(Math.abs(d)) + (d > 0 ? ' بیشتر' : ' کمتر') + ' می‌شود)' : '') + ' — ردیف را اصلاح و دوباره ذخیره کنید'; }
/* td1 #15: a plan-tariff price (tp) is no typed price — the line is priced by the unit ledger like any other */
/* td1 #15 (merge): the price of a NEW unit of work s (its suggestion line) on service sv — the patient's plan tariff when the line carries one (tp),
   else today's list price; every path that records a new unit (automatic invoice, cover, a person's form) uses it, so they agree */
const getNewUnitPrice = (s, sv, SVP) => s && s.tp && s.svc === sv && (Number(s.price) > 0 || s.lg /* a base of All on X «لانگ» beyond the plan's price: 0 */) ? Math.round(Number(s.price)) : (Number(SVP[sv]) || 0);
const hasTypedPrice = l => !!l && (!!l.shOnly /* td4 #8: a share-only line has no amount */ || (!l.tp && ((l.price !== undefined && l.price !== '' && l.price !== null) || /#pk4:amt=/.test(String(l.why || '')))));
async function resolveWorkServices(db, r, plan, day) {
  const L = Array.isArray(r.lines) ? r.lines : []; r.wkMiss = [];
  try { if (L.some(l => l && l.wkc)) {
    const SV = (await db.prepare('SELECT id, name, active FROM fin_svc').all()).results, byId = {}; SV.forEach(s => { byId[s.id] = s; });
    const act = c => SV.find(s => Number(s.active) === 1 && normalizeName(s.name) === c) || null, on = s => !!s && Number(s.active) === 1;
    let map = {}; try { map = JSON.parse((await kvGet(db, 'wkcsvc')) || '{}') || {}; } catch (e) { map = {}; } let mch = false;
    const V = (await db.prepare(`SELECT by, st, lines, m1a FROM fin_inv WHERE plan=? AND day=? ORDER BY CASE WHEN st='ok' AND by='خودکار' THEN 0 ELSE 1 END, no DESC`).bind(String(plan), day).all()).results;
    const RA = [], RP = []; V.forEach(v => { const m = v.m1a ? parseJsonOr(v.m1a, null) : null; if (v.by === 'خودکار') RA.push(...(parseJsonOr(v.lines, []) || [])); if (m && Array.isArray(m.lines)) RA.push(...m.lines); if (v.by !== 'خودکار' && v.st === 'ok') RP.push(...(parseJsonOr(v.lines, []) || [])); });
    const LG = await loadWorkUnits(db, plan, day); /* audit2 money W8: the unit ledger is the record of a work's service */
    L.forEach(l => { if (!l || !l.wkc) return; const cur = act(l.wkc), U = Object.values(LG[l.wk] || {}).filter(u => u.wkc === l.wkc && u.svc && byId[u.svc]).sort((a, b) => a.n - b.n);
      const z = U.length ? { svc: U[0].svc } : (LG[l.wk] ? null : RA.find(z => z && z.wk === l.wk && z.wkc === l.wkc && z.svc && byId[z.svc])); /* a day recorded before the ledger: its recorded line */
      /* audit2 money W9: the ACTIVE row a unit the ledger does not have is billed on (production's lookup: the active row of the name, the active row
         of the kv entry, the active Korean fallback; then the active row a live person's form gave the work) — also when the work's recorded units keep
         another row (a replaced row: the old row deactivated, a new active row of the same name added) */
      const pf = RP.find(y => y && y.wk === l.wk && y.svc && byId[y.svc]), nw = cur || (map[l.wkc] && on(byId[map[l.wkc]]) ? byId[map[l.wkc]] : null) || (l.wkf ? act(l.wkf) : null); /* W25: never the row a person's form gave the work (D2) */
      let s = z ? byId[z.svc] : nw, bor = false; if (!s && pf) s = byId[pf.svc];
      /* audit2 money W15 (verifier D1 / R3; design point 2): an assistant's extraction work no active row resolves, whose tooth was recorded on a SIBLING
         work (same session, another assistant — the tooth was given to this person): the recorded unit follows its tooth here (rebuildAutoInvoice), so the work keeps
         the service that unit was recorded with (an inactive row: wkna — only recorded units are billed, never a new one) instead of leaving the day as
         «never recorded» and losing the recorded unit */
      if (!s && l.wkt && stripAssistantFromWorkId(l.wk) !== String(l.wk)) { const T = String(l.wkt).split(',').filter(Boolean), has = u => T.includes(String(u.tt || '')) || (!u.tt && String(u.t || '').split(',').some(t => T.includes(t)));
        const y = Object.keys(LG).sort().filter(j => j !== l.wk && stripAssistantFromWorkId(j) === stripAssistantFromWorkId(l.wk)).map(j => Object.values(LG[j]).filter(u => Number(u.n) >= 1 && u.wkc === l.wkc && u.svc && byId[u.svc] && has(u)).sort((a, b) => a.n - b.n)[0]).find(Boolean);
        if (y) { s = byId[y.svc]; bor = true; } }
      if (cur && map[l.wkc] !== cur.id) { map[l.wkc] = cur.id; mch = true; }
      if (!s) { l.svc = ''; return; } l.svc = s.id; l.name = s.name; if (!cur || cur.id !== s.id) l.wkv = z || bor ? 1 : 2; if (!on(s) || !nw) l.wkna = 1; /* audit2 money W25 (verifier round 24, D2; production parity): no ACTIVE row of the work's own service (name, kv entry, Korean fallback) — only its recorded units are billed, a new unit stays off the automatic invoice with the lasting warning, even on an active row a person's form or an old record gave it */
      l.wkcur = cur ? cur.id : ''; if (nw && nw.id !== s.id) { l.wkns = nw.id; l.wknv = !cur || cur.id !== nw.id ? 2 : 0; } });
    if (mch) await kvSet(db, 'wkcsvc', JSON.stringify(map)).run();
  } } catch (e) { console.error('wkSvcFix', e && e.message); }
  L.forEach(l => { if (l) delete l.wkf; });
  r.wkMiss = L.filter(l => l && l.wkc && !l.svc).map(l => ({ wk: l.wk, wkn: l.wkn || l.name || '', qty: Number(l.qty) || 0 }));
  if (r.wkMiss.length) { console.error('wkSvcFix: works without a service row', plan, day, r.wkMiss.map(m => m.wkn).join(' / ')); r.lines = L.filter(l => !(l && l.wkc && !l.svc)); }
}
