/* the prosthesis steps of a paper file: kinds, teeth, free redo and cement */
/* paper files: «مراحل پروتز» (kind 'pros': ty = step type, teeth with role a=پایه / p=پونتیک, redo = free, cem = cement brand of «چسب مجدد»; one amount per session
   typed by hand) and «پایه ایمپلنت» per session: new / re-implant 1 / re-implant 2 (ri; free) */
const PAPER_PROSTHESIS_STEPS = { impr: 1, rscr: 1, rabt: 1, deliv: 1, cem: 1, fix: 1, ng: 1, essix: 1, pmma: 1, sgd: 1, pmmail: 1, crimpr: 1, deliv2: 1 };
const PAPER_STEPS_WITH_TEETH = { impr: 1, rscr: 1, rabt: 1, deliv: 1, crimpr: 1, deliv2: 1, pmma: 1, pmmail: 1 }, PAPER_CEMENT_BRANDS = { kerr: 1, gc: 1, pc: 1 };
const isFreeRedoStep = x => (x.k === 'pros' && !!x.redo && !!PAPER_STEPS_WITH_TEETH[x.ty]); /* arc16: re-implant keeps its typed tariff */
/* checks the prosthesis steps; an old PMMA step without teeth can still be saved again */
function checkPaperProsthesisStep(x) {
  if (x && x.k === 'pros' && (x.ty === 'pmma' || x.ty === 'pmmail') && !(Array.isArray(x.teeth) && x.teeth.length)) return '';
  if (x.k !== 'pros') return '';
  if (!PAPER_PROSTHESIS_STEPS[x.ty]) return 'مراحل پروتز: نوع کار را انتخاب کنید.';
  if (PAPER_STEPS_WITH_TEETH[x.ty] && !(Array.isArray(x.teeth) && x.teeth.length)) return 'مراحل پروتز: شماره‌ی پایه و پونتیک را روی شکل دندان‌ها بزنید.';
  if (x.ty === 'cem' && !PAPER_CEMENT_BRANDS[x.cem]) return 'مراحل پروتز: نوع چسب (Kerr، GC یا PC) را انتخاب کنید.';
  return '';
}
/* the extra fields of a line: pros (note up to 1000 characters) and imp (its group is kept) */
function getPaperLineExtras(x) {
  if (x.k === 'imp') { const ri = Number(x.ri); const r = ri === 1 || ri === 2 ? { ri } : {};
    try { if (/^[\w-]{4,40}$/.test(String(x.grp || ''))) return Object.assign({}, r, { grp: String(x.grp) }); } catch (e) { }
    return r; }
  if (x.k !== 'pros') return {};
  const pt = {}; (Array.isArray(x.teeth) ? x.teeth : []).map(String).filter(k => /^(UR|UL|LL|LR)[1-8]$/.test(k)).forEach(t => { pt[t] = x.pt && x.pt[t] === 'p' ? 'p' : 'a'; });
  return Object.assign({ ty: x.ty, pt, redo: !!x.redo && !!PAPER_STEPS_WITH_TEETH[x.ty] ? 1 : 0 }, x.ty === 'cem' ? { cem: x.cem } : {}, { note: trimToLength(String(x.note || '').trim(), 1000) }); /* arc15 */
}
