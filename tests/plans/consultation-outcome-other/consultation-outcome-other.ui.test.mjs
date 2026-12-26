// consultation-outcome-other.ui.test.mjs (page + server): the consultation outcome sheet has a 5th choice «سایر» with a required text. Server: no text →
// refused; with text → the plan goes to «تصمیم نگرفت» (queue undecided) like «می‌خواهد فکر کند», reception's follow-ups fol1 / fol4 carry «سایر: <text>»,
// the file keeps it (lost.r «سایر», lost.note, lost.o 'other'); accepting later (undecidedSet back) works the same. Page: the sheet (desktop 1280 / phone 390
// screenshots in OUT), the required-text message, the save, the reception follow-up card showing «سایر — <text>», the file history label.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1280, vh = 900) => { const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', acceptDownloads: true }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss());
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
const openPlan = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(2500); await p.evaluate(() => { showView('queue'); renderQueue() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200) };
const row = id => h.sql(`select queue, lost from plans where id='${id}'`)[0];
try {
  // ---- server ----
  { const nm = 'بیمار سایر سرور', id = await h.add(nm); await h.plan(id, nm);
    const rec = { id, data: JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data), name: nm, nid: '', status: 'draft', total: 0 };
    const r0 = await h.call('consultant', 'undecided', { record: rec, reason: 'سایر', note: '  ', out: 'other', sendId: A.uuid() });
    ok(r0.ok === false && /سایر/.test(r0.error) && row(id).queue === 'consult', 'server: «سایر» without text is refused and the plan stays with the consultant', r0);
    rec.data.updatedAt = new Date(Date.now() + 5000).toISOString();
    const r1 = await h.call('consultant', 'undecided', { record: rec, reason: 'قیمت', note: 'منتظر جواب بیمه', out: 'other', sendId: A.uuid() });
    const L = JSON.parse(row(id).lost || '{}'), T = h.tasks(id).filter(t => !t.done);
    ok(r1.ok === true && row(id).queue === 'undecided' && L.r === 'سایر' && L.note === 'منتظر جواب بیمه' && L.o === 'other', 'server: «سایر» → queue undecided, file keeps «سایر» and the text', { r1, L });
    ok(T.filter(t => ['fol1', 'fol4'].includes(t.kind)).length === 2 && T.every(t => !['fol1', 'fol4'].includes(t.kind) || /^سایر: منتظر جواب بیمه$/.test(h.sql(`select info from tasks where id='${t.id}'`)[0].info)), 'server: reception follow-ups fol1 / fol4 with «سایر: <text>»', T);
    const q = await h.call('staff', 'queue', { ver: '', qh: '' }); ok((q.tasks || []).some(t => t.plan === id && t.kind === 'fol1' && /^سایر: /.test(t.info || '')), 'server: the reception queue lists the follow-up with the text', '');
    const b = await h.call('staff', 'undecidedSet', { id, to: 'back' });
    ok(b.ok === true && ['consult', 'done'].includes(row(id).queue) && !h.tasks(id).some(t => !t.done && ['fol1', 'fol4'].includes(t.kind)), 'server: accepting later works the same (back to the cartable, follow-ups closed)', { b, q: row(id).queue });
    // «فکر کند» unchanged
    const nm2 = 'بیمار فکر سرور', id2 = await h.add(nm2); await h.plan(id2, nm2); const rec2 = { id: id2, data: JSON.parse(h.sql(`select data from plans where id='${id2}'`)[0].data), name: nm2, nid: '', status: 'draft', total: 0 };
    const r2 = await h.call('consultant', 'undecided', { record: rec2, reason: 'قیمت', note: '', sendId: A.uuid() }); const L2 = JSON.parse(row(id2).lost || '{}');
    ok(r2.ok === true && L2.r === 'قیمت' && !L2.o && h.tasks(id2).some(t => t.kind === 'fol1' && h.sql(`select info from tasks where id='${t.id}'`)[0].info === 'قیمت'), '«می‌خواهد فکر کند» is unchanged (reason, no text required)', L2);
  }
  // ---- page ----
  const nm = 'بیمار سایر صفحه', id = await h.add(nm); await h.plan(id, nm);
  for (const [tag, vw, vh] of [['phone', 390, 844], ['desk', 1280, 900]]) {
    const p = await login('consultant', vw, vh); await openPlan(p, id);
    await p.click('#confirmBtn'); await W(500);
    const s1 = await p.evaluate(() => ({ open: !$('outSheet').hidden, outs: [...document.querySelectorAll('#outSheet [data-out]')].map(b => b.dataset.out), over: [...document.querySelectorAll('#outSheet .outb')].some(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 }) }));
    ok(s1.open && s1.outs.join() === 'book,today,refer,think,other,lost' && !s1.over, tag + ': the outcome sheet has six choices incl. «سایر» and fits', s1);
    if (process.env.OUT) await (await p.$('#outSheet .in')).screenshot({ path: process.env.OUT + '/outcome-sheet-' + tag + '.png' });
    await p.click('#outSheet [data-out="other"]'); await W(400);
    const s2 = await p.evaluate(() => ({ open: !$('unSheet').hidden, title: $('unTitle').textContent, whyHidden: $('unWhyG').hidden, lbl: $('unNoteL').textContent }));
    ok(s2.open && /سایر/.test(s2.title) && s2.whyHidden && /الزامی/.test(s2.lbl), tag + ': «سایر» asks for the text (no reason chips, text required)', s2);
    if (tag === 'phone') { await p.click('#unClose'); await W(300); await p.context().close(); continue }
    await p.click('#unGo'); await W(500);
    const s3 = await p.evaluate(() => ({ msg: $('unMsg').textContent, open: !$('unSheet').hidden })); ok(s3.open && /سایر/.test(s3.msg), tag + ': without text: «متن «سایر» را بنویسید.» and nothing saved', s3);
    ok(h.sql(`select queue from plans where id='${id}'`)[0].queue !== 'undecided', tag + ': nothing saved yet', '');
    await p.fill('#un_note', 'بیمار منتظر وام است'); if (process.env.OUT) await (await p.$('#unSheet .in')).screenshot({ path: process.env.OUT + '/outcome-other-text-' + tag + '.png' });
    await p.click('#unGo'); await W(3500);
    const L = JSON.parse(row(id).lost || '{}'); ok(row(id).queue === 'undecided' && L.o === 'other' && L.note === 'بیمار منتظر وام است', tag + ': saved: «سایر» with the text, the plan left the cartable', L);
    await p.context().close();
  }
  // reception: the follow-up card shows «سایر — <text>»; the file history keeps it
  { await h.travel(7); const p = await login('staff'); await p.evaluate(() => pollQueue(true)); await W(2500);
    const v = await p.evaluate(id => { TASK_ALL.fl = true; renderTasks(); const it = [...document.querySelectorAll('#flList .item')].find(e => e.innerHTML.includes('بیمار سایر صفحه')); return it ? it.innerText : '' }, id);
    ok(/یک هفته بعد/.test(v) && /سایر: بیمار منتظر وام است/.test(v), 'reception follow-up card: «سایر» and the text', v);
    await p.evaluate(([id, nm]) => openFile(id, nm), [id, nm]); await W(3000);
    const f = await p.evaluate(() => (document.getElementById('viewFile') || document.body).innerText);
    ok(/نتیجه‌ی مشاوره: سایر|نتیجه: سایر/.test(f) && /بیمار منتظر وام است/.test(f), 'the file history keeps «سایر» and the text', f.slice(0, 200));
    await p.context().close() }
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
finally { try { await br.close() } catch (e) { } h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
