/* ---- m20 (owner, 2026-11-12) «تعامل لابراتوار و پزشک»: (1) the lab can also open a case — an issue it has with the doctor's work (data.from = 'lab', starts at «منتظر پاسخ پزشک», its own list of issue kinds LF_L.labIssues); (2) a third login, user «Nazer» (role lfnazer, «ناظر»): sees every case and the report, changes nothing. Until the manager sets its password, the observer's password is the first password of user «doctor» of this section (no new secret in the code). ---- */
LF_L.labIssues = ['قالب‌گیری نامناسب', 'اسکن ناقص یا بی‌کیفیت', 'ثبت بایت نادرست', 'دستور کار ناقص یا نامشخص', 'رنگ مشخص نشده', 'تراش / فینیش‌لاین نامشخص', 'تأخیر در ارسال کار', 'سایر'];
LF_NAME.lfnazer = 'ناظر'; if (!P7_KV.includes('lfnazer')) P7_KV.push('lfnazer');
/* p7Login: the m20 part (observer login «ناظر») is merged into the single definition (auth/041) */
/* lfPw «nazer»: merged into its definition (lab/108) */
/* lf: «ناظر» only reads; the lab's own new case — merged into its definition (lab/108) */


