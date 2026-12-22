/* a long file name is cut but keeps its extension */
const l8FName = n => { n = String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim(); if (n.length <= 120) return n; const m = n.match(/(\.[A-Za-z0-9]{1,16})$/), ext = m ? m[1] : ''; return n.slice(0, 119 - ext.length).trim() + '…' + ext; };
