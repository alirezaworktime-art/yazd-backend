// large-clinic-lists.test.mjs (server): the lists of a clinic with many files.
// 1) every patient of a cartable has the debt / credit badge, beyond the first 400 patients and beyond row 600 of one list too   2) the order of the files list and of the duplicate check (equal
// times, more than five matches) and the first matches of a paper file   3) the lookups read an index, not every file; one patient's account reads his lines only
// 4) debtors and creditors carry the same amounts as the file itself (surgery difference, waiver, returned healing)   5) activity counts per person
// 6) the Persian date of a voucher is made without a new formatter each time
// Run: node scripts/run-test.mjs tests/core/large-clinic-lists/large-clinic-lists.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
import { DatabaseSync } from 'node:sqlite'; import fs from 'node:fs';
let bad = 0; const J = (x, n = 700) => (JSON.stringify(x) || '').slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const file = h.sql('PRAGMA database_list')[0].file, src = fs.readFileSync(process.env.WORKER, 'utf8');
const db = f => { const d = new DatabaseSync(file); d.exec('PRAGMA busy_timeout=8000'); try { return f(d) } finally { d.close() } };
const wrote = () => db(d => d.exec("UPDATE kv SET v=CAST(v AS INTEGER)+1 WHERE k='qver'"));
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
/* n copies of a file (new ids) with its tasks and payments */
const copies = (id, n, set) => db(d => { const row = (t, r) => { const k = Object.keys(r); d.prepare(`INSERT INTO ${t} (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => r[x])) };
  const p = d.prepare('SELECT * FROM plans WHERE id=?').get(id), K = ['tasks', 'pays'].map(t => [t, d.prepare(`SELECT * FROM ${t} WHERE plan=?`).all(id)]), out = []; d.exec('BEGIN');
  for (let i = 0; i < n; i++) { const q = uuid(); out.push(q); row('plans', { ...p, id: q, tok: null, ...(set ? set(p, i) : {}) }); K.forEach(([t, L]) => L.forEach(r => row(t, { ...r, id: (t === 'pays' ? 'x-' : '') + uuid(), plan: q }))) }
  d.exec('COMMIT'); return out });
/* the statement of the built server that holds this text, and how SQLite runs it */
const how = part => { const q = [...src.matchAll(/`(SELECT[^`]*)`|"(SELECT[^"\n]*)"|'(SELECT[^'\n]*)'/g)].map(m => m[1] || m[2] || m[3]).filter(s => s.includes(part)); if (!q.length) return ['no statement: ' + part];
  return q.map(s => db(d => d.prepare('EXPLAIN QUERY PLAN ' + s.replace(/\$\{PLAN_COLUMNS[^}]*\}/, 'id, name')).all().map(x => x.detail).join(' | '))) };
try {
  /* ---- 1) badges ---- */
  const A = await h.add('بیمار الف'); await h.plan(A, 'بیمار الف'); await h.confirm(A, 'بیمار الف', 'book');
  const total = h.sql(`select total from plans where id='${A}'`)[0].total; await pay(A, total + 3000000);
  const C = [A].concat(copies(A, 450)); wrote();
  const q = await h.must('staff', 'queue', { ver: '', qh: '' }), seen = new Set((q.tasks || []).map(t => t.plan));
  ok(C.filter(id => seen.has(id)).length > 400, 'more than 400 patients are in the reception lists', seen.size);
  const no = [...seen].filter(id => C.includes(id) && J((q.rcmBal || {})[id]) !== '{"c":3000000}'); ok(!no.length, 'every one of them has the credit badge of 3,000,000', { without: no.length, x: (q.rcmBal || {})[no[0]] });
  /* a list of more than 600 rows (cheques due) on the consultant's cartable: the patients at its end too */
  const Z = copies(A, 650); db(d => { const s = d.prepare("INSERT INTO pays (id, plan, name, kind, amount, due, st, at) VALUES (?,?,'بیمار الف','chq',1000,?,'wait',?)"); d.exec('BEGIN'); Z.forEach(id => s.run('x-' + uuid(), id, h.today(), new Date().toISOString())); d.exec('COMMIT') }); wrote();
  { const c = await h.must('consultant', 'queue', { ver: '', qh: '' }), L = (c.chq || []).map(x => x.plan).filter(id => Z.includes(id)), no = L.filter(id => J((c.rcmBal || {})[id]) !== '{"c":3001000}');
    ok(L.length === 650 && !no.length, 'consultant: every patient of a list of 650 cheques has the credit badge (a cheque on the way above the cost is credit too)', { rows: L.length, without: no.length, x: (c.rcmBal || {})[no[0]] }) }
  /* ---- 2) order ---- */
  db(d => d.exec("UPDATE plans SET updatedAt='2026-01-02T00:00:00.000Z' WHERE rowid%3=0"));  wrote();
  const li = (await h.must('staff', 'list')).items.map(x => x.id), want = h.sql('select id from plans order by updatedAt desc, rowid desc').map(x => x.id);
  ok(J(li, 1e6) === J(want, 1e6), 'files list: newest first, equal times by the last registered');
  const N = db(d => { d.exec("UPDATE plans SET nid='1234567890' WHERE rowid%50=0"); d.exec("UPDATE plans SET data=json_set(data,'$.h.phone','09131112233') WHERE rowid%40=0"); return 1 }) && h.sql("select id from plans where nid='1234567890' order by rowid limit 5").map(x => x.id);
  let r = await h.must('staff', 'rcp1Dup', { patient: { nid: '1234567890', nophone: 1 }, id: '' }); ok(J(r.dup.map(x => x.id)) === J(N), 'duplicate national id: the first five files', r.dup);
  r = await h.must('staff', 'rcp1Dup', { patient: { nid: '', phone: '09131112233' }, id: '' }); ok(J(r.dup.map(x => x.id)) === J(h.sql("select id from plans where json_extract(data,'$.h.phone')='09131112233' order by rowid limit 5").map(x => x.id)), 'duplicate mobile: the first five files', r.dup);
  r = await h.must('staff', 'm51Dup', { id: '', file: '', nid: '1234567890' }); ok(J(r.nid.map(x => x.id)) === J(N), 'paper file, same national id: the first five files', r.nid);
  /* ---- 3) indexes ---- */
  await h.must('accountant', 'finDash', { months: [] });
  for (const [t, part, ix] of [['files list', 'END pst FROM plans', 'USING COVERING INDEX plans_list2'], ['duplicate check', 'END hn FROM plans', 'USING COVERING INDEX plans_dup'], ['removed failures', "json_type(pros,'$.fails')='array'", 'SEARCH plans USING INDEX plans_pfails'],
    ['prosthesis doctor', "'$.pdoc.name') pd FROM", 'SEARCH plans USING INDEX plans_ppdoc'], ['surgeon hold', "'$.hold') AS h FROM", 'SEARCH plans USING INDEX plans_phold'], ['doctors of the reports', "'$.h.doc') d FROM plans", 'USING INDEX plans_hdoc'],
    ['confirm and referral dates', 'MIN(at) at, user FROM events', 'events USING INDEX events_ctc'], ['balance of one patient up to a day', 'FROM fin_line WHERE live=1 AND acc=? AND party=? AND day<?', 'fin_line_ap (party=? AND acc=? AND day<?)']]) { const e = how(part); ok(e.every(x => x.includes(ix)), t + ': read from its index', e) }
  { const e = db(d => d.prepare("EXPLAIN QUERY PLAN SELECT l.*, d.no FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc IN (WITH RECURSIVE a(code) AS (SELECT ? UNION SELECT f.code FROM fin_acc f JOIN a ON f.parent=a.code) SELECT code FROM a) AND l.day>=? AND l.day<=? AND l.party=? ORDER BY l.day DESC, d.no DESC, l.rowid DESC LIMIT 5000").all().map(x => x.detail).join(' | ')); ok(/SEARCH l USING INDEX fin_line_(ap|party) \(party=\?/.test(e), 'ledger of one patient: his lines only', e) }
  { const e = db(d => ["SELECT id, name FROM plans WHERE nid=? AND id<>? LIMIT 5", "SELECT id, name FROM plans", "SELECT id FROM plans WHERE json_valid(data) AND status='modified'"].map(s => d.prepare('EXPLAIN QUERY PLAN ' + s).all().map(x => x.detail).join())); ok(!/plans_(list|dup|hdoc)/.test(e.join()), 'other searches of the files keep their order (the new indexes are not used)', e) }
  /* ---- 4) debtors and creditors ---- */
  const B = await h.add('بیمار ب'); await h.plan(B, 'بیمار ب'); await h.confirm(B, 'بیمار ب', 'book'); await h.appt(B, 'بیمار ب', 'surg', h.today(), h.tasks(B).find(t => t.kind === 'book').id); await pay(B, total); await h.must('staff', 'toSurgery', { id: B }); await h.surg(B, 'بیمار ب');
  const mk = (x, tot) => copies(B, 1, p => ({ total: tot, surg: JSON.stringify(Object.assign(JSON.parse(p.surg), x)) }))[0];
  const T = total + 20000000, D = [mk({ diff: 7000000 }, T), mk({ diff: 7000000, waived: 2000000 }, T), mk({ diff: 0, hlBack: 1500000 }, T), mk({ diff: 1000000, hlBack: 1500000 }, 1000000)]; wrote();
  const day = h.today(), rep = await h.must('accountant', 'accReport', { from: day, to: day }), by = Object.fromEntries([].concat(rep.debt || rep.debtors || [], rep.cred || rep.creditors || []).map(x => [x.id, x]));
  for (const id of D) { const b = (await h.must('accountant', 'get', { id })).bal, q = b.split, two = q.P > 0 && !q.due && !b.credit, /* before the impression the list has the surgery part */ g = two ? { total: q.S, paid: q.sGot, rest: Math.max(0, q.sRest), credit: b.credit } : b, x = by[id] || {}; if (two && !g.rest) { ok(!by[id] && (rep.pros || []).some(y => y.id === id && y.rest === q.pRest), 'only the prosthesis part is left: not a debtor, in its own list', [x, q]); continue } ok(x.total === g.total && x.paid === g.paid && (x.rest === undefined ? x.credit === g.credit : x.rest === g.rest), 'the list and the file agree: total ' + g.total + ', rest ' + g.rest, [x, g]) }
  { const g = []; for (const id of D.slice(0, 3)) g.push((await h.must('accountant', 'get', { id })).bal.total); ok(g[0] - g[1] === 2000000 && g[0] - g[2] === 8500000, 'the difference, the waiver and the returned healing are in the total', g) }
  /* ---- 5) activity ---- */
  db(d => { const s = d.prepare('INSERT INTO audit (at, user, role, action, target) VALUES (?,?,?,?,?)'), t = new Date(Date.now() - 6e4).toISOString(); for (let i = 0; i < 90; i++) s.run(t, 'کارمند نمونه', i ? 'staff' : 'consultant', i % 3 ? 'apptSave' : 'queueAdd', '') });
  { const a = (await h.must('manager', 'mgrReport', { kind: 'perf', from: day, to: day })).rows.find(x => x.k === 'کارمند نمونه') || {}, b = (await h.must('manager', 'perf', { from: day, to: day })).people.find(x => x.name === 'کارمند نمونه') || {};
    ok(a.n === 90 && a.appt === 60 && a.recv === 30, 'management report: 90 activities, 60 appointments, 30 admissions', a); ok(b.n === 90 && b.role === 'consultant' && J(b.acts) === '{"queueAdd":30,"apptSave":60}', 'performance: the same counts, the first role', b) }
  /* ---- 6) the date of a voucher ---- */
  { const def = src.split('\n').filter(l => /^const (JALALI_DATE_FORMAT|formatJalaliDate) = /.test(l)).join('\n'); let n = 0; const I = { DateTimeFormat: function (...a) { n++; return new Intl.DateTimeFormat(...a) } }, f = new Function('Intl', def + '; return formatJalaliDate')(I);
    const L = ['2026-03-20', '2026-03-21', '2026-12-22'].map(f); ok(J(L) === J(['۱۴۰۴/۱۲/۲۹', '۱۴۰۵/۰۱/۰۱', '۱۴۰۵/۱۰/۰۱']) && f('x') === 'x', 'the Persian dates', L); ok(n === 1, 'one formatter for all of them', n) }
} catch (e) { bad++; console.log('FAIL', e && e.stack) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
