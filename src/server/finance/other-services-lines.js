/* «سایر خدمات» typed in the day's surgery sessions: one line per priced row, for the doctor who did it */
async function addOtherServiceLines(db, req, r) {
  try { const day = isDay(req.day) ? req.day : tehranDay(); if (!(day >= await getWorkLinkStartDay(db))) return; /* a day before the work identities: as it was */
    const o = await getRow(db, req.id); if (!o) return; const sg = parseJsonOr(o.surg, {}) || {}, S = (sg.sessions || []).filter(x => x && !x.arc && Array.isArray(x.oth) && x.oth.length && tehranDay(x.at) === day); if (!S.length) return;
    const s = await readSettings(db), h = (parseJsonOr(o.data, {}) || {}).h || {};
    const [sv, pe] = await db.batch([db.prepare('SELECT * FROM fin_svc WHERE active=1'), db.prepare('SELECT * FROM fin_payee WHERE active=1')]);
    const byName = n => sv.results.find(x => normalizeName(x.name) === normalizeName(n)), payee = n => { const k = normalizeName(n); return k ? pe.results.find(p => normalizeName(p.name) === k || (k.length > 3 && (normalizeName(p.name).includes(k) || k.includes(normalizeName(p.name))))) : null; };
    for (const ses of S) { const sk = getSurgerySessionKey(ses), X = Array.isArray(ses.othx) ? ses.othx : [];
      ses.oth.slice(0, 20).forEach((x, i) => { const t = String((x && x.t) || '').trim(), amt = Math.round(Number(x && x.amt) || 0); if (!t || !(amt > 0)) return; /* a row without an amount is free: nothing to bill */
        const xx = X[i] && typeof X[i] === 'object' ? X[i] : {}, n = otherServiceCount(xx);
        const nm = (t.startsWith(SURGICAL_GUIDE_LABEL) && byName(SURGICAL_GUIDE_SERVICE) ? SURGICAL_GUIDE_SERVICE : byName(t) ? byName(t).name : MISC_SERVICE), x0 = byName(nm), q = x.u || amt % n === 0 ? n : 1; /* td4 #5: a unit-priced row: n × the typed amount; an older row: its total split when it divides */
        const who = payee(xx.doc) || payee(ses.by) || payee(s.surgeon) || payee(DEFAULT_SURGEON_NAME) || payee(h.doc);
        r.lines.push({ svc: x0 ? x0.id : '', name: x0 ? x0.name : nm, qty: q, price: x.u ? amt : amt / q, tp: 1 /* the amount typed on the surgery day, priced like a plan tariff */, payee: who ? who.id : '',
          why: 'سایر خدمات: ' + trimToLength(t, 60) + (q !== n ? ' (' + n + ' عدد)' : '') + (Array.isArray(xx.teeth) && xx.teeth.length ? ' (' + xx.teeth.slice(0, 16).join('، ') + ')' : ''), wkb: sk + '.o' + i, wkp: normalizeName(xx.doc || ses.by || ''), wkc: normalizeName(nm) }); }); }
  } catch (e) { console.error('td2 oth', e && e.message); } }

/* #6 «سایر خدمات»: a line is one of them by its work id (…@<session>.o<row>) */
const isOtherServiceLine = l => !!l && /@S[0-9a-z]+\.o\d+(#\d+)?$/.test(String(l.wk || ''));

/* td4 #5 (owner, 2026-12-21): the amount typed in a row is the price of ONE unit (row.u = 1), the row costs count × amount (count = the row's «تعداد»
   in othx, else its teeth, else 1). A row saved before td4 has no u: its amount stays the whole cost (old sessions bill as before). The patient cost, the
   balance and the invoice line all use this rule. */
const otherServiceCount = x => Math.max(1, Math.min(99, Number(x && x.n) || (x && Array.isArray(x.teeth) ? x.teeth.length : 0) || 1));
const otherServiceRowTotal = (row, x) => { const a = Math.max(0, Math.round(Number(row && row.amt) || 0)); return row && row.u ? a * otherServiceCount(x) : a; };
/* the rows of the sessions after the last finish (a surgery not finished): owed now; the finish puts them in the surgery difference */
function sumPendingOtherServices(sg) { const f = String((sg && sg.finishedAt) || ''); let a = 0;
  for (const x of ((sg && sg.sessions) || [])) { if (!x || x.arc || !Array.isArray(x.oth) || !(String(x.savedAt || x.at || '') > f)) continue; const X = Array.isArray(x.othx) ? x.othx : []; x.oth.slice(0, 20).forEach((y, i) => { a += otherServiceRowTotal(y, X[i]); }); } return a; }
