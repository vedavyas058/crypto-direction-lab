import React, { useEffect, useState, useRef } from "react";
import { ArrowDownRight, ArrowUpRight, X, Star, RefreshCw } from "lucide-react";
import { readMarketCache, writeMarketCache } from "./cache.js";
const icons = import.meta.glob(
  "/node_modules/cryptocurrency-icons/svg/color/{btc,eth,usdc,usdt,bnb,xrp,sol,trx,doge,link,ltc,avax,ada,zec,leo,uni,atom,dai,xmr,xlm,bch,dot,near,shib,aave}.svg",
  { eager: true, query: "?url", import: "default" },
);
export function Icon({ coin, size = 32 }) {
  const [bad, setBad] = useState("");
  const url =
    icons[
      "/node_modules/cryptocurrency-icons/svg/color/" +
        coin.symbol.toLowerCase() +
        ".svg"
    ] || coin.image;
  if (!url || bad === url)
    return (
      <span className="fallback" style={{ width: size, height: size }}>
        {coin.symbol.slice(0, 2)}
      </span>
    );
  return (
    <img
      className="token"
      width={size}
      height={size}
      loading="lazy"
      alt=""
      src={url}
      onError={() => setBad(url)}
    />
  );
}
export const money = (n, currency = "USD") =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", {
        style: "currency",
        currency,
        maximumFractionDigits: n !== 0 && Math.abs(n) < 1 ? 7 : 2,
      })
    : "—";
export const compact = (n) =>
  Number.isFinite(n)
    ? "$" +
      n.toLocaleString("en-US", {
        notation: "compact",
        maximumFractionDigits: 2,
      })
    : "—";
export const percent = (n) =>
  Number.isFinite(n) ? (n > 0 ? "+" : "") + n.toFixed(2) + "%" : "—";
export const date = (t) =>
  new Date(t).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
export function Change({ n, pill }) {
  if (!Number.isFinite(n)) return <>—</>;
  const Arrow = n < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <span className={(n < 0 ? "red" : "green") + (pill ? " pill" : "")}>
      {pill && <Arrow size={16} />}
      {percent(n)}
    </span>
  );
}
export function Favorite({ active, onClick, name }) {
  return (
    <button
      className={"icon star" + (active ? " saved" : "")}
      aria-label={"Watch " + name}
      aria-pressed={active}
      onClick={onClick}
    >
      <Star size={17} fill={active ? "currentColor" : "none"} />
    </button>
  );
}
export async function api(path, method = "GET", data) {
  const response = await fetch("/api/" + path, {
    method,
    signal: AbortSignal.timeout(25000),
    headers:
      method === "GET"
        ? {}
        : { "Content-Type": "application/json", "X-Orbit": "1" },
    body: data && JSON.stringify(data),
  });
  const body = await response
    .json()
    .catch(() => ({ error: "Service unavailable. Please retry." }));
  if (!response.ok || body.error)
    throw new Error(body.error || "Request failed.");
  return body;
}
export function useData(path, tick = 0) {
  const [state, set] = useState(() =>
      path === "markets" ? { path, data: readMarketCache() } : {},
    ),
    [rev, retry] = useState(0);
  useEffect(() => {
    let active = true;
    if (path) {
      set((prev) => ({
        path,
        data: prev.path === path ? prev.data : null,
        loading: true,
      }));
      api(path)
        .then((data) => {
          if (!active) return;
          set({ path, data });
          if (path === "markets") writeMarketCache(data);
        })
        .catch((e) =>
          active &&
          set((prev) => ({
            path,
            data: prev.path === path ? prev.data : null,
            error: e.message,
            loading: false,
          })),
        );
    }
    return () => {
      active = false;
    };
  }, [path, tick, rev]);
  return {
    ...(path && state.path === path ? state : {}),
    retry: () => retry((r) => r + 1),
  };
}
export function Pending({ state }) {
  return (
    <div className="pending" role="status">
      {state.error ? (
        <>
          <p>{state.error}</p>
          <button className="ghost" onClick={state.retry}>
            Retry
          </button>
        </>
      ) : (
        <>
          <RefreshCw className="spin" size={20} /> Loading data…
        </>
      )}
    </div>
  );
}
export function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <div className="row between">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function AssetSelect({
  coins,
  id,
  set,
  label = "Asset",
  compact = false,
}) {
  return (
    <label className={compact ? "assetSelect" : ""}>
      {!compact && label}
      <select
        aria-label={label}
        value={id}
        onChange={(e) => set(e.target.value)}
      >
        {coins.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({c.symbol})
          </option>
        ))}
      </select>
    </label>
  );
}
