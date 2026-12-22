// api/quote.js
// Vercel Node.js Serverless Function — validated CoinGecko simple/price proxy (USD & INR)

const COINGECKO_COINS_LIST_URL = "https://api.coingecko.com/api/v3/coins/list";
const COINGECKO_SIMPLE_PRICE_URL = "https://api.coingecko.com/api/v3/simple/price";
const UPSTREAM_TIMEOUT_MS = 8000;
const CATALOG_TTL_MS = 10 * 60 * 1000;
const QUOTE_TTL_MS = 30 * 1000;
const MAX_CACHED_COINS = 25000;
const MAX_IDS_PER_REQUEST = 10;
const MAX_STALE_SECONDS = 3600;
const ID_PATTERN = /^[a-z0-9-]{1,100}$/;

let catalogMapCache = {
  storedAt: 0,
  byId: new Map(),
};

const quoteCache = new Map();

function sendJson(res, status, payload, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(JSON.stringify(payload));
}

async function ensureCatalogMap(nowMs) {
  if (catalogMapCache.byId.size > 0 && nowMs - catalogMapCache.storedAt < CATALOG_TTL_MS) {
    return catalogMapCache.byId;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const resp = await fetch(COINGECKO_COINS_LIST_URL, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "CryptoDirectionLab/1.2 (Educational)",
      },
      signal: controller.signal,
    });
    if (resp.status === 429) {
      const err = new Error("CoinGecko rate limit reached while verifying catalog IDs.");
      err.statusCode = 429;
      throw err;
    }
    if (!resp.ok) {
      const err = new Error(`CoinGecko coins/list returned HTTP ${resp.status}.`);
      err.statusCode = 502;
      throw err;
    }
    const list = await resp.json();
    if (!Array.isArray(list)) {
      throw new Error("Fail-closed: Invalid CoinGecko catalog payload.");
    }
    const map = new Map();
    for (const item of list) {
      if (map.size >= MAX_CACHED_COINS) break;
      if (!item || typeof item.id !== "string") continue;
      const id = item.id.trim();
      if (!ID_PATTERN.test(id)) continue;
      map.set(id, {
        id,
        symbol: typeof item.symbol === "string" ? item.symbol.trim().toUpperCase() : "UNKNOWN",
        name: typeof item.name === "string" ? item.name.trim() : id,
      });
    }
    catalogMapCache = { storedAt: nowMs, byId: map };
    return map;
  } finally {
    clearTimeout(timeoutId);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed. Use GET." }, { Allow: "GET" });
  }

  const url = new URL(req.url, "http://localhost");
  const rawIds = (url.searchParams.get("ids") || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (rawIds.length === 0) {
    return sendJson(res, 400, { error: "Missing required 'ids' query parameter." });
  }
  if (rawIds.length > MAX_IDS_PER_REQUEST) {
    return sendJson(res, 400, { error: `Too many IDs requested (max ${MAX_IDS_PER_REQUEST}).` });
  }

  const uniqueIds = Array.from(new Set(rawIds));
  for (const id of uniqueIds) {
    if (!ID_PATTERN.test(id)) {
      return sendJson(res, 400, { error: `Invalid CoinGecko ID format: ${id}` });
    }
  }

  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  try {
    const catalogMap = await ensureCatalogMap(nowMs);
    const verifiedMeta = [];
    for (const id of uniqueIds) {
      const entry = catalogMap.get(id);
      if (!entry) {
        return sendJson(res, 400, { error: `ID not found in cached CoinGecko catalog: ${id}` });
      }
      verifiedMeta.push(entry);
    }

    const cacheKey = verifiedMeta.map((m) => m.id).sort().join(",");
    const cachedQuote = quoteCache.get(cacheKey);
    if (cachedQuote && nowMs - cachedQuote.storedAt < QUOTE_TTL_MS) {
      return sendJson(res, 200, cachedQuote.payload, {
        "Cache-Control": "s-maxage=30, stale-while-revalidate=30",
        "X-Quote-Cache": "HIT",
      });
    }

    const upstreamUrl =
      `${COINGECKO_SIMPLE_PRICE_URL}?ids=${encodeURIComponent(verifiedMeta.map((m) => m.id).join(","))}` +
      `&vs_currencies=usd,inr&include_last_updated_at=true`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    let body;
    try {
      const resp = await fetch(upstreamUrl, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "CryptoDirectionLab/1.2 (Educational)",
        },
        signal: controller.signal,
      });

      if (resp.status === 429) {
        return sendJson(res, 429, { error: "CoinGecko simple/price rate limit reached." });
      }
      if (!resp.ok) {
        return sendJson(res, 502, { error: `CoinGecko simple/price returned HTTP ${resp.status}.` });
      }
      body = await resp.json();
    } finally {
      clearTimeout(timeoutId);
    }

    if (!body || typeof body !== "object") {
      return sendJson(res, 502, { error: "Fail-closed: Malformed CoinGecko quote payload." });
    }

    const quotes = verifiedMeta.map((meta) => {
      const row = body[meta.id];
      if (!row || typeof row !== "object") {
        return {
          id: meta.id,
          name: meta.name,
          symbol: meta.symbol,
          status: "unavailable",
          usd: null,
          inr: null,
          lastUpdatedAt: null,
          ageSeconds: null,
          stale: true,
          reason: "Quote missing from CoinGecko response.",
        };
      }

      const usd = typeof row.usd === "number" && Number.isFinite(row.usd) && row.usd > 0 ? row.usd : null;
      const inr = typeof row.inr === "number" && Number.isFinite(row.inr) && row.inr > 0 ? row.inr : null;
      const ts =
        typeof row.last_updated_at === "number" && Number.isInteger(row.last_updated_at) && row.last_updated_at > 0
          ? row.last_updated_at
          : null;

      const ageSeconds = ts !== null ? Math.max(0, nowSec - ts) : null;
      const stale = ageSeconds === null || ageSeconds > MAX_STALE_SECONDS;

      if (usd === null && inr === null) {
        return {
          id: meta.id,
          name: meta.name,
          symbol: meta.symbol,
          status: "unavailable",
          usd: null,
          inr: null,
          lastUpdatedAt: ts ? new Date(ts * 1000).toISOString() : null,
          ageSeconds,
          stale: true,
          reason: "USD and INR quotes unavailable.",
        };
      }

      return {
        id: meta.id,
        name: meta.name,
        symbol: meta.symbol,
        status: stale ? "stale" : "ok",
        usd,
        inr,
        lastUpdatedAt: ts ? new Date(ts * 1000).toISOString() : null,
        ageSeconds,
        stale,
        reason: stale ? "Quote age exceeds freshness threshold or timestamp missing." : null,
      };
    });

    const payload = {
      source: "CoinGecko Public API (simple/price)",
      endpoint: COINGECKO_SIMPLE_PRICE_URL,
      currencies: ["USD", "INR"],
      fetchedAt: new Date(nowMs).toISOString(),
      maxStaleSeconds: MAX_STALE_SECONDS,
      nonExecutableNote: "Indicative reference quotes only; not executable buy/sell prices or FX conversions.",
      quotes,
    };

    quoteCache.set(cacheKey, { storedAt: nowMs, payload });

    return sendJson(res, 200, payload, {
      "Cache-Control": "s-maxage=30, stale-while-revalidate=30",
      "X-Quote-Cache": "MISS",
    });
  } catch (err) {
    if (err && err.name === "AbortError") {
      return sendJson(res, 504, { error: "CoinGecko quote request timed out." });
    }
    const status = err && err.statusCode === 429 ? 429 : 502;
    return sendJson(res, status, {
      error: err instanceof Error ? err.message : "Failed to fetch CoinGecko spot quotes.",
    });
  }
};