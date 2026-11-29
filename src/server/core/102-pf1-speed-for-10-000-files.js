/* ---- pf1 (owner, 2026-11-06): speed for 10,000 files without changing results —
   (1) the file-number check uses its index (SQLite does not pick the partial JSON index by itself: 220 ms → 0 ms);
   (2) the manager dashboard gets compact data: payments summed per day, only waiting cheques that are late (plus one total),
   only open lab orders, plan rows as arrays with a string table; appointments / tasks (unused by the dashboard) are dropped.
   The client rebuilds the old shape, so the dashboard code and its numbers stay exactly the same. ---- */
/* (2) the compact dashboard data now lives in the single stats() in reports/013-manager-dashboard.js */

