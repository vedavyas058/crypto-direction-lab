import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Moon,
  Sun,
  Plus,
  ArrowLeftRight,
  ChartNoAxesCombined,
  RefreshCw,
  GitCompareArrows,
  Wallet,
  Star,
  Sparkles,
  LogOut,
} from "lucide-react";
import { Modal, api, useData, Pending } from "./ui";
import { Chart } from "./Chart";
import { Forecast, Metrics } from "./Forecast";
import { Portfolio, Auth, AddHolding } from "./Portfolio";
import { Markets, Convert, Compare } from "./Markets";
import "@fontsource-variable/inter/index.css";
import "./styles.css";
import { House } from "lucide-react";
import { Home, Scenario, Export } from "./Home";
import "./home.css";
const pages = ["Home", "Markets", "Portfolio", "Watchlist", "Forecasts"];
const dialogs = {
  login: "Sign in",
  signup: "Create account",
  add: "Add holding",
  convert: "Convert currency",
  compare: "Compare assets",
};
function readGuest() {
  try {
    const g = JSON.parse(localStorage.getItem("orbit-guest"));
    if (Array.isArray(g?.lots) && Array.isArray(g?.watch))
      return { lots: g.lots, watch: g.watch };
  } catch {}
  return { lots: [], watch: [] };
}
function App() {
  const [page, go] = useState("Home"),
    [id, select] = useState("bitcoin"),
    [horizon, set] = useState(30);
  const [light, theme] = useState(
    () => localStorage.getItem("orbit-theme") === "light",
  );
  const [tick, refresh] = useState(0),
    [dialog, open] = useState(""),
    [current, pick] = useState(null);
  const [user, setUser] = useState(null),
    [guest, saveGuest] = useState(readGuest),
    [busy, wait] = useState(false),
    [error, alert] = useState("");
  const [ready, loaded] = useState(false),
    [offline, offlineMode] = useState(false);
  const market = useData("markets", tick);
  const coins = market.data?.coins || [];
  const eligible = coins.filter((c) => c.analysis),
    coin = eligible.find((c) => c.id === id) || eligible[0];
  const state = useData(
    coin ? "analysis/" + coin.id : null,
    Math.floor(tick / 5),
  );
  const account = user || guest;
  useEffect(() => {
    api("session")
      .then((s) => {
        setUser(s.user);
        offlineMode(!s.available);
      })
      .catch(() => offlineMode(true))
      .finally(() => loaded(true));
    const timer = setInterval(() => refresh((n) => n + 1), 90000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.setItem("orbit-theme", light ? "light" : "dark");
  }, [light]);
  function modal(name = "", asset = coin) {
    alert("");
    pick(asset);
    open(name);
  }
  function navigate(p) {
    go(p);
    alert("");
    window.scrollTo(0, 0);
  }
  async function run(fn) {
    if (busy) return;
    wait(true);
    alert("");
    try {
      await fn();
    } catch (e) {
      alert(e.message);
    } finally {
      wait(false);
    }
  }
  function update(patch, after) {
    if (!ready || busy) return;
    return run(async () => {
      const next = { watch: account.watch, lots: account.lots, ...patch };
      if (next.lots.length > 200 || next.watch.length > 100)
        throw Error("Limit reached. Remove an entry before adding more.");
      if (user)
        setUser(
          await api("portfolio", "PUT", { ...next, version: user.version }),
        );
      else {
        localStorage.setItem("orbit-guest", JSON.stringify(next));
        saveGuest(next);
      }
      after?.();
    });
  }
  function toggle(i) {
    const list = account.watch;
    update({
      watch: list.includes(i) ? list.filter((k) => k !== i) : [...list, i],
    });
  }
  function choose(c) {
    if (!c.analysis) return modal("convert", c);
    select(c.id);
    navigate("Markets");
  }
  const details = page === "Forecasts";
  const stamp = market.data?.asOf;
  const fresh = stamp && Date.now() - stamp < 5 * 60000 && !market.error;
  return (
    <>
      <header>
        <div className="shell top">
          <button className="logo" onClick={() => navigate("Home")}>
            <img src="/orbit.svg" width="35" alt="" />
            Orbit
          </button>
          <nav>
            {pages.map((p, i) => {
              const I = [House, ChartNoAxesCombined, Wallet, Star, Sparkles][i];
              return (
                <button
                  key={p}
                  className={p === page ? "active" : ""}
                  onClick={() => navigate(p)}
                >
                  <I size={16} />
                  {p}
                </button>
              );
            })}
          </nav>
          <div className="row actions">
            <button
              className="icon"
              aria-label="Switch theme"
              onClick={() => theme(!light)}
            >
              {light ? <Moon size={18} /> : <Sun size={19} />}
            </button>
            <i />
            {user ? (
              <button
                className="sign"
                onClick={() =>
                  run(async () => {
                    await api("auth/logout", "POST", {});
                    setUser(null);
                  })
                }
              >
                Sign out <LogOut size={15} />
              </button>
            ) : (
              <button
                disabled={!ready}
                className="sign"
                onClick={() => modal("login")}
              >
                Sign in
              </button>
            )}
            <button
              className="primary"
              disabled={!ready || !coin}
              onClick={() => modal("add")}
            >
              <Plus size={17} />
              Add holding
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {page !== "Home" && (
          <div className="row between title">
            <div className="row heading">
              <h1>
                {page === "Markets"
                  ? "Market overview"
                  : details
                    ? "Forecast lab"
                    : page}
              </h1>
              {stamp && (
                <button
                  className="status"
                  onClick={() => {
                    refresh(tick + 1);
                    state.retry();
                  }}
                  aria-label="Refresh prices"
                  title={
                    market.data.source +
                    " · " +
                    new Date(stamp).toLocaleString()
                  }
                >
                  <span className={fresh ? "dot" : "dot old"} />
                  {fresh ? "Live" : "Delayed"} ·{" "}
                  {new Date(stamp).toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  <RefreshCw
                    size={13}
                    className={market.loading ? "spin" : ""}
                  />
                </button>
              )}
            </div>
            <div className="row tools">
              <button
                className="ghost"
                disabled={!coin}
                onClick={() => modal("convert")}
              >
                <ArrowLeftRight size={16} />
                Convert
              </button>
              <button
                className="ghost"
                disabled={coins.length < 2 || !coin}
                onClick={() => modal("compare")}
              >
                <GitCompareArrows size={16} />
                Compare
              </button>
            </div>
          </div>
        )}
        {error && !dialog && <p role="alert">{error}</p>}
        {market.error && market.data && (
          <div className="cacheNotice" role="status">
            <span>
              Live quotes could not refresh. Showing the last saved market data
              from {new Date(market.data.asOf).toLocaleString()}. {market.error}
            </span>
            <button
              className="ghost"
              disabled={market.loading}
              onClick={market.retry}
            >
              Retry
            </button>
          </div>
        )}
        {!market.data ? (
          <Pending state={market} />
        ) : (
          <>
            {page === "Home" && (
              <Home {...{ coins, account, navigate, choose, modal, stamp }} />
            )}
            {(page === "Markets" || details) &&
              (coin ? (
                <div className="panels">
                  <Chart
                    {...{
                      state,
                      coin,
                      coins: eligible,
                      select,
                      watch: account.watch,
                      toggle,
                    }}
                  />
                  <Forecast
                    {...{ state, horizon, set, details }}
                    open={() => navigate("Forecasts")}
                  />
                </div>
              ) : (
                <p>Daily charts are temporarily unavailable.</p>
              ))}
            {details && coin && <Metrics {...{ state, horizon, coin }} />}
            {page === "Portfolio" && (
              <Portfolio
                account={account}
                coins={coins}
                add={() => modal("add")}
                update={update}
                signIn={() => modal("login")}
              />
            )}
            {page === "Portfolio" && coin && (
              <>
                <Export lots={account.lots} />
                <Scenario coins={coins} current={coin} />
              </>
            )}
            {(page === "Markets" || page === "Watchlist") && (
              <Markets
                key={page}
                {...{
                  coins,
                  watch: account.watch,
                  toggle,
                  select: choose,
                  onlyWatch: page === "Watchlist",
                  add: (c) => modal("add", c),
                }}
              />
            )}
          </>
        )}
        <footer>
          <span>
            Orbit · Educational analytics only. Estimates can be wrong. No real
            trades.
          </span>
          <span>
            Quotes from {market.data?.source || "market providers"} · History
            from Kraken
          </span>
        </footer>
      </main>
      {dialog && (
        <Modal title={dialogs[dialog]} close={() => !busy && modal()}>
          {dialog === "add" && (
            <AddHolding
              coins={coins}
              current={current}
              busy={busy}
              save={(item) =>
                update({ lots: [...account.lots, item] }, () => {
                  modal();
                  navigate("Portfolio");
                })
              }
            />
          )}
          {dialog === "convert" && <Convert coins={coins} current={current} />}
          {dialog === "compare" && <Compare coins={coins} current={current} />}
          {["login", "signup"].includes(dialog) && (
            <>
              {offline && (
                <p role="status">
                  Account sync is reconnecting. Guest holdings remain available
                  on this device.
                </p>
              )}
              <Auth
                key={dialog}
                busy={busy}
                register={dialog === "signup"}
                toggle={() => modal(dialog === "signup" ? "login" : "signup")}
                submit={(data) =>
                  run(async () => {
                    setUser(await api("auth/" + dialog, "POST", data));
                    offlineMode(false);
                    modal();
                    navigate("Portfolio");
                  })
                }
              />
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
