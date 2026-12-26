/* finding patients by the text of a search box: file number, name, national id or mobile (the one rule of every server search) */
/* the same letters, digits and order as the page's own search (yazd-frontend core/patient-search.js): change both together */
const normalizeSearchText = s => toEnglishDigits(s).toLowerCase().replace(/[يىئ]/g, 'ی').replace(/[كڪ]/g, 'ک').replace(/[آأإٱ]/g, 'ا').replace(/[ةۀەہھ]/g, 'ه').replace(/ؤ/g, 'و')
  .replace(/[\u0621\u0640\u064B-\u065F\u0670\u00AD\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
/* a file number as it is compared: no spaces, no leading zeros */
const toFileNumberKey = v => normalizeSearchText(v).replace(/ /g, '').replace(/^0+(?=\d)/, '');
/* a mobile without +98, 0098, 98 or the leading 0 */
const getMobileCore = d => d.replace(/^(0098|98(?=\d{10}$)|0)/, '');
/* the typed text as the matcher reads it; null when nothing is typed */
function parsePatientSearch(text) {
  const t = normalizeSearchText(text); if (!t) return null;
  const digits = /^[\d +().-]*\d[\d +().-]*$/.test(t) ? t.replace(/\D/g, '') : '';
  const abroad = digits.startsWith('0098') ? digits.slice(4) : t.startsWith('+98') ? digits.slice(2) : digits.startsWith('989') ? digits.slice(2) : '';
  return { words: t.split(' '), joined: t.replace(/ /g, ''), digits, abroad: abroad.replace(/^0/, '') };
}
/* 1 = exactly this file number, 2 = the name (its words in any order) or a part of the file number, 3 = the national id or the mobile, 0 = no.
   onlyFullNumbers: for a cartable that does not see these two numbers a part of them finds nobody, only the whole number does */
function rankPatientMatch(q, x, onlyFullNumbers) {
  const file = normalizeSearchText(x.fno).replace(/ /g, ''); if (file && file === q.joined) return 1;
  const name = normalizeSearchText(x.name).replace(/ /g, ''); if (q.words.every(w => name.includes(w)) || (file && file.includes(q.joined))) return 2;
  if (q.digits.length < 3) return 0;
  const nid = toEnglishDigits(x.nid).replace(/\D/g, ''), core = getMobileCore(toEnglishDigits(x.phone).replace(/\D/g, '')), phone = core && '0' + core;
  if (onlyFullNumbers) return q.digits.length >= 10 && (nid === q.digits || (core.length === 10 && core === getMobileCore(q.digits))) ? 3 : 0;
  return nid.includes(q.digits) || phone.includes(q.digits) || (q.abroad.length >= 3 && phone.startsWith('0' + q.abroad)) ? 3 : 0;
}
/* the files the text finds, best first and newest first in each group; keep = which files count */
async function findPatientFiles(db, text, { onlyFullNumbers = false, limit = 20, keep = null } = {}) {
  const q = parsePatientSearch(text); if (!q) return [];
  const groups = [[], [], []];
  for (const x of await readPlanListRows(db)) { if (keep && !keep(x)) continue; const k = rankPatientMatch(q, x, onlyFullNumbers); if (k) groups[k - 1].push(x); }
  return groups.flat().slice(0, limit);
}
