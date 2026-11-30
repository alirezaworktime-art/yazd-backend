/* ---- names: keep the extension when a long file name is cut; more image types ---- */
const L8_EXT = /\.(stl|ply|obj|zip|rar|7z|dcm|3oxz|constructioninfo|jpg|jpeg|jfif|png|webp|heic|heif|gif|bmp|tif|tiff|pdf|mp4|mov|html|htm|txt|webm|ogg|oga|m4a|mp3|wav|aac)$/i;
L2_EXT.test = s => L8_EXT.test(String(s));
const l8FName = n => { n = String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim(); if (n.length <= 120) return n; const m = n.match(/(\.[A-Za-z0-9]{1,16})$/), ext = m ? m[1] : ''; return n.slice(0, 119 - ext.length).trim() + '…' + ext; };
