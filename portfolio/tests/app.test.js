import test from "node:test";
import assert from "node:assert/strict";
import { split, forecast, indicators } from "../server/model.js";
import { validateCandles, cached, normalize } from "../server/market.js";
import {
  MARKET_CACHE_MAX_AGE,
  readMarketCache,
  writeMarketCache,
} from "../src/cache.js";
import { validatePortfolio } from "../server/accounts.js";
import { createApp } from "../server/app.js";
import { randomUUID } from "node:crypto";
test("no future targets cross splits", () => {
  for (const h of [1, 7, 30]) {
    const s = split(
      Array.from({ length: 620 }, (_, i) => i),
      h,
    );
    assert.ok(s.train.at(-1) + h < s.validation[0]);
    assert.ok(s.validation.at(-1) + h < s.test[0]);
    assert.ok(s.refit.at(-1) + h < s.test[0]);
  }
});
test("constant prices and limited data", () => {
  const p = Array(300).fill(12);
  assert.equal(forecast(p, 30), null);
  assert.equal(indicators(p).rsi, 50);
  for (const s of forecast(p, 7).scores) assert.equal(s.rmse, 0);
});
test("drop open candle and reject missing intervals, stale quotes", () => {
  const rows = Array.from({ length: 50 }, (_, i) => [
    (i + 1) * 86400,
    2,
    3,
    1,
    2,
    2,
    5,
  ]);
  assert.equal(validateCandles(rows, 50 * 86400000).length, 49);
  rows.splice(4, 1);
  assert.throws(() => validateCandles(rows, 50 * 86400000));
  assert.throws(() =>
    normalize(
      [{ price: 12, time: 0, id: "bitcoin", name: "Bitcoin", symbol: "BTC" }],
      "test",
    ),
  );
});
test("deduplicate concurrent requests", async () => {
  let n = 0;
  await Promise.all([1, 2].map(() => cached("test", 5000, async () => ++n)));
  assert.equal(n, 1);
});
test("reuse only a recent saved market snapshot", () => {
  const now = 1800000000000;
  const storage = {
    value: null,
    getItem() {
      return this.value;
    },
    setItem(_key, value) {
      this.value = value;
    },
  };
  const data = {
    coins: [{ id: "bitcoin", price: 12 }],
    source: "CoinGecko",
    asOf: now - 1000,
  };
  writeMarketCache(data, storage);
  assert.deepEqual(readMarketCache(storage, now), data);
  assert.equal(
    readMarketCache(storage, data.asOf + MARKET_CACHE_MAX_AGE),
    null,
  );
  storage.value = "not-json";
  assert.equal(readMarketCache(storage, now), null);
});
test("strip foreign fields and reject invalid quantities", () => {
  const sample = {
    version: 0,
    watch: [],
    lots: [{ id: "bitcoin", units: 2, cost: 32 }],
    user: "foreign",
  };
  assert.equal(validatePortfolio(sample).user, undefined);
  sample.lots[0].units = -1;
  assert.throws(() => validatePortfolio(sample));
});
const uri = process.env.TEST_MONGODB_URI;
test(
  "sessions, isolation, version conflicts, CSRF and logout",
  { skip: !uri },
  async (t) => {
    assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);
    const { app, accounts } = createApp({ uri });
    await accounts.init;
    const server = app.listen(0, "127.0.0.1");
    t.after(async () => {
      server.close();
      await accounts.close();
    });
    await new Promise((r) => server.once("listening", r));
    async function req(path, body, cookie = "", origin = "") {
      const r = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/" + path,
        {
          method: body ? (path === "portfolio" ? "PUT" : "POST") : "GET",
          headers: {
            cookie,
            origin,
            "X-Orbit": "1",
            "content-type": "application/json",
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      return {
        code: r.status,
        cookie: r.headers.get("set-cookie")?.split(";")[0],
        data: await r.json(),
      };
    }
    const a = {
      email: randomUUID() + "@example.invalid",
      name: "test",
      password: randomUUID(),
    };
    const b = { ...a, email: randomUUID() + "@example.invalid" };
    assert.equal((await req("portfolio")).code, 401);
    assert.equal(
      (await req("auth/signup", a, "", "https://example.org")).code,
      403,
    );
    const x = await req("auth/signup", a),
      y = await req("auth/signup", b);
    assert.equal(x.code, 200);
    assert.equal(x.data.hash, undefined);
    const data = {
      version: 0,
      lots: [{ id: "bitcoin", cost: 20, units: 3 }],
      watch: ["bitcoin"],
    };
    assert.equal((await req("portfolio", data, x.cookie)).code, 200);
    assert.equal((await req("portfolio", data, x.cookie)).code, 409);
    assert.equal((await req("portfolio", null, y.cookie)).data.lots.length, 0);
    await req("auth/logout", {}, x.cookie);
    assert.equal((await req("portfolio", null, x.cookie)).code, 401);
    assert.equal((await req("auth/login", a)).data.lots.length, 1);
  },
);
