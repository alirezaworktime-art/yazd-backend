const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const json = o => new Response(JSON.stringify(o), { headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS) });
const nowIso = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const tcut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }

const toEnD = v => String(v == null ? '' : v).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

const pr2N = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);

const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

/* ---- ux5: amounts and dates written for people (Persian digits, separators, Jalali) */
const ux2N = n => { const v = Math.round(Number(n) || 0); try { return v.toLocaleString('fa-IR'); } catch (e) { return String(v); } };
