import React, { useState } from "react";
import { Search, ArrowDownUp, ArrowUpRight, Star, Plus } from "lucide-react";
import {
  Icon,
  money,
  Change,
  compact,
  Favorite,
  AssetSelect,
  Pending,
  useData,
} from "./ui";
import { Spark } from "./Chart";
export function Markets({ coins, onlyWatch, watch, toggle, select, add }) {
  const [query, search] = useState(""),
    [filter, choose] = useState("All assets"),
    [sort, order] = useState(["cap", -1]),
    [limit, show] = useState(10);
  const results = coins
    .filter(
      (c) =>
        (!onlyWatch || watch.includes(c.id)) &&
        (c.name + " " + c.symbol).toLowerCase().includes(query.toLowerCase()) &&
        (filter === "All assets" ||
          (filter === "Gainers" && c.change > 0) ||
          (filter === "Losers" && c.change < 0) ||
          (filter === "Forecasts" && c.analysis)),
    )
    .sort((a, b) => sort[1] * (a[sort[0]] - b[sort[0]]));
  function heading(k, name) {
    return (
      <th>
        <button onClick={() => order([k, sort[0] === k ? -sort[1] : -1])}>
          {name}
          <ArrowDownUp size={12} />
        </button>
      </th>
    );
  }
  return (
    <section className="card market">
      <div className="row between marketHead">
        <div className="row">
          <h2>{onlyWatch ? "Saved assets" : "Markets"}</h2>
          <span className="count">{results.length}</span>
        </div>
        <div className="row filters">
          <div className="search">
            <Search size={16} />
            <input
              placeholder="Search assets"
              aria-label="Search assets"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter assets"
            value={filter}
            onChange={(e) => choose(e.target.value)}
          >
            {["All assets", "Gainers", "Losers", "Forecasts"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Asset</th>
              {heading("price", "Price")}
              {heading("change", "24h change")}
              {heading("cap", "Market cap")}
              {heading("volume", "Volume (24h)")}
              <th>Last 7 days</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {results.slice(0, limit).map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="row">
                    <Favorite
                      name={c.name}
                      active={watch.includes(c.id)}
                      onClick={() => toggle(c.id)}
                    />
                    <button className="row assetName" onClick={() => select(c)}>
                      <Icon coin={c} size={29} />
                      <b>{c.name}</b>
                      <small>{c.symbol}</small>
                    </button>
                  </div>
                </td>
                <td>{money(c.price)}</td>
                <td>
                  <Change n={c.change} />
                </td>
                <td>{compact(c.cap)}</td>
                <td>{compact(c.volume)}</td>
                <td>
                  <Spark prices={c.spark} />
                </td>
                <td>
                  <button
                    className="icon"
                    aria-label={"Add " + c.symbol}
                    onClick={() => add(c)}
                  >
                    <Plus size={17} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!results.length && (
        <div className="empty">
          {onlyWatch && !watch.length ? (
            <>
              <Star />
              <p>Star a coin in Markets to follow it here.</p>
            </>
          ) : (
            <p>No assets match these filters.</p>
          )}
        </div>
      )}
      {limit < results.length && (
        <button className="more" onClick={() => show(limit + 20)}>
          Show more assets
        </button>
      )}
    </section>
  );
}
export function Convert({ coins, current }) {
  const [id, set] = useState(current.id),
    [to, fiat] = useState("INR"),
    [n, amount] = useState("1");
  const state = useData(
    "price?ids=" + encodeURIComponent(id) + "&convert=" + to,
  );
  return (
    <div className="form">
      <AssetSelect coins={coins} id={id} set={set} />
      <div className="row">
        <label>
          Amount
          <input
            type="number"
            min="0"
            step="any"
            value={n}
            onChange={(e) => amount(e.target.value)}
          />
        </label>
        <label>
          Currency
          <select value={to} onChange={(e) => fiat(e.target.value)}>
            {["USD", "INR", "EUR", "GBP", "AED", "AUD"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      {state.data ? (
        <>
          <h2>
            {n && Number(n) >= 0
              ? money(Number(n) * state.data.price, to)
              : "Enter a positive amount"}
          </h2>
          <small>
            {state.data.source} · {new Date(state.data.asOf).toLocaleString()}
          </small>
        </>
      ) : (
        <Pending state={state} />
      )}
    </div>
  );
}
export function Compare({ coins, current }) {
  const [first, left] = useState(current.id),
    [second, right] = useState(coins.find((c) => c.id !== first)?.id);
  const a = coins.find((c) => c.id === first),
    b = coins.find((c) => c.id === second);
  return (
    <div className="form">
      <div className="row">
        <AssetSelect coins={coins} id={first} set={left} label="First asset" />
        <AssetSelect
          coins={coins}
          id={second}
          set={right}
          label="Second asset"
        />
      </div>
      {a && b && a !== b ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Metric</th>
                {[a, b].map((c) => (
                  <th key={c.id}>{c.symbol}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                ["Price", (c) => money(c.price)],
                ["24h", (c) => <Change n={c.change} />],
                ["Market cap", (c) => compact(c.cap)],
                ["Volume", (c) => compact(c.volume)],
                ["7 days", (c) => <Spark prices={c.spark} />],
              ].map(([title, render]) => (
                <tr key={title}>
                  <td>{title}</td>
                  <td>{render(a)}</td>
                  <td>{render(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Choose two different assets.</p>
      )}
    </div>
  );
}
