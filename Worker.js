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
 * Required Secrets:
 * - BRS_API_KEY
 * - TELEGRAM_BOT_TOKEN
 * - SEND_SECRET (required to enable the manual /send endpoint)
 *
 * Optional Variables:
 * - CHANNEL      (default: @PriceInstant)
 * - CHANNEL_URL  (default: https://t.me/PriceInstant)
 *
 * Cron:
 * - Every 5 minutes
 */

const CONFIG = {
  CHANNEL: "@PriceInstant",
  CHANNEL_URL: "https://t.me/PriceInstant",

  API_URL:
    "https://api.brsapi.ir/Market/Gold_Currency.php",

  SCHEDULE: "Every 5 minutes",

  REQUEST_TIMEOUT: 15000,

  // Market data is cached in memory for this long, so repeated
  // /prices requests do not burn BRS API quota.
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
    title: "💵 <b>ارز</b>",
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
      ["₿ Bitcoin", "BTC", "usd"],
      ["♦️ Ethereum", "ETH", "usd"],
      ["🟡 BNB", "BNB", "usd"],
      ["🟣 Solana", "SOL", "usd"],
      ["💧 XRP", "XRP", "usd"],
      ["🔵 USDC", "USDC", "usd"],
      ["🔺 TRON", "TRX", "usd"],
      ["🐕 Dogecoin", "DOGE", "usd"],
      ["🔷 Cardano", "ADA", "usd"],
      ["🔗 Chainlink", "LINK", "usd"],
    ],
  },
];


// ============================================================
// WORKER
// ============================================================

export default {
  async fetch(request, env) {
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
        const result = await publishPrices(env);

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
      publishPrices(env)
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

function channelUrlOf(env) {
  return env.CHANNEL_URL || CONFIG.CHANNEL_URL;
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
// BRS API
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

  // Deduplicate concurrent requests into a single API call.
  if (!marketCache.promise) {
    marketCache.promise = fetchMarketData(env)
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

async function fetchMarketData(env) {
  if (!env.BRS_API_KEY) {
    throw new Error(
      "BRS_API_KEY is not configured."
    );
  }

  const apiUrl =
    `${CONFIG.API_URL}?key=${encodeURIComponent(
      env.BRS_API_KEY
    )}`;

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
      response = await fetchWithTimeout(apiUrl, {
        method: "GET",

        headers: {
          Accept: "application/json",
          "User-Agent":
            "PriceInstant-Worker/3.1",
        },

        cf: {
          cacheTtl: 0,
          cacheEverything: false,
        },
      });
    } catch (error) {
      lastError = new Error(
        error?.name === "AbortError"
          ? "BRS API request timed out."
          : `BRS API request failed: ${
              error?.message || "Unknown error"
            }`
      );
      continue;
    }

    if (!response.ok) {
      lastError = new Error(
        `BRS API HTTP ${response.status}`
      );

      if (isRetryableStatus(response.status)) {
        continue;
      }

      throw lastError;
    }

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error(
        "BRS API returned invalid JSON."
      );
    }

    if (
      !data ||
      !Array.isArray(data.gold) ||
      !Array.isArray(data.currency) ||
      !Array.isArray(data.cryptocurrency)
    ) {
      throw new Error(
        "Invalid BRS API response."
      );
    }

    return data;
  }

  throw lastError;
}


// ============================================================
// PUBLISH
// ============================================================

async function publishPrices(env) {
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN is not configured."
    );
  }

  const data =
    await getMarketData(env);

  const { text, itemCount } =
    buildMessage(data, channelUrlOf(env));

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

  return {
    channel,
    message_id:
      telegram.result?.message_id || null,
  };
}


// ============================================================
// BUILD MESSAGE
// ============================================================

function buildMessage(data, channelUrl) {
  const indexed = {
    gold: bySymbol(data.gold),
    currency: bySymbol(data.currency),
    cryptocurrency: bySymbol(data.cryptocurrency),
  };

  const lines = [];
  let itemCount = 0;

  lines.push(
    "📊 <b>قیمت لحظه‌ای بازار</b>"
  );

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

    lines.push("");
    lines.push("━━━━━━━━━━━━━━━━");
    lines.push(section.title);
    lines.push("");
    lines.push(...sectionLines);
  }

  lines.push("");
  lines.push("━━━━━━━━━━━━━━━━");

  lines.push(
    `🕐 <b>آخرین بروزرسانی:</b> ${iranTime()}`
  );

  lines.push("");

  lines.push(
    `📈 <a href="${channelUrl}">PriceInstant</a>`
  );

  return {
    text: lines.join("\n"),
    itemCount,
  };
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

  if (kind === "usd") {
    return `${title}: <b>$${formatUSD(price)}</b> ${change(item)}`.trimEnd();
  }

  return `${title}: <b>${formatNumber(price)}</b> تومان ${change(item)}`.trimEnd();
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

  if (value > 0) {
    return `🟢 +${value.toFixed(2)}%`;
  }

  if (value < 0) {
    return `🔴 ${value.toFixed(2)}%`;
  }

  return "⚪ 0.00%";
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
  [1000, 2, 2],
  [1, 2, 4],
  [0.01, 4, 6],
  [0, 6, 8],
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
