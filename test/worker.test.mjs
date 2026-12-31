import { test } from "node:test";
import assert from "node:assert/strict";

import worker, {
  buildPriceImageSvg,
  setImageRenderer,
} from "../Worker.js";

// TGJU prices are in Rial; dp is the change magnitude and
// dt its direction ("high" = up, "low" = down).
const tgju = {
  current: {
    price_dollar_rl: { p: "2,639,000", dp: 2.4, dt: "high" },
    price_eur: { p: "2,943,300", dp: 1.99, dt: "high" },
    price_aed: { p: "722,020", dp: 2.82, dt: "high" },
    price_gbp: { p: "3,475,500", dp: 2.01, dt: "high" },
    price_iqd: { p: "1,720", dp: 0, dt: "" },
    price_try: { p: "53,400", dp: 2.1, dt: "high" },
    price_cny: { p: "396,000", dp: 2.56, dt: "high" },
    "crypto-tether-irr": { p: "2,642,600", dp: 2.42, dt: "high" },
    geram18: { p: "260,388,000", dp: 1.16, dt: "high" },
    geram24: { p: "347,181,000", dp: 1.16, dt: "high" },
    mesghal: { p: "1,127,550,000", dp: 1.84, dt: "high" },
    ons: { p: "4,093.00", dp: 1.6, dt: "low" },
    sekee: { p: "2,670,900,000", dp: 3.6, dt: "high" },
    sekeb: { p: "2,578,750,000", dp: 3.11, dt: "high" },
    nim: { p: "1,409,900,000", dp: 2.53, dt: "high" },
    rob: { p: "757,200,000", dp: 5.87, dt: "high" },
    gerami: { p: "370,000,000", dp: 5.71, dt: "high" },
  },
};

function okxTicker(instId, last, changePct) {
  const open = last / (1 + changePct / 100);
  return {
    instId,
    last: String(last),
    open24h: String(open),
  };
}

const okx = {
  code: "0",
  data: [
    okxTicker("BTC-USDT", 81601, -1.8),
    okxTicker("ETH-USDT", 2424, -3.3),
    okxTicker("BNB-USDT", 728.8, -1.69),
    okxTicker("SOL-USDT", 103.99, -3.52),
    okxTicker("XRP-USDT", 1.3239, -3.43),
    okxTicker("USDC-USDT", 0.9998, 0),
    okxTicker("TRX-USDT", 0.3341, 1.67),
    okxTicker("DOGE-USDT", 0.0818, -2.98),
    okxTicker("ADA-USDT", 0.2281, -3.54),
    okxTicker("LINK-USDT", 12.39, -4.22),
  ],
};

let tgjuCalls = 0;
let telegramBody = null;
let documentForm = null;

globalThis.fetch = async (url, options = {}) => {
  const href = String(url);

  if (href.includes("summary-table-data")) {
    // Last trading day's change, used when the live feed
    // reports 0% after the market closes.
    return Response.json({
      data: [
        [
          "1,730",
          "1,715",
          "1,735",
          "1,720",
          '<span class="low" dir="ltr">10</span>',
          '<span class="low" dir="ltr">0.58%</span>',
          "2026/12/15",
          "1405/09/24",
        ],
      ],
    });
  }

  if (href.includes("tgju.org")) {
    tgjuCalls++;
    return Response.json(tgju);
  }

  if (href.includes("okx.com")) {
    return Response.json(okx);
  }

  if (href.includes("api.telegram.org")) {
    if (href.endsWith("/sendDocument")) {
      documentForm = options.body;
      return Response.json({
        ok: true,
        result: { message_id: 43 },
      });
    }

    telegramBody = JSON.parse(options.body);
    return Response.json({
      ok: true,
      result: { message_id: 42 },
    });
  }

  throw new Error(`Unexpected fetch: ${href}`);
};

const env = {
  TELEGRAM_BOT_TOKEN: "test-token",
  SEND_SECRET: "s3cret",
};

function request(path, init) {
  return new Request(`https://worker.example${path}`, init);
}

test("health, unknown path and wrong method", async () => {
  const health = await worker.fetch(request("/health"), env);
  assert.equal(health.status, 200);

  const missing = await worker.fetch(request("/nope"), env);
  assert.equal(missing.status, 404);

  const wrongMethod = await worker.fetch(request("/send"), env);
  assert.equal(wrongMethod.status, 405);
});

test("/send fails closed without SEND_SECRET", async () => {
  const res = await worker.fetch(
    request("/send", { method: "POST" }),
    { ...env, SEND_SECRET: undefined }
  );
  assert.equal(res.status, 503);
});

test("/send rejects query-string secret", async () => {
  const res = await worker.fetch(
    request("/send?secret=s3cret", { method: "POST" }),
    env
  );
  assert.equal(res.status, 401);
});

test("/send publishes in the requested template format", async () => {
  const res = await worker.fetch(
    request("/send", {
      method: "POST",
      headers: { Authorization: "Bearer s3cret" },
    }),
    env
  );

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.message_id, 42);

  const text = telegramBody.text;
  const lines = text.split("\n");

  // Exact layout: title, separator, blank, section, blank, items.
  assert.equal(lines[0], "📊 <b>قیمت لحظه‌ای بازار</b>");
  assert.equal(lines[1], "━━━━━━━━━━━━━━━━");
  assert.equal(lines[2], "");
  assert.equal(lines[3], "💵 <b>ارز (سایت)</b>");
  assert.equal(lines[4], "");
  assert.match(
    lines[5],
    /🇺🇸 دلار: <b>۲۶۳٬۹۰۰<\/b> تومان 🟢 \+2\.40%/
  );
  assert.match(text, /🇮🇶 دینار عراق: <b>۱۷۲<\/b> تومان 🔴 -0\.58%/);
  assert.match(text, /🥇 طلای آب‌شده: <b>۱۱۲٬۷۵۵٬۰۰۰<\/b> تومان/);
  assert.match(text, /🌍 انس طلا: <b>\$4,093<\/b> 🔴 -1\.60%/);
  assert.match(text, /₿ Bitcoin: <b>\$81,601<\/b> 🔴 -1\.80%/);
  assert.match(text, /🟡 BNB: <b>\$728\.8<\/b>/);
  assert.match(text, /🟣 Solana: <b>\$103\.99<\/b>/);
  assert.match(text, /💧 XRP: <b>\$1\.3239<\/b>/);
  assert.match(text, /🔵 USDC: <b>\$0\.9998<\/b> ⚪️ 0\.00%/);
  assert.match(text, /🐕 Dogecoin: <b>\$0\.0818<\/b>/);

  // Footer: update time, blank line, channel name.
  assert.match(
    lines[lines.length - 3],
    /^🕐 <b>آخرین بروزرسانی:<\/b> /
  );
  assert.equal(lines[lines.length - 2], "");
  assert.equal(
    lines[lines.length - 1],
    '📈 <a href="https://t.me/PriceInstant">@PriceInstant</a>'
  );

  assert.equal(
    telegramBody.link_preview_options.is_disabled,
    true
  );
});

test("/prices reuses the in-memory cache", async () => {
  const before = tgjuCalls;

  const first = await worker.fetch(request("/prices"), env);
  assert.equal(first.status, 200);

  const second = await worker.fetch(request("/prices"), env);
  assert.equal(second.status, 200);

  assert.equal(tgjuCalls, before);
});


test("price image SVG contains the same prices", () => {
  const svg = buildPriceImageSvg(
    {
      currency: [
        { symbol: "USD", price: 263900, change_percent: 2.4 },
      ],
      gold: [
        {
          symbol: "IR_GOLD_18K",
          price: 26038800,
          change_percent: -1.16,
        },
      ],
      cryptocurrency: [
        { symbol: "BTC", price: 81601, change_percent: -1.8 },
      ],
    },
    "@PriceInstant"
  );

  assert.match(svg, /قیمت لحظه‌ای بازار/);
  assert.match(svg, /دلار/);
  assert.match(svg, /۲۶۳٬۹۰۰ تومان/);
  assert.match(svg, /▲ \+2\.40%/);
  assert.match(svg, /▼ -1\.16%/);
  assert.match(svg, /Bitcoin/);
  assert.match(svg, /\$81,601/);
  assert.match(svg, /@PriceInstant/);
  assert.doesNotMatch(svg, /🇺🇸|🥇|₿/);
});

test("/send follows the message with a PNG document", async () => {
  setImageRenderer(async () =>
    new Uint8Array([137, 80, 78, 71])
  );

  try {
    const res = await worker.fetch(
      request("/send", {
        method: "POST",
        headers: { Authorization: "Bearer s3cret" },
      }),
      env
    );

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.message_id, 42);
    assert.equal(body.image_message_id, 43);

    assert.ok(documentForm instanceof FormData);
    assert.equal(documentForm.get("chat_id"), "@PriceInstant");

    const file = documentForm.get("document");
    assert.equal(file.type, "image/png");
    assert.match(file.name, /^PriceInstant-\d+\.png$/);

    const reply = JSON.parse(
      documentForm.get("reply_parameters")
    );
    assert.equal(reply.message_id, 42);
  } finally {
    setImageRenderer(null);
  }
});
