/* the title and detail of a history line, made from the request and what changed */
function describePlanChanges(prev, d) {
  if (!prev || !d) return '';
  const L = [], pt = Number(prev.total) || 0, nt = Number(d._total) || 0;
  if (pt !== nt && (pt || nt)) L.push('مبلغ ' + formatToman(pt) + ' ← ' + formatToman(nt));
  const BR = { ir: 'ایرانی', ko: 'کره‌ای', it: 'ایتالیایی', sw: 'سوئیسی', rt: 'Root', ref: 'ارجاع به مشاور' };
  if ((prev.brand || '') !== (d.brand || '') && (prev.brand || d.brand)) L.push('برند ' + (BR[prev.brand] || prev.brand || '—') + ' ← ' + (BR[d.brand] || d.brand || '—'));
  const pp = prev.pay || {}, np = d.pay || {}; const PK = { opt: 'نوع پرداخت', cs: 'درصد نقد جراحی', cp: 'درصد نقد پروتز', n1: 'تعداد چک جراحی', n3: 'تعداد چک پروتز', disc: 'تخفیف', cash: 'جمع نقد', chq1: 'تاریخ چک اول' };
  const ch = Object.keys(PK).filter(k => String(pp[k] ?? '') !== String(np[k] ?? '')).map(k => PK[k]); if (ch.length) L.push('شرایط پرداخت: ' + ch.join('، '));
  const ps = prev.s || {}, ns = d.s || {}; const sec = [...new Set([...Object.keys(ps), ...Object.keys(ns)])].filter(k => JSON.stringify(ps[k] || null) !== JSON.stringify(ns[k] || null)).map(k => PLAN_SECTION_LABELS[k] || k);
  if (sec.length) L.push('بخش‌ها: ' + sec.slice(0, 8).join('، ') + (sec.length > 8 ? '…' : ''));
  return L.join(' · ');
}
async function resolveEventPlanId(db, req, out) {
  if (req.action === 'taskDone' && req.id) { const t = await db.prepare('SELECT plan FROM tasks WHERE id=?').bind(String(req.id)).first(); return t ? t.plan : ''; }
  if (req.action === 'evUndo') return (out && out.id) || '';
  if (req.appt && typeof req.appt === 'object' && req.appt.plan) return String(req.appt.plan);
  if (req.id && typeof req.id === 'string') return req.id;
  if (req.record && req.record.id) return String(req.record.id);
  if (out && out.id && ['queueAdd', 'confirm', 'save', 'toConsult', 'undecided', 'fxArc'].includes(req.action)) return String(out.id);
  if (req.aid) { const a = await db.prepare('SELECT plan FROM appts WHERE id=?').bind(String(req.aid)).first(); return a ? a.plan : ''; }
  if (req.pid && req.action === 'paySet') { const p = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(String(req.pid)).first(); return p ? p.plan : ''; }
  if (req.lid) { const l = await db.prepare('SELECT plan FROM labs WHERE id=?').bind(String(req.lid)).first(); return l ? l.plan : ''; }
  if (req.rid) { const x = await db.prepare('SELECT plan FROM refunds WHERE id=?').bind(String(req.rid)).first(); return x ? x.plan : ''; }
  if (req.fid) { const f = await db.prepare('SELECT plan FROM files WHERE id=?').bind(String(req.fid)).first(); return f ? f.plan : ''; }
  if (req.eid) { const e = await db.prepare('SELECT plan FROM events WHERE id=?').bind(String(req.eid)).first(); return e ? e.plan : ''; }
  return '';
}
/* title and detail of a history line, one case per action (four actions of the queue are answered first) */
async function describePatientEvent(db, req, out) {
  const a7 = req && req.action;
  if (a7 === 'queueOpen' && (req._role === 'consultant')) return ['مشاور پرونده را باز کرد', ''];
  if (a7 === 'fx7aLeft') return ['بیمار رفت؛ به پیگیری مردد رفت', [out && out.from ? 'از ' + (out.from === 'waiting' || out.from === 'reviewing' ? 'کارتابل پزشک طرح درمان' : 'کارتابل مشاور') : '', trimToLength(req.note, 300)].filter(Boolean).join(' · ')];
  if (a7 === 'fx7aBack') return ['مشاور طرح را به پزشک طرح درمان برگرداند', trimToLength(req.note, 400)];
  if (a7 === 'fx7aName') return ['نام بیمار ثبت شد', trimToLength(req.name, 200)];
  /* every other action */
  const a = req.action, d = (req.record && req.record.data) || {};
  switch (a) {
    case 'queueAdd': return ['پذیرش شد', [req.patient && req.patient.city ? 'شهر ' + req.patient.city : '', req.patient && req.patient.ref ? 'معرف: ' + req.patient.ref : ''].filter(Boolean).join(' · ')];
    case 'uncFix': return ['بستن هیلینگ اصلاح شد', trimToLength(req.note, 480)];
    case 'queueUpdate': return ['اطلاعات پذیرش ویرایش شد', ''];
    case 'queueOpen': return ['پزشک طرح درمان را باز کرد', ''];
    case 'queueReopen': return ['دوباره به کارتابل پزشک فرستاده شد', 'کارهای قبلی بسته و نوبت‌های جراحی آینده لغو شد'];
    case 'queueDelete': return ['از صف پذیرش حذف شد', ''];
    case 'save': { const df = describePlanChanges(req._prev, Object.assign({ _total: req.record && req.record.total }, d)); return [d.status === 'draft' ? 'پیش‌نویس طرح ذخیره شد' : 'طرح ویرایش شد', df]; }
    case 'toConsult': { const df = describePlanChanges(req._prev, Object.assign({ _total: req.record && req.record.total }, d)); return ['طرح به مشاور ارسال شد', df]; }
    case 'confirm': { const nx = { book: 'نوبت جراحی بعداً', today: 'جراحی همین امروز' }[req.next] || ''; const df = describePlanChanges(req._prev, Object.assign({ _total: req.record && req.record.total }, d)); return [(req._prev && (req._prev.status === 'confirmed' || req._prev.status === 'modified')) ? 'طرح دوباره تأیید شد' : 'طرح تأیید شد', ['مبلغ ' + formatToman(req.record && req.record.total), req.sign ? 'با امضای بیمار' : 'بدون امضا', ...(req._referral ? ['برای ارجاع به جراح', req._referral.outcome ? 'نتیجه‌ی مشاوره: ' + req._referral.outcome + (req._referral.why ? ' (' + req._referral.why + ')' : '') : ''] : [nx]), df].filter(Boolean).join(' · ')]; }
    case 'undecided': return ['بیمار مردد است', [req.reason ? 'دلیل: ' + req.reason : '', req.note].filter(Boolean).join(' · ')];
    case 'undecidedSet': return [req.to === 'lost' ? 'انصراف قطعی بیمار' : out && out.to === 'consult' ? 'بیمار پذیرفت؛ به کارتابل مشاور برگشت' : 'بیمار پذیرفت؛ به صف نوبت‌دهی رفت', out && out.to === 'consult' ? 'طرح هنوز تأیید و امضا نشده بود' : ''];
    case 'bookLost': return ['انصراف داد؛ به بایگانی رفت', 'نوبت‌های جراحی آینده لغو شد'];
    case 'bookUndo': return ['انصراف برگردانده شد', ''];
    case 'toSurgery': return ['به جراحی ارجاع شد', ''];
    case 'surgSave': { const n = out && out.n, sv = out && out[SURGERY_COST_RESULT]; /* audit2 M1 review: the amount the server stored (an estimate is marked) */ return [(req.finish ? 'جلسه‌ی جراحی ' + n + ' ثبت و درمان جراحی تمام شد' : 'جلسه‌ی جراحی ' + n + ' ثبت شد'), [req.session && req.session.by ? 'جراح: ' + req.session.by : '', 'هزینه‌ی واقعی ' + formatToman(sv ? sv.actual : req.actual) + (sv && sv.est ? ' (برآورد)' : ''),out && out.settle === 'pending' ? 'اختلاف هزینه دارد؛ منتظر تسویه' : ''].filter(Boolean).join(' · ')]; }
    case 'surgStop': return ['جراحی ناتمام بسته شد (بیمار ادامه نداد)', out && out.settle === 'pending' ? 'منتظر تسویه' : ''];
    case 'settleDone': { const P = Array.isArray(req.pays) ? req.pays : []; const s = P.reduce((x, p) => x + (Number(String(p.amount).replace(/[^\d]/g, '')) || 0), 0); return ['تسویه‌ی اختلاف هزینه', [P.length ? 'دریافت ' + formatToman(s) + ' (' + P.map(p => PAYMENT_KIND_LABELS[p.kind] || p.kind).join('، ') + ')' : '', req.refund ? 'استرداد ' + formatToman(req.refund.amount) + ' به بیمار (حسابداری)' : '', req.note].filter(Boolean).join(' · ')]; }
    case 'discharge': return ['ترخیص شد', req.note || ''];
    case 'rxGive': return ['نسخه و دستورات بعد از جراحی چاپ شد', (out && out.items || []).map(x => x.title).join('، ')];
    case 'payAdd': { const p = req.pay || {}; if (out && out.dup) return null; let pos = ''; if (p.pos) { const b = await db.prepare('SELECT name FROM fin_bank WHERE id=?').bind(String(p.pos)).first(); pos = b ? ' (' + b.name + ')' : ''; } return ['پرداخت ثبت شد: ' + (PAYMENT_KIND_LABELS[p.kind] || p.kind) + ' ' + formatToman(p.amount) + pos, [p.part === 's' ? 'بابت جراحی' : p.part === 'p' ? 'بابت پروتز' : '', p.kind === 'chq' && p.due ? 'سررسید ' + p.due : '', p.note].filter(Boolean).join(' · ')]; }
    case 'paySet': { const pr = out && out.pay; return [(pr ? (PAYMENT_KIND_LABELS[pr.kind] || '') + ' ' + formatToman(pr.amount) + ' ' : 'پرداخت ') + (PAYMENT_STATUS_LABELS[req.st] || req.st), req.note || '']; }
    case 'refundPay': return ['استرداد به بیمار پرداخت شد', { cash: 'نقد', card: 'کارت', bank: 'واریز' }[req.method] || ''];
    case 'apptSave': { const ap = req.appt || {}; return [(req.aid || req.task ? 'نوبت تعیین شد: ' : 'نوبت ثبت شد: ') + (APPOINTMENT_KIND_LABELS[ap.kind] || ap.kind || ''), [ap.day, ap.time, ap.doc ? 'با ' + ap.doc : '', ap.note].filter(Boolean).join(' · ')]; }
    case 'apptSet': { if (req.sms) return ['پیامک یادآوری نوبت فرستاده شد', '']; const a2 = await db.prepare('SELECT kind, day, time FROM appts WHERE id=?').bind(String(req.aid || '')).first(); return ['نوبت ' + (a2 ? (APPOINTMENT_KIND_LABELS[a2.kind] || a2.kind) + ' ' + (a2.day || '') : '') + ': ' + (APPOINTMENT_STATUS_LABELS[req.st] || req.st), req.doc ? 'توسط ' + req.doc : '']; }
    case 'taskDone': { const t = await db.prepare('SELECT kind FROM tasks WHERE id=?').bind(String(req.id || '')).first(); return [(req.undo ? 'انجام کار برگردانده شد: ' : 'کار انجام شد: ') + (t ? (TASK_KIND_LABELS[t.kind] || t.kind) : ''), req.note || '']; }
    case 'prosAct': return out && out.evt ? out.evt : null;
    case 'prosSet': return ['مرحله‌ی پروتز: ' + (PROSTHESIS_STAGE_LABELS[req.stage] || req.stage), [req.rep ? 'تکرار مرحله' : '', req.note].filter(Boolean).join(' · ')];
    case 'lab4New': return ['کار تازه در لابراتوار', ((req.order || {}).for || '') + (req.clinic ? ' · کلینیک ' + req.clinic : '')];
    case 'labNew': { const o = req.order || {}; return ['سفارش لابراتوار ثبت شد', [o.type, (o.teeth || []).length ? (o.teeth || []).length + ' دندان' : '', req.due ? 'تحویل ' + req.due : ''].filter(Boolean).join(' · ')]; }
    case 'prosSess': if (out && out.dup1) return null; /* audit2 money R2-B: a session answered as already recorded (dup1) writes no second history line */
      return ['جلسه‌ی پروتز: ' + (PROSTHESIS_SESSION_WORKS[req.work] || req.work || '') + (req.result === 'ok' ? ' — تأیید' : req.result === 'redo' ? ' — اصلاح' : ''), [req.note || '', req.order ? 'سفارش لابراتوار ثبت شد' : ''].filter(Boolean).join(' · ')];
    case 'prosRef': return [req.op === 'clear' ? 'پایان ارجاع به پزشک پروتز' : 'ارجاع به پزشک پروتز', req.by ? 'توسط ' + req.by : ''];
    case 'sendDoc': return ['ارسال به پزشک: ' + (APPOINTMENT_KIND_LABELS[req.kind] || req.kind || ''), req.by ? 'توسط ' + req.by : ''];
    case 'apptRef': { const a1 = await db.prepare('SELECT kind FROM appts WHERE id=?').bind(String(req.aid || '')).first(); return [(req.op === 'clear' ? 'لغو ارجاع نوبت' : 'ارجاع نوبت به پزشک') + (a1 ? ': ' + (APPOINTMENT_KIND_LABELS[a1.kind] || a1.kind) : ''), req.by ? 'توسط ' + req.by : '']; }
    case 'labStart': return ['لابراتوار: دریافت و شروع کار', req.note || ''];
    case 'labSet': return ['لابراتوار: ' + (HISTORY_LAB_STATUS_LABELS[req.st] || req.st || 'پیام'), req.note || ''];
    case 'fileAdd': return ['فایل اضافه شد', req.file ? (req.file.name || '') : ''];
    case 'fileDel': return ['فایل حذف شد', ''];
    case 'setPhoto': return ['عکس بیمار ثبت شد', ''];
    case 'patLink': return [req.off ? 'لینک بیمار غیرفعال شد' : 'لینک اختصاصی بیمار ساخته شد', ''];
    case 'evUndo': return ['برگردانده شد: ' + (out && out.title || ''), ''];
    case 'wbSnooze': return ['بازگشت بیمار به تعویق افتاد', ''];
    case 'fxFile': return req.op === 'next' ? null : ['شماره پرونده: ' + (out && out.file || ''), out && out.old && out.old !== out.file ? 'قبلی: ' + out.old : ''];
    case 'fxNote': return req.op === 'add' ? ['توضیح ثبت شد · ' + (NOTE_STAGE_LABELS[out && out.stage] || ''), ''] : req.op === 'edit' ? ['توضیح ویرایش شد · ' + (NOTE_STAGE_LABELS[out && out.stage] || ''), ''] : req.op === 'del' ? ['توضیح حذف شد', ''] : null;
    case 'fxArc': return [out && out.edit ? 'اطلاعات پرونده‌ی کاغذی ویرایش شد' : 'ورود از پرونده‌ی کاغذی (بایگانی)', (out && out.money) || ''];
    default: return null;
  }
}
