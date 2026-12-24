import { analyse } from "./model.js";
const pairs = new Map(
  Object.entries({
    bitcoin: "XBT",
    ethereum: "ETH",
    solana: "SOL",
    ripple: "XRP",
    dogecoin: "DOGE",
    cardano: "ADA",
    litecoin: "LTC",
    chainlink: "LINK",
    polkadot: "DOT",
    "avalanche-2": "AVAX",
    "bitcoin-cash": "BCH",
    stellar: "XLM",
    uniswap: "UNI",
    aave: "AAVE",
    sui: "SUI",
    "shiba-inu": "SHIB",
    tron: "TRX",
    cosmos: "ATOM",
    near: "NEAR",
    monero: "XMR",
  }),
);
const day = 86400000;
export const failure = (status, message) =>
  Object.assign(new Error(message), { publicStatus: status });
export const currencies = ["USD", "INR", "EUR", "GBP", "AED", "AUD"];
const cache = new Map(),
  pending = new Map();
export async function cached(key, ttl, load) {
  const hit = cache.get(key);
  if (hit?.until > Date.now()) return hit.data;
  if (pending.has(key)) return pending.get(key);
  const request = Promise.resolve()
    .then(load)
    .then((data) => {
      cache.set(key, { until: Date.now() + ttl, data });
      return data;
    })
    .finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
async function json(url, headers = {}) {
  try {
    const r = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(8500),
      redirect: "error",
    });
    if (r.status === 429)
      throw failure(429, "Provider limit reached. Retry in a minute.");
    if (r.ok) return await r.json();
  } catch (e) {
    if (e.publicStatus) throw e;
  }
  throw failure(502, "The data provider is unavailable. Please retry.");
}
export function validateCandles(rows, now = Date.now()) {
  const invalid = () =>
    failure(502, "Daily candles are missing, stale or inconsistent.");
  if (!Array.isArray(rows) || rows.length < 32) throw invalid();
  const candles = rows.slice(0, -1).map((row) => {
    if (!Array.isArray(row) || row.length < 7) throw invalid();
    const [s, open, high, low, close, , volume] = row.map(Number);
    const time = s * 1000;
    if (
      !Number.isSafeInteger(time) ||
      time % day ||
      ![open, high, low, close, volume].every(Number.isFinite) ||
      low <= 0 ||
      low > Math.min(open, close) ||
      high < Math.max(open, close) ||
      volume < 0
    )
      throw invalid();
    return { time, open, high, low, close, volume };
  });
  if (
    candles.some((r, i) => i && r.time - candles[i - 1].time !== day) ||
    candles.at(-1).time + day !== Math.floor(now / day) * day
  )
    throw invalid();
  return candles;
}
export function history(id) {
  if (!pairs.has(id))
    throw failure(400, "Select an asset with Kraken daily history.");
  const today = Math.floor(Date.now() / day);
  return cached(
    "history/" + id,
    Math.min(600000, (today + 1) * day - Date.now()),
    async () => {
      const pair = pairs.get(id) + "USD";
      const result = await json(
        "https://api.kraken.com/0/public/OHLC?pair=" + pair + "&interval=1440",
      );
      if (result.error?.length || !result.result)
        throw failure(502, "Kraken could not supply this pair.");
      const candles = validateCandles(
        Object.entries(result.result).find(([k]) => k !== "last")?.[1],
      );
      const closeTime = candles.at(-1).time + day;
      if (closeTime !== today * day)
        throw failure(502, "Refreshing daily prices. Retry shortly.");
      return {
        id,
        pair,
        source: "Kraken",
        closeTime,
        candles,
        ...analyse(candles),
      };
    },
  );
}
const positive = (v) => Number.isFinite(v) && v > 0;
export function normalize(rows, source, now = Date.now()) {
  const coins = rows
    .filter(
      (c) =>
        /^[a-z0-9_-]{1,100}$/.test(c.id) &&
        positive(c.price) &&
        c.name &&
        c.symbol &&
        Number.isFinite(c.time) &&
        now - c.time < 30 * 60000 &&
        c.time <= now + 60000,
    )
    .map((c) => ({
      ...c,
      analysis: pairs.has(c.id),
      spark: c.spark?.filter(positive).slice(-168) ?? [],
    }));
  if (!coins.length) throw failure(502, "Fresh quotes are unavailable.");
  return { coins, source, asOf: Math.max(...coins.map((c) => c.time)) };
}
async function gecko() {
  const data = await json(
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true",
  );
  return normalize(
    data.map((c) => ({
      id: c.id,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      price: c.current_price,
      change: c.price_change_percentage_24h,
      cap: c.market_cap,
      volume: c.total_volume,
      image: c.image,
      time: Date.parse(c.last_updated),
      spark: c.sparkline_in_7d?.price,
    })),
    "CoinGecko",
  );
}
// Same keyless CoinMarketCap integration as the standalone converter.
async function cmc(currency) {
  const key = process.env.CMC_API?.trim();
  const base = "https://pro-api.coinmarketcap.com" + (key ? "" : "/public-api");
  const r = await json(
    base +
      "/v3/cryptocurrency/listings/latest?start=1&limit=100&convert=" +
      currency,
    key ? { "X-CMC_PRO_API_KEY": key } : {},
  );
  return normalize(
    r.data.map((c) => {
      const q = c.quote?.find((x) => x.symbol === currency);
      return {
        id: { avalanche: "avalanche-2", xrp: "ripple" }[c.slug] || c.slug,
        symbol: c.symbol,
        name: c.name,
        price: q?.price,
        change: q?.percent_change_24h,
        cap: q?.market_cap,
        volume: q?.volume_24h,
        time: Date.parse(q?.last_updated || c.last_updated),
        image:
          "https://s2.coinmarketcap.com/static/img/coins/64x64/" +
          c.id +
          ".png",
      };
    }),
    "CoinMarketCap",
  );
}
export function markets() {
  return cached("market", 300000, async () => {
    try {
      return await gecko();
    } catch {
      return cmc("USD");
    }
  });
}
export async function convert(currency, id) {
  if (
    !currencies.includes(currency) ||
    typeof id !== "string" ||
    !/^[a-z0-9_-]{1,100}$/.test(id)
  )
    throw failure(400, "Invalid currency or asset.");
  const listings = await markets();
  if (!listings.coins.some((c) => c.id === id))
    throw failure(404, "Asset is outside the current market list.");
  if (currency !== "USD") {
    try {
      const fx = await cached("fx", 120000, async () => {
        const ids = listings.coins.map((c) => c.id).join(",");
        const payload = await json(
          "https://api.coingecko.com/api/v3/simple/price?ids=" +
            ids +
            "&vs_currencies=inr,eur,gbp,aed,aud&include_last_updated_at=true",
        );
        if (!payload || payload.error)
          throw failure(502, "Currency quotes unavailable.");
        return payload;
      });
      const price = fx[id]?.[currency.toLowerCase()],
        asOf = fx[id]?.last_updated_at * 1000;
      if (positive(price) && Math.abs(Date.now() - asOf) < 1800000)
        return { price, currency, source: "CoinGecko", asOf };
    } catch {
      /* Fall back to the converter feed below. */
    }
  }
  const result =
    currency === "USD"
      ? listings
      : await cached("fiat/" + currency, 120000, () => cmc(currency));
  const quote = result.coins.find((c) => c.id === id);
  if (!quote) throw failure(404, "A quote is unavailable for this asset.");
  return {
    price: quote.price,
    currency,
    source: result.source,
    asOf: quote.time,
  };
}
