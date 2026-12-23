import React from "react";
import { ArrowRight, Sparkles, Activity } from "lucide-react";
import { money, date, percent, Pending, Change } from "./ui";
const endDate = (d, f) => date(d.closeTime + f.days * 86400000);
export function Forecast({ state, horizon, set, details, open }) {
  const d = state.data,
    f = d?.forecasts.find((x) => x.days === horizon) ?? d?.forecasts.at(-1);
  const base = d?.candles.at(-1).close;
  return (
    <section className="card forecast">
      <svg
        className="orbits"
        width="220"
        height="180"
        viewBox="0 0 220 180"
        aria-hidden="true"
      >
        {Array.from({ length: 17 }, (_, i) => (
          <ellipse
            key={i}
            cx="180"
            cy="53"
            rx={84 + i * 4}
            ry={21 + i * 2}
            transform={"rotate(" + (-26 - i * 2) + " 180 53)"}
            fill="none"
            stroke="currentColor"
            strokeWidth=".65"
          />
        ))}
      </svg>
      <div className="row between">
        <h2 className="row">
          <Sparkles size={20} className="accent" />
          AI forecast
        </h2>
        <div className="row range">
          {[1, 7, 30].map((n) => (
            <button
              key={n}
              className={(f?.days ?? horizon) === n ? "selected" : ""}
              disabled={d && !d.forecasts.some((v) => v.days === n)}
              onClick={() => set(n)}
            >
              {n}D
            </button>
          ))}
        </div>
      </div>
      {!d ? (
        <Pending state={state} />
      ) : !f ? (
        <p>More daily history is needed to evaluate this asset.</p>
      ) : (
        <>
          <div className="estimate">
            <span>Estimated close · {endDate(d, f)} UTC</span>
            <div className="row">
              <strong>{money(f.price)}</strong>
              <Change n={(f.price / base - 1) * 100} />
            </div>
            <small>
              From {money(base)} at the {date(d.closeTime)} UTC close
            </small>
          </div>
          <div className="interval">
            <div className="row between">
              <span>Historical error range</span>
              <small>80th percentile</small>
            </div>
            <div className="bar">
              <b
                style={{
                  left:
                    (f.high === f.low
                      ? 50
                      : (100 * (f.price - f.low)) / (f.high - f.low)) + "%",
                }}
              />
            </div>
            <div className="row between">
              <b>{money(f.low)}</b>
              <b>{money(f.high)}</b>
            </div>
          </div>
          <div className="row between detail">
            <span>Selected model</span>
            <b>{f.model}</b>
          </div>
          <div className="row between detail">
            <span>Technical signal</span>
            <b className={"signal " + d.indicators.rule}>{d.indicators.rule}</b>
          </div>
          {!details ? (
            <button className="more" onClick={open}>
              View forecast details <ArrowRight size={16} />
            </button>
          ) : (
            <small className="note">
              Past errors cannot guarantee future coverage.
            </small>
          )}
        </>
      )}
    </section>
  );
}
export function Metrics({ state, horizon, coin }) {
  if (!state.data) return null;
  const d = state.data,
    a = d.indicators,
    f = d.forecasts.find((x) => x.days === horizon) ?? d.forecasts.at(-1);
  const base = d.candles.at(-1).close;
  return (
    <>
      {f && (
        <section className="card report">
          <h2>
            {coin.symbol} model evaluation · {f.days}D
          </h2>
          <p>
            {f.model === "Last close"
              ? "Neither trained model improved on the last closing price during validation. The selected baseline carries that close forward."
              : f.model +
                " projects " +
                percent((f.price / base - 1) * 100) +
                " relative to the latest daily close. It had the lowest average absolute error during validation."}{" "}
            The range uses the 80th percentile of absolute test errors relative
            to the starting price. It is not a probability of profit.
          </p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Estimated close</th>
                  <th>Validation MAE</th>
                  <th>Test MAE</th>
                  <th>Test RMSE</th>
                </tr>
              </thead>
              <tbody>
                {f.scores.map((s) => (
                  <tr key={s.name}>
                    <td className={s.name === f.model ? "accent" : ""}>
                      {s.name}
                    </td>
                    <td>{money(s.price)}</td>
                    <td>{money(s.validationMAE)}</td>
                    <td>{money(s.mae)}</td>
                    <td>{money(s.rmse)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            {d.candles.length} daily candles · {f.train} train / {f.validation}{" "}
            validation / {f.test} test origins. We exclude overlapping targets
            across split boundaries.{" "}
            {f.days > 1
              ? "Within each window, adjacent forecasts share days and are correlated."
              : ""}{" "}
            MAE measures average absolute dollar error. RMSE gives larger errors
            more weight. The current estimate refits on all resolved
            observations.
          </p>
        </section>
      )}
      <section className="card report">
        <h2 className="row">
          <Activity size={19} />
          Technical indicators
        </h2>
        <p>
          Rule-based signal · {a.rule}. A close above the 20-day average with
          MACD above its signal and RSI below 70 gives Buy. A close below the
          average with MACD below its signal and RSI above 30 gives Sell.
          Otherwise the rule gives Hold. These rules run independently of the
          forecasts.
        </p>
        <div className="figures">
          {[
            ["RSI · 14", a.rsi.toFixed(1)],
            ["MACD · 12/26", money(a.macd)],
            ["Signal · 9", money(a.signal)],
            ["SMA · 20", money(a.sma)],
            ["EMA · 20", money(a.ema)],
            ["Bollinger low", money(a.lower)],
            ["Bollinger high", money(a.upper)],
            ["30D volatility · annualized", a.volatility.toFixed(1) + "%"],
          ].map(([name, value]) => (
            <div key={name}>
              <small>{name}</small>
              <h3>{value}</h3>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
