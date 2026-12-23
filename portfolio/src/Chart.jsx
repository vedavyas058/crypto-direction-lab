import React, { useState, useRef, useEffect } from "react";
import { ChartCandlestick, ChartSpline, ChevronDown } from "lucide-react";
import {
  money,
  date,
  Icon,
  Change,
  Favorite,
  AssetSelect,
  Pending,
} from "./ui";
export function Spark({ prices = [] }) {
  if (prices.length < 2) return "—";
  const lo = Math.min(...prices),
    delta = Math.max(...prices) - lo || 1;
  return (
    <svg
      className={prices.at(-1) < prices[0] ? "red spark" : "green spark"}
      viewBox="0 0 120 32"
      aria-label="7 day price trend"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        points={prices
          .map(
            (p, i) =>
              (i * 120) / (prices.length - 1) +
              "," +
              (29 - (26 * (p - lo)) / delta),
          )
          .join(" ")}
      />
    </svg>
  );
}
function Plot({ rows, bars }) {
  const holder = useRef(),
    [w, width] = useState(600),
    [at, hover] = useState(null);
  useEffect(() => {
    const obs = new ResizeObserver(([v]) => width(v.contentRect.width));
    obs.observe(holder.current);
    return () => obs.disconnect();
  }, []);
  const h = w < 480 ? 214 : 241,
    right = w - (w < 450 ? 57 : 71),
    bottom = h - 31;
  const lo = Math.min(...rows.map((c) => (bars ? c.low : c.close))),
    hi = Math.max(...rows.map((c) => (bars ? c.high : c.close)));
  const vol = Math.max(...rows.map((c) => c.volume)) || 1;
  const range = hi - lo || hi * 0.01,
    min = lo - range * 0.09;
  const x = (i) => 6 + ((right - 12) * i) / (rows.length - 1),
    y = (v) => bottom - ((v - min) * (bottom - 12)) / (range * 1.19);
  const points = rows.map((c, i) => x(i) + "," + y(c.close)).join(" ");
  const last = rows.length - 1,
    end = rows[last],
    cur = rows[at];
  const ticks = w < 490 ? 4 : 6;
  const select = (e) =>
    hover(
      Math.max(
        0,
        Math.min(
          last,
          Math.round(
            ((e.clientX - holder.current.getBoundingClientRect().left - 6) *
              last) /
              (right - 12),
          ),
        ),
      ),
    );
  return (
    <div
      className="plot"
      ref={holder}
      onPointerMove={select}
      onPointerDown={select}
      onPointerLeave={() => hover(null)}
    >
      <svg
        width="100%"
        height={h}
        role="img"
        aria-label={
          "Daily " + (bars ? "candlestick" : "closing price") + " chart in USD"
        }
        viewBox={"0 0 " + w + " " + h}
      >
        <defs>
          <linearGradient id="wash" x2="0" y2="1">
            <stop stopColor="var(--violet)" stopOpacity=".34" />
            <stop offset="1" stopColor="var(--violet)" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {Array.from({ length: 5 }, (_, i) => {
          const v = min + (range * 1.19 * (4 - i)) / 4;
          return (
            <g key={i}>
              <path
                d={"M0 " + y(v) + "H" + right}
                stroke="var(--line)"
                strokeDasharray="4 4"
              />
              <text x={w - 1} y={y(v) + 4} textAnchor="end">
                {v >= 1000
                  ? "$" + (v / 1000).toFixed(1) + "k"
                  : v < 0.01
                    ? v.toPrecision(3)
                    : money(v)}
              </text>
            </g>
          );
        })}
        {Array.from({ length: ticks }, (_, i) => {
          const j = Math.round((i * last) / (ticks - 1));
          return (
            <text
              key={j}
              x={x(j)}
              y={h - 4}
              textAnchor={!i ? "start" : i === ticks - 1 ? "end" : "middle"}
            >
              {date(rows[j].time)}
            </text>
          );
        })}
        {rows.map((c, i) => (
          <rect
            key={i}
            x={x(i)}
            y={bottom - (30 * c.volume) / vol}
            width={Math.max(1, ((right - 12) / rows.length) * 0.55)}
            height={(30 * c.volume) / vol}
            fill="var(--violet)"
            opacity=".16"
          />
        ))}
        {bars ? (
          rows.map((c, i) => {
            const color = c.close >= c.open ? "var(--green)" : "var(--red)";
            return (
              <g key={i} stroke={color}>
                <line x1={x(i)} y1={y(c.low)} x2={x(i)} y2={y(c.high)} />
                <line
                  x1={x(i)}
                  y1={y(c.open)}
                  x2={x(i)}
                  y2={y(c.close) + 0.01}
                  strokeWidth={Math.max(1, ((right - 12) / rows.length) * 0.63)}
                />
              </g>
            );
          })
        ) : (
          <>
            <polygon
              fill="url(#wash)"
              points={points + " " + x(last) + "," + bottom + " 6," + bottom}
            />
            <polyline
              fill="none"
              stroke="var(--violet)"
              strokeWidth="2.3"
              strokeLinejoin="round"
              points={points}
            />
            <circle
              cx={x(last)}
              cy={y(end.close)}
              r="8"
              fill="var(--violet)"
              opacity=".2"
            />
            <circle cx={x(last)} cy={y(end.close)} r="4" fill="var(--violet)" />
          </>
        )}
        {cur && (
          <g>
            <line
              x1={x(at)}
              x2={x(at)}
              y1="5"
              y2={bottom}
              stroke="var(--muted)"
              strokeDasharray="3 3"
            />
            <circle cx={x(at)} cy={y(cur.close)} r="4" fill="var(--text)" />
          </g>
        )}
      </svg>
      {cur && (
        <div
          className="tooltip"
          style={{
            left: Math.max(
              0,
              Math.min(w - 168, x(at) + (x(at) > w / 2 ? -164 : 12)),
            ),
          }}
        >
          {date(cur.time)} UTC · {new Date(cur.time).getUTCFullYear()}
          {["open", "high", "low", "close"].map((k) => (
            <div className="row between" key={k}>
              <span>{k}</span>
              <b>{money(cur[k])}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export function Chart({ coin, coins, select, state, watch, toggle }) {
  const [period, range] = useState(90),
    [bars, type] = useState(false);
  const candles = state.data?.candles;
  return (
    <section className="card priceCard">
      <div className="row between chartHeader">
        <div className="row gap">
          <div className="row chooser">
            <Icon coin={coin} size={32} />
            <h2>{coin.name}</h2>
            <span>{coin.symbol}</span>
            <ChevronDown size={16} />
            <AssetSelect
              compact
              coins={coins}
              id={coin.id}
              set={select}
              label="Chart asset"
            />
          </div>
          <Favorite
            active={watch.includes(coin.id)}
            name={coin.name}
            onClick={() => toggle(coin.id)}
          />
        </div>
        <div className="row range">
          {[
            [7, "7D"],
            [30, "1M"],
            [90, "3M"],
            [365, "1Y"],
          ].map(([n, t]) => (
            <button
              className={period === n ? "selected" : ""}
              key={n}
              disabled={candles && n > candles.length}
              onClick={() => range(n)}
            >
              {t}
            </button>
          ))}
          <i />
          <button
            aria-label="Line chart"
            className={!bars ? "selected" : ""}
            onClick={() => type(false)}
          >
            <ChartSpline size={17} />
          </button>
          <button
            aria-label="Candlestick chart"
            className={bars ? "selected" : ""}
            onClick={() => type(true)}
          >
            <ChartCandlestick size={17} />
          </button>
        </div>
      </div>
      <div className="row quote">
        <strong>{money(coin.price)}</strong>
        <Change pill n={coin.change} />
        <small>24h</small>
      </div>
      {candles ? (
        <Plot
          key={coin.id + period}
          rows={candles.slice(-period)}
          bars={bars}
        />
      ) : (
        <Pending state={state} />
      )}
      <div className="row between chartNote">
        <span>Kraken · Daily {bars ? "candles" : "closes"} (UTC)</span>
        <span>Spot price in USD</span>
      </div>
    </section>
  );
}
