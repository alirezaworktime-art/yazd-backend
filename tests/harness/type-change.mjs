// type-change.mjs: the treatment type of a test file changed at reception, with the amounts the page itself works out (treatmentTypeAmounts); and the file against its books.
// sp = surgeryPage(). Each file gets a national number of its own (ownNid): reception asks about a second file of the same person.
export function typeChange(sp) {
  const { h, row, run } = sp; let no = 512345670;
  const ownNid = id => { const d = String(++no).split('').map(Number), r = d.reduce((a, x, i) => a + x * (10 - i), 0) % 11, n = d.join('') + (r < 2 ? r : 11 - r); h.sql(`update plans set nid='${n}', data=json_set(data,'$.h.nid','${n}') where id='${id}'`); };
  const pageAmounts = (id, iOnly) => { const r = row(id); return run((id, d, surg, iOnly) => { const get = document.getElementById; document.getElementById = k => ({ checked: k === 'rc_ionly' ? !!iOnly : false }); TYPE_REC = { id, data: d, queue: '', surg };
    try { return treatmentTypeAmounts(id) } finally { TYPE_REC = null; document.getElementById = get } }, id, r.d, r.sg, iOnly); };
  /* mut: changes the request before it is sent (an older open page) */
  const type = (id, iOnly, mut) => { const { d } = row(id), x = d.h, a = pageAmounts(id, iOnly); if (mut) mut(a); return h.call('staff', 'queueUpdate', { id, dupOk: 1, patient: { name: x.name, nid: x.nid, date: x.date, phone: x.phone, age: x.age, asst: x.asst, city: x.city, ref: x.ref, note: '', med: d.med, pOnly: 0, oOnly: 0, iOnly }, type: a }); };
  /* file: the cost of the work without its crowns; inv: the invoices; led: what the ledger holds the patient for; page: the page's own count of the recorded sessions, without the crowns */
  const books = async id => { await h.call('accountant', 'finSync', {}); const { sg } = row(id), a = sp.amounts(id, sg.sessions); return { file: Number(sg.actual) - (Number(sg.prs) || 0), page: a.actual - (Number(a.prs) || 0),
    inv: Number(h.sql(`select coalesce(sum(net),0) n from fin_inv where plan='${id}' and st='ok'`)[0].n), led: Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l where l.live=1 and l.acc='1106' and l.party='p:${id}'`)[0].b) }; };
  return { ownNid, pageAmounts, type, books };
}
