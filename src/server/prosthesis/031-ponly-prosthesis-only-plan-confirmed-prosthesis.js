/* ---------- ponly: prosthesis-only plan confirmed → prosthesis starts at impression, reception books the impression ---------- */
function l4PrType(d) { const s = (d && d.s) || {}; const on = k => { const v = s[k]; return v && typeof v === 'object' && ((Array.isArray(v.sel) && v.sel.length) || (v.sel && typeof v.sel === 'object' && Object.keys(v.sel).length) || Number(v.cnt) > 0); }; return on('aox') ? 'aox' : on('ovd') ? 'ovd' : 'fix'; }

