/* the price a fixture of a group added in the settings is recorded with on the surgery day */
/* The plan's own tariff of the group comes first; without it the fixture keeps the tariff it was counted with (m.gp, toman): the page's, else the settings of today, so a later change of the
   settings moves no recorded amount. A correction keeps the price of a fixture whose group stays. No tariff anywhere: nothing is saved, the fixture is never free or at another group's price */
async function setAddedGroupFixturePrices(db, o, ses, old, req) {
  const imp = (ses && typeof ses.imp === 'object' && ses.imp) || {}, K = Object.keys(imp).filter(k => imp[k] && isAddedGroupKey(imp[k].g)); for (const k of Object.keys(imp)) if (imp[k] && !K.includes(k)) delete imp[k].gp;
  if (!o || !K.length || req[SERVER_AMOUNTS_MARK]) return null;
  const s = await readSettings(db), TP = createPlanTariffLookup(parseJsonOr(o.data, {}) || {}), aox = listSelectedKeys((((ses.s || {}).aox) || {}).sel), miss = [];
  for (const k of K) { const m = imp[k], was = ((old && old.imp) || {})[k]; const sent = parseTariffAmount(m.gp); delete m.gp;
    if (TP('imp', 'bp:' + m.g) || aox.includes(k)) continue;
    const v = (was && was.g === m.g && parseTariffAmount(was.gp)) || (sent <= 1e10 ? sent : 0) || getGroupTariff(s, m.g); if (v) m.gp = v; else if (m.rs !== 'redo') miss.push([k, getImplantGroupName(s, m.g) || m.g]); }
  if (!miss.length) return null; const names = [...new Set(miss.map(x => x[1]))].join('، ');
  return { ok: false, error: 'گروه «' + names + '» تعرفه ندارد؛ جلسه ثبت نشد. دندان: ' + miss.map(x => x[0]).join('، ') + '. مشاور یا مدیر تعرفه‌ی این گروه را در تنظیمات بنویسد، بعد دوباره ثبت کنید.' };
}
