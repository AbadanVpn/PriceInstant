/**
 * PriceInstant
 * Telegram Market Price Bot
 *
 * Cloudflare Worker
 *
 * Features:
 * - Gold prices
 * - Currency prices
 * - Cryptocurrency prices
 * - Automatic Telegram publishing
 * - Cloudflare Cron support
 *
 * Data sources (no API key needed):
 * - TGJU (tgju.org) for Iranian currency, gold and coin prices
 * - OKX public tickers for cryptocurrency prices in USD
 *
 * Required Secrets:
 * - TELEGRAM_BOT_TOKEN
 * - SEND_SECRET (required to enable the manual /send endpoint)
 *
 * Optional Variables:
 * - CHANNEL      (default: @PriceInstant)
 *
 * Cron:
 * - Every 5 minutes
 */

const CONFIG = {
  CHANNEL: "@PriceInstant",

  // TGJU price feed used by tgju.org itself. Prices are in Rial.
  TGJU_URLS: [
    "https://call1.tgju.org/ajax.json",
    "https://call.tgju.org/ajax.json",
  ],

  // TGJU daily history, used after the Iranian market closes:
  // the live feed resets the change to 0 at midnight, so the
  // last trading day's change is read from here instead.
  TGJU_HISTORY_URL:
    "https://api.tgju.org/v1/market/indicator/summary-table-data",

  // OKX public spot tickers (no API key needed).
  OKX_URL:
    "https://www.okx.com/api/v5/market/tickers?instType=SPOT",

  SCHEDULE: "Every 5 minutes",

  REQUEST_TIMEOUT: 15000,

  // Market data is cached in memory for this long, so repeated
  // /prices requests do not hammer the upstream sources.
  CACHE_TTL_MS: 60_000,

  // Retries for transient upstream failures (network / 429 / 5xx).
  MAX_RETRIES: 2,

  // Refuse to publish a nearly empty message if the API returns
  // a payload with almost none of the expected symbols.
  MIN_ITEMS_TO_PUBLISH: 5,
};


// ============================================================
// MESSAGE LAYOUT
// ============================================================

const SECTIONS = [
  {
    title: "💵 <b>ارز (سایت)</b>",
    source: "currency",
    items: [
      ["🇺🇸 دلار", "USD", "toman"],
      ["🇪🇺 یورو", "EUR", "toman"],
      ["🇦🇪 درهم امارات", "AED", "toman"],
      ["🇬🇧 پوند", "GBP", "toman"],
      ["🇮🇶 دینار عراق", "IQD", "toman"],
      ["🇹🇷 لیر ترکیه", "TRY", "toman"],
      ["🇨🇳 یوان چین", "CNY", "toman"],
      ["💵 تتر", "USDT_IRT", "toman"],
    ],
  },
  {
    title: "💵 <b>ارز (فردایی)</b>",
    source: "forward",
    items: [
      ["🇺🇸 دلار فردایی", "FWD_BUY", "forward-buy"],
      ["🇺🇸 دلار فردایی", "FWD_SELL", "forward-sell"],
      ["🇺🇸 دلار فردایی", "FWD_TRADE", "forward-trade"],
    ],
  },
  {
    title: "🥇 <b>طلا و سکه</b>",
    source: "gold",
    items: [
      ["🥇 طلای ۱۸ عیار", "IR_GOLD_18K", "toman"],
      ["🥇 طلای ۲۴ عیار", "IR_GOLD_24K", "toman"],
      ["🥇 طلای آب‌شده", "IR_GOLD_MELTED", "toman"],
      ["🌍 انس طلا", "XAUUSD", "usd"],
      ["🪙 سکه امامی", "IR_COIN_EMAMI", "toman"],
      ["🪙 سکه بهار آزادی", "IR_COIN_BAHAR", "toman"],
      ["🪙 نیم‌سکه", "IR_COIN_HALF", "toman"],
      ["🪙 ربع‌سکه", "IR_COIN_QUARTER", "toman"],
      ["🪙 سکه یک گرمی", "IR_COIN_1G", "toman"],
    ],
  },
  {
    title: "₿ <b>ارزهای دیجیتال</b>",
    source: "cryptocurrency",
    items: [
      ["₿ Bitcoin", "BTC", "crypto"],
      ["♦️ Ethereum", "ETH", "crypto"],
      ["🟡 BNB", "BNB", "crypto"],
      ["🟣 Solana", "SOL", "crypto"],
      ["💧 XRP", "XRP", "crypto"],
      ["🔵 USDC", "USDC", "crypto"],
      ["🔺 TRON", "TRX", "crypto"],
      ["🐕 Dogecoin", "DOGE", "crypto"],
      ["🔷 Cardano", "ADA", "crypto"],
      ["🔗 Chainlink", "LINK", "crypto"],
    ],
  },
];


// ============================================================
// PRICE IMAGE
// ============================================================

// The PNG renderer (resvg-wasm) lives in src/image.js and is
// injected by src/index.js, so this file stays dependency-free
// and testable on its own. When set, every published message
// is followed by a PNG file of the same prices that channel
// members can download and reuse.
let imageRenderer = null;

export function setImageRenderer(renderer) {
  imageRenderer = renderer;
}


// ============================================================
// WORKER
// ============================================================

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // ========================================================
    // HEALTH
    // ========================================================

    if (url.pathname === "/health") {
      if (request.method !== "GET") {
        return methodNotAllowed("GET");
      }

      return json({
        ok: true,
        service: "PriceInstant",
        channel: channelOf(env),
        schedule: CONFIG.SCHEDULE,
        time: new Date().toISOString(),
      });
    }


    // ========================================================
    // PRICE IMAGE (PNG)
    // ========================================================

    if (url.pathname === "/image.png") {
      if (request.method !== "GET") {
        return methodNotAllowed("GET");
      }

      if (!imageRenderer) {
        return json(
          { ok: false, error: "Image renderer is not available." },
          501
        );
      }

      try {
        const data = await getMarketData(env);
        const png = await imageRenderer(data, channelOf(env));

        return new Response(png, {
          headers: {
            "Content-Type": "image/png",
            "Cache-Control":
              `public, max-age=${CONFIG.CACHE_TTL_MS / 1000}`,
          },
        });
      } catch (error) {
        console.error(
          "PriceInstant image error:",
          safeErrorMessage(error)
        );

        return json(
          { ok: false, error: "Failed to generate image." },
          502
        );
      }
    }


    // ========================================================
    // PRICES
    // ========================================================

    if (url.pathname === "/prices") {
      if (request.method !== "GET") {
        return methodNotAllowed("GET");
      }

      try {
        const data = await getMarketData(env);

        return json(
          {
            ok: true,
            gold: data.gold,
            currency: data.currency,
            forward: data.forward,
            forwardMeta: data.forwardMeta,
            cryptocurrency: data.cryptocurrency,
          },
          200,
          {
            "Cache-Control":
              `public, max-age=${CONFIG.CACHE_TTL_MS / 1000}`,
          }
        );
      } catch (error) {
        console.error(
          "PriceInstant /prices error:",
          safeErrorMessage(error)
        );

        return json(
          {
            ok: false,
            error: "Failed to fetch prices.",
          },
          500
        );
      }
    }


    // ========================================================
    // SEND
    // ========================================================

    if (url.pathname === "/send") {
      if (request.method !== "POST") {
        return methodNotAllowed("POST");
      }

      // Fail closed: without SEND_SECRET the manual endpoint
      // stays disabled instead of being open to everyone.
      if (!env.SEND_SECRET) {
        return json(
          {
            ok: false,
            error: "Manual send is disabled.",
          },
          503
        );
      }

      if (!isAuthorizedSendRequest(request, env)) {
        return json(
          {
            ok: false,
            error: "Unauthorized.",
          },
          401
        );
      }

      try {
        const result = await publishPrices(env, ctx);

        return json({
          ok: true,
          ...result,
        });
      } catch (error) {
        console.error(
          "PriceInstant /send error:",
          safeErrorMessage(error)
        );

        return json(
          {
            ok: false,
            error: "Failed to publish prices.",
          },
          500
        );
      }
    }


// ========================================================
    // PUBLISH IMAGE (internal, via service binding)
    // ========================================================

    if (url.pathname === "/publish-image") {
      if (request.method !== "POST") {
        return methodNotAllowed("POST");
      }

      if (!env.SEND_SECRET) {
        return json(
          { ok: false, error: "Manual send is disabled." },
          503
        );
      }

      if (!isAuthorizedSendRequest(request, env)) {
        return json(
          { ok: false, error: "Unauthorized." },
          401
        );
      }

      try {
        const body = await request.json().catch(() => ({}));
        const data = await getMarketData(env);
        const imageMessageId = await publishImage(
          env,
          data,
          channelOf(env),
          body.message_id || null
        );

        return json({
          ok: true,
          image_message_id: imageMessageId,
        });
      } catch (error) {
        console.error(
          "PriceInstant /publish-image error:",
          safeErrorMessage(error)
        );

        return json(
          { ok: false, error: "Failed to publish image." },
          500
        );
      }
    }


    // ========================================================
    // DEFAULT
    // ========================================================

    if (url.pathname === "/") {
      return new Response(
        "PriceInstant Worker is running.",
        {
          status: 200,
          headers: {
            "content-type":
              "text/plain; charset=UTF-8",
          },
        }
      );
    }

    return json(
      {
        ok: false,
        error: "Not found.",
      },
      404
    );
  },


  // ==========================================================
  // CRON
  // ==========================================================

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      publishPrices(env, ctx)
        .then((result) => {
          console.log(
            "PriceInstant sent:",
            JSON.stringify(result)
          );
        })
        .catch((error) => {
          console.error(
            "PriceInstant error:",
            safeErrorMessage(error)
          );
        })
    );
  },
};


// ============================================================
// CONFIG HELPERS
// ============================================================

function channelOf(env) {
  return env.CHANNEL || CONFIG.CHANNEL;
}

// ============================================================
// AUTHORIZATION
// ============================================================

function isAuthorizedSendRequest(request, env) {
  /*
   * Only the Authorization header is accepted:
   *
   * Authorization: Bearer YOUR_SEND_SECRET
   *
   * A ?secret= query parameter is deliberately not supported,
   * because URLs end up in logs and browser history.
   */

  const authorization =
    request.headers.get("Authorization");

  if (!authorization) {
    return false;
  }

  const prefix = "Bearer ";

  if (!authorization.startsWith(prefix)) {
    return false;
  }

  const token =
    authorization.slice(prefix.length).trim();

  return timingSafeEqual(token, env.SEND_SECRET);
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

  let mismatch = a.length ^ b.length;
  const length = Math.max(a.length, b.length);

  for (let i = 0; i < length; i++) {
    mismatch |=
      (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }

  return mismatch === 0;
}


// ============================================================
// HTTP HELPERS
// ============================================================

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    CONFIG.REQUEST_TIMEOUT
  );

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}


// ============================================================
// MARKET DATA (TGJU + OKX, no API key needed)
// ============================================================

// In-memory cache shared by requests handled by the same isolate.
let marketCache = {
  data: null,
  expiresAt: 0,
  promise: null,
};

async function getMarketData(env) {
  const now = Date.now();

  if (marketCache.data && now < marketCache.expiresAt) {
    return marketCache.data;
  }

  // Deduplicate concurrent requests into a single upstream call.
  if (!marketCache.promise) {
    marketCache.promise = fetchMarketData()
      .then((data) => {
        marketCache.data = data;
        marketCache.expiresAt =
          Date.now() + CONFIG.CACHE_TTL_MS;
        return data;
      })
      .finally(() => {
        marketCache.promise = null;
      });
  }

  return marketCache.promise;
}

// TGJU symbol -> internal symbol. TGJU prices are in Rial,
// so they are divided by 10 to get Toman (except the gold
// ounce, which is already in USD).
const TGJU_CURRENCY = {
  USD: "price_dollar_rl",
  EUR: "price_eur",
  AED: "price_aed",
  GBP: "price_gbp",
  IQD: "price_iqd",
  TRY: "price_try",
  CNY: "price_cny",
  USDT_IRT: "crypto-tether-irr",
};

const TGJU_GOLD = {
  IR_GOLD_18K: "geram18",
  IR_GOLD_24K: "geram24",
  IR_GOLD_MELTED: "mesghal",
  IR_COIN_EMAMI: "sekee",
  IR_COIN_BAHAR: "sekeb",
  IR_COIN_HALF: "nim",
  IR_COIN_QUARTER: "rob",
  IR_COIN_1G: "gerami",
};

// Fallback crypto symbols on TGJU, used only if OKX is down.
const TGJU_CRYPTO = {
  BTC: "crypto-bitcoin",
  ETH: "crypto-ethereum",
  BNB: "crypto-binance-coin",
  SOL: "crypto-solana",
  XRP: "crypto-ripple",
  USDC: "crypto-usd-coin",
  TRX: "crypto-tron",
  DOGE: "crypto-dogecoin",
  ADA: "crypto-cardano",
  LINK: "crypto-chainlink",
};

async function fetchMarketData() {
  const [tgju, forward, crypto] = await Promise.all([
    fetchTgju(),
    fetchForwardDollar().catch((error) => {
      console.error(
        "PriceInstant forward dollar error:",
        safeErrorMessage(error)
      );
      return null;
    }),
    fetchOkxCrypto().catch((error) => {
      console.error(
        "PriceInstant OKX error, falling back to TGJU crypto:",
        safeErrorMessage(error)
      );
      return null;
    }),
  ]);

  const currency = mapTgjuItems(tgju, TGJU_CURRENCY, 10);
  const gold = mapTgjuItems(tgju, TGJU_GOLD, 10);

  await applyLastCloseChanges(currency, TGJU_CURRENCY);
  await applyLastCloseChanges(gold, TGJU_GOLD);

  const ounce = tgjuItem(tgju, "ons", 1);
  if (ounce) {
    gold.push({ symbol: "XAUUSD", ...ounce });
  }

  return {
    currency,
    forward: forward?.items || [],
    forwardMeta: forward?.meta || null,
    gold,
    cryptocurrency:
      crypto || mapTgjuItems(tgju, TGJU_CRYPTO, 1),
  };
}

// When the Iranian market is closed, TGJU's live feed reports
// a 0% change. In that case show the last trading day's change
// (the change at market close) from TGJU's daily history.
const historyChangeCache = new Map();

async function applyLastCloseChanges(items, mapping) {
  const pending = items.filter(
    (item) => !item.change_percent
  );

  await Promise.all(
    pending.map(async (item) => {
      const change = await fetchHistoryChange(
        mapping[item.symbol],
        item.price * 10
      ).catch((error) => {
        console.error(
          "PriceInstant TGJU history error:",
          safeErrorMessage(error)
        );
        return null;
      });

      if (change !== null) {
        item.change_percent = change;
      }
    })
  );
}

async function fetchHistoryChange(key, livePriceRial) {
  if (!key) {
    return null;
  }

  const cacheKey = `${key}:${livePriceRial}`;
  const cached = historyChangeCache.get(cacheKey);

  if (cached && Date.now() < cached.expiresAt) {
    return cached.change;
  }

  const url =
    `${CONFIG.TGJU_HISTORY_URL}/${key}` +
    "?lang=fa&start=0&length=2" +
    "&order_col=timestamp&order_dir=desc";

  const data = await fetchJsonWithRetry(url, "TGJU history", {
    Accept: "application/json",
    "User-Agent":
      "Mozilla/5.0 (compatible; PriceInstant-Worker/3.2)",
    Referer: "https://www.tgju.org/",
  });

  // Daily rows: [open, low, high, close, change, change_pct,
  // date, jalali]. change_pct is an HTML span whose class
  // ("high"/"low") carries the direction. TGJU's history
  // backends occasionally lag a day, so prefer the row whose
  // close matches the live (last) price.
  const rows = Array.isArray(data?.data) ? data.data : [];
  const row =
    rows.find((r) => {
      const close = parseNumber(r?.[3]);
      return (
        Number.isFinite(close) &&
        Math.abs(close - livePriceRial) <=
          Math.max(1, livePriceRial * 0.001)
      );
    }) || rows[0];
  const cell = row?.[5];

  if (typeof cell !== "string") {
    return null;
  }

  const magnitude = parseNumber(
    cell.replace(/<[^>]*>/g, "")
  );

  if (!Number.isFinite(magnitude)) {
    return null;
  }

  const change = cell.includes('class="low"')
    ? -magnitude
    : magnitude;

  historyChangeCache.set(cacheKey, {
    change,
    expiresAt: Date.now() + 5 * 60_000,
  });

  return change;
}

function mapTgjuItems(current, mapping, divisor) {
  const items = [];

  for (const [symbol, key] of Object.entries(mapping)) {
    const item = tgjuItem(current, key, divisor);
    if (item) {
      items.push({ symbol, ...item });
    }
  }

  return items;
}

function tgjuItem(current, key, divisor) {
  const entry = current?.[key];

  if (!entry) {
    return null;
  }

  const price = parseNumber(entry.p) / divisor;

  if (!Number.isFinite(price)) {
    return null;
  }

  // TGJU reports the change magnitude in `dp` and its
  // direction in `dt` ("high" = up, "low" = down).
  const magnitude = parseNumber(entry.dp);
  const changePercent = Number.isFinite(magnitude)
    ? entry.dt === "low"
      ? -magnitude
      : magnitude
    : null;

  return { price, change_percent: changePercent };
}


// Forward (فردایی) dollar from public Telegram channels'
// web preview. Several channels are read and the median of
// each side is used, so one stale or wrong channel cannot
// skew the published price. Failure here never blocks the
// rest of the message.
const FORWARD_CHANNELS = ["pi_jt", "do_l4", "dollar_tehran3bze"];
const FORWARD_STALE_MS = 45 * 60 * 1000;

async function fetchForwardDollar() {
  const results = await Promise.all(
    FORWARD_CHANNELS.map((channel) =>
      fetchForwardChannel(channel).catch(() => null)
    )
  );
  const quotes = results.filter(Boolean);
  if (quotes.length === 0) {
    return null;
  }
  const median = (values) => {
    const sorted = values
      .filter((v) => Number.isFinite(v))
      .sort((a, b) => a - b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[mid]
      : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  };
  const newest = Math.max(...quotes.map((q) => q.time || 0));
  const stale =
    !newest ||
    Date.now() - newest > FORWARD_STALE_MS ||
    quotes.every((q) => q.closed);
  const items = [];
  for (const [symbol, key] of [
    ["FWD_BUY", "buy"],
    ["FWD_SELL", "sell"],
    ["FWD_TRADE", "trade"],
  ]) {
    const price = median(quotes.map((q) => q[key]));
    if (price) {
      items.push({ symbol, price, stale });
    }
  }
  if (!items.length) {
    return null;
  }
  // Change vs the first forward trade seen today (Tehran),
  // kept in the Cache API so it survives between cron runs.
  try {
    const trade = items.find((i) => i.symbol === "FWD_TRADE");
    if (trade && typeof caches !== "undefined") {
      const day = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Tehran",
      }).format(new Date());
      const key = new Request(
        `https://priceinstant.invalid/forward-baseline/${day}`
      );
      const cache = caches.default;
      const hit = await cache.match(key);
      let baseline = hit ? Number(await hit.text()) : NaN;
      if (!Number.isFinite(baseline) || baseline <= 0) {
        baseline = trade.price;
        await cache.put(
          key,
          new Response(String(baseline), {
            headers: { "Cache-Control": "public, max-age=172800" },
          })
        );
      }
      const pct = ((trade.price - baseline) / baseline) * 100;
      for (const item of items) {
        item.change_percent = pct;
      }
    }
  } catch {
    // Baseline is best-effort; prices still publish.
  }
  return {
    items,
    meta: { stale, updated_at: newest || null, sources: quotes.length },
  };
}

async function fetchForwardChannel(channel) {
  const response = await fetch(`https://t.me/s/${channel}`, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; PriceInstant-Worker)" },
  });
  if (!response.ok) {
    throw new Error(`Telegram preview ${channel}: ${response.status}`);
  }
  const html = await response.text();
  const blocks = html.split("tgme_widget_message_wrap").slice(1);
  const quote = { buy: null, sell: null, trade: null, time: 0, closed: false };
  for (const block of blocks) {
    const timeMatch = block.match(/datetime="([^"]+)"/);
    const time = timeMatch ? Date.parse(timeMatch[1]) : 0;
    const text = block
      .replace(/<[^>]+>/g, " ")
      .replace(/&[^;]+;/g, " ")
      .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
      .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/[‌‍ـ]/g, "");
    if (/پایان معاملات|آخرین معامله/.test(text) && time >= quote.time) {
      quote.closed = true;
    }
    const pattern =
      /دلار فردایی تهران[^0-9]{0,12}([0-9][0-9,٬]{4,})[^0-9]{0,12}?(خرید|فروش|معامله)/g;
    for (const match of text.matchAll(pattern)) {
      const price = Number(match[1].replace(/[,٬]/g, ""));
      if (!Number.isFinite(price) || price < 10000) continue;
      const key =
        match[2] === "خرید" ? "buy" : match[2] === "فروش" ? "sell" : "trade";
      quote[key] = price;
      if (time > quote.time) quote.time = time;
      if (time >= quote.time) quote.closed = /پایان معاملات/.test(text);
    }
  }
  return quote.buy || quote.sell || quote.trade ? quote : null;
}

async function fetchTgju() {
  let lastError;

  for (const url of CONFIG.TGJU_URLS) {
    try {
      const data = await fetchJsonWithRetry(url, "TGJU", {
        Accept: "application/json",
        "User-Agent":
          "Mozilla/5.0 (compatible; PriceInstant-Worker/3.2)",
        Referer: "https://www.tgju.org/",
      });

      if (!data?.current || typeof data.current !== "object") {
        throw new Error("Invalid TGJU response.");
      }

      return data.current;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

const OKX_PAIRS = {
  BTC: "BTC-USDT",
  ETH: "ETH-USDT",
  BNB: "BNB-USDT",
  SOL: "SOL-USDT",
  XRP: "XRP-USDT",
  USDC: "USDC-USDT",
  TRX: "TRX-USDT",
  DOGE: "DOGE-USDT",
  ADA: "ADA-USDT",
  LINK: "LINK-USDT",
};

async function fetchOkxCrypto() {
  const data = await fetchJsonWithRetry(CONFIG.OKX_URL, "OKX", {
    Accept: "application/json",
    "User-Agent": "PriceInstant-Worker/3.2",
  });

  if (!Array.isArray(data?.data)) {
    throw new Error("Invalid OKX response.");
  }

  const byPair = new Map(
    data.data.map((ticker) => [ticker.instId, ticker])
  );

  const items = [];

  for (const [symbol, pair] of Object.entries(OKX_PAIRS)) {
    const ticker = byPair.get(pair);
    const price = parseNumber(ticker?.last);
    const open = parseNumber(ticker?.open24h);

    if (!Number.isFinite(price)) {
      continue;
    }

    items.push({
      symbol,
      price,
      change_percent:
        Number.isFinite(open) && open !== 0
          ? ((price - open) / open) * 100
          : null,
    });
  }

  if (items.length === 0) {
    throw new Error("OKX returned no usable tickers.");
  }

  return items;
}

async function fetchJsonWithRetry(url, label, headers) {
  let lastError;

  for (
    let attempt = 0;
    attempt <= CONFIG.MAX_RETRIES;
    attempt++
  ) {
    if (attempt > 0) {
      await sleep(600 * 2 ** (attempt - 1));
    }

    let response;

    try {
      response = await fetchWithTimeout(url, {
        method: "GET",
        headers,
      });
    } catch (error) {
      lastError = new Error(
        error?.name === "AbortError"
          ? `${label} request timed out.`
          : `${label} request failed: ${
              error?.message || "Unknown error"
            }`
      );
      continue;
    }

    if (!response.ok) {
      lastError = new Error(
        `${label} HTTP ${response.status}`
      );

      if (isRetryableStatus(response.status)) {
        continue;
      }

      throw lastError;
    }

    try {
      return await response.json();
    } catch {
      throw new Error(
        `${label} returned invalid JSON.`
      );
    }
  }

  throw lastError;
}


// ============================================================
// PUBLISH
// ============================================================

async function publishPrices(env, ctx) {
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN is not configured."
    );
  }

  const data =
    await getMarketData(env);

  const { text, itemCount } =
    buildMessage(data, channelOf(env));

  if (itemCount < CONFIG.MIN_ITEMS_TO_PUBLISH) {
    throw new Error(
      `Refusing to publish: only ${itemCount} price items found.`
    );
  }

  const channel = channelOf(env);

  const telegram =
    await sendTelegram(
      env.TELEGRAM_BOT_TOKEN,
      channel,
      text
    );

  const messageId =
    telegram.result?.message_id || null;

  // Follow the message with a downloadable PNG of the same
  // prices. Rendering the PNG is CPU-heavy and occasionally
  // exceeded the Worker's CPU budget when done in the same
  // invocation as fetching prices and sending the message,
  // which left the post without its image. So hand the image
  // to a separate invocation of this Worker (service binding)
  // with its own CPU budget; fall back to inline rendering
  // when the binding is unavailable (e.g. in tests).
  let imageMessageId = null;
  let imageDeferred = false;

  if (imageRenderer && env.SELF && ctx && env.SEND_SECRET) {
    imageDeferred = true;
    ctx.waitUntil(
      (async () => {
        // Each attempt is a fresh invocation with its own CPU
        // budget, so retrying here also recovers from an
        // exceededCpu kill inside /publish-image.
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const response = await env.SELF.fetch(
              "https://priceinstant.internal/publish-image",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${env.SEND_SECRET}`,
                },
                body: JSON.stringify({ message_id: messageId }),
              }
            );
            const result = await response
              .json()
              .catch(() => ({}));

            console.log(
              "PriceInstant image sent:",
              JSON.stringify(result)
            );

            if (result.image_message_id) {
              return;
            }
          } catch (error) {
            console.error(
              "PriceInstant image publish error:",
              safeErrorMessage(error)
            );
          }

          if (attempt < 2) {
            await sleep(3000 * (attempt + 1));
          }
        }
      })()
    );
  } else if (imageRenderer) {
    imageMessageId = await publishImage(
      env,
      data,
      channel,
      messageId
    );
  }

  return {
    channel,
    message_id: messageId,
    image_message_id: imageMessageId,
    image_deferred: imageDeferred,
  };
}



// Renders the price PNG and sends it as a document replying
// to the price message, retrying transient failures. Returns
// the image message id, or null if every attempt failed.
async function publishImage(env, data, channel, messageId) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const png = await imageRenderer(data, channel);

      const document = await sendTelegramDocument(
        env.TELEGRAM_BOT_TOKEN,
        channel,
        png,
        messageId
      );

      return document.result?.message_id || null;
    } catch (error) {
      console.error(
        `PriceInstant image publish error (attempt ${attempt + 1}/3):`,
        safeErrorMessage(error)
      );

      // A lost response may mean the document actually
      // arrived; do not risk a duplicate image.
      if (error?.retryable === false || attempt === 2) {
        return null;
      }

      await sleep(2000 * (attempt + 1));
    }
  }

  return null;
}


// ============================================================
// BUILD MESSAGE
// ============================================================

function buildMessage(data, channel) {
  const indexed = {
    gold: bySymbol(data.gold),
    currency: bySymbol(data.currency),
    forward: bySymbol(data.forward || []),
    cryptocurrency: bySymbol(data.cryptocurrency),
  };

  const lines = [];
  let itemCount = 0;

  lines.push(
    "📊 <b>قیمت لحظه‌ای بازار</b>"
  );
  lines.push("━━━━━━━━━━━━━━━━");

  for (const section of SECTIONS) {
    const sectionLines = [];

    for (const [title, symbol, kind] of section.items) {
      const line = formatItem(
        title,
        indexed[section.source][symbol],
        kind
      );

      if (line) {
        sectionLines.push(line);
      }
    }

    // Skip sections with no usable prices instead of
    // publishing an empty heading.
    if (sectionLines.length === 0) {
      continue;
    }

    itemCount += sectionLines.length;

    if (itemCount > sectionLines.length) {
      lines.push("━━━━━━━━━━━━━━━━");
    }

    lines.push(section.title);
    lines.push(...sectionLines);
  }

  lines.push("━━━━━━━━━━━━━━━━");
  lines.push(
    `🕐 <b>آخرین بروزرسانی:</b> ${iranTime()}`
  );

  const handle = String(channel).replace(/^@/, "");
  lines.push(
    `📈 <a href="https://t.me/${handle}">@${handle}</a>`
  );

  return {
    text: lines.join("\n"),
    itemCount,
  };
}


// ============================================================
// PRICE IMAGE SVG
// ============================================================

// Builds a modern SVG card of the same prices as the message.
// src/image.js rasterizes it to PNG with resvg-wasm using the
// Vazirmatn font. Emoji are omitted (no emoji font in the
// renderer); direction is shown with colored pill badges.
// Name, price and change are separate columns so RTL/LTR
// text never mixes inside one element.
const SECTION_ACCENTS = {
  currency: "#34d399",
  forward: "#38bdf8",
  gold: "#fbbf24",
  cryptocurrency: "#a78bfa",
};

export function buildPriceImageSvg(data, channel) {
  const indexed = {
    gold: bySymbol(data.gold),
    currency: bySymbol(data.currency),
    forward: bySymbol(data.forward || []),
    cryptocurrency: bySymbol(data.cryptocurrency),
  };

  const width = 1080;
  const margin = 56;
  const cardWidth = width - margin * 2;
  const rowHeight = 52;
  const cardHeader = 84;
  const cardPadding = 20;
  const cardGap = 30;
  const headerHeight = 252;
  const footerHeight = 132;

  const sections = [];

  for (const section of SECTIONS) {
    const rows = [];

    for (const [title, symbol, kind] of section.items) {
      const item = indexed[section.source][symbol];
      const price = parseNumber(item?.price);

      if (Number.isFinite(price)) {
        rows.push({ title, item, kind, price });
      }
    }

    if (rows.length > 0) {
      sections.push({ section, rows });
    }
  }

  const cardHeight = (rows) =>
    cardHeader + rows.length * rowHeight + cardPadding;
  const height =
    headerHeight +
    sections.reduce(
      (sum, { rows }) => sum + cardHeight(rows),
      0
    ) +
    cardGap * Math.max(sections.length - 1, 0) +
    footerHeight;

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs>` +
      `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0" stop-color="#070d1f"/>` +
      `<stop offset="0.55" stop-color="#0b1633"/>` +
      `<stop offset="1" stop-color="#101d42"/></linearGradient>` +
      `<radialGradient id="glowGold" cx="0.5" cy="0.5" r="0.5">` +
      `<stop offset="0" stop-color="#f59e0b" stop-opacity="0.28"/>` +
      `<stop offset="1" stop-color="#f59e0b" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="glowBlue" cx="0.5" cy="0.5" r="0.5">` +
      `<stop offset="0" stop-color="#3b82f6" stop-opacity="0.30"/>` +
      `<stop offset="1" stop-color="#3b82f6" stop-opacity="0"/></radialGradient>` +
      `<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0" stop-color="#fde68a"/>` +
      `<stop offset="1" stop-color="#f59e0b"/></linearGradient>` +
      `</defs>`,
    `<rect width="${width}" height="${height}" fill="url(#bg)"/>`,
    `<circle cx="980" cy="60" r="430" fill="url(#glowGold)"/>`,
    `<circle cx="40" cy="${height - 120}" r="460" fill="url(#glowBlue)"/>`,
  ];

  // Header: logo mark, title, live pill, date.
  parts.push(
    `<rect x="${width - margin - 92}" y="64" width="92" height="92" rx="26" fill="url(#gold)"/>`,
    `<polyline points="${width - margin - 72},128 ${width - margin - 48},104 ${width - margin - 34},116 ${width - margin - 16},86" fill="none" stroke="#111827" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
    text(width - margin - 116, 118, "قیمت لحظه‌ای بازار", {
      size: 56,
      weight: "800",
      fill: "#ffffff",
      anchor: "end",
      rtl: true,
    }),
    text(width - margin - 116, 166, iranTime(), {
      size: 29,
      fill: "#8ea2c9",
      anchor: "end",
    }),
    `<rect x="${margin}" y="78" width="148" height="52" rx="26" fill="#22c55e" fill-opacity="0.14" stroke="#22c55e" stroke-opacity="0.45"/>`,
    `<circle cx="${margin + 34}" cy="104" r="8" fill="#22c55e"/>`,
    text(margin + 92, 115, "زنده", {
      size: 28,
      weight: "bold",
      fill: "#4ade80",
      anchor: "middle",
      rtl: true,
    })
  );

  let y = headerHeight;

  for (const { section, rows } of sections) {
    const accent =
      SECTION_ACCENTS[section.source] || "#fbbf24";
    const title = section.title
      .replace(/<[^>]*>/g, "")
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim();
    const thisCardHeight = cardHeight(rows);

    parts.push(
      `<rect x="${margin}" y="${y}" width="${cardWidth}" height="${thisCardHeight}" rx="32" fill="#ffffff" fill-opacity="0.045" stroke="#ffffff" stroke-opacity="0.09"/>`,
      `<circle cx="${width - margin - 44}" cy="${y + 46}" r="10" fill="${accent}"/>`,
      text(width - margin - 72, y + 60, title, {
        size: 38,
        weight: "800",
        fill: "#ffffff",
        anchor: "end",
        rtl: true,
      }),
      `<line x1="${margin + 36}" y1="${y + cardHeader - 8}" x2="${width - margin - 36}" y2="${y + cardHeader - 8}" stroke="#ffffff" stroke-opacity="0.08"/>`
    );

    rows.forEach(({ title: itemTitle, item, kind, price }, i) => {
      const rowY = y + cardHeader + i * rowHeight;
      const baseline = rowY + 37;

      if (i > 0) {
        parts.push(
          `<line x1="${margin + 36}" y1="${rowY}" x2="${width - margin - 36}" y2="${rowY}" stroke="#ffffff" stroke-opacity="0.05"/>`
        );
      }

      const forwardLabel = kind.startsWith("forward-")
        ? kind === "forward-buy"
          ? " خرید"
          : kind === "forward-sell"
            ? " فروش"
            : item.stale
              ? " آخرین معامله"
              : " معامله"
        : "";
      const name =
        itemTitle
          .replace(/^[^\p{L}\p{N}]+/u, "")
          .trim() + forwardLabel;
      const isLatin = /^[A-Za-z]/.test(name);

      parts.push(
        text(width - margin - 44, baseline, name, {
          size: 32,
          weight: "500",
          fill: "#cbd5e1",
          anchor: "end",
          rtl: !isLatin,
        })
      );

      if (kind === "usd" || kind === "crypto") {
        parts.push(
          text(628, baseline, `$${formatUSD(price)}`, {
            size: 33,
            weight: "bold",
            fill: "#ffffff",
            anchor: "end",
          })
        );
      } else {
        parts.push(
          text(628, baseline, kind.startsWith("forward-") ? formatNumber(price) : `${formatNumber(price)} تومان`, {
            size: 33,
            weight: "bold",
            fill: "#ffffff",
            anchor: "end",
            rtl: true,
          })
        );
      }

      const value = parseNumber(item?.change_percent);

      if (Number.isFinite(value)) {
        const label =
          value > 0
            ? `▲ +${value.toFixed(2)}%`
            : value < 0
              ? `▼ ${value.toFixed(2)}%`
              : "● 0.00%";
        const color =
          value > 0
            ? "#4ade80"
            : value < 0
              ? "#f87171"
              : "#94a3b8";

        parts.push(
          `<rect x="${margin + 32}" y="${rowY + 7}" width="168" height="40" rx="20" fill="${color}" fill-opacity="0.13"/>`,
          text(margin + 116, baseline - 1, label, {
            size: 26,
            weight: "bold",
            fill: color,
            anchor: "middle",
            family: "DejaVu Sans",
          })
        );
      }
    });

    y += thisCardHeight + cardGap;
  }

  // Footer: channel pill.
  const handle = String(channel).replace(/^@/, "");
  const footerY = height - footerHeight + 34;

  parts.push(
    `<rect x="${width / 2 - 190}" y="${footerY}" width="380" height="64" rx="32" fill="#f59e0b" fill-opacity="0.12" stroke="#f59e0b" stroke-opacity="0.4"/>`,
    text(width / 2, footerY + 43, `@${handle}`, {
      size: 34,
      weight: "bold",
      fill: "#fbbf24",
      anchor: "middle",
    }),
    "</svg>"
  );

  return parts.join("\n");
}

function text(x, y, content, options = {}) {
  const {
    size = 32,
    weight,
    fill = "#ffffff",
    anchor = "start",
    rtl = false,
    family = "Vazirmatn",
  } = options;

  return (
    `<text x="${x}" y="${y}" font-family="${family}" ` +
    `font-size="${size}"` +
    (weight ? ` font-weight="${weight}"` : "") +
    ` fill="${fill}" text-anchor="${anchor}"` +
    (rtl ? ` direction="rtl"` : "") +
    `>${escapeXml(content)}</text>`
  );
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}


// ============================================================
// INDEX BY SYMBOL
// ============================================================

function bySymbol(items) {
  const result = {};

  for (const item of items || []) {
    if (!item || !item.symbol) {
      continue;
    }

    const symbol =
      String(item.symbol)
        .trim()
        .toUpperCase();

    result[symbol] = item;
  }

  return result;
}


// ============================================================
// PRICE LINE
// ============================================================

function formatItem(title, item, kind) {
  if (!item) {
    return null;
  }

  const price = parseNumber(item.price);

  if (!Number.isFinite(price)) {
    return null;
  }

  if (kind.startsWith("forward-")) {
    const label =
      kind === "forward-buy"
        ? "خرید"
        : kind === "forward-sell"
          ? "فروش"
          : item.stale
            ? "آخرین معامله"
            : "معامله";
    return `\u200F${title} ${label}: <b>${formatNumber(price)}</b> تومان ${change(item)}`.trimEnd();
  }

  if (kind === "crypto") {
    return `${title}: <b>$${formatUSD(price)}</b> ${changeEn(item)}`.trimEnd();
  }

  if (kind === "usd") {
    return `\u200F${title}: <b>$${formatUSD(price)}</b> ${change(item)}`.trimEnd();
  }

  return `\u200F${title}: <b>${formatNumber(price)}</b> تومان ${change(item)}`.trimEnd();
}


// ============================================================
// NUMBER PARSING
// ============================================================

// Accepts numbers as well as strings such as "1,234,500",
// "۱۲۳۴" or "-1.25%" so a format change in the API does not
// silently drop items from the message.
function parseNumber(value) {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value !== "string") {
    return NaN;
  }

  const normalized = value
    .trim()
    .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[,٬\s%٪]/g, "");

  return normalized === "" ? NaN : Number(normalized);
}


// ============================================================
// CHANGE
// ============================================================

function change(item) {
  const value = parseNumber(item?.change_percent);

  if (!Number.isFinite(value)) {
    return "";
  }

  const fa = (n) =>
    n
      .toFixed(2)
      .replace(".", "٫")
      .replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
  if (value > 0) {
    return `🟢 \u200F+${fa(value)}٪`;
  }
  if (value < 0) {
    return `🔴 \u200F-${fa(Math.abs(value))}٪`;
  }
  return "⚪️ \u200F۰٫۰۰٪";
}

function changeEn(item) {
  const value = parseNumber(item?.change_percent);
  if (!Number.isFinite(value)) {
    return "";
  }
  if (value > 0) {
    return `🟢 +${value.toFixed(2)}%`;
  }
  if (value < 0) {
    return `🔴 ${value.toFixed(2)}%`;
  }
  return "⚪️ 0.00%";
}


// ============================================================
// NUMBER FORMAT
// ============================================================

const tomanFormatter = new Intl.NumberFormat(
  "fa-IR",
  {
    maximumFractionDigits: 0,
  }
);

function formatNumber(value) {
  return tomanFormatter.format(value);
}

// Decimal places adapt to the magnitude, so Bitcoin does not
// show eight decimals while TRON still shows enough precision.
const usdFormatters = [
  [1000, 0, 0],
  [10, 0, 2],
  [0, 4, 4],
].map(([threshold, min, max]) => ({
  threshold,
  formatter: new Intl.NumberFormat("en-US", {
    minimumFractionDigits: min,
    maximumFractionDigits: max,
  }),
}));

function formatUSD(value) {
  const { formatter } =
    usdFormatters.find(
      ({ threshold }) => Math.abs(value) >= threshold
    ) || usdFormatters[usdFormatters.length - 1];

  return formatter.format(value);
}


// ============================================================
// IRAN TIME
// ============================================================

const iranTimeFormatter = new Intl.DateTimeFormat(
  "fa-IR",
  {
    timeZone: "Asia/Tehran",

    year: "numeric",
    month: "2-digit",
    day: "2-digit",

    hour: "2-digit",
    minute: "2-digit",

    hour12: false,
  }
);

function iranTime() {
  return iranTimeFormatter.format(new Date());
}


// ============================================================
// TELEGRAM
// ============================================================

async function sendTelegram(
  token,
  channel,
  text
) {
  const url =
    `https://api.telegram.org/bot${token}/sendMessage`;

  let lastError;

  for (
    let attempt = 0;
    attempt <= CONFIG.MAX_RETRIES;
    attempt++
  ) {
    let response;

    try {
      response = await fetchWithTimeout(url, {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          chat_id: channel,
          text,

          parse_mode: "HTML",

          link_preview_options: {
            is_disabled: true,
          },
        }),
      });
    } catch (error) {
      // No retry here: if the request reached Telegram but the
      // response was lost, retrying would post a duplicate.
      throw new Error(
        error?.name === "AbortError"
          ? "Telegram request timed out."
          : `Telegram request failed: ${
              error?.message || "Unknown error"
            }`
      );
    }

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error(
        `Telegram returned invalid JSON (HTTP ${response.status})`
      );
    }

    if (response.ok && data.ok) {
      return data;
    }

    lastError = new Error(
      data.description ||
      `Telegram HTTP ${response.status}`
    );

    if (
      attempt === CONFIG.MAX_RETRIES ||
      !isRetryableStatus(response.status)
    ) {
      throw lastError;
    }

    // Honor Telegram's flood-control hint when present.
    const retryAfter =
      data.parameters?.retry_after;

    await sleep(
      retryAfter
        ? Math.min(retryAfter, 15) * 1000
        : 600 * 2 ** attempt
    );
  }

  throw lastError;
}


// ============================================================
// ERROR MESSAGE
// ============================================================

function safeErrorMessage(error) {
  if (!error) {
    return "Unknown error.";
  }

  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}


// ============================================================
// JSON RESPONSE
// ============================================================

function json(
  data,
  status = 200,
  extraHeaders = {}
) {
  return new Response(
    JSON.stringify(
      data,
      null,
      2
    ),
    {
      status,

      headers: {
        "Content-Type":
          "application/json; charset=UTF-8",

        "Cache-Control":
          "no-store",

        ...extraHeaders,
      },
    }
  );
}

function methodNotAllowed(allow) {
  return json(
    {
      ok: false,
      error: "Method not allowed.",
    },
    405,
    { Allow: allow }
  );
}


// Sends the price image as an uncompressed PNG document,
// replying to the price message so it sits right below it.
async function sendTelegramDocument(
  token,
  channel,
  png,
  replyToMessageId
) {
  const url =
    `https://api.telegram.org/bot${token}/sendDocument`;

  const stamp = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date())
    .replace(/[^0-9]/g, "");

  const form = new FormData();
  form.append("chat_id", channel);
  form.append(
    "document",
    new Blob([png], { type: "image/png" }),
    `PriceInstant-${stamp}.png`
  );
  form.append(
    "caption",
    "📊 عکس قیمت‌های لحظه‌ای بازار؛ برای استفاده دانلود کنید"
  );
  form.append("disable_notification", "true");

  if (replyToMessageId) {
    form.append(
      "reply_parameters",
      JSON.stringify({ message_id: replyToMessageId })
    );
  }

  let response;

  try {
    response = await fetchWithTimeout(url, {
      method: "POST",
      body: form,
    });
  } catch (error) {
    const wrapped = new Error(
      error?.name === "AbortError"
        ? "Telegram document request timed out."
        : `Telegram document request failed: ${
            error?.message || "Unknown error"
          }`
    );
    wrapped.retryable = false;
    throw wrapped;
  }

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      `Telegram returned invalid JSON (HTTP ${response.status})`
    );
  }

  if (!response.ok || !data.ok) {
    const error = new Error(
      data.description ||
        `Telegram HTTP ${response.status}`
    );
    // Telegram answered, so nothing was posted; safe to retry
    // rate limits and server errors.
    error.retryable =
      response.status === 429 || response.status >= 500;
    throw error;
  }

  return data;
}
