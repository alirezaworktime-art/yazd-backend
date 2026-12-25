/* the first day of the linked-work invoice rules, and the invoice columns they need */
/* audit2 M1 review: the first day of the new rules (kv «m1from», set once). Days before it keep the old rules (a person's form stops the automatic
   invoice; prosthesis log rows bill as before), so a rebuild never changes a day recorded under the old code.
   audit2 money W3: it is the day AFTER this release first ran — on the release day itself forms and automatic invoices were already saved under the old
   code (no work links), so that whole day stays under the old rules (a link-less form of that day is never read as «holds nothing»). */
async function getWorkLinkStartDay(db) {
  const nx = addDays(1, tehranDay()); try { let v = await kvGet(db, 'm1from'); if (!isDay(v)) { await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('m1from', nx, Date.now()).run(); v = await kvGet(db, 'm1from'); } return isDay(v) ? v : nx; } catch (e) { return nx; }
}
/* audit2 M1 review: fin_inv.cov — on a person's form that replaced an automatic invoice, the automatic lines the person reviewed ({svc,id,qty}); additive, idempotent */
let INVOICE_LINK_COLUMNS_READY = false;
async function initInvoiceLinkColumns(db) { if (INVOICE_LINK_COLUMNS_READY) return; await initFinance(db); try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN cov TEXT').run(); } catch (e) { }
  /* audit2 money R2: m1a — on an automatic invoice that rebuildAutoInvoice reduced or voided because of a person's form, the invoice as it was recorded before
     ({by:[the person's invoice ids], xv: voided by rebuildAutoInvoice, lines, discC, discD, parts, note, pfile}); on a person's form that replaced the automatic invoice
     in place, that invoice ({self:1, ...}). Voiding the person's form restores it from here (voidInvoice). gdT — the consultant's global discount (pk1) the
     invoice holds, written by pk1 and carried by a person's save; additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN m1a TEXT').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN gdT INTEGER').run(); } catch (e) { }
  /* audit2 money R6 (A): rt — on a person's in-place form (cov), the identities (tooth / day work) of its lines that were no current work of the day when
     the line was saved and are no cover row of the form (a corrected tooth number typed over a cover row); see saveInvoice / rebuildAutoInvoice; additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN rt TEXT').run(); } catch (e) { }
  /* audit2 money W1 (work link, owner): fr — on a person's form, the works the person removed on purpose as free ([{wk, qty, wkn}]); wkw — the lasting
     warnings rebuildAutoInvoice writes on a person's form (a linked work that is gone, or more units held than were done); additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN fr TEXT').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN wkw TEXT').run(); } catch (e) { }
  /* td2 #8: cd — the 5% cash discount an automatic invoice holds inside its clinic discount ({a: amount, b: the surgery amount it was taken of, p: %});
     written by saveInvoice, carried by a person's save; additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN cd TEXT').run(); } catch (e) { }
  /* sid — the sendId of the form that saved the invoice last (the same form sent again is no other person's change); additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN sid TEXT').run(); } catch (e) { }
  /* cr — an invoice of the difference a correction inside the closed period made (session-correction-books.js: {day, n, was, now}); additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN cr TEXT').run(); } catch (e) { }
  await initWorkUnitTables(db); /* audit2 money W8: the per-unit price ledger (backup / import / initBackupSchema) */
  INVOICE_LINK_COLUMNS_READY = true; }
