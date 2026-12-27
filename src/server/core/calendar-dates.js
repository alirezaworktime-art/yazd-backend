/* days in Tehran time, Jalali dates, Fridays and official holidays */
const TEH_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
function tehranDay(d) { try { return TEH_FMT.format(d ? new Date(d) : new Date()); } catch (e) { return ''; } }

const isDay = v => { v = String(v || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const d = new Date(v + 'T12:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === v; };
const addDays = (n, from) => tehranDay((from ? Date.parse(from + 'T12:00:00Z') : Date.now()) + n * 864e5);
const addMonths = (n, from) => { const [y, m, dd] = (from || tehranDay(Date.now())).split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return tehranDay(Date.UTC(y, m - 1 + n, Math.min(dd, last), 12)); };

const addDaysTo = (day, n) => { const t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

const JALALI_DATE_FORMAT = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }); /* made once: building it is slow */
const formatJalaliDate = d => { try { return JALALI_DATE_FORMAT.format(new Date(d + 'T12:00:00Z')); } catch (e) { return d; } };

const getTehranDayStartIso = day => new Date(day + 'T00:00:00+03:30').toISOString();

const formatJalaliDateOrText = d => { try { return isDay(d) ? formatJalaliDate(d) : String(d || ''); } catch (e) { return String(d || ''); } };

/* «۱۴۰۵/۱۰/۰۵ ساعت ۱۲:۳۰», in Tehran time */
const TEHRAN_CLOCK_FORMAT = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const formatJalaliMoment = at => { try { const d = new Date(at); return formatJalaliDateOrText(tehranDay(d)) + ' ساعت ' + TEHRAN_CLOCK_FORMAT.format(d); } catch (e) { return ''; } };

const moveFridayToSaturday = d => (isDay(d) && new Date(d + 'T12:00:00Z').getUTCDay() === 5) ? addDays(1, d) : d;

/* h) official holidays (settings.holidays, ISO days): automatic follow-ups move to the next working day, like Fridays */
async function loadHolidays(db) { try { const s = parseJsonOr(await kvGet(db, 'settings'), {}) || {}; return Array.isArray(s.holidays) ? s.holidays.filter(isDay) : []; } catch (e) { return []; } }
function shiftToWorkingDay(due, HOL) { if (!isDay(due)) return due; let n = 0; while (n++ < 12 && (new Date(due + 'T12:00:00Z').getUTCDay() === 5 || (HOL || []).includes(due))) due = tehranDay(Date.parse(due + 'T12:00:00Z') + 864e5); return due; }
