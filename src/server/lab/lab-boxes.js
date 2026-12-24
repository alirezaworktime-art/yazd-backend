/* the boxes of the lab: valid numbers, which ones hold work, switching several off at once */
/* several boxes off at once; a box with work in it stays */
async function switchOffLabBoxes(db, req, role) {
  await initLabOfficeTables(db); const me = await getLabActor(db, req), sup = role === 'manager' || (role === 'lab' && me.sup); if (!sup) return { ok: false, error: 'این کار با حساب سرپرست لابراتوار است.' };
  const nos = [...new Set((Array.isArray(req.nos) ? req.nos : []).map(v => trimToLength(toEnglishDigitsForLab(v), 12)).filter(Boolean))].slice(0, 600); if (!nos.length) return { ok: false, error: 'جعبه‌ای انتخاب نشده است.' };
  const B = (await listLabBoxesWithWorks(db)).boxes, del = [], busy = [];
  for (const n of nos) { const b = B.find(x => String(x.no) === n && x.active); if (!b) continue; if (b.works.length) busy.push(n); else del.push(n); }
  for (let i = 0; i < del.length; i += 80) await db.batch(del.slice(i, i + 80).map(n => db.prepare('UPDATE lab_box SET active=0 WHERE no=?').bind(n)));
  return { ok: true, n: del.length, busy };
}

async function getValidLabBoxNumber(db, box) {
  const b = String(parseRoundedNumber(box) || ''); if (!b) return '';
  const n = (await db.prepare('SELECT COUNT(*) n FROM lab_box').first()).n; if (!n) return b;
  const r = await db.prepare('SELECT no FROM lab_box WHERE no=? AND active=1').bind(b).first(); if (!r) throw new Error('جعبه‌ی ' + b + ' در فهرست جعبه‌ها نیست؛ در «تعاریف › جعبه‌ها» اضافه کنید.'); return b;
}

/* ---- boxes: works inside, free when none of them is still open (exit = «ارسال به کلینیک») ---- */
async function listLabBoxesWithWorks(db) {
  const B = (await db.prepare('SELECT * FROM lab_box ORDER BY sort, CAST(no AS INTEGER)').all()).results;
  const L = (await db.prepare(`SELECT id, no, name, st, data, due FROM labs WHERE st IN ('new','recv','making','redo') AND json_valid(data) AND json_extract(data,'$.del') IS NULL AND COALESCE(json_extract(data,'$.box'),'')<>''`).all()).results, W = {};
  for (const l of L) { const d = parseJsonOr(l.data, {}) || {}, k = String(d.box); (W[k] = W[k] || []).push({ id: l.id, no: l.no, name: l.name || '', st: l.st, doc: d.doc || '', acct: d.acctName || '', cur: l.st === 'making' ? ((d.cur || {}).all ? 'آماده‌ی ارسال' : ((d.cur || {}).d || '')) : '', due: l.due || '' }); }
  return { boxes: B.map(b => Object.assign(b, { works: W[String(b.no)] || [], used: (W[String(b.no)] || [])[0] ? W[String(b.no)][0].no : null })), orphan: Object.keys(W).filter(k => !B.some(b => String(b.no) === k)).map(k => ({ no: k, works: W[k] })) };
}
