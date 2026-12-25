// undo-from-work-list-warns.test.mjs (server + page): the closing of healings is undone while an invoice the accountant made by hand holds the doctor's share of that day. The share
// stays on it, so the user is told, whichever way he undoes: from the work list, from the history, by setting the visit back. The page shows what the server says (its own
// functions, run without a browser). Run: node scripts/run-test.mjs <this file>
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => JSON.stringify(x).slice(0, 700);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, FEE = 210000, D1 = 'دکتر صادقی', T2 = ['LR6', 'UR6'];
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const session = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const one = Object.values(q.session.imp)[0];
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.ucv = 1; q.session.s.ext.sel = []; q.session.st = {}; q.session.s.imp.sel = T2;
  q.session.imp = Object.fromEntries(T2.map(k => [k, Object.assign({}, one, { rs: 'new', ht: 'cover' })])); q.planned = total(id); q.actual = total(id); return q; };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: total(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); await h.must('surgery', 'surgSave', session(id, name)); return id; };
const shares = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]').filter(l => l.shOnly)).reduce((a, l) => a + Number(l.fee), 0);
const recs = id => h.sql(`select tooth from unc_rec where plan='${id}' order by tooth`).map(r => r.tooth).join(), marks = id => Object.keys(JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}').unc || {}).sort().join();
const workOf = id => h.tasks(id).find(t => t.kind === 'uncover' && !t.done).id, visitOf = async (id, n) => { const v = h.appts(id).find(a => a.kind === 'uncover' && a.st === 'set'); if (v) return v.id; await h.appt(id, n, 'uncover', h.today(), workOf(id)); return h.appts(id).find(a => a.kind === 'uncover' && a.st === 'set').id; };
const newest = id => h.sql(`select id from events where plan='${id}' and undone=0 and kind<>'evUndo' order by at desc, rowid desc limit 1`)[0].id, undo = id => h.call('staff', 'evUndo', { eid: newest(id), by: 'منشی' });
try {
  const svc = h.sql("select id from fin_svc where name='بستن هیلینگ'")[0].id; h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${svc}', id, ${FEE} from fin_payee where kind='doctor'`);
  const N = ['بیمار یک', 'بیمار دو', 'بیمار سه', 'بیمار چهار'], P = []; for (const n of N) P.push(await mk(n)); const [A, B, C, D] = P, told = r => r.ok && /حسابدار/.test(r.warn || '');
  await h.travel(95); const wA = workOf(A), wB = workOf(B), vC = await visitOf(C, N[2]), vD = await visitOf(D, N[3]), day = h.today(), close = w => h.must('staff', 'taskDone', { id: w, how: 'did', doc: D1, unc: T2, by: 'منشی' });
  const byHand = id => h.sql(`update fin_inv set by='حسابدار' where plan='${id}' and st='ok' and day='${day}'`), reopen = w => h.call('staff', 'taskDone', { id: w, undo: true, by: 'منشی' });
  // ---- the automatic invoice: the undo takes the share away, nothing to tell
  let r = await close(wA); ok(!r.warn && shares(A) === 2 * FEE, 'closed from the work list: two shares of 210,000', [r, shares(A)]);
  r = await reopen(wA); ok(r.ok && !r.warn && !recs(A) && shares(A) === 0, 'undone from the work list: the shares go, no warning', [r, recs(A), shares(A)]);
  await close(wA); ok(shares(A) === 2 * FEE, 'done again: two shares, not four', shares(A));
  // ---- the accountant's own invoice
  await close(wB); byHand(B); const warned = await reopen(wB); ok(told(warned) && !recs(B) && shares(B) === 2 * FEE, "undone from the work list, the share is on the accountant's invoice: the user is told", [warned, recs(B), shares(B)]);
  for (const v of [vC, vD]) await h.must('staff', 'apptSet', { aid: v, st: 'done', doc: D1, unc: T2, by: 'منشی' }); [C, D].forEach(byHand);
  r = await undo(C); ok(told(r), 'undone from the history: told', r); r = await h.call('staff', 'apptSet', { aid: vD, st: 'set', by: 'منشی' }); ok(told(r), 'the visit set back: told', r);
  // ---- the page: the button «برگرداندن» of the message after a work is done, and the one of the work list
  const html = await (await fetch(h.url)).text(), cut = (a, z) => { const i = html.indexOf(a), j = html.indexOf(z, i); if (i < 0 || j < 0) throw new Error('not found in the page: ' + a); return html.slice(i, j); };
  const page = answer => { const asked = [], el = () => ({ children: [], hidden: false, dataset: {}, appendChild(c) { this.children.push(c); } }), box = el(), on = [];
    const env = { $: id => id === 'toast' ? box : { value: '', hidden: true }, document: { createElement: el, addEventListener: (k, f) => on.push(f) }, setTimeout: () => 0, clearTimeout: () => {}, toast: () => {}, alertMsg: () => {}, api: async (a, b) => { asked.push([a, b]); return b.undo ? answer : { ok: true }; },
      askDialog: x => asked.push(['dialog', x.msg]), ROLE_LBL: {}, currentRole: 'staff', receptionTasks: [], renderTasks: () => {}, pollQueue: () => {}, TASK_ALL: {}, TASK_DONE: {}, currentPatientFile: null };
    return { asked, box, on, run: code => new Function(...Object.keys(env), code)(...Object.values(env)) }; };
  const click = d => { const t = { dataset: d, disabled: false, isConnected: true, closest() { return this; } }; return { target: t, preventDefault() {}, stopImmediatePropagation() {} }; }, shown = p => p.asked.filter(x => x[0] === 'dialog').map(x => x[1]);
  const TOAST = cut('function toastUndo(', 'const APPOINTMENT_STATUS_MESSAGES'), DONE = cut("document.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('button[data-tdone]')", '},true);') + '},true);', LIST = cut("document.addEventListener('click',async e=>{const t=e.target.closest('button');if(!t)return;\n  if(t.dataset.tall)", '}}});') + '}}});';
  for (const [t, answer, want] of [['a warning', warned, 1], ['no warning', { ok: true }, 0]]) {
    const p = page(answer); p.run(TOAST + DONE); await p.on[0](click({ tdone: 'w1' })); const b = p.box.children.find(c => c.className === 'tundo'); await b.onclick();
    ok(p.asked.some(x => x[0] === 'taskDone' && x[1].undo) && shown(p).length === want && (!want || shown(p)[0] === warned.warn), 'the page, «برگرداندن» after the work, ' + t + ': ' + (want ? 'shown' : 'no dialog'), p.asked);
    const q = page(answer); q.run(LIST); await q.on[0](click({ tundo: 'w1' })); ok(q.asked.some(x => x[0] === 'taskDone' && x[1].undo) && shown(q).length === want, 'the page, undo in the work list, ' + t + ': ' + (want ? 'shown' : 'no dialog'), q.asked); }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++; }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
