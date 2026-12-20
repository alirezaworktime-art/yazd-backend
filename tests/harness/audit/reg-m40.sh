#!/bin/bash
W=${W:-$(cd "$(dirname "$0")/.." && pwd)}
# full regression on one bundle (m40 and later): bash reg-m40.sh <bundle> <tag>
# lab tests written before m36 run with harness/lab-old-shim.mjs (test work type + referral); t-m24ui is retired (it tested the workbench table that m36 replaced; referral-workbench.ui.test.mjs and side-section-cards.ui.test.mjs cover its place).
# older scenarios run with harness/same-day-shim.mjs (they take the impression on the surgery day); e2e10-m23.mjs answers the new question in the page.
B=$1; T=$2; O=${OUT:-/tmp}/reg-$T.out; : > $O
run() { echo "== $1" >> $O; ( cd $2 && WORKER=$B timeout 580 node --no-warnings --import $W/harness/same-day-shim.mjs --import $W/harness/lab-old-shim.mjs $3 2>&1 | grep -E "^FAIL|ALL OK|FAILED|ERR" | cut -c1-300 >> $O ); }
# tests written for m36 and later run without the lab shim (they test the referral rule itself)
runn() { echo "== $1" >> $O; ( cd $2 && WORKER=$B timeout 580 node --no-warnings --import $W/harness/same-day-shim.mjs $3 2>&1 | grep -E "^FAIL|ALL OK|FAILED|ERR" | cut -c1-300 >> $O ); }
run consultant-outcome-pdf.ui.test.mjs $W/m17 consultant-outcome-pdf.ui.test.mjs
run booking-task-decisions.test.mjs $W/m18 booking-task-decisions.test.mjs
run booking-task-decisions.ui.test.mjs $W/m18 booking-task-decisions.ui.test.mjs
run t-m19 $W/m19 t-m19.mjs
run t-m20 $W/m20 t-m20.mjs
run pen-pad-palm-rejection.ui.test.mjs $W/m21 pen-pad-palm-rejection.ui.test.mjs
run lab-redelivery-handover.test.mjs $W/m22 lab-redelivery-handover.test.mjs
run root-group-handover-sheet.ui.test.mjs $W/m22 root-group-handover-sheet.ui.test.mjs
run order-warnings-and-edits.test.mjs $W/m23 order-warnings-and-edits.test.mjs
run order-warnings-and-edits.ui.test.mjs $W/m23 order-warnings-and-edits.ui.test.mjs
run order-return-and-renewals.test.mjs $W/m25 order-return-and-renewals.test.mjs
run order-return-and-renewals.ui.test.mjs $W/m25 order-return-and-renewals.ui.test.mjs
run lab-definitions.test.mjs $W/m26 lab-definitions.test.mjs
run lab-definitions.ui.test.mjs $W/m26 lab-definitions.ui.test.mjs
run department-outsourcing.test.mjs $W/m27 department-outsourcing.test.mjs
run department-outsourcing.ui.test.mjs $W/m27 department-outsourcing.ui.test.mjs
run full-site-test-fixes.ui.test.mjs $W/m28 full-site-test-fixes.ui.test.mjs
run paper-file-failed-implant.test.mjs $W/m29 paper-file-failed-implant.test.mjs
run paper-file-failed-implant.ui.test.mjs $W/m29 paper-file-failed-implant.ui.test.mjs
run cross-feature-scenarios.test.mjs $W/m30 cross-feature-scenarios.test.mjs
run lab-status-and-paper-file.ui.test.mjs $W/m30 lab-status-and-paper-file.ui.test.mjs
run primary-failure-other-treatments.test.mjs $W/m31 primary-failure-other-treatments.test.mjs
run primary-failure-other-treatments.ui.test.mjs $W/m31 primary-failure-other-treatments.ui.test.mjs
run e2e10-m36 $W/audit e2e10-m36.mjs
run searchable-dropdowns.ui.test.mjs $W/m32 searchable-dropdowns.ui.test.mjs
run full-file-delete-restore.test.mjs $W/m33 full-file-delete-restore.test.mjs
run full-file-delete-restore.ui.test.mjs $W/m33 full-file-delete-restore.ui.test.mjs
run paper-file-reimplant-tabs.ui.test.mjs $W/m34 paper-file-reimplant-tabs.ui.test.mjs
run doctors-report.test.mjs $W/m35 doctors-report.test.mjs
run doctors-report.ui.test.mjs $W/m35 doctors-report.ui.test.mjs
run drug-tracking-code.ui.test.mjs $W/m35 drug-tracking-code.ui.test.mjs
run tariff-edit.ui.test.mjs $W/m35 tariff-edit.ui.test.mjs
runn referral-flow.test.mjs $W/m37 referral-flow.test.mjs
runn qc-exit-step-removal.test.mjs $W/m37 qc-exit-step-removal.test.mjs
runn referral-workbench.ui.test.mjs $W/m37 referral-workbench.ui.test.mjs
runn step-assignment-fixes.test.mjs $W/m37 step-assignment-fixes.test.mjs
runn no-show-cancel-resend.test.mjs $W/m38 no-show-cancel-resend.test.mjs
runn offline-session-queue.ui.test.mjs $W/m38 offline-session-queue.ui.test.mjs
runn side-section-cards.ui.test.mjs $W/m39 side-section-cards.ui.test.mjs
runn employee-own-work-only.test.mjs $W/m40 employee-own-work-only.test.mjs
runn employee-cartable.ui.test.mjs $W/m40 employee-cartable.ui.test.mjs
echo DONE >> $O
