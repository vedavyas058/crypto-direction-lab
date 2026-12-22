// api/market.js
// Vercel Node.js Serverless Function — fail-closed Kraken public OHLC proxy

const ALLOWED_PAIRS = Object.freeze({
  BTCUSD: { krakenPair: "XXBTZUSD", queryPair: "XBTUSD", label: "BTC/USD" },
  ETHUSD: { krakenPair: "XETHZUSD", queryPair: "ETHUSD", label: "ETH/USD" },
});

const ALLOWED_HORIZONS = Object.freeze({
  "1h": { interval: 60, intervalSeconds: 3600, horizonSteps: 1, label: "1-hour" },
  "7d": { interval: 1440, intervalSeconds: 86400, horizonSteps: 7, label: "7-day" },
});

const KRAKEN_OHLC_BASE = "https://api.kraken.com/0/public/OHLC";
const UPSTREAM_TIMEOUT_MS = 8000;
const MIN_CANDLES_REQUIRED = 120;
const CACHE_TTL_MS = 60_000;
const cache = new Map();

function sendJson(res, status, payload, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(JSON.stringify(payload));
}

function isFinitePositive(n) {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

function isFiniteNonNegative(n) {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}

/**
 * Strictly validates Kraken OHLC candles and fails closed on:
 * - malformed rows, non-finite or non-positive prices, OHLC range violations
 * - duplicate or out-of-order timestamps
 * - missing intervals (gaps) in the closed candle series
 * Always excludes the final uncommitted candle returned by Kraken.
 */
function parseAndValidateCandles(rawRows, lastCompletedTs, intervalSeconds, nowSec) {
  if (!Array.isArray(rawRows) || rawRows.length < 3) {
    throw new Error("Fail-closed: Upstream returned insufficient OHLC rows.");
  }

  // Kraken's final element is the current uncommitted candle.
  const committedRows = rawRows.slice(0, -1);
  const candles = [];

  for (let i = 0; i < committedRows.length; i++) {
    const row = committedRows[i];
    if (!Array.isArray(row) || row.length < 8) {
      throw new Error(`Fail-closed: Malformed OHLC row at index ${i}.`);
    }

    const time = Number(row[0]);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const vwap = Number(row[5]);
    const volume = Number(row[6]);
    const count = Number(row[7]);

    if (
      !Number.isInteger(time) ||
      time <= 0 ||
      !isFinitePositive(open) ||
      !isFinitePositive(high) ||
      !isFinitePositive(low) ||
      !isFinitePositive(close) ||
      !isFiniteNonNegative(vwap) ||
      !isFiniteNonNegative(volume) ||
      !Number.isInteger(count) ||
      count < 0
    ) {
      throw new Error(`Fail-closed: Invalid numeric OHLC fields at candle index ${i}.`);
    }

    if (high < Math.max(open, close) - 1e-8 || low > Math.min(open, close) + 1e-8 || high < low) {
      throw new Error(`Fail-closed: OHLC high/low consistency error at timestamp ${time}.`);
    }

    if (i > 0) {
      const prev = candles[i - 1];
      if (time === prev.time) {
        throw new Error(`Fail-closed: Duplicate candle timestamp ${time}.`);
      }
      if (time < prev.time) {
        throw new Error(`Fail-closed: Non-monotonic timestamp ${time} after ${prev.time}.`);
      }
      if (time - prev.time !== intervalSeconds) {
        throw new Error(
          `Fail-closed: Missing interval gap between ${prev.time} and ${time} (expected ${intervalSeconds}s delta).`
        );
      }
    }

    candles.push({ time, open, high, low, close, vwap, volume, count });
  }

  if (candles.length < MIN_CANDLES_REQUIRED) {
    throw new Error(
      `Fail-closed: Insufficient validated closed candles (${candles.length}; need >= ${MIN_CANDLES_REQUIRED}).`
    );
  }

  const lastCandle = candles[candles.length - 1];
  if (lastCandle.time + intervalSeconds > nowSec) {
    throw new Error("Fail-closed: Final candle has not completed relative to server clock.");
  }

  if (Number.isInteger(lastCompletedTs) && lastCompletedTs > 0 && lastCandle.time > lastCompletedTs) {
    throw new Error("Fail-closed: Final candle exceeds Kraken 'last' committed timestamp.");
  }

  return candles;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed. Use GET." }, { Allow: "GET" });
  }

  const url = new URL(req.url, "http://localhost");
  const pairKey = (url.searchParams.get("pair") || "").toUpperCase();
  const horizonKey = (url.searchParams.get("horizon") || "").toLowerCase();

  if (!Object.prototype.hasOwnProperty.call(ALLOWED_PAIRS, pairKey)) {
    return sendJson(res, 400, { error: "Invalid pair parameter. Allowed values: BTCUSD, ETHUSD." });
  }

  if (!Object.prototype.hasOwnProperty.call(ALLOWED_HORIZONS, horizonKey)) {
    return sendJson(res, 400, { error: "Invalid horizon parameter. Allowed values: 1h, 7d." });
  }

  const pairSpec = ALLOWED_PAIRS[pairKey];
  const horizonSpec = ALLOWED_HORIZONS[horizonKey];
  const cacheKey = `${pairKey}:${horizonKey}`;
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  const cached = cache.get(cacheKey);
  if (cached && nowMs - cached.storedAt < CACHE_TTL_MS) {
    return sendJson(res, 200, cached.payload, {
      "Cache-Control": "s-maxage=60, stale-while-revalidate=30",
      "X-Cache": "HIT",
    });
  }

  const upstreamUrl = `${KRAKEN_OHLC_BASE}?pair=${encodeURIComponent(
    pairSpec.queryPair
  )}&interval=${encodeURIComponent(String(horizonSpec.interval))}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "CryptoDirectionLab/1.1 (Educational)",
      },
      signal: controller.signal,
    });

    if (upstreamRes.status === 429) {
      return sendJson(res, 429, {
        error: "Upstream Kraken rate limit reached. Please retry in a moment.",
      });
    }

    if (!upstreamRes.ok) {
      return sendJson(res, 502, {
        error: `Upstream Kraken API returned HTTP ${upstreamRes.status}.`,
      });
    }

    const body = await upstreamRes.json();
    if (!body || typeof body !== "object") {
      return sendJson(res, 502, { error: "Malformed JSON response from Kraken." });
    }

    if (Array.isArray(body.error) && body.error.length > 0) {
      const msg = body.error.join("; ");
      const isRateLimit = /Too many requests|EAPI:Rate limit/i.test(msg);
      return sendJson(res, isRateLimit ? 429 : 502, {
        error: isRateLimit
          ? "Kraken rate limit exceeded. Please wait before refreshing."
          : `Kraken API error: ${msg}`,
      });
    }

    if (!body.result || typeof body.result !== "object") {
      return sendJson(res, 502, { error: "Missing result object in Kraken response." });
    }

    const rawRows =
      body.result[pairSpec.krakenPair] ||
      body.result[pairSpec.queryPair] ||
      body.result[Object.keys(body.result).find((k) => k !== "last")];

    const lastCompletedTs = Number(body.result.last);
    const candles = parseAndValidateCandles(
      rawRows,
      lastCompletedTs,
      horizonSpec.intervalSeconds,
      nowSec
    );

    const firstClosed = candles[0];
    const lastClosed = candles[candles.length - 1];
    const ageSeconds = Math.max(0, nowSec - (lastClosed.time + horizonSpec.intervalSeconds));

    const payload = {
      source: "Kraken Public OHLC REST API",
      endpoint: KRAKEN_OHLC_BASE,
      pair: pairKey,
      pairLabel: pairSpec.label,
      horizon: horizonKey,
      horizonLabel: horizonSpec.label,
      horizonSteps: horizonSpec.horizonSteps,
      intervalMinutes: horizonSpec.interval,
      intervalSeconds: horizonSpec.intervalSeconds,
      fetchedAt: new Date(nowMs).toISOString(),
      firstClosedCandleStart: new Date(firstClosed.time * 1000).toISOString(),
      lastClosedCandleStart: new Date(lastClosed.time * 1000).toISOString(),
      lastClosedCandleEnd: new Date((lastClosed.time + horizonSpec.intervalSeconds) * 1000).toISOString(),
      lastClosedPrice: lastClosed.close,
      dataAgeSeconds: ageSeconds,
      candleCount: candles.length,
      excludedIncompleteLastCandle: true,
      strictContiguousIntervals: true,
      candles,
    };

    cache.set(cacheKey, { storedAt: nowMs, payload });

    return sendJson(res, 200, payload, {
      "Cache-Control": "s-maxage=60, stale-while-revalidate=30",
      "X-Cache": "MISS",
    });
  } catch (err) {
    if (err && err.name === "AbortError") {
      return sendJson(res, 504, {
        error: "Request to Kraken timed out. Please try refreshing.",
      });
    }
    return sendJson(res, 502, {
      error: err instanceof Error ? err.message : "Failed to fetch market data from Kraken.",
    });
  } finally {
    clearTimeout(timeoutId);
  }
};