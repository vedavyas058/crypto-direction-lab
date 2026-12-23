import React, { useState } from "react";
import { Plus, Trash2, PieChart } from "lucide-react";
import { money, percent, Icon, AssetSelect, Change } from "./ui";

export function portfolioStats(lots, coins) {
  const positions = lots.map((l) => {
    const coin = coins.find((c) => c.id === l.id);
    return {
      ...l,
      coin,
      basis: l.cost * l.units,
      value: coin ? coin.price * l.units : null,
    };
  });
  const basis = positions.reduce((s, l) => s + l.basis, 0);
  const valued = positions.every((l) => l.value !== null);
  const value = valued ? positions.reduce((s, l) => s + l.value, 0) : null;
  const weights = new Map();
  if (value)
    for (const l of positions)
      weights.set(l.id, (weights.get(l.id) || 0) + l.value / value);
  const shares = [...weights.values()];
  const effective = shares.length
    ? 1 / shares.reduce((s, w) => s + w * w, 0)
    : null;
  return {
    positions,
    basis,
    value,
    pnl: valued ? value - basis : null,
    effective,
    largest: Math.max(0, ...shares),
  };
}
export function Portfolio({ account, coins, add, update, signIn }) {
  const { positions, basis, value, pnl, effective, largest } = portfolioStats(
    account.lots,
    coins,
  );
  const [remove, confirm] = useState(null);
  return (
    <section className="card report">
      <div className="row between">
        <h2>Paper holdings</h2>
        <small>
          {account.name
            ? "Synced to your account"
            : "Guest · This browser only"}
        </small>
      </div>
      <div className="figures summary">
        {[
          ["Current value", money(value)],
          ["Cost basis", money(basis)],
          ["Unrealized P&L", money(pnl)],
          [
            "Total return",
            basis && pnl !== null ? percent((pnl / basis) * 100) : "—",
          ],
        ].map(([title, v], i) => (
          <div key={title}>
            <small>{title}</small>
            <h3 className={i > 1 && pnl ? (pnl > 0 ? "green" : "red") : ""}>
              {v}
            </h3>
          </div>
        ))}
      </div>
      {positions.length ? (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Units</th>
                  <th>Entry price</th>
                  <th>Value</th>
                  <th>P&L</th>
                  <th>24h</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {positions.map((l, i) => (
                  <tr key={i}>
                    <td>
                      {l.coin ? (
                        <div className="row">
                          <Icon coin={l.coin} />
                          {l.coin.symbol}
                        </div>
                      ) : (
                        l.id
                      )}
                    </td>
                    <td>{l.units}</td>
                    <td>{money(l.cost)}</td>
                    <td>{money(l.value)}</td>
                    <td>{l.value === null ? "—" : money(l.value - l.basis)}</td>
                    <td>
                      <Change n={l.coin?.change} />
                    </td>
                    <td>
                      {remove === i ? (
                        <div className="row">
                          <button
                            className="red"
                            onClick={() => {
                              update({
                                lots: account.lots.filter((_, j) => i !== j),
                              });
                              confirm(null);
                            }}
                          >
                            Remove
                          </button>
                          <button onClick={() => confirm(null)}>Cancel</button>
                        </div>
                      ) : (
                        <button
                          className="icon"
                          aria-label={"Remove " + l.id}
                          onClick={() => confirm(i)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="row">
            <PieChart size={18} />
            Concentration risk
          </h3>
          <p>
            {effective
              ? "Your largest asset accounts for " +
                (largest * 100).toFixed(1) +
                "% of current value. Weight concentration is equivalent to " +
                effective.toFixed(2) +
                " equally sized assets. " +
                (largest > 0.5
                  ? "One asset drives most of this portfolio’s exposure. "
                  : "") +
                "This measure combines lots of the same asset and ignores price correlations."
              : "At least one price is missing. Totals and risk are hidden until all quotes are available."}
          </p>
        </>
      ) : (
        <div className="empty">
          <PieChart size={34} />
          <h3>Track your first holding</h3>
          <p>
            Add units and an entry price to measure returns and concentration.
          </p>
          <button className="primary" onClick={add}>
            <Plus size={16} /> Add holding
          </button>
        </div>
      )}
      {!account.name && (
        <p>
          <button className="accent" onClick={signIn}>
            Sign in
          </button>{" "}
          to use a separate synced portfolio. Guest data stays on this device.
        </p>
      )}
    </section>
  );
}
export function AddHolding({ coins, current, save, busy }) {
  const [id, set] = useState(current.id),
    [cost, price] = useState(String(current.price));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({ id, units: Number(e.target.units.value), cost: Number(cost) });
      }}
    >
      <AssetSelect
        coins={coins}
        id={id}
        set={(v) => {
          set(v);
          price(String(coins.find((c) => c.id === v).price));
        }}
      />
      <label>
        Units
        <input
          required
          name="units"
          type="number"
          min="0.000000000001"
          max="1000000000000"
          step="any"
          placeholder="0.00"
        />
      </label>
      <label>
        Entry price per coin (USD)
        <input
          required
          value={cost}
          onChange={(e) => price(e.target.value)}
          type="number"
          min="0.000000000001"
          max="1000000000000"
          step="any"
        />
      </label>
      <small>
        Paper tracking only. This records a holding without placing an order.
      </small>
      <button className="primary" disabled={busy}>
        Save holding
      </button>
    </form>
  );
}
export function Auth({ register, toggle, submit, busy }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(Object.fromEntries(new FormData(e.target)));
      }}
    >
      {register && (
        <label>
          Name
          <input required name="name" maxLength={60} autoComplete="name" />
        </label>
      )}
      <label>
        Email
        <input
          required
          type="email"
          name="email"
          autoComplete="email"
          maxLength={254}
        />
      </label>
      <label>
        Password
        <input
          required
          type="password"
          name="password"
          minLength={12}
          maxLength={128}
          autoComplete={register ? "new-password" : "current-password"}
          placeholder="At least 12 characters"
        />
      </label>
      <button className="primary" disabled={busy}>
        {register ? "Create account" : "Sign in"}
      </button>
      <button type="button" className="accent" onClick={toggle}>
        {register ? "Already registered? Sign in" : "Create an account"}
      </button>
      <small>
        Guest holdings and favorites stay in this browser. Your account opens a
        separate portfolio.
      </small>
    </form>
  );
}
