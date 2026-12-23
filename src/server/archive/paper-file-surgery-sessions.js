/* ---- arc3: a paper (archive) file is entered like the surgery day — several dated surgery sessions, each with its works, implants, surgeon and assistants ---- */
const ARC3_SEC = /^[a-z0-9_]{1,16}$/i;
function arc3Names(o) { const r = {}; if (o && typeof o === 'object' && !Array.isArray(o)) Object.keys(o).slice(0, 40).forEach(k => { if (ARC3_SEC.test(k) && typeof o[k] === 'string' && o[k].trim()) r[k] = tcut(o[k], 80); }); return r; }
function arc3Imp(m) { m = m && typeof m === 'object' ? m : {};
  return { b: tcut(m.b, 60) || '', sys: tcut(m.sys, 60) || '', g: ['ir', 'ko', 'it', 'sw', 'rt'].includes(m.g) ? m.g : '', d: tcut(fxNum(m.d), 8) || '', l: tcut(fxNum(m.l), 8) || '', ht: ['cover', 'heal', 'chl', 'none'].includes(m.ht) ? m.ht : '' /* td4: «بدون کاور و هیلینگ» kept */, hs: tcut(m.hs, 12) || '', rs: tcut(m.rs, 12) || 'new', note: tcut(m.note, 120) || 'پرونده‌ی کاغذی' }; }
/* null = old client (sessions built from the implant rows); an array (maybe empty) = the sessions as entered; {error} = refused */
function arc3Ses(a, td, now, hdoc) {
  if (!Array.isArray(a.ses)) return null;
  if (a.ses.length > 30) return { error: 'تعداد جلسه‌های جراحی بیش از حد است (حداکثر ۳۰).' };
  const out = [];
  for (let i = 0; i < a.ses.length; i++) { const x = a.ses[i], L = 'جلسه‌ی ' + pr2N(i + 1) + ': ';
    if (!x || typeof x !== 'object') return { error: L + 'اطلاعات جلسه نامعتبر است.' };
    const day = isDay(x.day) ? x.day : ''; if (!day) return { error: L + 'تاریخ جلسه را درست وارد کنید.' }; if (day > td) return { error: L + 'تاریخ جلسه نمی‌تواند بعد از امروز باشد.' };
    const s = x.s && typeof x.s === 'object' && !Array.isArray(x.s) ? x.s : {}; if (JSON.stringify(s).length > 80000) return { error: L + 'اطلاعات جلسه بیش از حد بزرگ است.' };
    const S = {}; Object.keys(s).slice(0, 60).forEach(k => { if (ARC3_SEC.test(k) && s[k] && typeof s[k] === 'object') S[k] = s[k]; });
    const imp = {}; if (x.imp && typeof x.imp === 'object') Object.keys(x.imp).slice(0, 40).forEach(k => { if (/^[UL][RL][1-8]$/.test(k)) imp[k] = arc3Imp(x.imp[k]); });
    const by = tcut(x.by, 60) || ''; if (!by) return { error: L + 'نام جراح را بنویسید.' };
    const ses = { n: 0, at: day + 'T10:00:00+03:30', jalali: pr2J(day), savedAt: now, by, asst: tcut(x.asst, 60) || '', sa: arc3Names(x.sa), sa2: arc3Names(x.sa2), s: S, imp, fu: [], uncN: Math.max(0, Math.min(40, parseInt(x.uncN, 10) || 0)), note: tcut(x.note, 300) || ((parseInt(x.uncN, 10) > 0 ? 'انکاوری ' + pr2N(Math.min(40, parseInt(x.uncN, 10))) + ' عدد — ' : '') + 'از پرونده‌ی کاغذی (بایگانی)'), arc: 1 };
    const st = p5CleanSt(x.st); if (Object.keys(st).length) ses.st = st;
    out.push(ses); }
  out.sort((p, q) => p.at < q.at ? -1 : p.at > q.at ? 1 : 0).forEach((x, i) => { x.n = i + 1; });
  return out;
}

function a6Sessions0(lines, now, hdoc) {
  const by = {}; lines.forEach(l => { (by[l.day] = by[l.day] || []).push(l); });
  return Object.keys(by).sort().map((day, i) => {
    const L = by[day], solo = L.find(l => ARC6_SOLO[l.k]), imp = {}, sel = [];
    L.filter(l => l.k === 'imp' || l.k === 'sub' || l.k === 'reimp').forEach(l => l.teeth.forEach(t => { let k = t; while (imp[k]) k += 'b'; const m = l.imp[t] || {}; imp[k] = { b: m.b || '', sys: '', g: a6G(m.b), d: m.d || '', l: m.l || '', ht: '', hs: '', rs: (l.k === 'reimp' || l.ri > 0) ? 'redo' : 'new', note: (l.k === 'reimp' || l.ri > 0) ? 'پرونده‌ی کاغذی — کاشت مجدد' : 'پرونده‌ی کاغذی' }; if (l.k === 'imp' && !(l.ri > 0)) sel.push(t); }));
    const s = sel.length ? { imp: { sel: [...new Set(sel)] } } : {};
    return { n: i + 1, at: day + 'T10:00:00+03:30', jalali: pr2J(day), savedAt: now, by: (solo || L[0]).doc || hdoc || '', asst: '', sa: {}, sa2: {}, s, imp, fu: [], uncN: L.filter(l => l.k === 'unc').reduce((a, l) => a + l.n, 0),
      arcL: L.map(l => ({ id: l.id, k: l.k, txt: l.txt, n: l.n, teeth: l.teeth, doc: l.doc, sut: l.sut })), note: 'از پرونده‌ی کاغذی (بایگانی)', arc: 1 };
  });
}

/* «فیل اولیه» in the implant sessions of a paper file (rs = fail, counted by the failure reports; the fixture still leaves the store) */
function a6Sessions(lines,now,hdoc) {
  const S = a6Sessions0(lines, now, hdoc);
  try { S.forEach(ses => { const day = String(ses.at || '').slice(0, 10), used = {};
    lines.filter(l => l.day === day && (l.k === 'imp' || l.k === 'sub' || l.k === 'reimp')).forEach(l => (l.teeth || []).forEach(t => { if (!((l.imp || {})[t] || {}).f) return;
      const k = Object.keys(ses.imp || {}).find(x => !used[x] && x.replace(/b+$/, '') === t); if (!k) return; used[k] = 1; ses.imp[k].rs = 'fail'; ses.imp[k].note = 'پرونده‌ی کاغذی — فیل اولیه'; })); }); } catch (e) { console.error('m2 fail', e && e.message); }
  return S;
}

/* m4: client only */
