import { test } from "node:test";
import assert from "node:assert/strict";

import worker from "../Worker.js";

const marketData = {
  currency: [
    { symbol: "USD", price: "1,050,000", change_percent: 1.25 },
    { symbol: "EUR", price: 1150000, change_percent: -0.5 },
    { symbol: "AED", price: 286000, change_percent: 0 },
    { symbol: "GBP", price: 1350000 },
    { symbol: "IQD", price: 800 },
    { symbol: "TRY", price: 25000 },
    { symbol: "CNY", price: 145000 },
    { symbol: "USDT_IRT", price: 1055000 },
  ],
  gold: [
    { symbol: "IR_GOLD_18K", price: 7500000 },
    { symbol: "IR_GOLD_24K", price: 10000000 },
    { symbol: "IR_GOLD_MELTED", price: 32500000 },
    { symbol: "XAUUSD", price: 2650.5 },
    { symbol: "IR_COIN_EMAMI", price: 85000000 },
    { symbol: "IR_COIN_BAHAR", price: 80000000 },
    { symbol: "IR_COIN_HALF", price: 45000000 },
    { symbol: "IR_COIN_QUARTER", price: 25000000 },
    { symbol: "IR_COIN_1G", price: 12000000 },
  ],
  cryptocurrency: [
    { symbol: "BTC", price: 97000.5, change_percent: "2.5%" },
    { symbol: "ETH", price: 3400 },
    { symbol: "BNB", price: 650 },
    { symbol: "SOL", price: 210 },
    { symbol: "XRP", price: 2.5 },
    { symbol: "USDC", price: 1 },
    { symbol: "TRX", price: 0.123456 },
    { symbol: "DOGE", price: 0.32 },
    { symbol: "ADA", price: 0.95 },
    { symbol: "LINK", price: 22 },
  ],
};

let brsCalls = 0;
let telegramBody = null;

globalThis.fetch = async (url, options = {}) => {
  const href = String(url);

  if (href.includes("api.brsapi.ir")) {
    brsCalls++;
    return Response.json(marketData);
  }

  if (href.includes("api.telegram.org")) {
    telegramBody = JSON.parse(options.body);
    return Response.json({
      ok: true,
      result: { message_id: 42 },
    });
  }

  throw new Error(`Unexpected fetch: ${href}`);
};

const env = {
  BRS_API_KEY: "test-key",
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

test("/send publishes with Bearer secret", async () => {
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

  assert.match(telegramBody.text, /دلار/);
  // String price with thousands separators is parsed.
  assert.match(telegramBody.text, /۱٬۰۵۰٬۰۰۰/);
  // Large USD prices show two decimals, small ones keep precision.
  assert.match(telegramBody.text, /\$97,000\.50/);
  assert.match(telegramBody.text, /\$0\.123456/);
  assert.equal(
    telegramBody.link_preview_options.is_disabled,
    true
  );
});

test("/prices reuses the in-memory cache", async () => {
  const before = brsCalls;

  const first = await worker.fetch(request("/prices"), env);
  assert.equal(first.status, 200);

  const second = await worker.fetch(request("/prices"), env);
  assert.equal(second.status, 200);

  assert.equal(brsCalls, before);
});
