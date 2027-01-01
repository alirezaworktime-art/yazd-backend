/* surgery sessions of a paper file: several dated ones, each with works, implants, surgeon, assistants */
const SECTION_KEY_PATTERN = /^[a-z0-9_]{1,16}$/i;
function cleanAssistantNames(o) { const r = {}; if (o && typeof o === 'object' && !Array.isArray(o)) Object.keys(o).slice(0, 40).forEach(k => { if (SECTION_KEY_PATTERN.test(k) && typeof o[k] === 'string' && o[k].trim()) r[k] = trimToLength(o[k], 80); }); return r; }
function cleanPaperImplant(m) { m = m && typeof m === 'object' ? m : {};
  return { b: trimToLength(m.b, 60) || '', sys: trimToLength(m.sys, 60) || '', g: isImplantGroupKey(m.g) ? m.g : '', d: trimToLength(toTrimmedEnglishDigits(m.d), 8) || '', l: trimToLength(toTrimmedEnglishDigits(m.l), 8) || '', ht: ['cover', 'heal', 'chl', 'none'].includes(m.ht) ? m.ht : '' /* td4: «بدون کاور و هیلینگ» kept */, hs: trimToLength(m.hs, 12) || '', rs: trimToLength(m.rs, 12) || 'new', note: trimToLength(m.note, 120) || 'پرونده‌ی کاغذی' }; }
/* null = old client (sessions built from the implant rows); an array (maybe empty) = the sessions as entered; {error} = refused */
function cleanPaperSurgerySessions(a, td, now, hdoc) {
  if (!Array.isArray(a.ses)) return null;
  if (a.ses.length > 30) return { error: 'تعداد جلسه‌های جراحی بیش از حد است (حداکثر ۳۰).' };
  const out = [];
  for (let i = 0; i < a.ses.length; i++) { const x = a.ses[i], L = 'جلسه‌ی ' + toPersianDigits(i + 1) + ': ';
    if (!x || typeof x !== 'object') return { error: L + 'اطلاعات جلسه نامعتبر است.' };
    const day = isDay(x.day) ? x.day : ''; if (!day) return { error: L + 'تاریخ جلسه را درست وارد کنید.' }; if (day > td) return { error: L + 'تاریخ جلسه نمی‌تواند بعد از امروز باشد.' };
    const s = x.s && typeof x.s === 'object' && !Array.isArray(x.s) ? x.s : {}; if (JSON.stringify(s).length > 80000) return { error: L + 'اطلاعات جلسه بیش از حد بزرگ است.' };
    const S = {}; Object.keys(s).slice(0, 60).forEach(k => { if (SECTION_KEY_PATTERN.test(k) && s[k] && typeof s[k] === 'object') S[k] = s[k]; });
    const imp = {}; if (x.imp && typeof x.imp === 'object') Object.keys(x.imp).slice(0, 40).forEach(k => { if (/^[UL][RL][1-8]$/.test(k)) imp[k] = cleanPaperImplant(x.imp[k]); });
    const by = trimToLength(x.by, 60) || ''; if (!by) return { error: L + 'نام جراح را بنویسید.' };
    const ses = { n: 0, at: day + 'T10:00:00+03:30', jalali: formatJalaliDate(day), savedAt: now, by, asst: trimToLength(x.asst, 60) || '', sa: cleanAssistantNames(x.sa), sa2: cleanAssistantNames(x.sa2), s: S, imp, fu: [], uncN: Math.max(0, Math.min(40, parseInt(x.uncN, 10) || 0)), note: trimToLength(x.note, 300) || ((parseInt(x.uncN, 10) > 0 ? 'انکاوری ' + toPersianDigits(Math.min(40, parseInt(x.uncN, 10))) + ' عدد — ' : '') + 'از پرونده‌ی کاغذی (بایگانی)'), arc: 1 };
    const st = cleanUnitAssistants(x.st); if (Object.keys(st).length) ses.st = st;
    out.push(ses); }
  out.sort((p, q) => p.at < q.at ? -1 : p.at > q.at ? 1 : 0).forEach((x, i) => { x.n = i + 1; });
  return out;
}

function buildBasicPaperSessions(lines, now, hdoc) {
  const by = {}; lines.forEach(l => { (by[l.day] = by[l.day] || []).push(l); });
  return Object.keys(by).sort().map((day, i) => {
    const L = by[day], solo = L.find(l => PAPER_MAIN_SURGERY_KINDS[l.k]), imp = {}, sel = [];
    L.filter(l => l.k === 'imp' || l.k === 'sub' || l.k === 'reimp').forEach(l => l.teeth.forEach(t => { let k = t; while (imp[k]) k += 'b'; const m = l.imp[t] || {}; imp[k] = { b: m.b || '', sys: '', g: m.g || getImplantBrandGroup(m.b), d: m.d || '', l: m.l || '', ht: '', hs: '', rs: (l.k === 'reimp' || l.ri > 0) ? 'redo' : 'new', note: (l.k === 'reimp' || l.ri > 0) ? 'پرونده‌ی کاغذی — کاشت مجدد' : 'پرونده‌ی کاغذی' }; if (l.k === 'imp' && !(l.ri > 0)) sel.push(t); }));
    const s = sel.length ? { imp: { sel: [...new Set(sel)] } } : {};
    return { n: i + 1, at: day + 'T10:00:00+03:30', jalali: formatJalaliDate(day), savedAt: now, by: (solo || L[0]).doc || hdoc || '', asst: '', sa: {}, sa2: {}, s, imp, fu: [], uncN: L.filter(l => l.k === 'unc').reduce((a, l) => a + l.n, 0),
      arcL: L.map(l => ({ id: l.id, k: l.k, txt: l.txt, n: l.n, teeth: l.teeth, doc: l.doc, sut: l.sut })), note: 'از پرونده‌ی کاغذی (بایگانی)', arc: 1 };
  });
}

/* «فیل اولیه» in the implant sessions of a paper file (rs = fail, counted by the failure reports; the fixture still leaves the store) */
function buildPaperSessions(lines,now,hdoc) {
  const S = buildBasicPaperSessions(lines, now, hdoc);
  try { S.forEach(ses => { const day = String(ses.at || '').slice(0, 10), used = {};
    lines.filter(l => l.day === day && (l.k === 'imp' || l.k === 'sub' || l.k === 'reimp')).forEach(l => (l.teeth || []).forEach(t => { if (!((l.imp || {})[t] || {}).f) return;
      const k = Object.keys(ses.imp || {}).find(x => !used[x] && x.replace(/b+$/, '') === t); if (!k) return; used[k] = 1; ses.imp[k].rs = 'fail'; ses.imp[k].note = 'پرونده‌ی کاغذی — فیل اولیه'; })); }); } catch (e) { console.error('m2 fail', e && e.message); }
  return S;
}
/* the form names a brand and its system in one text («JD Plus»); the store and the surgery page keep them apart. The fixtures of the sessions get the brand and system of the catalogue, so the paper file takes
   the stock of the same item. An implant recorded before in one text (was = the sessions of the file until now) stays as it was recorded: its stock row is on the item of that name. */
function nameFixturesAsInStock(sessions, was, catalog) {
  const C = (Array.isArray(catalog) ? catalog : []).filter(c => c && c.b), key = (day, k, m) => [day, k, normalizeText(m.b), normalizeSize(m.d), normalizeSize(m.l)].join('|'), dayOf = s => String((s && s.at) || '').slice(0, 10);
  const old = new Set(); was.filter(s => s && s.arc).forEach(s => Object.keys(s.imp || {}).forEach(k => { const m = s.imp[k] || {}; if (m.b && !m.sys) old.add(key(dayOf(s), k, m)); }));
  sessions.forEach(s => Object.keys(s.imp || {}).forEach(k => { const m = s.imp[k], b = normalizeText(m.b); if (!b || m.sys || old.has(key(dayOf(s), k, m)) || C.some(c => !c.sys && normalizeText(c.b) === b)) return;
    const c = C.find(c => c.sys && normalizeText(c.b + ' ' + c.sys) === b); if (c) { m.b = c.b; m.sys = c.sys; } }));
}
