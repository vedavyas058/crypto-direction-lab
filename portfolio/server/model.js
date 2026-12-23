// The model sees only completed daily observations. Each target is a future log return.
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => Math.sqrt(mean(a.map((v) => (v - mean(a)) ** 2)));
function ema(a, n) {
  let v = a[0];
  return a.map((x) => (v += (2 * (x - v)) / (n + 1)));
}
export function indicators(prices) {
  const fast = ema(prices, 12),
    slow = ema(prices, 26);
  const line = fast.map((v, i) => v - slow[i]);
  const macd = line.at(-1),
    signal = ema(line, 9).at(-1);
  const window = prices.slice(-20),
    sma = mean(window),
    width = 2 * sd(window);
  let up = 0,
    down = 0;
  for (let i = 1; i < prices.length; i++) {
    const d = prices[i] - prices[i - 1];
    up = (i <= 14 ? up : (up * 13) / 14) + Math.max(0, d) / 14;
    down = (i <= 14 ? down : (down * 13) / 14) + Math.max(0, -d) / 14;
  }
  const rsi = up + down ? (100 * up) / (up + down) : 50;
  const last = prices.at(-1);
  const rule =
    last > sma && macd > signal && rsi < 70
      ? "Buy"
      : last < sma && macd < signal && rsi > 30
        ? "Sell"
        : "Hold";
  const returns = prices
    .slice(-30)
    .map((v, i) => Math.log(v / prices.at(i - 31)));
  return {
    rsi,
    sma,
    ema: ema(prices, 20).at(-1),
    macd,
    signal,
    lower: sma - width,
    upper: sma + width,
    volatility: sd(returns) * Math.sqrt(365) * 100,
    rule,
  };
}

export function features(p, i) {
  const change = (k) => Math.log(p[i] / p[i - k]);
  const recent = p.slice(i - 19, i + 1);
  return [
    change(1),
    change(3),
    change(7),
    change(14),
    change(30),
    p[i] / mean(recent) - 1,
    sd(recent.map((v, j) => Math.log(v / p[i - 20 + j]))),
  ];
}

// Solve the ridge normal equations with an unpenalized intercept.
// Positive regularization keeps the standardized feature matrix nonsingular.
function ridge(rows) {
  const means = rows[0].x.map((_, j) => mean(rows.map((r) => r.x[j])));
  const scales = means.map(
    (m, j) => Math.sqrt(mean(rows.map((r) => (r.x[j] - m) ** 2))) || 1,
  );
  const norm = (x) => [1, ...x.map((v, j) => (v - means[j]) / scales[j])];
  const n = means.length + 1;
  const a = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === j && i ? 10 : 0)),
  );
  for (const { x, y } of rows) {
    const z = norm(x);
    z.forEach((v, i) =>
      [...z, y].forEach((w, j) => {
        a[i][j] += v * w;
      }),
    );
  }
  for (let i = 0; i < n; i++) {
    const pivot = a[i][i];
    a[i] = a[i].map((v) => v / pivot);
    for (let j = 0; j < n; j++)
      if (j !== i) {
        const f = a[j][i];
        a[j] = a[j].map((v, k) => v - f * a[i][k]);
      }
  }
  return (x) => norm(x).reduce((s, v, i) => s + v * a[i][n], 0);
}

// Seeded bootstrap sampling and random feature subsets make the forest reproducible.
function forest(rows) {
  let state = 127;
  const draw = (n) =>
    Math.floor(
      ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32) * n,
    );
  function tree(part, depth) {
    const total = part.reduce((s, r) => s + r.y, 0);
    const leaf = () => total / part.length;
    if (!depth || part.length < 24) return leaf;
    const columns = part[0].x.map((_, i) => i);
    let best = null;
    for (let k = 0; k < 3; k++) {
      const j = columns.splice(draw(columns.length), 1)[0];
      const sorted = part.slice().sort((a, b) => a.x[j] - b.x[j]);
      let left = 0;
      for (let i = 1; i <= sorted.length - 10; i++) {
        left += sorted[i - 1].y;
        if (i < 10 || sorted[i - 1].x[j] === sorted[i].x[j]) continue;
        const gain =
          left ** 2 / i +
          (total - left) ** 2 / (sorted.length - i) -
          total ** 2 / sorted.length;
        if (gain > (best?.gain ?? 0)) best = { gain, j, t: sorted[i].x[j] };
      }
    }
    if (!best) return leaf;
    const side = (x) => x[best.j] < best.t;
    const l = tree(
      part.filter((r) => side(r.x)),
      depth - 1,
    );
    const r = tree(
      part.filter((r) => !side(r.x)),
      depth - 1,
    );
    return (x) => (side(x) ? l(x) : r(x));
  }
  const trees = Array.from({ length: 24 }, () =>
    tree(
      rows.map(() => rows[draw(rows.length)]),
      4,
    ),
  );
  return (x) => mean(trees.map((t) => t(x)));
}
const candidates = {
  "Last close": () => () => 0,
  "Ridge regression": ridge,
  "Random forest": forest,
};
export function split(rows, h) {
  const v = Math.floor(rows.length * 0.6),
    t = Math.floor(rows.length * 0.8);
  // A training label must be resolved strictly before the next evaluation origin.
  return {
    train: rows.slice(0, v - h),
    validation: rows.slice(v, t - h),
    refit: rows.slice(0, t - h),
    test: rows.slice(t),
  };
}
function evaluate(model, rows) {
  const errors = rows.map((r) => r.price * Math.exp(model(r.x)) - r.actual);
  return {
    mae: mean(errors.map(Math.abs)),
    rmse: Math.sqrt(mean(errors.map((e) => e * e))),
    relative: errors
      .map((e, i) => Math.abs(e) / rows[i].price)
      .sort((a, b) => a - b),
  };
}
export function forecast(p, h) {
  if (p.length < Math.max(240, 15 * h)) return null;
  const rows = [];
  for (let i = 30; i < p.length - h; i++)
    rows.push({
      i,
      x: features(p, i),
      price: p[i],
      actual: p[i + h],
      y: Math.log(p[i + h] / p[i]),
    });
  const { train, validation, refit, test } = split(rows, h);
  const scores = Object.entries(candidates)
    .map(([name, fit]) => {
      const val = evaluate(fit(train), validation);
      const { mae, rmse, relative } = evaluate(fit(refit), test);
      const price = p.at(-1) * Math.exp(fit(rows)(features(p, p.length - 1)));
      return {
        name,
        validationMAE: val.mae,
        mae,
        rmse,
        price,
        error80: relative[Math.ceil(0.8 * relative.length) - 1],
      };
    })
    .sort((a, b) => a.validationMAE - b.validationMAE);
  const winner = scores[0],
    width = p.at(-1) * winner.error80;
  if (
    !scores.every((s) =>
      [s.mae, s.rmse, s.price, s.validationMAE, s.error80].every(
        Number.isFinite,
      ),
    )
  )
    return null;
  return {
    days: h,
    model: winner.name,
    price: winner.price,
    low: Math.max(0, winner.price - width),
    high: winner.price + width,
    train: train.length,
    validation: validation.length,
    test: test.length,
    scores,
  };
}
export function analyse(candles) {
  const p = candles.map((r) => r.close);
  return {
    indicators: indicators(p),
    forecasts: [1, 7, 30].map((h) => forecast(p, h)).filter(Boolean),
  };
}
