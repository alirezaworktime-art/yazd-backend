/* the open lab orders of a patient */
const m22OpenLabs = async (db, plan) => (await db.prepare("SELECT id, st, no, data FROM labs WHERE plan=? AND st NOT IN ('done','cancel')").bind(plan).all()).results;

