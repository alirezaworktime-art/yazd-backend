/* the step types of a prosthesis session, with teeth, «مجدد» free, cement brand and amount */
/* prosthesis session: the step types of the paper file; teeth (abutment / pontic), «مجدد» free, cement brand, amount for accounting */
const PROSTHESIS_STEP_LABELS = { impr: 'قالب‌گیری ایمپلنت', crimpr: 'قالب‌گیری روکش دندانی', rscr: 'امتحان رزین پیچ‌شونده', rabt: 'امتحان رزین اباتمنت', deliv: 'تحویل روکش', cem: 'چسب مجدد', fix: 'اصلاح روکش', ng: 'قالب‌گیری نایت‌گارد', essix: 'قالب‌گیری Essix', pmma: 'قالب‌گیری PMMA', sgd: 'قالب‌گیری سرجیکال گاید', pmmail: 'قالب‌گیری PMMA ایمدیت لود', deliv2: 'تحویل مجدد روکش نهایی' };
const PROSTHESIS_STEPS_WITH_TEETH = { impr: 1, crimpr: 1, rscr: 1, rabt: 1, deliv: 1 }, CEMENT_BRANDS = { kerr: 'Kerr', gc: 'GC', pc: 'PC' };
const parsePositiveAmount = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 && n <= 1e13 ? n : 0; };
/* a typed session recorded by this version carries s.ar = 1 — stored once with the session, never set afterwards: what was billed and owed for an older
   session is not counted again. A session with the mark follows today's rules for its typed amount: the typed amount of a second delivery of the final
   crown is owed in the patient's file (owner, 22 Aban 1405: «تحویل مجدد روکش نهایی» = record + optional amount; the sheet says an empty amount adds
   nothing to the patient's account) — sessionAmountsOwed, owedNowAndLater */
const followsTypedAmountRules = s => !!s && Number(s.ar) === 1;
const sessionAmountOwedInFile = s => followsTypedAmountRules(s) && s.ty === 'deliv2' ? parsePositiveAmount(s.amt) : 0;
/* one typed amount for the abutments and the pontics of a session is the sum of two invoice lines (the pontic line carries the doctor's pontic share):
   divided in the ratio of the two lines at the list tariff (a line without a tariff: by units), each part at least 1 toman, the parts exactly the amount */
const splitTypedAmount = (amt, baseQty, basePrice, ponticQty, ponticPrice) => { const a = Math.round(Number(amt) || 0); if (!(ponticQty > 0) || a < 2) return [a, 0];
  let wb = baseQty * (Number(basePrice) || 0), wp = ponticQty * (Number(ponticPrice) || 0); if (!(wb > 0 && wp > 0)) { wb = baseQty; wp = ponticQty; }
  const p = Math.min(a - 1, Math.max(1, Math.round(a * wp / (wb + wp)))); return [a - p, p]; };
/* the two parts of a typed amount are worked out once, when the session is recorded, and kept with it (s.ap = [abutments, pontics]): a tariff changed afterwards never moves the
   lines of a recorded session. No s.ap: one line of the abutments (no pontic, a free repeat, a session recorded before) */
async function typedAmountParts(db, s) {
  const N = PROSTHESIS_STEP_SERVICES[s.ty] || [], units = r => Object.values(s.pt || {}).filter(v => v === r).length, np = units('p'); if (!N[1] || !s.amt || !np || (s.redo && !s.re2)) return {};
  const price = async name => { try { const v = await db.prepare('SELECT price FROM fin_svc WHERE name=?').bind(name).first() || await findRenamedStepService(db, name); return v ? Number(v.price) || 0 : 0; } catch (e) { return 0; } };
  const ap = splitTypedAmount(s.amt, Math.max(1, units('a')), await price(N[0]), np, await price(N[1])); return ap[1] ? { ap } : {};
}
/* a prosthesis session in the works of the invoices */
const prosthesisSessionKey = s => 'P' + hashText(s.at || s.dk || '');
const cleanToothRoles = pt => { const o = {}; if (pt && typeof pt === 'object') Object.keys(pt).slice(0, 40).forEach(k => { if (/^[UL][RL][1-8]$/.test(k) && (pt[k] === 'a' || pt[k] === 'p')) o[k] = pt[k]; }); return o; };
const describeToothRoles = pt => { const a = Object.keys(pt).filter(t => pt[t] === 'a'), p = Object.keys(pt).filter(t => pt[t] === 'p'); return (a.length ? 'پایه ' + a.join('، ') : '') + (a.length && p.length ? ' · ' : '') + (p.length ? 'پونتیک ' + p.join('، ') : ''); };
/* accounting: one line per typed session of the day (suggestInvoice makes the lines; saveInvoice puts the typed amount, or 0 for «مجدد», back) */
const PROSTHESIS_STEP_SERVICES = { impr: ['قالبگیری پایه', 'قالبگیری پوینتیک', 'قالبگیری مجدد پایه', 'قالبگیری مجدد پوینتیک'], deliv: ['تحویل پایه', 'تحویل پوینتیک', 'تحویل مجدد پایه', 'تحویل مجدد پوینتیک'], crimpr: ['قالبگیری روکش دندانی'], rscr: ['امتحان رزین'], rabt: ['امتحان رزین اباتمنت'], cem: ['چسب مجدد'], fix: ['اصلاحیه'], ng: ['قالبگیری نایت‌گارد'], essix: ['قالبگیری پایه ESSIX- PMMA'], pmma: ['قالبگیری پایه ESSIX- PMMA'], sgd: ['قالبگیری سرجیکال گاید'], pmmail: ['قالبگیری PMMA ایمدیت لود'], deliv2: ['تحویل پایه', 'تحویل پوینتیک', 'تحویل مجدد پایه', 'تحویل مجدد پوینتیک'] };
/* a service renamed in the catalog stays the service of its step: the row the name was last billed on (kv «wkcsvc»), while it is active — as resolveWorkServices reads it */
async function findRenamedStepService(db, name) { const id = (parseJsonOr(await kvGet(db, 'wkcsvc'), {}) || {})[normalizeName(name)]; return id ? db.prepare('SELECT id, name, price FROM fin_svc WHERE id=? AND active=1').bind(id).first() : null; }
/* the id of a service made here comes from its whole name: names that begin alike («قالبگیری …») are services of their own, never the row of the one made first */
const isStepServiceOfItsOwn = id => String(id || '').startsWith('svpk4-');
/* older: for a session recorded before a step service had an id of its own (no followsTypedAmountRules). Its id came from the first letters of the name; when the row of that id is
   another step's, the session was never billed and is not billed now either, whatever else of its day is counted again (none: resolveWorkServices leaves the line without a service) */
async function findOrCreateProsthesisService(db, name, cat, rule, older) { let s = await db.prepare('SELECT id, name FROM fin_svc WHERE name=?').bind(name).first(); if (s && !(older && isStepServiceOfItsOwn(s.id))) return s;
  if (older) { const id0 = 'svpk4' + Buffer.from(name).toString('hex').slice(0, 24); if (await db.prepare('SELECT id FROM fin_svc WHERE id=?').bind(id0).first()) return { id: id0, name, none: 1 }; if (s) return s; }
  const renamed = await findRenamedStepService(db, name); if (renamed) return renamed;
  const id = 'svpk4-' + hashText(name); await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind(id, name, cat || 'p', 0, rule || 'doctor', 995).run(); return { id, name }; }
