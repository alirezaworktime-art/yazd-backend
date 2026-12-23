const TEH_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
function tehranDay(d) { try { return TEH_FMT.format(d ? new Date(d) : new Date()); } catch (e) { return ''; } }

const isDay = v => { v = String(v || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const d = new Date(v + 'T12:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === v; };
const addDays = (n, from) => tehranDay((from ? Date.parse(from + 'T12:00:00Z') : Date.now()) + n * 864e5);
const addMonths = (n, from) => { const [y, m, dd] = (from || tehranDay(Date.now())).split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return tehranDay(Date.UTC(y, m - 1 + n, Math.min(dd, last), 12)); };

const addDaysTo = (day, n) => { const t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

const PR2J_FMT = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }); /* made once: building it is slow */
const pr2J = d => { try { return PR2J_FMT.format(new Date(d + 'T12:00:00Z')); } catch (e) { return d; } };

const tehStart = day => new Date(day + 'T00:00:00+03:30').toISOString();

const ux2J = d => { try { return isDay(d) ? pr2J(d) : String(d || ''); } catch (e) { return String(d || ''); } };

const fx7bFri = d => (isDay(d) && new Date(d + 'T12:00:00Z').getUTCDay() === 5) ? addDays(1, d) : d;

/* h) official holidays (settings.holidays, ISO days): automatic follow-ups move to the next working day, like Fridays */
async function ex1Hol(db) { try { const s = parse(await kvGet(db, 'settings'), {}) || {}; return Array.isArray(s.holidays) ? s.holidays.filter(isDay) : []; } catch (e) { return []; } }
function ex1Shift(due, HOL) { if (!isDay(due)) return due; let n = 0; while (n++ < 12 && (new Date(due + 'T12:00:00Z').getUTCDay() === 5 || (HOL || []).includes(due))) due = tehranDay(Date.parse(due + 'T12:00:00Z') + 864e5); return due; }
/* d) backup copy check: the nightly job asks the Cloudflare copy for its row counts (same import key, nothing written) */
/* d2) the nightly copy sends oc_plan (other clinics' treatment plans) but the import never stored it — found by the new count check */
