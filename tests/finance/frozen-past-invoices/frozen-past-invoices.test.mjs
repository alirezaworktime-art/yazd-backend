// frozen-past-invoices.test.mjs (server; audit doctors/0 + integrity/3): recorded amounts of past days stay fixed. A rebuild of an automatic invoice keeps the recorded
// tariff / amount / doctor share of every line that is still there; only new or changed lines take today's tables; a rebuild that changes nothing
// leaves the voucher; m43Apply touches today and later only (unless a date range is asked) and is written to the change log.
// Run: node scripts/run-test.mjs tests/finance/frozen-past-invoices/frozen-past-invoices.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; return q };
/* td3 #16: uncovery is one per implant placed, so removing an implant also takes one uncovery unit off (at its recorded unit price and share) */
const uncL = v => (v && v.L || []).find(l => l.name === 'آنکاوری') || { qty: 0, amt: 0, fee: 0 };
const uncDrop = (a, b) => ({ q: Number(uncL(a).qty) - Number(uncL(b).qty), amt: Number(uncL(a).amt) - Number(uncL(b).amt), fee: Number(uncL(a).fee) - Number(uncL(b).fee) });
const inv = id => { const v = h.sql(`select * from fin_inv where plan='${id}' and st='ok'`)[0]; return v ? { ...v, L: JSON.parse(v.lines || '[]') } : null };
const jr = doc => h.sql(`select acc, sum(dr) dr, sum(cr) cr from fin_line where doc='${doc}' and live=1 group by acc order by acc`).map(x => `${x.acc}:${x.dr}/${x.cr}`).join(' ');
const led = (acc, day) => { const r = h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='${acc}' and day='${day}'`)[0]; return r.b };
const docs = id => h.sql(`select id, st from fin_doc where src='inv' and ref='${id}' order by no`);
const aud = () => h.sql(`select info from audit where action='m43Apply' order by n`).map(r => JSON.parse(r.info || '{}'));
const fix = async (id, mut) => { const sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), ses = JSON.parse(JSON.stringify(sg.sessions[0])); mut(ses); return h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: sg.actual, by: 'مدیر', sendId: uuid() }) };
const same = (a, b) => a.doc === b.doc && a.at === b.at && a.lines === b.lines && a.total === b.total && a.fees === b.fees && a.net === b.net;
try {
  let g = await h.must('manager', 'm43Get', {}); const ko = g.svc.find(s => s.name === 'هزینه جراحی کره ای');
  await h.must('manager', 'm43Save', { rows: [{ svc: ko.id, payee: '*', mode: 'a', val: 1000000 }] });
  const ids = {}; for (const k of ['A', 'B', 'C', 'D', 'E', 'R', 'F', 'H', 'K']) { const nm = 'بیمار ثابت ' + k; ids[k] = await mk(nm); const r = await h.call('surgery', 'surgSave', body(ids[k], nm)); if (!r.ok) throw new Error('surgSave ' + J(r)); }
  // K: its two implants were recorded with different numbers (second line 7,000,000 / 1,500,000), as after an earlier tariff change
  { const v = inv(ids.K), L = v.L, tw = L.filter(l => l.svc === ko.id); if (tw.length >= 2) { Object.assign(tw[1], { price: 7000000, amt: 7000000, fee: 1500000, feeNet: 1500000 }); const t = L.reduce((x, l) => x + Number(l.amt), 0), f = L.reduce((x, l) => x + Number(l.feeNet), 0);
    h.sql(`update fin_inv set lines='${JSON.stringify(L).replace(/'/g, "''")}', total=${t}, net=${t}-discC-discD+parts, fees=${f} where id='${v.id}'`);
    if (tw[1].wk) h.sql(`update wk_unit set amt=7000000, fee=1500000 where plan='${ids.K}' and wk='${tw[1].wk}'`); /* audit2 money W8: the recorded numbers of a unit live in the unit ledger too */ } }
  const D0 = h.today(), b0 = {}; for (const k in ids) b0[k] = inv(ids[k]);
  const tgt = b0.A.L.find(l => l.svc === ko.id && Number(l.fee) > 0); ok(b0.A.by === 'خودکار' && tgt, 'day D: automatic invoice with a doctor line', b0.A && b0.A.L);
  const P0 = Number(tgt.price), F0 = Number(tgt.fee), nKo = b0.A.L.filter(l => l.svc === ko.id).length, T0 = b0.A.total, FE0 = b0.A.fees;
  const ar0 = led('1106', D0), py0 = led('2103', D0), jA0 = jr(b0.A.doc);
  // 20 days later the manager raises the tariff and changes the share
  await h.travel(20);
  let r = await h.call('manager', 'm14Save', { t: 'svc', x: Object.assign({}, ko, { price: P0 + 5000000, active: true }) }); ok(r.ok, 'tariff of the Korean row +5,000,000', r);
  r = await h.call('manager', 'm43Save', { rows: [{ svc: ko.id, payee: '*', mode: 'a', val: 777000 }] }); ok(r.ok && r.weekLeft === 0, 'share → 777,000 (after the first week)', r && r.error);
  ok(r.autoInv === 0, 'm43Get counts only the automatic invoices of today and later', r.autoInv);
  ok(Object.keys(ids).every(k => same(inv(ids[k]), b0[k])), 'the save alone changes no invoice');
  // A: the accountant adds a «کار امروز» for day D — a service that is not on the invoice yet, whose tariff was raised too
  const ext = g.svc.find(s => s.active !== 0 && s.rule !== 'clinic' && Number(s.price) > 0 && !b0.A.L.some(l => l.svc === s.id) && !/جراحی|مجدد|گاید/.test(s.name)); ok(!!ext, 'a service that is not on the day D invoice', b0.A.L.map(l => l.name)); console.log('     new work: ' + ext.name);
  r = await h.call('manager', 'm14Save', { t: 'svc', x: Object.assign({}, ext, { price: Number(ext.price) + 1000000, active: true }) }); ok(r.ok, 'tariff of EXT IMPLANT +1,000,000', r);
  r = await h.call('accountant', 'finXlWork', { op: 'add', plan: ids.A, day: D0, svc: ext.id, qty: 1, doc: tgt.payee, by: 'حسابدار' }); ok(r.ok && r.day === D0, 'accountant adds a day work for day D', r);
  const wid = r.works[r.works.length - 1].id; let a = inv(ids.A);
  const koL = a.L.filter(l => l.svc === ko.id), nw = a.L.find(l => l.svc === ext.id), rest = a.L.filter(l => l.svc !== ext.id);
  ok(koL.length === nKo && koL.every(l => Number(l.price) === P0 && Number(l.fee) === F0 && Number(l.amt) === P0), 'A: the old surgery lines keep the recorded tariff and share', koL);
  ok(JSON.stringify(rest) === b0.A.lines, 'A: every old line is exactly the recorded one', rest);
  ok(nw && Number(nw.price) === Number(ext.price) + 1000000, 'A: only the new line takes today\'s tariff', nw);
  ok(a.total === T0 + nw.amt && a.fees === FE0 + nw.fee, 'A: total and doctor share rise by the new work only', { t: a.total, f: a.fees, T0, FE0, nw: nw && nw.amt });
  ok(a.day === D0 && a.no === b0.A.no && a.doc !== b0.A.doc && docs(a.id).filter(d => d.st !== 'void').length === 1, 'A: one live voucher on day D, the old one voided (not deleted)', docs(a.id));
  ok(new RegExp('1106:' + a.net + '/0').test(jr(a.doc)), 'A: the voucher carries the new total', jr(a.doc));
  // … and deleting that work brings the invoice back to exactly the recorded amounts
  r = await h.call('accountant', 'finXlWork', { op: 'del', plan: ids.A, id: wid, by: 'حسابدار' }); a = inv(ids.A);
  ok(r.ok && a.lines === b0.A.lines && a.total === T0 && a.fees === FE0 && jr(a.doc) === jA0 && led('1106', D0) === ar0 && led('2103', D0) === py0, 'A: day work deleted → the invoice is the recorded one again', { t: a.total, f: a.fees, j: jr(a.doc) });
  // B: the manager corrects the session, nothing financial changes → nothing is voided or re-posted
  const sgB = JSON.parse(h.sql(`select surg from plans where id='${ids.B}'`)[0].surg), sesB = JSON.parse(JSON.stringify(sgB.sessions[0])); sesB.note = 'اصلاح یادداشت';
  r = await h.call('manager', 'surgFix', { id: ids.B, n: 1, session: sesB, actual: sgB.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok, 'manager corrects only a note of the day D session', r);
  ok(same(inv(ids.B), b0.B) && docs(b0.B.id).length === 1 && docs(b0.B.id)[0].st !== 'void', 'B: invoice and voucher untouched (no void, no re-post)', docs(b0.B.id));
  // E: the manager really changes the work (one implant less) → the remaining lines keep their numbers
  const sgE = JSON.parse(h.sql(`select surg from plans where id='${ids.E}'`)[0].surg), sesE = JSON.parse(JSON.stringify(sgE.sessions[0])), kE = Object.keys(sesE.imp || {});
  if (kE.length >= 2) { delete sesE.imp[kE[0]]; r = await h.call('manager', 'surgFix', { id: ids.E, n: 1, session: sesE, actual: sgE.actual, by: 'مدیر', sendId: uuid() }); const e = inv(ids.E), L = e ? e.L.filter(l => l.svc === ko.id) : [];
    if (r.ok) { ok(L.length === nKo - 1 && L.every(l => Number(l.price) === P0 && Number(l.fee) === F0), 'E: one implant removed → the implants left keep the recorded tariff and share', L);
      const u = uncDrop(b0.E, e); ok(u.q === 1 && e.total === b0.E.total - P0 - u.amt && e.fees === b0.E.fees - F0 - u.fee && e.doc !== b0.E.doc, 'E: the invoice falls by exactly the removed line (and its one uncovery)', { t: e.total, f: e.fees, u }); }
    else console.log('     (E skipped: surgFix refused the changed session: ' + J(r, 160) + ')'); } else console.log('     (E skipped: the recorded session has one implant)');
  // F (review 1): only the reason of one implant is corrected (جدید ↔ فیل اولیه) → same service, doctor, quantity: the recorded tariff and amount stay
  { const kF = Object.keys(JSON.parse(h.sql(`select surg from plans where id='${ids.F}'`)[0].surg).sessions[0].imp || {}), of = (v, k) => v.L.find(l => l.svc === ko.id && new RegExp('دندان ' + k + '$').test(l.why || '')), oth = (v, k) => v.L.filter(l => l !== of(v, k));
    r = await fix(ids.F, s => { s.imp[kF[0]].rs = 'fail' }); let f = inv(ids.F), l = f && of(f, kF[0]);
    if (r.ok) { ok(l && Number(l.price) === P0 && Number(l.amt) === P0 && Number(l.fee) === 0 && l.fee0 === 1, 'F: reason → فیل: the line keeps the recorded tariff and amount, the share is 0', l);
      ok(f.total === b0.F.total && f.fees === b0.F.fees - F0 && JSON.stringify(oth(f, kF[0])) === JSON.stringify(oth(b0.F, kF[0])), 'F: the patient\'s bill is unchanged and every other line is the recorded one', { t: [b0.F.total, f.total], f: [b0.F.fees, f.fees] });
      r = await fix(ids.F, s => { s.imp[kF[0]].rs = 'new' }); f = inv(ids.F); l = of(f, kF[0]);
      ok(r.ok && l && Number(l.price) === P0 && Number(l.amt) === P0 && !l.fee0 && f.total === b0.F.total, 'F: reason back → جدید: still the recorded tariff and amount', { l, t: [b0.F.total, f.total] });
      ok(JSON.stringify(oth(f, kF[0])) === JSON.stringify(oth(b0.F, kF[0])) && docs(f.id).filter(d => d.st !== 'void').length === 1, 'F: the other lines never moved; one live voucher', docs(f.id)); console.log('     F: share of the corrected line after the way back: ' + l.fee + ' (recorded ' + F0 + ')'); }
    else { ok(false, 'F: surgFix accepts the corrected reason', r); } }
  // K (review 2): one implant removed and the size of the other corrected in the same fix → the one left keeps ITS OWN recorded numbers
  { const sgK = JSON.parse(h.sql(`select surg from plans where id='${ids.K}'`)[0].surg), kK = Object.keys(sgK.sessions[0].imp || {}), tooth = l => (/دندان (\S+)$/.exec(l.why || '') || [])[1], rec = {}; b0.K.L.filter(l => l.svc === ko.id).forEach(l => { rec[tooth(l)] = l; });
    if (kK.length >= 2) { const del = kK[0], keep = kK[1]; r = await fix(ids.K, s => { delete s.imp[del]; s.imp[keep].l = String(s.imp[keep].l) === '10' ? '11.5' : '10' }); const k = inv(ids.K), L = k.L.filter(l => l.svc === ko.id);
      ok(r.ok && L.length === kK.length - 1 && L.every(l => Number(l.amt) === Number(rec[tooth(l)].amt) && Number(l.fee) === Number(rec[tooth(l)].fee) && Number(l.price) === Number(rec[tooth(l)].price)), 'K: tooth removed + the other one corrected: each line left keeps its own recorded numbers', { L: L.map(l => [tooth(l), l.price, l.amt, l.fee]), rec: Object.values(rec).map(l => [tooth(l), l.price, l.amt, l.fee]), r });
      const u = uncDrop(b0.K, k); ok(u.q === 1 && k.total === b0.K.total - Number(rec[del].amt) - u.amt && k.fees === b0.K.fees - Number(rec[del].fee) - u.fee, 'K: the invoice falls by exactly the removed line (and its one uncovery)', { t: [b0.K.total, k.total], f: [b0.K.fees, k.fees], u }); } else console.log('     (K skipped: the recorded session has one implant)'); }
  // D: the same on a closed cash day — the new work is recorded, the old lines stay
  h.sql(`insert into cash (day) values ('${D0}')`);
  r = await h.call('accountant', 'finXlWork', { op: 'add', plan: ids.D, day: D0, svc: ext.id, qty: 1, doc: tgt.payee, by: 'حسابدار' }); h.sql(`delete from cash where day='${D0}'`); const d = inv(ids.D);
  ok(r.ok && d.L.filter(l => l.svc === ko.id).every(l => Number(l.price) === P0 && Number(l.fee) === F0) && d.total === b0.D.total + Number(ext.price) + 1000000, 'D: closed cash day → only the new work is added', { t: d.total });
  // H (review 2): identical day works (same service, doctor, quantity, note) recorded at different tariffs — deleting one never moves the numbers of another
  { const X = Number(ext.price) + 1000000, set = p => h.call('manager', 'm14Save', { t: 'svc', x: Object.assign({}, ext, { price: p, active: true }) }), addW = () => h.call('accountant', 'finXlWork', { op: 'add', plan: ids.H, day: D0, svc: ext.id, qty: 1, doc: tgt.payee, by: 'حسابدار' }), am = () => inv(ids.H).L.filter(l => l.svc === ext.id).map(l => Number(l.amt)).join();
    r = await addW(); const w1 = r.works[r.works.length - 1].id; await set(X + 2000000); r = await addW(); const w2 = r.works[r.works.length - 1].id;
    ok(am() === X + ',' + (X + 2000000), 'H: first work recorded at the old tariff, the identical second one at the new', am());
    const t2 = inv(ids.H).total; r = await h.call('accountant', 'finXlWork', { op: 'del', plan: ids.H, id: w1, by: 'حسابدار' });
    ok(r.ok && am() === String(X + 2000000) && inv(ids.H).total === t2 - X, 'H: the OLDER work deleted → the newer keeps its own amount; the invoice falls by the deleted one only', { am: am(), t: [t2, inv(ids.H).total] });
    await set(X + 4000000); r = await addW(); ok(am() === (X + 2000000) + ',' + (X + 4000000), 'H: a third identical work takes today\'s tariff, the second stays', am());
    r = await h.call('accountant', 'finXlWork', { op: 'del', plan: ids.H, id: r.works[r.works.length - 1].id, by: 'حسابدار' }); ok(r.ok && am() === String(X + 2000000), 'H: the NEWER work deleted → the older keeps its own amount', am());
    const hl = inv(ids.H).L.find(l => l.svc === ext.id); ok(hl && hl.ref === 'w:' + w2, 'H: the line carries the id of its day work', hl);
    // a line recorded before ids were kept (no ref): an unchanged rebuild leaves it alone, and it still keeps its numbers next to a new twin
    { const v = inv(ids.H), L = v.L.map(l => { const z = Object.assign({}, l); delete z.ref; return z; }); h.sql(`update fin_inv set lines='${JSON.stringify(L).replace(/'/g, "''")}' where id='${v.id}'`); const v0 = inv(ids.H);
      r = await fix(ids.H, s => { s.note = 'فقط یادداشت' }); ok(r.ok && same(inv(ids.H), v0), 'H: an old row without the id: a rebuild that changes nothing leaves it', docs(v.id));
      r = await addW(); ok(am() === (X + 2000000) + ',' + (X + 4000000), 'H: old row without the id + a new twin: each has its own amount', am());
      r = await h.call('accountant', 'finXlWork', { op: 'del', plan: ids.H, id: r.works[r.works.length - 1].id, by: 'حسابدار' }); ok(r.ok && am() === String(X + 2000000) && inv(ids.H).lines === v0.lines, 'H: the twin deleted → the old row is exactly as recorded', am()); }
    await set(X); }
  // m43Apply without a range: days before today are not touched and nothing is logged
  const before = inv(ids.C); r = await h.call('manager', 'm43Apply', { after: '' });
  ok(r.ok && r.done === 0 && r.changed === 0 && !r.next, 'm43Apply without a date range leaves the days before today', r); ok(same(inv(ids.C), b0.C) && same(before, b0.C), 'C (control): still the recorded invoice');
  ok(aud().length === 0, 'an apply that changed nothing writes no change-log row', aud());
  for (const role of ['surgery', 'staff', 'consultant', 'accountant']) { const x = await h.call(role, 'm43Apply', { after: '', from: D0 }); ok(x.ok === false, role + ' cannot apply', x) }
  // today's work: built with today's tables; m43Apply re-prices it after a change and writes the change log
  const nmG = 'بیمار ثابت G'; ids.G = await mk(nmG); r = await h.call('surgery', 'surgSave', body(ids.G, nmG)); ok(r.ok, 'a surgery today', r);
  const g0 = inv(ids.G), gl = g0.L.filter(l => l.svc === ko.id); ok(gl.length && gl.every(l => Number(l.price) === P0 && Number(l.fee) === 777000), 'new work takes the plan tariff (td1 #15) and today\'s share', gl);
  await h.must('manager', 'm43Save', { rows: [{ svc: ko.id, payee: '*', mode: 'a', val: 555000 }] }); ok(same(inv(ids.G), g0), 'the save alone does not change today\'s invoice either');
  g = await h.must('manager', 'm43Get', {}); ok(g.autoInv === 1, 'one automatic invoice of today to apply on', g.autoInv);
  r = await h.call('manager', 'm43Apply', { after: '' }); const g1 = inv(ids.G);
  ok(r.ok && r.done === 1 && r.changed === 1, 'm43Apply re-prices today\'s automatic invoice', r);
  ok(g1.L.filter(l => l.svc === ko.id).every(l => Number(l.fee) === 555000) && g1.total === g0.total && g1.fees === g0.fees - gl.length * (777000 - 555000), 'today\'s invoice has the new share', { f0: g0.fees, f1: g1.fees });
  let au = aud(); ok(au.length === 1 && au[0].n === 1 && String(au[0].note || '').includes(g0.fees.toLocaleString('en-US')) && String(au[0].note || '').includes(g1.fees.toLocaleString('en-US')) && String(au[0].note || '').includes(g0.total.toLocaleString('en-US')), 'change log: count and totals before / after', au);
  { const row = h.sql(`select user, role from audit where action='m43Apply'`)[0]; ok(row && row.role === 'manager', 'change log row is the manager\'s', row); }
  r = await h.call('manager', 'm43Apply', { after: '' }); ok(r.ok && r.changed === 0 && same(inv(ids.G), g1) && aud().length === 1, 'a second apply changes nothing: no void / re-post, no log row', r);
  ok(same(inv(ids.C), b0.C) && same(inv(ids.B), b0.B), 'the day D invoices are still the recorded ones');
  // an explicit date range (the manager asks for it): day D is re-priced, and it is logged with the range
  h.sql(`insert into cash (day) values ('${D0}')`); r = await h.call('manager', 'm43Apply', { after: '', from: D0, to: D0 }); h.sql(`delete from cash where day='${D0}'`);
  ok(r.ok && r.done === 0 && r.skip >= 5 && same(inv(ids.C), b0.C), 'explicit range: a closed cash day is still left', r);
  r = await h.call('manager', 'm43Apply', { after: '', from: D0, to: D0 }); const c1 = inv(ids.C);
  ok(r.ok && r.changed >= 5 && c1.L.filter(l => l.svc === ko.id).every(l => Number(l.price) === P0 && Number(l.fee) === 555000), 'explicit range: day D takes today\'s shares, the price stays the plan tariff (td1 #15)', { r, L: c1.L });
  ok(same(inv(ids.G), g1), 'explicit range: a day outside it is left');
  au = aud(); ok(au.length === 2 && au[1].from === D0 && au[1].to === D0 && au[1].n === r.changed && /جمع از .* به .* سهم پزشک از .* به /.test(au[1].note || ''), 'explicit range is in the change log with what it changed', au[1]);
  // R: after all that, an untouched rebuild path keeps a re-priced invoice stable too (no drift) and the books balance
  { const r0 = inv(ids.R), sg = JSON.parse(h.sql(`select surg from plans where id='${ids.R}'`)[0].surg), ses = JSON.parse(JSON.stringify(sg.sessions[0])); ses.note = 'بدون تغییر مالی';
    r = await h.call('manager', 'surgFix', { id: ids.R, n: 1, session: ses, actual: sg.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok && same(inv(ids.R), r0), 'a later correction leaves the (re-priced) invoice as recorded', r); }
  { const tb = await h.call('accountant', 'finTrial', {}); const rows = (tb && (tb.rows || tb.items)) || []; const dr = rows.reduce((s, x) => s + (Number(x.dr) || 0), 0), cr = rows.reduce((s, x) => s + (Number(x.cr) || 0), 0); ok(tb && tb.ok !== false && Math.abs(dr - cr) < 1, 'trial balance still balanced', { dr, cr }) }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
