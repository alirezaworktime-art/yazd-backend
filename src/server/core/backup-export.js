/* the full JSON backup of the database */
/* every table, those of the two retired sections too (oc_plan, lf_case, lf_img and the oc_ tables in the list below): their rows stay in every backup */
async function backupAll(db) {
  const q = sql => db.prepare(sql).all().then(r => r.results);
  const [plans, kv, items, moves, tasks, pays, labs, appts] = await Promise.all([q('SELECT * FROM plans'), q("SELECT k, v, t FROM kv WHERE k NOT LIKE 'sid:%'"), q('SELECT * FROM inv_items'), q('SELECT * FROM inv_moves'), q('SELECT * FROM tasks'), q('SELECT * FROM pays'), q('SELECT * FROM labs'), q('SELECT * FROM appts')]);
  const [exp, cash, att, rxlog, wb, refunds, users, intake, events] = await Promise.all(['exp', 'cash', 'att', 'rxlog', 'wb', 'refunds', 'users', 'intake', 'events'].map(t => q('SELECT * FROM ' + t))); const FX5F = await readFilesPart(db, '', BACKUP_FILE_BYTES_LIMIT), files = FX5F.rows; const audit = await q('SELECT * FROM audit').catch(() => []);
  const L2T = {}; for (const t of ['lab_dept', 'lab_proc', 'lab_wt', 'lab_step', 'lab_ret', 'lab_file']) { try { L2T[t] = await q('SELECT * FROM ' + t); } catch (e) { L2T[t] = []; } }
  await initFinance(db); const FINT = {}; for (const t of Object.keys(FINANCE_TABLE_COLUMNS)) FINT[t] = await q('SELECT * FROM ' + t);
  const INV2T = {}; for (const t of ['inv_sup', 'inv_cnt', 'inv_budget', 'inv_po', 'inv_po_line', 'lab_acct', 'lab_plist', 'lab_box', 'lab_inv', 'lab_pay', 'inv_asset', 'inv_asset_log', 'inv_kit', 'inv_kitlog', 'inv_loan', 'inv_cset', 'xl_work', 'fx_note', 'oc_clinic', 'oc_work', 'oc_pay', 'oc_pat', 'oc_ses', 'oc_pros', 'lab_ev']) { try { if (t.startsWith('oc_')) await initOtherClinicPatients(db); if (t === 'fx_note') await initNotesTable(db); if (t.startsWith('oc_')) await initOtherClinicTables(db); if (t === 'lab_ev' || t === 'lab_acct') await initLabSupervisionTables(db); INV2T[t] = await q('SELECT * FROM ' + t); } catch (e) { INV2T[t] = []; } }
  let code = null;
  if (typeof CODE !== 'undefined') {
    const f = Object.assign({}, CODE.files), bin = {};
    if (typeof ASSETS !== 'undefined') {
      f['site/index.html'] = ASSETS['/'].d;
      for (const k of Object.keys(ASSETS)) if (ASSETS[k].b) bin['site' + k] = ASSETS[k].d; else if (k !== '/' && k !== '/index.html') f['site' + k + (k.includes('.') ? '' : '.html')] = ASSETS[k].d;
      // a ready-to-paste server file for a new Cloudflare account (site + API; import key empty; no backup key)
      f['worker_core.js'] = '/* implant-plan API + site — Cloudflare Worker (D1 binding: DB) */\n' + (CODE.files['src/hashes.js'] || '') + "const IMPORT_KEY='';\nconst SENDER='sender@example.com';\n" + (CODE.files['src/defaults.js'] || '') + 'const ASSETS=' + JSON.stringify(ASSETS) + ';\n' + (CODE.files['src/main.js'] || '');
    }
    code = { files: f, bin };
  }
  const r = { ok: true, at: nowIso(), app: 'implant-plan', tables: Object.assign({ plans, kv, inv_items: items, inv_moves: moves, tasks, pays, labs, appts, exp, cash, att, rxlog, wb, refunds, users, files, intake, events, audit }, FINT, INV2T, L2T), filesNext: FX5F.next, code };
  try { await initOtherClinicPlans(db); r.tables.oc_plan = (await db.prepare('SELECT * FROM oc_plan').all()).results; } catch (e) { r.tables.oc_plan = []; }
  try { await initDeletedFilesTables(db); r.tables.m33_log = (await db.prepare('SELECT * FROM m33_log').all()).results; } catch (e) { r.tables.m33_log = []; } /* fa1 I: the permanent record of full deletes */
  try { await initLabCaseTables(db); if (r && r.tables) { r.tables.lf_case = (await db.prepare('SELECT * FROM lf_case').all()).results; r.tables.lf_img = (await db.prepare('SELECT * FROM lf_img').all()).results; } } catch (e) { } /* lf1 */
  /* audit2 #9: every other table of the real schema too (fin_share, lab_fac, surg_snap, ... and any later one), all columns (SELECT *). The big ones share ONE file budget
     with the patient files above: lab file chunks and the 30-day trash (m33_trash, whose snapshots carry images) take only what the files left; the rest is paged
     with part 'fchunk' / 'trash' from fchunkNext / trashNext ('^' = from the start). */
  await initBackupSchema(db); const ALL = await getTableColumns(db, true);
  for (const t of Object.keys(ALL)) { if (r.tables[t] || t === 'kv' || t === 'files' || t === 'lab_fchunk' || t === 'm33_trash') continue; try { r.tables[t] = await q('SELECT * FROM ' + t); } catch (e) { console.error('backup ' + t, e && e.message); } }
  let left = BACKUP_FILE_BYTES_LIMIT - files.reduce((a, x) => a + String(x.data ?? '').length, 0);
  if (ALL.lab_fchunk) { const C = await readBackupFileChunks(db, '', left, true); r.tables.lab_fchunk = C.rows; r.fchunkNext = C.next; left -= C.size; }
  if (ALL.m33_trash) { const C = await readBackupTrashRows(db, '', left, true); r.tables.m33_trash = C.rows; r.trashNext = C.next; }
  return r;
}
/* audit2 #9: the schema a restore needs before its rows go in — every table and added column (schema only: no one-time data migration whose kv flag would then skip the restored rows) */
async function initBackupSchema(db) {
  for (const f of [initFinance, initOtherClinicTables, initOtherClinicPatients, initOtherClinicPlans, initLabOfficeTables, initLabLedgerTables, initLabSupervisionTables, initScrewResinProcess, initDayWorkTable, initNotesTable, initDeletedFilesTables, initUserRolesColumn, initSessionSnapshotTable, initDoctorShares, initLabCaseTables, initAppointmentReferralColumns, initPaymentMethodColumn, initInvoiceLinkColumns /* audit2 M1 review: fin_inv.cov */, initPaymentHistory /* payment corrections: pays.ed, pays.grp, pay_hist, joint_pay */, initUncoverShareRecords /* td4: the uncovery-share records (one per base and life) */]) { try { await f(db); } catch (e) { console.error('bkInit', f.name, e && e.message); } }
  for (const [t, c] of [['pays', 'meth'], ['pays', 'acct'], ['pays', 'payee'], ['pays', 'ctype'], ['pays', 'xnote'], ['pays', 'xok'], ['pays', 'xokby'], ['lab_acct', 'ext']]) { try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN ${c} TEXT`).run(); } catch (e) { } }
}
/* audit2 #9: lab file chunks in (fid, i) order up to a size budget; next = the cursor of the last chunk taken when more are left (backup part 'fchunk' goes on from it).
   strict (the main backup): nothing past the budget, not even a first chunk; when nothing was taken but chunks are left, next = '^' (from the start). */
async function readBackupFileChunks(db, after, budget, strict) {
  after = after === '^' ? '' : String(after || ''); const [af, ai] = after.split('|'), fid = af || '', i0 = after ? Number(ai) || 0 : -1;
  const meta = (await db.prepare('SELECT fid, i, LENGTH(d) n FROM lab_fchunk WHERE fid>? OR (fid=? AND i>?) ORDER BY fid, i').bind(fid, fid, i0).all()).results, take = []; let sum = 0, next = '';
  for (const m of meta) { if ((take.length || strict) && sum + (Number(m.n) || 0) > budget) { const l = take[take.length - 1]; next = l ? l.fid + '|' + l.i : (after || '^'); break; } take.push(m); sum += Number(m.n) || 0; }
  const rows = []; for (const m of take) { const x = await db.prepare('SELECT * FROM lab_fchunk WHERE fid=? AND i=?').bind(m.fid, m.i).first(); if (x) rows.push(x); }
  return { rows, next, size: sum };
}
/* audit2 #9: the 30-day trash rows in id order within the same kind of budget (LENGTH(data) is the deleted file's snapshot); part 'trash' pages the rest */
async function readBackupTrashRows(db, after, budget, strict) {
  after = after === '^' ? '' : String(after || '');
  const meta = (await db.prepare('SELECT id, LENGTH(data) n FROM m33_trash WHERE id>? ORDER BY id').bind(after).all()).results, take = []; let sum = 0, next = '';
  for (const m of meta) { if ((take.length || strict) && sum + (Number(m.n) || 0) > budget) { next = take.length ? take[take.length - 1] : (after || '^'); break; } take.push(m.id); sum += Number(m.n) || 0; }
  const rows = []; for (let i = 0; i < take.length; i += 50) { const ids = take.slice(i, i + 50); rows.push(...(await db.prepare(`SELECT * FROM m33_trash WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results); }
  return { rows, next, size: sum };
}
