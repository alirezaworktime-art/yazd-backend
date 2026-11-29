/* ---- billing goes to the center when the doctor name matches a doctor under a center ---- */
{ const _a = l5AcctOf; l5AcctOf = async function (db, l, d, S, A) {
  const id = await _a.apply(this, arguments); if (d && d.acct && (A || []).some(a => a.id === d.acct)) return id;
  const a = (A || []).find(x => x.id === id); if (a && a.parent) { const p = A.find(x => x.id === a.parent && x.active); if (p) return p.id; } return id; }; }
