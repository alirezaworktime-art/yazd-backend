/* the identity (wk) of a recorded work and the link of an invoice line to it */
/* audit2 money W1 (owner decision): every line of a person's form on a day >= m1from is LINKED to one recorded work of that plan and day (wk), never
   guessed from its text. A work's identity: a day work by its own id (w:…), an implant by its tooth AND its session (t:16@key), any other work by its
   service and the recorded session / log row it comes from (s:svc@key — wkb, the session's own save time; never its doctor or its place in the list).
   audit2 money W3: on a day >= m1from suggestInvoice never merges works of two sessions (or two log rows) into one line, and the key is always part of the
   identity (never added only while a twin exists) — so correcting a session's doctor or tooth, adding or removing another session never renames the
   work of a session that is still there. Only a line with no key at all falls back to s:svc:payee. wkn: the Persian label (the page's list, warnings);
   two works with the same label get «(۲)», «(۳)» … in list order (the label is text only, never the identity) */
const hashText = v => { const s = String(v === undefined || v === null ? '' : v); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const getSurgerySessionKey = ses => 'S' + hashText((ses && (ses.savedAt || ses.at)) || (ses ? 'n' + ses.n : '')); /* a surgery session: its save time (kept by a correction, m42d) */
/* the surgery session («S…») whose work an invoice line bills */
const surgerySessionOfWork = wk => (/@(S[0-9a-z]+)/.exec(String(wk || '')) || [])[1];
function buildWorkLabel(l, pe) { const t = /\| دندان (\S+)/.exec(String(l && l.why || '')), p = (pe || []).find(x => x && x.id === l.payee), q = Number(l && l.qty) || 0;
  return (t ? 'دندان ' + t[1] + ' · ' : '') + String(l && l.name || '') + (/^w:/.test(String(l && l.wk || '')) ? ' · کار امروز' : '') + (p && p.kind !== 'clinic' ? ' · ' + p.name : '') + (q > 1 ? ' × ' + q : ''); }
/* audit2 money W7: on a day >= m1from a line looked up by a fixed service name carries wkc — that name, normalised (the kind of work); the «s:» part of
   its id is that code, never the fin_svc row, so deactivating, renaming or replacing a service row never renames a recorded work */
/* a zygoma / nasal / pterygoid fixture has its own tariff on the service of its brand: its work code (wkc) ends with «|kz» / «|kn» / «|kt», on the line, its recorded unit and
   its kept record. The work itself stays the tooth of its session, so a person's form that holds the tooth still holds it when another kind is recorded by a correction; a unit
   recorded for another kind (sameFixtureKind false) is not the price of this one, as when the brand's service changed */
const FIXTURE_KIND_MARK = '|k', getFixtureKind = c => (/\|k([znt])$/.exec(String(c || '')) || [])[1] || '', stripFixtureKind = c => String(c || '').replace(/\|k[znt]$/, '');
const sameFixtureKind = (u, w) => !u || !w || !w.wkc || getFixtureKind(u.wkc) === getFixtureKind(w.wkc);
const getWorkServiceCode = l => l && l.wkc ? 'c' + hashText(l.wkc) : String(l && l.svc || '');
function tagLinesWithWorkIds(lines, pe) { const L = lines || [], m = {}, nl = {}, ml = {};
  L.forEach(l => { if (!l) return; let k = l.ref ? String(l.ref) : ''; if (!k) { const t = getInvoiceLineIdentity(l); k = l.wkb ? (t || 's:' + getWorkServiceCode(l)) + '@' + l.wkb : t || 's:' + l.svc + ':' + (l.payee || ''); }
    m[k] = (m[k] || 0) + 1; if (m[k] > 1) k += '#' + m[k]; /* never two works with one id (two lines of one session and service: list order) */
    l.wk = k; l.wkn = buildWorkLabel(l, pe); nl[l.wkn] = (nl[l.wkn] || 0) + 1; delete l.wkb; });
  L.forEach(l => { if (!l || !(nl[l.wkn] > 1)) return; ml[l.wkn] = (ml[l.wkn] || 0) + 1; if (ml[l.wkn] > 1) l.wkn += ' (' + String(ml[l.wkn]).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]) + ')'; }); return lines; }
const parseQuantity = v => Math.max(0, Math.min(999, Number(String(v === undefined || v === null ? '' : v).replace(/[^\d.]/g, '')) || 0));
/* what one person's form holds: f(wk, qty, label, free) for each linked line and each free mark (a line without wk holds nothing) */
function forEachHeldWork(v, f) { (parseJsonOr(v && v.lines, []) || []).forEach((z, i) => { if (z && z.wk && z.svc && parseQuantity(z.qty) > 0) f(String(z.wk), parseQuantity(z.qty), z.wkn || z.name || '', 0, getLineHolderId(v && v.id, z, i)); });
  (parseJsonOr(v && v.fr, []) || []).forEach(z => { if (z && z.wk && parseQuantity(z.qty) > 0) f(String(z.wk), parseQuantity(z.qty), z.wkn || '', 1); }); }
/* audit2 money W5 (defect 2; owner rule: units billed = units done). A same-day correction that moves a held unit to another doer of the same
   session (an extraction tooth to another assistant, z.st.ext) leaves the person's form holding more units of the first work than were done (or a work
   that is gone) while the second work is new. Such extra units first COVER the free units of the sibling works — the same session and the same service
   (getSiblingWorkGroup: the key without its «.x…» doer part and «#n» twin number) — before anything goes on the automatic invoice: the count billed stays the count
   done, and the form is never touched (its recorded amount and doctor / assistant share stay frozen, fa1-d). It is never silent: every form whose extra
   units cover a sibling gets a lasting warning naming both works, so the accountant moves the line to the right doer (and share) through the «کار»
   list. A sibling whose price is typed (pk4 amount, guide …) is a different price basis: it is NOT covered — but it is not put on the automatic
   invoice either (that would bill it twice); it stays visible as unbilled with its own warning («refuse» path). Only «s:» works have a group
   (an implant's tooth change stays a gone / new work, as the owner decided in W1).
   W: {wk: units done}, H: {wk: units held by the live persons' forms, gone works too}, okJ(j): j may be covered. Returns {cov: {wk: units covered},
   mv: [{k, j, n, ok}], left: {wk: extra units nothing covers}} — deterministic (held works by key, siblings in the order of the day's works). */
const getSiblingWorkGroup = k => { const m = /^(s:[^@#]+@[^#]+?)(?:\.x[^#]*)?(?:#\d+)?$/.exec(String(k || '')); return m ? m[1] : ''; };
/* the form id of a ledger holder (a form line «id#key» or a free mark «f:id») */
const getFormIdOfHolder = h => String(h || '').replace(/^f:/, '').split('#')[0];
/* audit2 money W17 (verifier round 16, D1 / D2): the placement of the per-tooth units (placeUnitsByTooth) is ONE function. rebuildAutoInvoice runs
   it on the ledger before it bills; saveInvoice runs the SAME placement on a copy of the ledger with the person's form as it will be saved — so a form
   line is priced from the units it will really bill (D1: a held unit the form releases, its line relinked to the assistant who now does the tooth,
   follows its tooth to that assistant at its recorded amount and the line takes it — never today's tariff for a unit already recorded), and the
   cover of a held unit is read from the units each form really holds (D2). c: {TK: {wk: teeth now}, SQ: {wk: units done}, L0M: {wk: the work's line
   — payee, wkp, init, wkn, why}, isMiss(k), HF: collectFormUnitHolders of the live forms, FEE, DN: {} (numbers deleted in this rebuild), row(k, n) / del(k, n) /
   mark(k, u): the ledger writes (rebuildAutoInvoice: after the save; saveInvoice: none)}. LG is changed in place. Returns {HW: held units whose tooth left their
   work [{k, t, h, wkn}], HS: {k|n: holder}, CT, HWJ} — see rebuildAutoInvoice for the rules of each step. */
const stripWorkPerson = k => String(k).replace(/\.x[0-9a-z]+(?=(#\d+)?$)/, '');
/* audit2 money W23: the person + service of an assistant's per-tooth work, without its session («s:<code>@<session>.x<person>» → «s:<code>.x<person>») */
const getWorkServicePersonKey = k => { const m = /^(s:[^@#]+)@[^#]*?(\.x[0-9a-z]+)(?:#\d+)?$/.exec(String(k || '')); return m ? m[1] + m[2] : ''; };
/* audit2 money W28: the service code of a per-tooth work («s:<code>@…» → «s:<code>»; '' for any other work) — the record of a tooth is (service code, tooth) */
const getWorkServiceKey = k => { const m = /^(s:[^@#]+)@/.exec(String(k || '')); return m ? m[1] : ''; };
/* audit2 money W7 (fa1-d; a recorded work never depends on the service catalog): on a day >= m1from, after tagLinesWithWorkIds, the service row of every line with a
   work code (wkc) is chosen in this order — (1) the service its units were recorded with (W8: the unit ledger wk_unit, same id and code; a day recorded
   before the ledger: its recorded automatic line, the live automatic invoice first, then m1a / voided automatic invoices), even when the catalog's active
   row of that name is now another row (a replaced row) or none (deactivated / renamed): the recorded units keep their service, amount and share;
   (2) the ACTIVE row of the name; (3) the last row the code was found under (kv «wkcsvc») when that row is still ACTIVE (a renamed row); (4) the active
   fallback named by the line (wkf: the Korean brand row — production's rule); (5) the service a live person's form gave the work (the work stays a work
   that form holds; W25: only that — no unit is ever billed automatically on it, wkna). audit2 money W8 (production parity): a work is never billed automatically on an INACTIVE row it was never recorded with — an inactive
   row is no longer looked up by name or by the kv entry, and a line whose row is inactive gets wkna: only its recorded units are billed, a unit the
   ledger does not have stays off the invoice with the lasting «never recorded» warning (rebuildAutoInvoice). audit2 money W9: when an ACTIVE row resolves for the
   work (step 2, 3, 4 or a form's active row) and it is not the recorded row, the line gets wkns (that row): a unit the ledger does not have is billed on
   it at today's tariff and share, on its own line (rebuildAutoInvoice), while the recorded units keep their own row, amount and share; only a work no active row
   resolves keeps its new units off the invoice (wkna, wkMiss). wkcur: the active row of the name (or none). A line whose row is not the active row of its name gets
   wkv (1: the recorded service kept, 2: another row used) — rebuildAutoInvoice writes a lasting Persian warning for it. A work nothing resolves is never dropped
   silently: it leaves the lines (nothing can bill it) and is listed in r.wkMiss (rebuildAutoInvoice's warning; the page shows it). */
/* audit2 money W15: the session part of an assistant's extraction work id («…@<session>.x<person>» → «…@<session>») */
const stripAssistantFromWorkId = k => String(k).replace(/\.x[0-9a-z]+(?=(#\d+)?$)/, '');
/* which recorded line is which: a day work by its own id, an implant by its tooth (rebuildAutoInvoice and the cover of a person's form) */
function getInvoiceLineIdentity(l) { if (!l) return ''; if (l.ref) return String(l.ref); const m = /\| دندان (\S+)/.exec(String(l.why || '')); return m ? 't:' + m[1] : ''; }
