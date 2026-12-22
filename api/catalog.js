// api/catalog.js
// Vercel Node.js Serverless Function — bounded, cached CoinGecko coins/list proxy

const COINGECKO_COINS_LIST_URL = "https://api.coingecko.com/api/v3/coins/list";
const UPSTREAM_TIMEOUT_MS = 8000;
const CATALOG_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHED_COINS = 25000;
const MAX_SEARCH_RESULTS = 25;
const MAX_QUERY_LEN = 64;
const MAX_RESPONSE_BYTES = 128 * 1024;

let catalogCache = {
  storedAt: 0,
  entries: [],
};

function sendJson(res, status, payload, extraHeaders = {}) {
  const raw = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(raw);
}

function normalizeCatalog(rawList) {
  if (!Array.isArray(rawList)) {
    throw new Error("Fail-closed: CoinGecko coins/list did not return an array.");
  }
  const normalized = [];
  const seen = new Set();
  for (const item of rawList) {
    if (normalized.length >= MAX_CACHED_COINS) break;
    if (!item || typeof item !== "object") continue;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const symbol = typeof item.symbol === "string" ? item.symbol.trim().toUpperCase() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!id || !symbol || !name || seen.has(id)) continue;
    seen.add(id);
    normalized.push({ id, symbol, name });
  }
  if (normalized.length === 0) {
    throw new Error("Fail-closed: CoinGecko catalog was empty after validation.");
  }
  return normalized;
}

async function getBoundedCatalog(nowMs) {
  if (catalogCache.entries.length > 0 && nowMs - catalogCache.storedAt < CATALOG_TTL_MS) {
    return { entries: catalogCache.entries, cacheStatus: "HIT" };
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
      const err = new Error("Upstream CoinGecko rate limit reached for coins/list.");
      err.statusCode = 429;
      throw err;
    }
    if (!resp.ok) {
      const err = new Error(`Upstream CoinGecko coins/list returned HTTP ${resp.status}.`);
      err.statusCode = 502;
      throw err;
    }

    const body = await resp.json();
    const entries = normalizeCatalog(body);
    catalogCache = { storedAt: nowMs, entries };
    return { entries, cacheStatus: "MISS" };
  } finally {
    clearTimeout(timeoutId);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed. Use GET." }, { Allow: "GET" });
  }

  const url = new URL(req.url, "http://localhost");
  const rawQ = (url.searchParams.get("q") || "").trim();
  if (rawQ.length > MAX_QUERY_LEN) {
    return sendJson(res, 400, { error: `Query exceeds maximum length of ${MAX_QUERY_LEN} characters.` });
  }

  const qLower = rawQ.toLowerCase();
  const nowMs = Date.now();

  try {
    const { entries, cacheStatus } = await getBoundedCatalog(nowMs);

    const matches = qLower.length === 0
      ? entries.slice(0, MAX_SEARCH_RESULTS)
      : entries
          .filter(
            (e) =>
              e.id.toLowerCase() === qLower ||
              e.symbol.toLowerCase() === qLower ||
              e.name.toLowerCase().includes(qLower) ||
              e.id.toLowerCase().includes(qLower) ||
              e.symbol.toLowerCase().includes(qLower)
          )
          .sort((a, b) => {
            const aExact = a.id.toLowerCase() === qLower || a.symbol.toLowerCase() === qLower ? 0 : 1;
            const bExact = b.id.toLowerCase() === qLower || b.symbol.toLowerCase() === qLower ? 0 : 1;
            if (aExact !== bExact) return aExact - bExact;
            return a.id.localeCompare(b.id);
          })
          .slice(0, MAX_SEARCH_RESULTS);

    const payload = {
      source: "CoinGecko Public API (coins/list)",
      endpoint: COINGECKO_COINS_LIST_URL,
      fetchedAt: new Date(catalogCache.storedAt).toISOString(),
      query: rawQ,
      cachedCatalogCount: entries.length,
      maxCatalogCap: MAX_CACHED_COINS,
      maxResults: MAX_SEARCH_RESULTS,
      coverageNote: "Only assets available in CoinGecko's public catalog; not all coins.",
      results: matches,
    };

    const serialized = JSON.stringify(payload);
    if (Buffer.byteLength(serialized, "utf8") > MAX_RESPONSE_BYTES) {
      return sendJson(res, 502, { error: "Catalog response exceeded bounded size cap." });
    }

    return sendJson(res, 200, payload, {
      "Cache-Control": "s-maxage=300, stale-while-revalidate=120",
      "X-Catalog-Cache": cacheStatus,
    });
  } catch (err) {
    if (err && err.name === "AbortError") {
      return sendJson(res, 504, { error: "CoinGecko catalog request timed out." });
    }
    const status = err && err.statusCode === 429 ? 429 : 502;
    return sendJson(res, status, {
      error: err instanceof Error ? err.message : "Failed to load CoinGecko catalog.",
    });
  }
};