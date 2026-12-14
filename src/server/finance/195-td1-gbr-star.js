/* ---------- td1 (owner, 2026-12-14): the service «GBR ستاره‌دار» (finance/044) exists in every database — made once from «GBR 1»: same price, category,
   doctor fees (fin_fee) and shares (fin_share), right after it in the list. The manager can change its price / shares like any service. ---------- */
let TD1_STAR_READY = false;
async function td1StarInit(db) { if (TD1_STAR_READY) return; try {
  const sv = (await db.prepare('SELECT id, name, cat, price, rule, ord FROM fin_svc').all()).results, g = sv.find(x => normN(x.name) === normN('GBR 1'));
  if (!sv.some(x => normN(x.name) === normN(TD1_STAR)) && g) await db.batch([
    db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svtd1gs', TD1_STAR, g.cat || 's', Number(g.price) || 0, g.rule || 'doctor', (Number(g.ord) || 0)),
    db.prepare('INSERT OR IGNORE INTO fin_fee (svc,payee,amount) SELECT ?, payee, amount FROM fin_fee WHERE svc=?').bind('svtd1gs', g.id),
    db.prepare('INSERT OR IGNORE INTO fin_share (svc,payee,mode,val,upd,by) SELECT ?, payee, mode, val, upd, by FROM fin_share WHERE svc=?').bind('svtd1gs', g.id)]);
  TD1_STAR_READY = true; } catch (e) { console.error('td1 star', e && e.message); } }
{ const _m43td1 = m43Init; m43Init = async function (db) { await _m43td1.apply(this, arguments); await td1StarInit(db); }; }
