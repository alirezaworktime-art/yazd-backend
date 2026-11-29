/* ---- boxes: works inside, free when none of them is still open (exit = «ارسال به کلینیک») ---- */
async function l8Boxes(db) {
  const B = (await db.prepare('SELECT * FROM lab_box ORDER BY sort, CAST(no AS INTEGER)').all()).results;
  const L = (await db.prepare(`SELECT id, no, name, st, data, due FROM labs WHERE st IN ('new','recv','making','redo') AND json_valid(data) AND json_extract(data,'$.del') IS NULL AND COALESCE(json_extract(data,'$.box'),'')<>''`).all()).results, W = {};
  for (const l of L) { const d = parse(l.data, {}) || {}, k = String(d.box); (W[k] = W[k] || []).push({ id: l.id, no: l.no, name: l.name || '', st: l.st, doc: d.doc || '', acct: d.acctName || '', cur: l.st === 'making' ? ((d.cur || {}).all ? 'آماده‌ی ارسال' : ((d.cur || {}).d || '')) : '', due: l.due || '' }); }
  return { boxes: B.map(b => Object.assign(b, { works: W[String(b.no)] || [], used: (W[String(b.no)] || [])[0] ? W[String(b.no)][0].no : null })), orphan: Object.keys(W).filter(k => !B.some(b => String(b.no) === k)).map(k => ({ no: k, works: W[k] })) };
}
