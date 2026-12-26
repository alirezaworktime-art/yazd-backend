// plan-day.mjs: the test server, its database and the real page for tests that follow one plan from the consultant's form to the surgery day and its
// invoice. The amounts are the page's own: the consultant agrees the plan in the form, reception and the surgery day use their own sheets.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
export const A = await import(new URL('../audit/A.mjs', import.meta.url).href);
export const W = ms => new Promise(r => setTimeout(r, ms));
export async function planDay() {
  let h; for (let i = 0; !h; i++) try { h = await A.start() } catch (e) { if (i > 2) throw e; await W(1500) }
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), PE = [], pages = {};
  let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
  const login = async role => { if (pages[role]) return pages[role];
    const c = await br.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
    const p = await c.newPage(), real = p.click.bind(p); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
    /* a sheet still moving on a busy machine: the same button by its own click */
    p.click = async (q, o) => { try { await real(q, { timeout: 6000, ...o }) } catch (e) { if (!/Timeout/.test(e.message)) throw e; await p.evaluate(q => { const b = document.querySelector(q); if (!b || b.disabled) throw new Error('no button ' + q); b.click() }, q) } };
    await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo');
    await p.waitForFunction(r => typeof currentRole !== 'undefined' && currentRole === r, role, { timeout: 30000 }); await W(1200);
    await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return pages[role] = p };
  const row = id => { const o = h.sql(`select * from plans where id='${id}'`)[0]; return Object.assign({}, o, { total: Number(o.total), d: JSON.parse(o.data || '{}'), sg: JSON.parse(o.surg || '{}') }) };
  const until = async (f, what, ms = 20000) => { const t = Date.now(); for (;;) { let v; try { v = await f() } catch (e) { v = null } if (v) return v; if (Date.now() - t > ms) throw new Error('timeout: ' + what); await W(80) } };
  /* a patient the doctor sent to the consultant with the recorded plan (two implants and their crowns); f(data) changes it first */
  const sent = async (nm, f) => { const id = await h.add(nm), q = JSON.parse(JSON.stringify(A.REC.toConsult[0].req).split(A.REC.queueAdd[0].req.id).join(id)); delete q.action; q.record.data.updatedAt = new Date().toISOString(); q.sendId = A.uuid();
    q.record.data.s.ext.sel = []; if (f) f(q.record.data); await h.must('doctor', 'queueOpen', { id }); q.record.data._v = row(id).d.updatedAt; await h.must('doctor', 'toConsult', q); return id };
  /* the consultant's form: open, the general discount (m 'p' percent or 'a' toman), agree */
  const openForm = async (p, id) => { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(700) };
  const discount = async (p, m, v) => { await p.click(`[data-pk1m="${m}"]`); await p.fill('#p_gdv', String(v)); await p.fill('#p_gdwhy', 'آزمایش'); await W(300) };
  const agree = async (p, id, next = 'book') => { await p.click('#confirmBtn'); await W(300); await p.click(`#outSheet [data-out="${next}"]`); await W(500); try { await p.click('#sgnSkip') } catch (e) { } await until(() => row(id).status === 'confirmed', 'agreed') };
  /* a plan agreed before is agreed again with the form as it stands: every sheet on the way is answered, until the plan is stored again */
  const agreeAgain = async (p, id, next = 'book') => { const v = row(id).d.updatedAt; await p.click('#confirmBtn');
    const up = () => p.evaluate(() => ['outSheet', 'sgnSheet', 'fx6SgSheet', 'uxAskSh', 'q7Sheet'].find(i => { const x = document.getElementById(i); return x && !x.hidden }) || '');
    for (let i = 0; i < 8; i++) { const x = await until(async () => await up() || (row(id).d.updatedAt !== v && 'done'), 'a sheet of the confirmation'); if (x === 'done') break;
      if (x === 'outSheet') await p.click(`#outSheet [data-out="${next}"]`); else if (x === 'sgnSheet') await p.click('#sgnSkip'); else if (x === 'fx6SgSheet') await p.click('#fx6SgKeep'); else if (x === 'uxAskSh') await p.click('#uxAskOk'); else await p.click('#q7Later'); await W(300) }
    await until(() => row(id).d.updatedAt !== v, 'agreed again'); await W(400) };
  /* a value typed in a box of the form */
  const type = (p, id, v) => p.evaluate(([id, v]) => { const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })) }, [id, String(v)]);
  /* the patient is sent to surgery again (a later session), whatever is paid */
  const refer = async id => { await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id);
    return h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'منشی' }) };
  /* what the page counts for the stored plan */
  const pagePlan = (p, id) => p.evaluate(async id => { const j = await api('get', { id }), r = fromDoc(id, j.data || {}), T = calcPlanTotals(getPlanView(r, 1)), b = getEffectiveBrand(r); return { total: planTotal(r), S: T.surg[b], P: T.pros, gd: T.gd ? { d: T.gd.d, dS: T.gd.dS, dP: T.gd.dP } : null } }, id);
  /* what the page counts for the recorded surgery sessions of a file, beside what is stored for it */
  const pageCost = (p, id) => p.evaluate(async id => { const j = await api('get', { id }), r = fromDoc(id, j.data || {}), sg = j.surg || {}, a0 = surgActual(r, sg.sessions || []); return { cost: Math.round(surgeryNetAfterCashDiscount(r, a0)), stored: sg.actual } }, id);
  /* on = this page works as a page of the version before the general discount was counted by plan part: it does not mark the session it records
     (sessionDiscountMark), so it counts and sends that session by the earlier rule, as such a page did; off = the page as it is */
  const earlierPage = (p, on) => p.evaluate(on => { if (typeof sessionDiscountMark !== 'function') return; /* a page that knows no mark is one already */ if (on) { window.markOfThisVersion = window.markOfThisVersion || sessionDiscountMark; sessionDiscountMark = () => ({}) } else if (window.markOfThisVersion) sessionDiscountMark = window.markOfThisVersion }, on);
  const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: A.uuid() });
  const book = async (id, nm, amount) => { h.sql(`update plans set sign='data:image/png;base64,AAAA' where id='${id}' and (sign is null or sign='')`); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); if (amount) await pay(id, amount); await h.must('staff', 'toSurgery', { id }) };
  /* the surgery day through its own form: implants placed on the teeth H (brand group g; those in redo are re-implants), fin = the surgery is finished */
  const openDay = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(1500); await p.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(2500) };
  const place = (p, H, g = 'ko', redo = []) => p.evaluate(([H, g, redo]) => { PLAN_SECTIONS.forEach(x => { const s = surgeryDay.s[x.id]; if (s && s.sel) Object.keys(s.sel).forEach(k => { s.sel[k] = false }) }); surgeryDay.imp = {};
    H.forEach(k => { surgeryDay.s.imp.sel[k] = true; surgeryDay.imp[k] = { b: 'IZEN', sys: '', g, d: '4', l: '10', ht: 'cover', hs: '', rs: redo.includes(k) ? 'redo' : 'new' } }); renderSurg() }, [H, g, redo]);
  const yes = async p => { if (await p.evaluate(() => { const q = document.getElementById('uxAskSh'); return !!q && !q.hidden })) { await p.click('#uxAskOk'); await W(500) } };
  const save = async (p, fin) => { await p.evaluate(fin => { const f = document.getElementById('sg_fin'); if (!f.disabled) f.checked = !!fin; surgSave(document.getElementById('sgSave')) }, fin); await W(500); await yes(p);
    const m = await p.evaluate(() => document.getElementById('sgRev').hidden ? document.getElementById('sgMsg').textContent : ''); if (!m) { await p.click('#srOk'); await W(1500); await yes(p); await W(2500) } await p.evaluate(() => { document.getElementById('sgDone').hidden = true }); return m };
  const session = async (p, id, H, fin, g, redo) => { await openDay(p, id); await place(p, H, g, redo); await W(300); return save(p, fin) };
  const invoices = id => h.sql(`select * from fin_inv where plan='${id}' and st='ok' order by day, no`).map(v => ({ day: v.day, total: Number(v.total), discC: Number(v.discC), discD: Number(v.discD), gdT: v.gdT == null ? null : Number(v.gdT), net: Number(v.net), cd: JSON.parse(v.cd || 'null'), lines: JSON.parse(v.lines || '[]') }));
  return { h, PE, ok, bad: () => bad, login, row, until, sent, openForm, discount, agree, agreeAgain, type, refer, pagePlan, pageCost, earlierPage, pay, book, openDay, place, save, session, invoices, stop: async () => { try { await br.close() } catch (e) { } try { h.stop() } catch (e) { } } };
}
