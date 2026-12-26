// lab ledger: an order in parts whose teeth are edited. A corrected tooth number stays in the part of the tooth it replaces, a tooth taken off by mistake goes back into its own part, and a part
// that lost all its teeth is not billed: no row is made for it, and the row the price list gave goes. A row with something written by hand stays, and every edit says that it is still billed;
// where the parts have different work the answer names the work of a new tooth; every tooth of the order is in a part when it is started;
// «محاسبه‌ی دوباره از لیست قیمت» takes it away. Invented names only.
import { h, uuid, ok, finish, as, L5, M5, account, order, orderInParts, inParts, restart, rows, send, workType, inFigures } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }, { w: w2, p: 5000000 }]), F = await account('مرکز با پایه', [{ w: w1, p: 2000000, b: 7000000 }]);
  const edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), sum = l => rows(l).reduce((s, x) => s + x.total, 0), at = l => rows(l).map(x => [x.part, x.total, x.fac ? 'invoice' : 'open']), see = (l, r) => [r && r.warn, r && r.priced, at(l)];
  const parts = l => JSON.parse(h.sql(`select data from labs where id='${l}'`)[0].data).parts.map(p => p.teeth.join('+')).join('|'), silent = r => r.ok && !r.warn && r.priced === 1, told = (r, ...a) => r.ok && !r.priced && a.every(v => inFigures(r.warn).includes(String(v)));
  const made = async (P, acct = A) => { const l = await orderInParts(acct, 'جای دیگر', w1, P); await send(l); return l; }, invoice = (l, part) => M5('facMake', { acct: A, ids: rows(l).filter(x => !part || x.part === part).map(x => x.id), disc: 0, title: 'فاکتور آزمون', sendId: uuid() });
  const mixed = async P => { const lid = await order(A, 'جای دیگر', P.flat(), w1); await restart(lid, w1, P); const d = JSON.parse(h.sql(`select data from labs where id='${lid}'`)[0].data); d.parts[1].wtid = w2; d.parts[1].wt = 'کار دو'; h.sql(`update labs set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${lid}'`); return lid; };
  await M5('setSave', { x: { auto_invoice: 1 } });

  // before the first row
  let l = await orderInParts(A, 'جای دیگر', w1, [['UR5'], ['UR4']]), r = await edit('recep', l, { teeth: ['UR5', 'UR3'] }); await send(l); ok(sum(l) === 2000000 && parts(l) === 'UR5|UR3', 'two crowns in two parts, one tooth number corrected while the work is made: 2,000,000', [parts(l), at(l)]);
  l = await orderInParts(A, 'جای دیگر', w1, [['UR5'], ['UR4'], ['UR3']]); await edit('recep', l, { teeth: ['UR5', 'UR4'] }); await send(l); ok(sum(l) === 2000000 && rows(l).length === 2, 'one of three teeth taken off while the work is made: 2,000,000, no row for the empty part', at(l));
  r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'UR3'] }); ok(sum(l) === 3000000 && parts(l) === 'UR5|UR4|UR3' && silent(r), 'the tooth comes back after sending: its own part gets a row, 3,000,000', see(l, r));
  l = await orderInParts(F, 'جای دیگر', w1, [['UR5'], ['UR4']]); await edit('recep', l, { teeth: ['UR5'] }); await send(l); ok(sum(l) === 9000000, 'a list with a base fee, one tooth left: 2,000,000 + 7,000,000, no second base fee', at(l));
  l = await orderInParts(F, 'جای دیگر', w1, [['UR5'], ['UR4']]); await edit('recep', l, { teeth: ['UR5', 'UR3'] }); await send(l); ok(sum(l) === 18000000, 'the same with a corrected number: as if entered right from the start, 2 x 9,000,000', at(l));
  l = await orderInParts(A, 'جای دیگر', w1, [['UR5'], []]); await edit('recep', l, { teeth: ['UR5', 'UR4'] }); await edit('recep', l, { teeth: ['UR5'] }); await send(l); ok(sum(l) === 2000000 && rows(l).length === 2, 'a part started without teeth is work of its own and stays billed as one', at(l));
  l = await orderInParts(A, 'جای دیگر', w1, [['UR5'], []]); await edit('recep', l, { teeth: ['UR5', 'LR4'] }); await edit('recep', l, { teeth: ['UR5'] }); await send(l); ok(sum(l) === 2000000 && rows(l).length === 2, 'also after a tooth was in it for a while', at(l));

  // with rows
  l = await made([['UR5'], ['UR4']]); r = await edit('recep', l, { teeth: ['UR5', 'UR3'] }); ok(sum(l) === 2000000 && silent(r), 'a number corrected after sending: 2,000,000, nothing to say', see(l, r));
  r = await edit('recep', l, { teeth: ['UR5', 'UR3', 'UR2'] }); ok(sum(l) === 3000000 && silent(r), 'one more tooth: 3,000,000', see(l, r)); r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 3000000 && !r.warn, 'priced again from the list: 3,000,000', see(l, r));
  l = await made([['UR5'], ['UR4']]); r = await edit('recep', l, { teeth: ['UR5'] }); ok(sum(l) === 1000000 && silent(r), 'the only tooth of a part taken off: the row of the list goes, 1,000,000', see(l, r));
  r = await edit('sup', l, { teeth: ['UR5'], pon: ['UR5'] }); ok(sum(l) === 1000000 && silent(r), 'then a pontic: 1,000,000', see(l, r)); r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 1000000 && r.ok, 'priced again: 1,000,000', see(l, r));
  r = await edit('recep', l, { teeth: ['UR5', 'UR4'] }); ok(sum(l) === 2000000 && rows(l).length === 2 && silent(r), 'put back: 2,000,000', see(l, r));
  l = await made([['UR5'], ['UL2']]); r = await edit('recep', l, { teeth: ['LR3', 'UL2'] }); ok(sum(l) === 2000000 && parts(l) === 'LR3|UL2', 'a number corrected to the other jaw: 2,000,000', [parts(l), at(l)]);
  l = await made([['UR5', 'UR4'], ['LR4']], F); await edit('recep', l, { teeth: ['UR5', 'UR4'] }); r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'LR4'] }); ok(sum(l) === 20000000, 'the lower part off and back on a list with a base fee: 11,000,000 + 9,000,000', see(l, r));

  // something written by hand on the row of the emptied part: it stays, said at every edit; units of 0 stay 0
  const agreed = async x => { const l = await made([['UR5'], ['UR4']]); await M5('mset', Object.assign({ id: rows(l)[1].id }, x)); return l; };
  l = await agreed({ p: 800000 }); r = await edit('recep', l, { teeth: ['UR5'] }); ok(sum(l) === 1800000 && told(r, 'دیگر دندانی ندارد', '(800000) عوض نشد'), 'an agreed price: stays, and it is said', see(l, r));
  r = await edit('sup', l, { teeth: ['UR5'], pon: ['UR5'] }); ok(sum(l) === 1800000 && told(r, 'دیگر دندانی ندارد'), 'said again at the next edit', see(l, r)); r = await edit('recep', l, { teeth: ['UR5', 'UR3'] }); ok(sum(l) === 1800000 && parts(l) === 'UR5|UR3' && silent(r), 'a tooth again: it takes the free place, the same as a number corrected in one edit, 1,800,000', see(l, r));
  r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 2000000, 'priced again from the list: 2 teeth, 2,000,000', see(l, r));
  l = await agreed({ p: 800000 }); await edit('recep', l, { teeth: ['UR5'] }); r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 1000000 && told(r, 'از 800000 به 0 رسید'), 'priced again from the list without a tooth: it goes, and it is said', see(l, r));
  l = await agreed({ q: 0 }); await edit('recep', l, { teeth: ['UR5'] }); ok(sum(l) === 1000000, 'units of 0: 1,000,000', at(l)); r = await edit('recep', l, { teeth: ['UR5', 'UR3'] }); ok(sum(l) === 2000000 && told(r, 'دوباره دندان دارد', 'از 0 به 1000000 رسید'), 'a tooth again: billed again, and it is said, 2,000,000', see(l, r));
  for (const x of [{ p: 0, q: 1 }, { sum: 0 }]) { l = await agreed({ p: 800000 }); await edit('recep', l, { teeth: ['UR5'] }); await M5('mset', Object.assign({ id: rows(l)[1].id }, x)); r = await edit('recep', l, { teeth: ['UR5', 'UR3'] }); ok(sum(l) === 2000000 && !!r.warn, 'the same when ' + Object.keys(x)[0] + ' was set to 0 on the row of the empty part', see(l, r)); }
  l = await agreed({ q: 0 }); await edit('recep', l, { teeth: ['UR5'] });
  r = await edit('sup', l, { wtid: w2 }); ok(sum(l) === 5000000, 'another work type by the supervisor: 5,000,000, the units of 0 do not come back', see(l, r)); r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 5000000, 'priced again: 5,000,000', see(l, r));
  l = await agreed({ mat: 300000 }); await edit('recep', l, { teeth: ['UR5'] }); r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 1300000 && told(r, 'از 1300000 به 300000 رسید'), 'material written on it stays, the work goes', see(l, r));

  // one part in an issued invoice: a tooth off by mistake and back is not billed twice
  l = await made([['UR5'], ['UR4', 'UR3']]); await invoice(l, 'p2'); r = await edit('sup', l, { teeth: ['UR5', 'UR4'] }); ok(sum(l) === 3000000 && told(r, 'فاکتور صادرشده'), 'off: the invoice stays, said', see(l, r));
  r = await edit('sup', l, { teeth: ['UR5', 'UR4', 'UR3'] }); ok(sum(l) === 3000000 && silent(r), 'back in its own part: 3,000,000 for 3 teeth', see(l, r)); r = await edit('sup', l, { teeth: ['UR5', 'UR4', 'UR2'] }); ok(sum(l) === 3000000 && silent(r) && parts(l) === 'UR5|UR4+UR2', 'its number corrected: 3,000,000', see(l, r));
  l = await made([['UR5'], ['UR4', 'UR3']]); await invoice(l); await edit('sup', l, { teeth: ['UR5', 'UR4'] }); r = await edit('sup', l, { teeth: ['UR5', 'UR4', 'UR3'] }); ok(sum(l) === 3000000 && r.ok && !r.warn, 'both parts in the invoice, off and back: nothing is missing, nothing is said', see(l, r));

  // parts of different work: the corrected tooth keeps the work of its part, and it is said, for that decides the price
  l = await mixed([['UR5', 'UR4'], ['UR1']]); r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'UR2'] }); await send(l); ok(sum(l) === 7000000 && parts(l) === 'UR5+UR4|UR2' && told(r, 'دندان 12 در بخش', '«کار دو» قرار گرفت'), 'two of 1,000,000 and one of 5,000,000, its number corrected: 7,000,000', see(l, r));
  l = await mixed([['UR5', 'UR4'], ['UR1', 'UL1']]); r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'UL1', 'UR3'] }); await send(l); ok(sum(l) === 12000000 && parts(l) === 'UR5+UR4|UL1+UR3' && told(r, 'دندان 13 در بخش', '«کار دو» قرار گرفت'), 'the part has another tooth: the corrected one keeps the work of its part too, 2 x 1,000,000 + 2 x 5,000,000', see(l, r));
  for (const sent of [0, 1]) { const when = sent ? 'after sending' : 'while the work is made', go = async P => { const m = await mixed(P); if (sent) await send(m); return m; }, end = async () => { if (!sent) await send(l); return sum(l); };
    l = await go([['UR5'], ['UR2', 'UR1']]); r = await edit('recep', l, { teeth: ['UR5', 'UR2', 'UL1'] }); ok(await end() === 11000000 && told(r, 'دندان 21 در بخش', '«کار دو» قرار گرفت'), when + ': a number over the middle line corrected in a part of two: 1,000,000 + 2 x 5,000,000', see(l, r));
    l = await go([['UR6'], ['UR5', 'UR4']]); r = await edit('recep', l, { teeth: ['UR7', 'UR6', 'UR5'] }); ok(await end() === 11000000 && !!r.warn, when + ': all numbers one further: 11,000,000', see(l, r));
    l = await go([['UR5', 'UR4'], ['LR4']]); r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'UR3'] }); ok(await end() === 7000000 && told(r, 'دندان 13 در بخش', '«کار دو» قرار گرفت'), when + ': the only tooth of the lower part corrected to an upper one: 7,000,000', see(l, r));
    l = await go([['UR5'], ['UR4']]); r = await edit('recep', l, { teeth: ['UR5'] }); r = await edit('recep', l, { teeth: ['UR5', 'UR3'] }); ok(await end() === 6000000 && told(r, 'دندان 13 در بخش', '«کار دو» قرار گرفت'), when + ': corrected in two edits, the same as in one: 6,000,000', see(l, r));
    l = await go([['UR5'], ['UR4']]); r = await edit('recep', l, { teeth: ['UR5', 'UR3'] }); r = await edit('recep', l, { teeth: ['UR5', 'UR3', 'UR4'] }); ok(await end() === 7000000 && told(r, 'دندان 14 در بخش', '«کار یک» قرار گرفت'), when + ': the wrong number is a further tooth later: it joins the first part of its jaw, 7,000,000, said', see(l, r));
    l = await go([['UR5'], ['UR4']]); r = await edit('recep', l, { teeth: ['UR5'] }); r = await edit('recep', l, { teeth: ['UR5', 'UR4'] }); ok(await end() === 6000000 && !r.warn, when + ': the same tooth off and back: 6,000,000, nothing to say', see(l, r));
    l = await go([['UR5'], ['LR4']]); r = await edit('recep', l, { teeth: ['UR5', 'LR4', 'LR5'] }); ok(await end() === 11000000 && !r.warn, when + ': one part for each jaw: a further tooth is of the part of its jaw, no doubt', see(l, r)); }
  // a number corrected to one that was taken off another part earlier: it stays in the part of the tooth it replaces, and it is said
  for (const [P, off, now, want, end, name] of [
    [[['UR5', 'UR3'], ['UR4', 'UR2']], ['UR5', 'UR3', 'UR2'], ['UR4', 'UR3', 'UR2'], 7000000, 'UR3+UR4|UR2', '«کار یک» قرار گرفت'],
    [[['UR5', 'UR1', 'UR3'], ['UR2']], ['UR1', 'UR3', 'UR2'], ['UR1', 'UR3', 'UR5'], 7000000, 'UR1+UR3|UR5', '«کار دو» قرار گرفت'],
    [[['UR4'], ['UR5']], ['UR5'], ['UR4'], 5000000, '|UR4', '«کار دو» قرار گرفت']]) {
    l = await mixed(P); await send(l); await edit('recep', l, { teeth: off }); r = await edit('recep', l, { teeth: now }); ok(sum(l) === want && parts(l) === end && told(r, name), 'corrected to a number of the other part, ' + P.map(x => x.join('+')).join('|') + ': ' + want, [parts(l), see(l, r)]); }
  r = await edit('recep', l, { teeth: ['UR4', 'UR2'] }); ok(sum(l) === 6000000 && parts(l) === 'UR2|UR4' && told(r, '«کار یک» قرار گرفت'), 'the emptied part, whose old number is in the other part now, takes the next tooth: 6,000,000', [parts(l), see(l, r)]);
  l = await mixed([['UR5', 'UR3'], ['UR4', 'UR2']]); await send(l); await edit('recep', l, { teeth: ['UR5', 'UR3', 'UR2'] }); r = await edit('recep', l, { teeth: ['UR6', 'UR3', 'UR2', 'UR4'] }); ok(sum(l) === 12000000 && parts(l) === 'UR3+UR6|UR2+UR4' && !!r.warn, 'one number corrected and the tooth taken off earlier put back in one edit: each in its own part, 12,000,000', [parts(l), see(l, r)]);
  // one part for each jaw: a wrong quadrant corrected in two edits gives the same as in one
  for (const sent of [0, 1]) for (const two of [0, 1]) { l = await mixed([['UR5'], ['LR4']]); if (sent) await send(l); if (two) await edit('recep', l, { teeth: ['UR5'] }); r = await edit('recep', l, { teeth: ['UR5', 'UR4'] }); if (!sent) await send(l);
    ok(sum(l) === 6000000 && parts(l) === 'UR5|UR4' && told(r, 'دندان 14 در بخش', '«کار دو» قرار گرفت'), 'the lower tooth corrected to an upper one in ' + (two ? 'two edits' : 'one edit') + (sent ? ' after sending' : ' while the work is made') + ': 6,000,000', [parts(l), see(l, r)]); }
  l = await made([['UR5'], ['LR4']], F); await edit('recep', l, { teeth: ['UR5'] }); r = await edit('recep', l, { teeth: ['UR5', 'UR4'] }); ok(sum(l) === 18000000, 'the same on a list with a base fee: 18,000,000, as if entered right from the start', see(l, r));
  l = await mixed([['UR5'], ['UR4']]); await send(l); await edit('recep', l, { teeth: [] }); r = await edit('recep', l, { teeth: ['LR5', 'LR4'] }); ok(sum(l) === 6000000 && parts(l) === 'LR5|LR4' && !!r.warn, 'all numbers cleared, then written in the other jaw: each part has its tooth again, 6,000,000', [parts(l), see(l, r)]);
  // the part keeps other teeth of its jaw: the tooth joins the part of the new jaw (as before), and that is said, at once and when it was done in two edits
  for (const two of [0, 1]) { l = await mixed([['UR5'], ['LL3', 'LR4']]); await send(l); if (two) await edit('recep', l, { teeth: ['UR5', 'LL3'] }); r = await edit('recep', l, { teeth: ['UR5', 'LL3', 'UR4'] }); ok(sum(l) === 7000000 && told(r, 'دندان 14 در بخش', '«کار یک» قرار گرفت'), 'a tooth of a lower part of two corrected to an upper one' + (two ? ' in two edits' : '') + ': 7,000,000, and it is said', [parts(l), see(l, r)]); }
  l = await orderInParts(F, 'جای دیگر', w1, [['UR5'], ['UR4']]); await edit('recep', l, { teeth: ['UR5'] }); await edit('recep', l, { teeth: ['UR5', 'UR3'] }); await send(l); ok(sum(l) === 18000000, 'a list with a base fee, corrected in two edits: 2 x 9,000,000, as if entered right from the start', at(l));

  // a number typed twice is one tooth
  l = await order(A, 'جای دیگر', ['UR5', 'UR3'], w1); await send(l); r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'UR4'] }); ok(sum(l) === 2000000 && silent(r), 'typed twice: two teeth, 2,000,000', see(l, r));
  l = await made([['UR5'], ['UR4']]); r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'UR3', 'UR3'] }); ok(sum(l) === 3000000 && silent(r), 'in parts: three teeth, 3,000,000', see(l, r));

  // the groups chosen when the order was registered follow an edit before the start; no part is started without a tooth of the order being in one
  const grouped = async P => (await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic: 'جای دیگر', acct: A, lid: uuid(), order: { for: 'tryin', teeth: P.flat(), split: P.map((teeth, i) => ({ label: 'گروه ' + (i + 1), teeth })), note: '' } })).id;
  const data = m => JSON.parse(h.sql(`select data from labs where id='${m}'`)[0].data), sheet = m => { const d = data(m); return inParts(w1, d.split.map(g => g.teeth.filter(k => d.teeth.includes(k))).filter(T => T.length)); }; // the lines of the start sheet
  l = await grouped([['UR5'], ['UR4', 'UR3']]); await edit('recep', l, { teeth: ['UR5', 'UR2', 'UR3'] }); r = await as('recep', 'labStart', { lid: l, parts: sheet(l) }); await send(l); ok(r.ok && sum(l) === 3000000 && parts(l) === 'UR5|UR3+UR2', 'a number corrected before the start: it is in the group of the old one, 3,000,000', [r.error, at(l)]);
  l = await grouped([['UR5'], ['UR4']]); await edit('recep', l, { teeth: ['UR5', 'UR4', 'UR3'] }); r = await as('recep', 'labStart', { lid: l, parts: sheet(l) }); await send(l); ok(r.ok && sum(l) === 3000000, 'a tooth added before the start: 3,000,000', [r.error, at(l)]);
  l = await grouped([['UR5'], ['UR4', 'UR3']]); r = await as('recep', 'labStart', { lid: l, parts: inParts(w1, [['UR5'], ['UR4']]) }); ok(r.ok === false && inFigures(r.error).includes('دندان 13 در هیچ بخشی نیست') && data(l).parts === undefined, 'a tooth left out of all parts: the start says which one', r);
  // an order started earlier with a tooth in no part: an edit that changes no tooth puts it in a part, and says that the row was made without it
  l = await made([['UR5'], ['UR4', 'UR3']]); { const d = data(l); d.teeth.push('UR2'); h.sql(`update labs set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${l}'`); }
  r = await edit('recep', l, { shade: 'A2' }); ok(sum(l) === 3000000 && !r.warn, 'another field only: nothing changes', see(l, r));
  r = await edit('recep', l, { shade: 'A3', teeth: ['UR5', 'UR4', 'UR3', 'UR2'] }); ok(sum(l) === 3000000 && told(r, 'دندان 12 تا الان در هیچ بخشی نبود'), 'the sheet sends the same teeth: the recorded amount stays, and it is said', see(l, r));
  const B = await account('مرکز ب', [{ w: w1, p: 2000000 }]);
  for (const [x, want, t] of [[{ pon: ['UR3'] }, 4000000, 'a pontic is marked'], [{ acct: B }, 8000000, 'the order goes to an account of 2,000,000 a tooth'], [{ wtid: w2 }, 20000000, 'the work type is changed']]) {
    const m = await made([['UR5'], ['UR4', 'UR3']]), d = data(m); d.teeth.push('UR2'); h.sql(`update labs set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${m}'`);
    r = await edit('sup', m, { teeth: ['UR5', 'UR4', 'UR3', 'UR2'], ...x }); ok(sum(m) === want && silent(r), t + ': the rows are counted again with that tooth, ' + want + ', nothing is missing and nothing is said', see(m, r)); }
  r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 4000000, 'priced again from the list: 4,000,000', see(l, r));
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
