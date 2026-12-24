const MARKET_CACHE_KEY = "orbit-markets-v1";
export const MARKET_CACHE_MAX_AGE = 30 * 60 * 1000;

export function readMarketCache(storage, now = Date.now()) {
  try {
    const target = storage ?? globalThis.localStorage;
    const data = JSON.parse(target?.getItem(MARKET_CACHE_KEY) || "null");
    if (
      !Array.isArray(data?.coins) ||
      !data.coins.length ||
      !Number.isFinite(data.asOf) ||
      data.asOf > now + 60000 ||
      now - data.asOf >= MARKET_CACHE_MAX_AGE
    )
      return null;
    return data;
  } catch {
    return null;
  }
}

export function writeMarketCache(data, storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    if (
      Array.isArray(data?.coins) &&
      data.coins.length &&
      Number.isFinite(data.asOf)
    )
      target?.setItem(MARKET_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
}
