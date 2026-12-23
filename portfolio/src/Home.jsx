import React, { useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Orbit,
  Download,
  Calculator,
} from "lucide-react";
import { money, compact, Icon, Change, AssetSelect } from "./ui";
import { Spark } from "./Chart";
import { portfolioStats } from "./Portfolio";

function Planet() {
  return (
    <svg className="planet" aria-hidden="true" viewBox="0 0 580 340">
      <defs>
        <radialGradient id="core" cx=".24" cy=".16" r=".86">
          <stop stopColor="#fff8b5" />
          <stop offset=".19" stopColor="#ffae73" />
          <stop offset=".43" stopColor="#ff6379" />
          <stop offset=".7" stopColor="#8139a4" />
          <stop offset=".93" stopColor="#251854" />
          <stop offset="1" stopColor="#6040a7" />
        </radialGradient>
        <linearGradient id="ring">
          <stop stopColor="#61fff4" />
          <stop offset=".48" stopColor="#fffde5" />
          <stop offset="1" stopColor="#ff9876" />
        </linearGradient>
        <clipPath id="globe">
          <circle r="116" />
        </clipPath>
        <filter id="clouds">
          <feTurbulence baseFrequency=".012 .084" numOctaves="4" seed="7" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      {Array.from({ length: 86 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 127) % 578}
          cy={(i * i * 47) % 337}
          r={i % 6 === 0 ? 1.3 : 0.65}
          fill="white"
          opacity=".55"
        />
      ))}
      <g transform="translate(295 169) rotate(-19)">
        {[262, 226, 202].map((r) => (
          <ellipse
            key={r}
            rx={r}
            ry={r * 0.31}
            fill="none"
            stroke="url(#ring)"
            opacity=".52"
          />
        ))}
        <circle r="116" fill="url(#core)" />
        <g
          clipPath="url(#globe)"
          opacity=".45"
          style={{ mixBlendMode: "overlay" }}
        >
          <rect
            x="-120"
            y="-120"
            width="240"
            height="240"
            filter="url(#clouds)"
          />
        </g>
        {Array.from({ length: 14 }, (_, i) => (
          <path
            key={i}
            d={
              "M-" +
              (202 + i * 2) +
              " 0a" +
              (202 + i * 2) +
              " " +
              (63 + i * 0.62) +
              " 0 0 0 " +
              (404 + i * 4) +
              " 0"
            }
            stroke="url(#ring)"
            opacity={i % 4 === 0 ? 1 : 0.32}
            fill="none"
            strokeWidth={i % 4 === 0 ? 2 : 1}
          />
        ))}
        <circle cx="-192" cy="-55" r="12" fill="url(#core)" />
        <circle cx="166" cy="63" r="6" fill="#73ffee" />
        <circle cx="244" cy="-29" r="4" fill="#fff7a9" />
      </g>
    </svg>
  );
}
export function Scenario({ coins, current }) {
  const [id, set] = useState(current.id),
    [amount, invest] = useState("1000"),
    [shift, move] = useState(10);
  const c = coins.find((x) => x.id === id) || coins[0],
    valid = Number(amount) > 0 && Number(amount) <= 1e12;
  return (
    <section className="card lab">
      <h2 className="row">
        <Calculator size={20} />
        What if prices change?
      </h2>
      <p>
        Explore a hypothetical position in USD. Fees and taxes are excluded.
      </p>
      <div className="row">
        <AssetSelect coins={coins} id={c.id} set={set} />
        <label>
          Starting value
          <input
            type="number"
            value={amount}
            min="0"
            onChange={(e) => invest(e.target.value)}
          />
        </label>
      </div>
      <label>
        Price change · {shift}%
        <input
          type="range"
          min="-100"
          max="200"
          step="1"
          value={shift}
          onChange={(e) => move(+e.target.value)}
        />
      </label>
      {valid ? (
        <div className="figures">
          {[
            ["New " + c.symbol + " price", money(c.price * (1 + shift / 100))],
            ["Position value", money(amount * (1 + shift / 100))],
            ["Gain or loss", money((amount * shift) / 100)],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <h3>{v}</h3>
            </div>
          ))}
        </div>
      ) : (
        <p>Enter a positive amount up to one trillion.</p>
      )}
    </section>
  );
}
export function Home({ coins, account, navigate, choose, modal, stamp }) {
  const [mode, sort] = useState("Gainers");
  const measured = coins.filter((c) => Number.isFinite(c.change));
  const up = measured.filter((c) => c.change > 0).length,
    down = measured.filter((c) => c.change < 0).length;
  const rank = (
    mode === "Volume"
      ? coins.filter((c) => Number.isFinite(c.volume))
      : measured.filter((c) =>
          mode === "Gainers" ? c.change > 0 : c.change < 0,
        )
  )
    .sort((a, b) =>
      mode === "Volume"
        ? b.volume - a.volume
        : mode === "Gainers"
          ? b.change - a.change
          : a.change - b.change,
    )
    .slice(0, 5);
  const stats = portfolioStats(account.lots, coins);
  return (
    <>
      <section className="hero">
        <Planet />
        <div className="lead">
          <div className="eyebrow">
            <Orbit size={17} /> ORBIT &nbsp; / &nbsp; MARKET BRIEF
          </div>
          <h1>
            Crypto in <em>focus.</em>
          </h1>
          <p>
            {measured.length ? (
              <>
                Across {measured.length} tracked assets,{" "}
                <strong>{up} gained</strong> and <strong>{down} fell</strong>{" "}
                over the past 24 hours.
              </>
            ) : (
              "Explore prices, historical trends and model forecasts."
            )}
          </p>
          <div className="row">
            <button className="primary" onClick={() => navigate("Markets")}>
              Explore markets <ArrowRight size={17} />
            </button>
            <button className="ghost" onClick={() => navigate("Forecasts")}>
              Forecast lab <ArrowUpRight size={16} />
            </button>
          </div>
          <small>Quotes updated {new Date(stamp).toLocaleString()}</small>
        </div>
      </section>
      <div className="tiles">
        {["bitcoin", "ethereum", "solana", "ripple"]
          .map((id) => coins.find((c) => c.id === id))
          .filter(Boolean)
          .map((c) => (
            <button className="card tile" key={c.id} onClick={() => choose(c)}>
              <div className="row">
                <Icon coin={c} />
                {c.name}
                <small>{c.symbol}</small>
              </div>
              <div className="row between">
                <strong>{money(c.price)}</strong>
                <Change n={c.change} />
              </div>
            </button>
          ))}
      </div>
      <div className="panels homeGrid">
        <section className="card movers">
          <div className="row between">
            <h2>Market movers</h2>
            <div className="row range">
              {["Gainers", "Losers", "Volume"].map((m) => (
                <button
                  key={m}
                  onClick={() => sort(m)}
                  className={mode === m ? "selected" : ""}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <p>24h ranking · 7-day price charts</p>
          {rank.map((c) => (
            <button key={c.id} className="mover" onClick={() => choose(c)}>
              <span className="row">
                <Icon coin={c} size={26} />
                {c.symbol}
              </span>
              <Spark prices={c.spark} />
              <span>
                {mode === "Volume" ? compact(c.volume) : money(c.price)}
              </span>
              <Change n={c.change} />
            </button>
          ))}
          {!rank.length && <p>No matching assets right now.</p>}
        </section>
        <section className="card brief">
          <h2>My portfolio</h2>
          <p>
            {account.name
              ? "Account portfolio"
              : "Guest · saved on this device"}
          </p>
          <strong>{money(stats.value)}</strong>
          <p>
            {stats.positions.length
              ? money(stats.pnl) + " unrealized P&L"
              : "Add a paper holding to track profit, loss and concentration."}
          </p>
          <button className="more" onClick={() => navigate("Portfolio")}>
            View portfolio <ArrowRight size={15} />
          </button>
          <button className="mover" onClick={() => navigate("Watchlist")}>
            Watchlist · {account.watch.length} <ArrowUpRight size={16} />
          </button>
          <button className="mover" onClick={() => modal("compare")}>
            Compare assets <ArrowUpRight size={16} />
          </button>
          <button className="mover" onClick={() => modal("convert")}>
            Currency converter <ArrowUpRight size={16} />
          </button>
        </section>
      </div>
      <Scenario coins={coins} current={coins[0]} />
    </>
  );
}
export function Export({ lots }) {
  if (!lots.length) return null;
  const csv = [
    "asset,units,entry_usd",
    ...lots
      .filter(
        (l) =>
          /^[a-z0-9][a-z0-9_-]*$/.test(l.id) &&
          Number.isFinite(l.units) &&
          Number.isFinite(l.cost),
      )
      .map((l) => [l.id, l.units, l.cost].join(",")),
  ].join("\n");
  return (
    <a
      className="row accent"
      download="orbit-holdings.csv"
      href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv)}
    >
      <Download size={16} />
      Export holdings CSV
    </a>
  );
}
