# قوانین کار روی این مخزن (برای Claude Code)

این مخزن یکی از سه مخزن سامانه‌ی طرح درمان ایمپلنت است: `yazd-backend`، `yazd-frontend`، `yazd-tablet`. هر سه باید کنار هم در یک پوشه باشند (روی لپ‌تاپ مالک: `C:\Users\Admin\Documents\Projects\impyar\`).

## اول این را بخوان
- روی لپ‌تاپ مالک، فایل `C:\Users\Admin\Desktop\implant-cowork\CLAUDE.md` را کامل بخوان. قوانین ثابت، وضعیت نسخه‌ی زنده و کارهای باز آن‌جاست و بر این فایل مقدم است.
- فهرست کامل تصمیم‌های مالک: `C:\Users\Admin\Desktop\implant-cowork\project-docs\memory\implant-plan-site.md`.

## قوانین ثابت مالک (خلاصه)
- پاسخ همیشه فارسی، کوتاه و رک.
- قبل از هر تغییر، هر کامیت، هر push و هر انتشار، سؤال چندگزینه‌ای فارسی بپرس (گزینه‌ی پیشنهادی اول).
- رمز، کلید و توکن هرگز تایپ، چاپ، کپی یا کامیت نشود. پوشه‌ی `secrets/` فقط محلی است.
- این مخزن عمومی است: داده‌ی بیمار هرگز در کد، تست، لاگ یا کامیت نرود. قبل از هر push اجرا کن: `node C:\Users\Admin\Desktop\implant-cowork\repos\leak-check.mjs`.
- حذف، جابه‌جایی یا بازنویسی فایل فقط با اجازه.
- توسعه‌ی معمولی (بدون وصله): هر تغییر مستقیم در خود فایل مربوط در `src/` (سرور: `yazd-backend/src/server/<بخش>/`؛ صفحه: `yazd-frontend/src/`، بعد `node tools/build.mjs`). تابع را همان‌جا که تعریف شده ویرایش کن؛ هرگز تعریف دوباره، لایه یا فایل «پچ» تازه نساز. انتشار: main → staging (خودکار روی alavi-stage.itpelc.ir) → PR از staging به production (فقط همین؛ push مستقیم بسته است) → GitHub خودکار روی سرور یزد و Cloudflare منتشر می‌کند (`yazd-backend/ops/production/`، با بکاپ پایگاه، بررسی داده و برگشت خودکار). ادغام به production فقط با تصمیم مالک.
- بعد از هر تغییر `C:\Users\Admin\Desktop\implant-cowork\claude-code-kit\desktop-backup.ps1` را اجرا کن و مسیر بکاپ را بگو.
- hani.itpelc.ir فقط خواندنی است. هرگز وارد سایت زنده نشو و رمز تایپ نکن؛ بررسی زنده فقط شمارشی.
- در سایت‌های impyar.ir مبلغ‌ها هرگز نباید گم شوند. هیچ نقص ظاهری کوچکی پذیرفته نیست.
- نمودار دندان: سمت چپ تصویر = راست بیمار.
- اگر افزونه‌ی cc-plugin-privacy خواندن کد را رد کرد، دورش نزن و همان موقع به مالک بگو.

## ساختار و نام‌گذاری
- پوشه‌ها: اول نوع فایل (سرور `src/server/`؛ صفحه `src/app/scripts|styles|markup/`)، بعد بخش کاری. سرور ۱۲ پوشه دارد: appointments، archive (پرونده‌های کاغذی، شماره‌ی پرونده، یادداشت‌های بیمار، حذف کامل با سطل ۳۰ روزه)، auth، core، finance، history (سابقه‌ی بیمار، گزارش تغییرها، برگرداندن)، inventory، lab، plans، prosthesis، reports، surgery.
- نام فایل: انگلیسی، kebab-case، ۲ تا ۵ کلمه که بگوید فایل چه می‌کند؛ بدون شماره‌ی تیکت (m50a، td2…) و بدون عدد ترتیب. ترتیب اجرا فقط در `src/server/order.json` و `src/app/page.json` است.
- نام تابع: camelCase انگلیسی که کار تابع را بگوید (فعل اول برای کارها: renderLabOrders، saveChequeRow)؛ بدون شماره‌ی تیکت. تست: `tests/<بخش>/<چه-چیزی-را-می‌آزماید>/<نام>.test.mjs` (تست مرورگر `.ui.test.mjs`).
- خط اول هر فایل سرور یک جمله‌ی انگلیسی است که می‌گوید فایل چه می‌کند (`docs/SERVER-STRUCTURE.md` همان را چاپ می‌کند). بعد از فایل تازه، جابه‌جایی یا تغییر نام: `node tools/structure-server.mjs`.
- کار (action) تازه در سرور: ۱) تابع در فایل بخش خودش؛ ۲) نام کار در جدول هر نقشی که اجازه دارد، در `src/server/core/roles-and-allowed-actions.js` (جدول‌ها ثابت و کامل همان‌جا نوشته شده‌اند؛ جای دیگر چیزی به آن‌ها اضافه نکن)؛ ۳) یک `case` در `core/request-dispatch.js`، یا اگر قاعده‌ی دسترسی خودش را دارد یک `if` در `routeFileAction` (`core/file-action-routing.js`).
- هر نام در کل سرور یک بار تعریف می‌شود: `node tools/redef.mjs . --max 0`.
- فایل تازه: کنار هم‌بخش‌هایش بساز و در فهرست ترتیب، جای درستش اضافه کن. فایل بزرگ را در مرز بالاترین سطح (بیرون از هر تابع) به فایل‌های هم‌بخش تقسیم کن.
- کامیت: یک کار در هر کامیت، پیام روشن انگلیسی «بخش: چه چیزی و چرا».
- `trash/` بایگانی قدیمی است و هیچ کدی از آن استفاده نمی‌کند؛ پس از یک انتشار production بی‌مشکل کل آن حذف می‌شود.

## ساخت و تست (در پوشه‌ی yazd-backend)
- نصب یک‌باره: `npm install`
- ساخت: `npm run build` (فرانت و تبلت را از پوشه‌های کناری می‌خواند و `dist/worker.mjs` می‌سازد)
- تست: `npm test` (در PowerShell و Git Bash هر دو کار می‌کند)
- تست کامل رگرسیون: `npm run test:all` (PowerShell، cmd، Git Bash و لینوکس؛ نتیجه در tests/out/reg-all.out؛ روی GitHub: Actions → Full regression)
- سرور محلی: `npm run dev`
