/* ---------- pa5: assistant per tooth in surgery sessions; implant failure per abutment at uncovering or any prosthesis stage, with a future re-implant appointment ---------- */
/* sections that are the surgeon's alone, never split to assistants (pontics too) */
const SINGLE_PERFORMER_SECTIONS = ['imp', 'ovd', 'aox', 'sub', 'pon'];
/* units of a section = the selected keys (teeth, items, quadrants); ses.st[sec][key] = the assistant who did that unit */
const listSectionUnits = s => { if (!s || typeof s !== 'object') return []; const on = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]); return [...on(s.sel), ...on(s.isel)]; };
const cleanUnitAssistants = st => { const out = {}; if (!st || typeof st !== 'object') return out; Object.keys(st).slice(0, 30).forEach(id => { const m = st[id]; if (!m || typeof m !== 'object' || SINGLE_PERFORMER_SECTIONS.includes(id)) return; const o = {}; Object.keys(m).slice(0, 64).forEach(k => { const v = trimToLength(m[k], 60); if (v) o[trimToLength(k, 12)] = v; }); if (Object.keys(o).length) out[id] = o; }); return out; };
/* who did each unit of a section: {name: [keys]} */
function groupUnitsByPerformer(ses, id) {
  const S = (ses && ses.s) || {}, s = S[id]; if (!s || SINGLE_PERFORMER_SECTIONS.includes(id)) return null;
  const a1 = ses.by || (ses.sa || {})[id] || ses.asst || getDefaultSurgeon() /* td2 (owner, 2026-12-17): a section with nobody named = the default surgeon (finance/197); td1 (owner, 2026-12-14): a unit without a «قلم پزشک» mark is the surgeon's, whoever assisted — recorded sessions too */, a2 = (ses.sa2 || {})[id] || '', st = (ses.st || {})[id] || {}, out = {};
  listSectionUnits(s).forEach(k => { const w = st[k] || a1; if (!w) return; (out[w] = out[w] || []).push(k); });
  if (!ses.by && a2 && !out[a2] && !Object.keys(st).length) { /* second assistant named but no split recorded: both names, no per-tooth data */ out[a2] = []; }
  return out;
}
