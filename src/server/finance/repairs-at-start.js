/* money repairs that run once per server start or once per database */
/* once per start: the recorded automatic invoices get the doctors' shares by the current rules (nothing to do without such an invoice) */
async function scheduleDoctorShareRebuild(db) { if (SHARE_REBUILD_SCHEDULED) return; SHARE_REBUILD_SCHEDULED = true;
  try { if (!(await isShareRebuildDone(db))) { let n = 0; try { const x = await db.prepare("SELECT count(*) AS n FROM fin_inv WHERE by='خودکار' AND st='ok'").first(); n = Number(x && x.n) || 0; } catch (e) { n = 0; }
    if (!n) { SHARE_REBUILD_STARTED = true; await db.batch([kvSet(db, 'td1rsAuto', JSON.stringify({ at: nowIso(), st: 'empty' }))]); } else { console.log('td1 reshare auto: scheduled'); setTimeout(() => { rebuildDoctorSharesOnce(db).catch(() => { }); }, 20000); } } } catch (e) { SHARE_REBUILD_SCHEDULED = false; console.error('td1 reshare auto check (tried again on the next request)', e && e.message); } }
/* once per start: the surgeon-day fees are applied, then the automatic invoices rebuilt */
async function scheduleSurgeonFeeUpdate(db) { if (SHARE_UPDATE_SCHEDULED) return; SHARE_UPDATE_SCHEDULED = true;
  try { if (await kvGet(db, 'td2feeApply')) { const v = parseJsonOr(await kvGet(db, 'td2rs'), null); if (!(v && v.st === 'done') && !(v && v.st === 'empty')) { const x = await db.prepare("SELECT count(*) AS n FROM fin_inv WHERE by='خودکار' AND st='ok'").first(); if (!(Number(x && x.n) > 0)) await db.batch([kvSet(db, 'td2rs', JSON.stringify({ at: nowIso(), st: 'empty' }))]); else setTimeout(() => { rebuildInvoicesOnce(db).catch(() => { }); }, 25000); } } else { let n = 0; try { const x = await db.prepare("SELECT count(*) AS n FROM fin_inv WHERE by='خودکار' AND st='ok'").first(); n = Number(x && x.n) || 0; } catch (e) { n = 0; }
    if (!n) { SHARE_UPDATE_STARTED = true; INVOICE_REBUILD_STARTED = true; await db.batch([kvSet(db, 'td2feeApply', JSON.stringify({ at: nowIso(), st: 'empty' })), kvSet(db, 'td2rs', JSON.stringify({ at: nowIso(), st: 'empty' }))]); } else { console.log('td2 fee apply: scheduled'); setTimeout(() => { applyTomanSharesOnce(db).catch(() => { }); }, 25000); } } }
  catch (e) { SHARE_UPDATE_SCHEDULED = false; console.error('td2 fee apply check', e && e.message); } }

/* M1: one-time repair — manual payment vouchers (recordMoneyMovement t:'pay', src 'pay', no pays row) voided by syncVouchers come back as src 'mpay' */
async function restoreManualPaymentVouchers(db) {
  if (await kvGet(db, 'sec6a')) return;
  await initFinance(db);
  const { results } = await db.prepare(`SELECT id, st FROM fin_doc WHERE src='pay' AND COALESCE(sig,'')='' AND COALESCE(by,'')<>'خودکار' AND (COALESCE(ref,'')='' OR ref NOT IN (SELECT id FROM pays)) AND (st='ok' OR (st='void' AND vby='سیستم' AND vnote='رکورد اصلی حذف شد'))`).all();
  const ops = [];
  for (const d of results) {
    ops.push(db.prepare(`UPDATE fin_doc SET src='mpay', st='ok', vby=NULL, vat=NULL, vnote=NULL WHERE id=?`).bind(d.id), db.prepare('UPDATE fin_line SET live=1 WHERE doc=?').bind(d.id));
  }
  if (results.length) ops.push(db.prepare('INSERT INTO audit (at,user,role,action,target,info,ip) VALUES (?,?,?,?,?,?,?)').bind(nowIso(), 'سیستم', 'system', 'sec6', '', JSON.stringify({ note: 'سندهای پرداخت دستی که همگام‌سازی باطل کرده بود برگردانده شد', n: results.length, restored: results.filter(d => d.st === 'void').length }), ''));
  for (let i = 0; i < ops.length; i += 100) await db.batch(ops.slice(i, i + 100));
  await kvSet(db, 'sec6a', nowIso()).run();
}
