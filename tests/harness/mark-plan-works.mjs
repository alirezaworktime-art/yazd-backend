// The surgery day opens with nothing marked. markPlanWorks(page) marks on the open sheet what is still left of the patient's plan, as an assistant who did all of it would.
export const markPlanWorks = p => p.evaluate(() => {
  const S = surgeryDay, R = getRemainingPlanSections(S.plan, S.prev), g = R.gbr; if (!getGbrTotals(g)) applyGbrTotals(g, convertOldGbrTotals(g, null, 0, getGbrSurgeon()));
  PLAN_SECTIONS.forEach(x => { if (x.cnt && x.id !== 'gbr') { R[x.id].jc = { U: '', L: '' }; R[x.id].cnt = '' } }); R.imp.sp = []; S.s = R; clearProsthesisMarksOfSurgery(); renderSurg() });
