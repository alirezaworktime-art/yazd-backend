const PROSTHESIS_STAGES = ['tmpd', 'tmpx', 'heal', 'impr', 'jig', 'lab', 'rabt', 'frame', 'bite', 'tryin', 'deliv', 'done', 'fail', 'pause'];

/* ---- pros2: prosthesis workflow v2 — work types, test outcomes (تأیید/اصلاح), lab remakes, implant failure, patient pause, repair after delivery ---- */
const PROSTHESIS_TYPES = ['fix', 'aox', 'ovd', 'tmp1'];
/* the owner's order: impression → lab → resin → resin abutment → frame → final */
const PROSTHESIS_PATHS = { fix: ['heal', 'impr', 'lab', 'tryin', 'rabt', 'frame', 'deliv', 'done'], tmp1: ['tmpd', 'heal', 'impr', 'lab', 'tryin', 'rabt', 'frame', 'deliv', 'done'], aox: ['tmpx', 'heal', 'impr', 'jig', 'lab', 'frame', 'tryin', 'deliv', 'done'], ovd: ['heal', 'impr', 'lab', 'bite', 'lab', 'tryin', 'deliv', 'done'] };
const PROSTHESIS_TEST_STAGES = ['rabt', 'frame', 'jig', 'bite', 'tryin'];
const OPTIONAL_PROSTHESIS_STAGES = { fix: ['rabt', 'frame'], tmp1: ['rabt', 'frame'], aox: [], ovd: [] };
const STAGE_APPOINTMENT_KINDS = { tmpx: 'deliv', impr: 'impr', jig: 'tryin', rabt: 'rabt', frame: 'tryin', bite: 'tryin', tryin: 'tryin', deliv: 'deliv', repair: 'rpr', fail: 'rmv', reimp: 'surg' };
const PROSTHESIS_VISIT_KINDS = ['impr', 'tryin', 'rabt', 'deliv', 'rscr', 'rpr'];
const LAB_ORDER_PURPOSES = ['tryin', 'rabt', 'deliv', 'frame', 'bite', 'jig', 'abut', 'tmp'];
const REPAIR_REASON_LABELS = { screw: 'شل شدن پیچ', chip: 'پریدگی یا شکستگی', peri: 'التهاب اطراف ایمپلنت', other: 'سایر' };
const IMPRESSION_METHOD_LABELS = { open: 'تری باز', closed: 'تری بسته', scan: 'اسکن دیجیتال' };
const PROSTHESIS_TYPE_LABELS = { fix: 'تک‌واحد و بریج', aox: 'All-on-X با موقت فوری', ovd: 'اوردنچر', tmp1: 'روکش موقت فوری تک‌واحد' };
const getProsthesisType = pr => PROSTHESIS_TYPES.includes(pr && pr.type) ? pr.type : 'fix';
const getProsthesisPath = t => PROSTHESIS_PATHS[PROSTHESIS_TYPES.includes(t) ? t : 'fix'];
const getProsthesisStageLabel = s => PROSTHESIS_STAGE_LABELS[s] || s;
// the step after a stage on the path; a following «lab» carries what the lab builds next
// (optional steps skipped by default); after an approved (or skipped) test the next piece is always made by the lab
function getNextProsthesisStage(t, st) {
  const P = getProsthesisPath(t), i = P.indexOf(st); if (i < 0) return null;
  const n = P[i + 1]; let j;
  if (n === 'lab') { j = i + 2; while (j < P.length - 1 && (OPTIONAL_PROSTHESIS_STAGES[t] || []).includes(P[j])) j++; }
  else if (!PROSTHESIS_TEST_STAGES.includes(st) || n === 'done') return { st: n };
  else { j = i + 1; while (j < P.length - 1 && (P[j] === 'lab' || (DEFAULT_SKIPPED_STAGES[t] || []).includes(P[j]))) j++; }
  return { st: 'lab', for: P[j] };
}
function detectProsthesisType(o, ses) {
  const d = parseJsonOr(o && o.data, {}) || {}, s = d.s || {}, on = k => { const v = s[k]; return !!(v && v.sel && Object.values(v.sel).some(Boolean)); };
  if (on('aox')) return 'aox'; if (on('ovd')) return 'ovd';
  const sg = parseJsonOr(o && o.surg, null) || {};
  return (ses && ses.tmp) || (sg.sessions || []).some(x => x && x.tmp) ? 'tmp1' : 'fix';
}
function createProsthesisCase(o, ses, ready, by, note) {
  const t = detectProsthesisType(o, ses), st = getProsthesisPath(t)[0], at = nowIso();
  const N = { tmpx: 'پایان جراحی؛ موقت فوری All-on-X باید ظرف ۷۲ ساعت تحویل شود', tmpd: 'پایان جراحی؛ روکش موقت فوری تحویل شد' };
  return { type: t, stage: st, at, ready, log: [{ k: st, at, by: trimToLength(by, 60), note: N[st] || note }] };
}

const DEFAULT_SKIPPED_STAGES = { fix: ['frame'], tmp1: ['frame'], aox: [], ovd: [] };

/* ---------- temporary prosthesis — PMMA tooth by tooth, Essix and denture by jaw, each with its own tariff.
   Paper files: the treatments «روکش موقت Essix» (esx) and «روکش موقت دنچر» (dnt), counted by jaw (scan U / L / B like the surgical guide);
   in «مراحل پروتز» the PMMA steps carry teeth and the Essix step carries the jaw. Accounting: two services so the manager can set tariff and
   doctor share for each. ---------- */
const ESSIX_SERVICE_NAME = 'روکش موقت Essix', TEMPORARY_DENTURE_SERVICE_NAME = 'روکش موقت دنچر';
const JAW_CHOICES = ['U', 'L', 'B'];
