<p align="center">
  <img src="assets/banner.png" alt="PriceInstant — قیمت لحظه‌ای ارز، طلا، سکه و رمزارز" width="100%">
</p>

<p align="center">
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/AbadanVpn/PriceInstant">
    <img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare">
  </a>
</p>

> 🚀 **نصب یک‌کلیکه:** روی دکمه بالا کلیک کنید تا مستقیم وارد اکانت Cloudflare خودتان شوید و عملیات نصب PriceInstant برایتان شروع شود؛ در طول نصب، توکن ربات تلگرام، `SEND_SECRET` و نام کانال تلگرام خودتان (`CHANNEL`) از شما پرسیده می‌شود. ربات باید ادمین کانال شما باشد و اجازه ارسال پیام داشته باشد.

# 📊 PriceInstant — Telegram Market Price Bot

یک **Cloudflare Worker** سبک و بدون نیاز به سرور برای دریافت قیمت لحظه‌ای **طلا، ارز، سکه و ارزهای دیجیتال** از TGJU و OKX و انتشار خودکار آن در کانال تلگرام.

این پروژه به‌گونه‌ای طراحی شده که برای راه‌اندازی آن **نیازی به Node.js، npm، Python، Docker یا اجرای کد روی سیستم شخصی ندارید.**

کافی است کد `Worker.js` را در Cloudflare Workers قرار دهید، Secretهای موردنیاز را تنظیم کنید و Cron Trigger را فعال کنید.

---

## ✨ امکانات

* 📊 دریافت قیمت لحظه‌ای بازار
* 💵 قیمت ارزهای رایج
* 🥇 قیمت طلا
* 🪙 قیمت سکه
* ₿ قیمت ارزهای دیجیتال
* 📈 نمایش درصد تغییر قیمت
* 🇮🇷 نمایش قیمت‌های داخلی به تومان
* 💲 نمایش قیمت‌های دلاری با USD
* 🕐 نمایش زمان آخرین بروزرسانی به وقت ایران
* 📢 ارسال خودکار قیمت‌ها به Telegram
* ⏱️ اجرای خودکار هر ۵ دقیقه
* ⚡ اجرا روی Cloudflare Workers
* 🚫 بدون نیاز به VPS
* 🚫 بدون نیاز به Node.js
* 🚫 بدون نیاز به npm
* 🚫 بدون نیاز به Docker
* 🚫 بدون نیاز به Database
* 🔐 استفاده از Cloudflare Secrets
* 🔒 محافظت از Endpoint ارسال دستی با `SEND_SECRET` (بدون آن `/send` غیرفعال است)
* ♻️ تلاش مجدد خودکار هنگام خطای موقت منبع قیمت یا Telegram
* 🌙 بعد از بسته شدن بازار ایران، درصد تغییر آخرین روز معاملاتی نمایش داده می‌شود (نه صفر)
* 🖼️ ارسال خودکار عکس PNG قیمت‌ها به‌صورت فایل زیر هر پیام، برای دانلود و استفاده مجدد
* 🗄️ کش ۶۰ ثانیه‌ای قیمت‌ها

---

# 🏗️ معماری

ساختار پروژه عمداً بسیار ساده است:

```text
PriceInstant/
├── Worker.js        # منطق اصلی Worker
├── src/
│   ├── index.js     # نقطه ورود Worker
│   ├── image.js     # ساخت عکس PNG با resvg-wasm
│   └── fonts.js     # فونت‌های subset شده برای عکس
├── wrangler.toml    # تنظیمات Wrangler و Cron
├── package.json     # Build و تست‌ها
└── test/
    └── worker.test.mjs
```

منطق اصلی در `Worker.js` است و ساخت عکس PNG در `src/image.js` انجام می‌شود. برای Deploy:

```bash
npm install
npm run deploy
```

جریان کار:

```text
TGJU
   │
   ▼
Cloudflare Worker
   │
   ├── دریافت قیمت‌ها
   ├── پردازش اطلاعات
   ├── ساخت پیام
   │
   ▼
Telegram Bot API
   │
   ▼
Telegram Channel
```

---

# 📋 موارد موردنیاز

برای راه‌اندازی پروژه حداقل به این دو مورد نیاز دارید:

### 1. منبع قیمت (بدون API Key)

قیمت ارز، طلا و سکه از فید عمومی TGJU و قیمت رمزارزها از API عمومی OKX گرفته می‌شود؛ هیچ‌کدام به ثبت‌نام یا API Key نیاز ندارند.

---

### 2. Telegram Bot Token

یک Telegram Bot ایجاد کنید و Bot Token آن را دریافت کنید.

Bot باید در کانال موردنظر شما عضو باشد و اجازه ارسال پیام داشته باشد.

---

# ☁️ راه‌اندازی روی Cloudflare Workers

## مرحله 1 — ساخت Worker

وارد Cloudflare Dashboard شوید.

به بخش:

```text
Workers & Pages
```

بروید.

یک Worker جدید ایجاد کنید.

برای مثال:

```text
priceinstant
```

---

## مرحله 2 — قرار دادن کد

فایل:

```text
Worker.js
```

موجود در این Repository را باز کنید.

کل کد را Copy کنید.

سپس آن را داخل Code Editor مربوط به Cloudflare Worker قرار دهید.

در نهایت Worker را Deploy کنید.

### نکته

برای این پروژه هیچ نیازی به:

```text
Node.js
npm
Python
Docker
Wrangler
```

روی سیستم شخصی ندارید.

---

# 🔐 تنظیم Secrets

پروژه از دو Secret استفاده می‌کند و هر دو **اجباری** هستند.

---

## 1. TELEGRAM_BOT_TOKEN

در Cloudflare Worker به:

```text
Settings
→ Variables and Secrets
```

بروید و یک Secret ایجاد کنید:

```text
TELEGRAM_BOT_TOKEN
```

مقدار آن Bot Token مربوط به Telegram Bot شما است.

مثال:

```text
TELEGRAM_BOT_TOKEN = YOUR_TELEGRAM_BOT_TOKEN
```

---

# 🔒 2. SEND_SECRET

`SEND_SECRET` برای محافظت از Endpoint زیر استفاده می‌شود:

```text
/send
```

این Endpoint برای ارسال دستی قیمت‌ها به کانال استفاده می‌شود.

برای فعال شدن ارسال دستی، تنظیم `SEND_SECRET` الزامی است.

در Cloudflare یک Secret جدید ایجاد کنید:

```text
SEND_SECRET
```

مثال:

```text
SEND_SECRET = YOUR_RANDOM_SECRET
```

از یک مقدار تصادفی و طولانی استفاده کنید.

مثلاً:

```text
SEND_SECRET = 8fK9xP2mQ7vL4nR6sT1zW5
```

**این مقدار نمونه است و نباید دقیقاً از آن استفاده کنید.**

---

# 🛡️ نحوه کار SEND_SECRET

اگر `SEND_SECRET` تنظیم نشده باشد، Endpoint ارسال دستی غیرفعال است و خطای `503` برمی‌گرداند؛ ارسال خودکار با Cron همچنان کار می‌کند.

درخواست `/send` فقط با متد `POST` و ارائه Secret صحیح در Header پذیرفته می‌شود:

```text
Authorization: Bearer YOUR_SEND_SECRET
```

مثال:

```bash
curl -X POST \
  -H "Authorization: Bearer YOUR_SEND_SECRET" \
  https://YOUR-WORKER.workers.dev/send
```

Secret را هرگز در URL قرار ندهید؛ روش Query String پشتیبانی نمی‌شود، چون URLها در لاگ و تاریخچه مرورگر ذخیره می‌شوند.

---

# 🔐 نکات امنیتی مهم

هرگز اطلاعات حساس را داخل `Worker.js` قرار ندهید.

❌ اشتباه:

```js
const API_KEY = "123456789";
```

❌ اشتباه:

```js
const BOT_TOKEN = "123456:ABCDEF";
```

❌ اشتباه:

```js
const SEND_SECRET = "my-secret";
```

روش صحیح:

```js
env.TELEGRAM_BOT_TOKEN
env.SEND_SECRET
```

اطلاعات حساس باید فقط در Cloudflare Secrets ذخیره شوند.

---

# 🤖 تنظیم Telegram Bot

برای ارسال پیام به کانال:

1. یک Bot در Telegram ایجاد کنید.
2. Bot Token را دریافت کنید.
3. Bot را به کانال اضافه کنید.
4. به Bot اجازه ارسال پیام بدهید.
5. مقدار `TELEGRAM_BOT_TOKEN` را در Cloudflare تنظیم کنید.
6. مقدار `CHANNEL` را در `Worker.js` به کانال خود تغییر دهید.

---

# 📢 کانال Telegram

در نسخه فعلی پروژه، کانال به‌صورت زیر تعریف شده است:

```
CHANNEL: "@PriceInstant"
```

و لینک کانال:

```
https://t.me/PriceInstant
```

اگر می‌خواهید پروژه را برای کانال دیگری استفاده کنید، مقدار زیر را تغییر دهید:

```
CHANNEL: "@YourChannel"
```

همچنین در صورت نیاز لینک کانال را تغییر دهید:

```
CHANNEL_URL: "https://t.me/YourChannel"
```

---

# ⏱️ تنظیم Cron

برای ارسال خودکار قیمت‌ها، Cron Trigger را در Cloudflare Worker فعال کنید.

تنظیم پیشنهادی:

```text
*/5 * * * *
```

یعنی Worker هر **۵ دقیقه** اجرا می‌شود.

جریان اجرای خودکار:

```text
Every 5 minutes
       │
       ▼
Cloudflare Cron
       │
       ▼
scheduled()
       │
       ▼
publishPrices()
       │
       ├── TGJU
       │
       ▼
Telegram
```

### مهم

Cron Trigger از طریق تنظیمات Cloudflare فعال می‌شود و صرفاً قرار داشتن تابع `scheduled()` در کد به‌تنهایی Cron را فعال نمی‌کند.

---

# 🌐 API Endpoints

Worker دارای سه Endpoint اصلی است.

---

## `/health`

برای بررسی وضعیت Worker:

```text
https://YOUR-WORKER.workers.dev/health
```

نمونه پاسخ:

```json
{
  "ok": true,
  "service": "PriceInstant",
  "channel": "@PriceInstant",
  "schedule": "Every 5 minutes",
  "time": "2026-08-28T00:00:00.000Z"
}
```

---

## `/prices`

برای دریافت اطلاعات بازار:

```text
https://YOUR-WORKER.workers.dev/prices
```

ساختار کلی پاسخ:

```json
{
  "ok": true,
  "gold": [],
  "currency": [],
  "cryptocurrency": []
}
```

---

## `/send`

برای ارسال دستی قیمت‌ها:

```text
https://YOUR-WORKER.workers.dev/send
```

این Endpoint فقط با متد `POST` کار می‌کند و احراز هویت با `SEND_SECRET` الزامی است:

```text
Authorization: Bearer YOUR_SEND_SECRET
```

نمونه پاسخ موفق:

```json
{
  "ok": true,
  "channel": "@PriceInstant",
  "message_id": 123
}
```

---

# 💰 ارزها

نسخه فعلی موارد زیر را نمایش می‌دهد:

| ارز              | Symbol   |
| ---------------- | -------- |
| 🇺🇸 دلار        | USD      |
| 🇪🇺 یورو        | EUR      |
| 🇦🇪 درهم امارات | AED      |
| 🇬🇧 پوند        | GBP      |
| 🇮🇶 دینار عراق  | IQD      |
| 🇹🇷 لیر ترکیه   | TRY      |
| 🇨🇳 یوان چین    | CNY      |
| 💵 تتر           | USDT_IRT |

قیمت این ارزها به تومان نمایش داده می‌شود.

---

# 🥇 طلا و سکه

| دارایی            | Symbol          |
| ----------------- | --------------- |
| 🥇 طلای ۱۸ عیار   | IR_GOLD_18K     |
| 🥇 طلای ۲۴ عیار   | IR_GOLD_24K     |
| 🥇 طلای آب‌شده    | IR_GOLD_MELTED  |
| 🌍 انس طلا        | XAUUSD          |
| 🪙 سکه امامی      | IR_COIN_EMAMI   |
| 🪙 سکه بهار آزادی | IR_COIN_BAHAR   |
| 🪙 نیم‌سکه        | IR_COIN_HALF    |
| 🪙 ربع‌سکه        | IR_COIN_QUARTER |
| 🪙 سکه یک گرمی    | IR_COIN_1G      |

قیمت طلا و سکه‌های داخلی به تومان نمایش داده می‌شود.

انس طلا با USD نمایش داده می‌شود.

---

# ₿ ارزهای دیجیتال

نسخه فعلی شامل:

| Cryptocurrency | Symbol |
| -------------- | ------ |
| Bitcoin        | BTC    |
| Ethereum       | ETH    |
| BNB            | BNB    |
| Solana         | SOL    |
| XRP            | XRP    |
| USDC           | USDC   |
| TRON           | TRX    |
| Dogecoin       | DOGE   |
| Cardano        | ADA    |
| Chainlink      | LINK   |

نام ارزهای دیجیتال به انگلیسی نمایش داده می‌شود تا ترتیب و ظاهر قیمت‌ها حفظ شود.

---

# 📈 درصد تغییر قیمت

در صورت وجود مقدار `change_percent` در API، درصد تغییر قیمت نیز نمایش داده می‌شود.

افزایش:

```text
🟢 +1.25%
```

کاهش:

```text
🔴 -1.25%
```

بدون تغییر:

```text
⚪ 0.00%
```

---

# 🕐 زمان ایران

زمان آخرین بروزرسانی با Timezone زیر نمایش داده می‌شود:

```text
Asia/Tehran
```

نمونه:

```text
🕐 آخرین بروزرسانی: ۱۴۰۵/۰۶/۰۶، ۰۳:۳۰
```

---

# 🧪 تست راه‌اندازی

بعد از Deploy، ابتدا:

```text
/health
```

را باز کنید.

اگر Worker درست اجرا شده باشد، باید پاسخ:

```json
{
  "ok": true
}
```

دریافت کنید.

سپس:

```text
/prices
```

را تست کنید.

اگر منابع قیمت در دسترس باشند، اطلاعات بازار نمایش داده می‌شود.

در نهایت `/send` را تست کنید.

با متد `POST` و Header زیر:

```text
Authorization: Bearer YOUR_SEND_SECRET
```

را ارسال کنید.

---

# ❗ خطاهای متداول

## TELEGRAM_BOT_TOKEN is not configured

Secret زیر تنظیم نشده است:

```text
TELEGRAM_BOT_TOKEN
```

---

## Unauthorized

اگر `/send` خطای:

```text
Unauthorized
```

می‌دهد، مقدار `SEND_SECRET` اشتباه است یا Header صحیح ارسال نشده است. اگر خطای `503` می‌گیرید، یعنی `SEND_SECRET` در Cloudflare تنظیم نشده و ارسال دستی غیرفعال است.

فرمت صحیح:

```text
Authorization: Bearer YOUR_SEND_SECRET
```

---

## TGJU HTTP Error

ممکن است:

* API موقتاً در دسترس نباشد.
* محدودیت API اعمال شده باشد.
* Endpoint API تغییر کرده باشد.

---

## Telegram Forbidden / Bad Request

موارد زیر را بررسی کنید:

* Bot عضو کانال باشد.
* Bot اجازه ارسال پیام داشته باشد.
* `CHANNEL` صحیح باشد.
* Telegram Bot Token صحیح باشد.

---

# 🔧 شخصی‌سازی

تمام تنظیمات اصلی در ابتدای `Worker.js` قرار دارند:

```js
const CONFIG = {
  CHANNEL: "@PriceInstant",
  TGJU_URLS: ["https://call1.tgju.org/ajax.json", "..."],
  OKX_URL: "https://www.okx.com/api/v5/market/tickers?instType=SPOT",
  SCHEDULE: "Every 5 minutes",
  REQUEST_TIMEOUT: 15000,
  CACHE_TTL_MS: 60_000,
  MAX_RETRIES: 2,
  MIN_ITEMS_TO_PUBLISH: 5,
};
```

می‌توانید:

* کانال را تغییر دهید (یا بدون تغییر کد، Variable `CHANNEL` را در Cloudflare تنظیم کنید).
* لینک کانال را تغییر دهید.
* متن پیام را تغییر دهید.
* ارزهای بیشتری اضافه کنید.
* رمزارزهای بیشتری اضافه کنید.
* دارایی‌های جدید اضافه کنید.
* ظاهر پیام Telegram را تغییر دهید.
* Timeout درخواست‌ها را تغییر دهید.

---

# 📁 Repository Structure

```text
PriceInstant/
├── Worker.js
├── src/
│   ├── index.js
│   ├── image.js
│   └── fonts.js
├── wrangler.toml
├── package.json
└── test/
    └── worker.test.mjs
```

برای Deploy با Wrangler از `npm run deploy` استفاده کنید؛ تست‌ها با `npm test` اجرا می‌شوند. عکس قیمت‌ها همچنین از مسیر `/image.png` قابل دریافت است.

---

# ⚡ چرا Cloudflare Workers؟

Cloudflare Workers برای این پروژه مناسب است زیرا:

* بدون VPS اجرا می‌شود.
* نیاز به مدیریت سرور ندارد.
* Cron Trigger دارد.
* HTTP Request را مدیریت می‌کند.
* Secrets را می‌توان به‌صورت امن ذخیره کرد.
* برای یک Bot سبک معماری ساده‌ای دارد.
* نیاز به نصب نرم‌افزار روی سیستم کاربر ندارد.

---

# 🔒 توصیه امنیتی برای Deployment عمومی

اگر Worker شما روی اینترنت عمومی قرار دارد:

### توصیه می‌شود:

```text
TELEGRAM_BOT_TOKEN → Required Secret
SEND_SECRET        → Required Secret
```

هیچ‌کدام را داخل GitHub Commit نکنید.

همچنین اگر `SEND_SECRET` تنظیم کرده‌اید، برای ارسال دستی از Header استفاده کنید:

```text
Authorization: Bearer YOUR_SEND_SECRET
```

و Secret را در URL قرار ندهید.

---

# 📌 خلاصه راه‌اندازی

برای راه‌اندازی سریع:

```text
1. Fork / Copy Repository
        ↓
2. Create Cloudflare Worker
        ↓
3. npm install && npm run deploy
        ↓
4. Deploy
        ↓
5. Add TELEGRAM_BOT_TOKEN
        ↓
6. Add SEND_SECRET
        ↓
7. Add Telegram Bot to Channel
        ↓
8. Configure CHANNEL
        ↓
9. Enable Cron: */5 * * * *
        ↓
10. Test /health
        ↓
11. Test /prices
        ↓
12. Test /send
        ↓
13. Done ✅
```

---

# ⚠️ Disclaimer

این پروژه صرفاً یک ابزار فنی برای دریافت و انتشار اطلاعات قیمت است.

اطلاعات قیمت از یک API شخص ثالث دریافت می‌شود و ممکن است با تأخیر، خطا یا قطعی مواجه شود.

قیمت‌های نمایش داده‌شده را قبل از استفاده برای تصمیمات مالی یا معاملاتی با منابع معتبر دیگر بررسی کنید.

توسعه‌دهنده این پروژه مسئولیتی در قبال صحت داده‌های ارائه‌شده توسط سرویس شخص ثالث یا تصمیمات مالی کاربران ندارد.

---

# 📜 License

این پروژه را می‌توانید مطابق شرایط License موجود در این Repository استفاده، تغییر و شخصی‌سازی کنید.

---

# ⭐ Support

اگر پروژه برایتان مفید بود، می‌توانید Repository را ⭐ Star کنید و تغییرات و بهبودهای خود را با دیگران به اشتراک بگذارید.

**PriceInstant**


