# Orbit · AI cryptocurrency portfolio

[**Open Orbit**](https://orbit-crypto-portfolio.onrender.com/) · [Market API](https://orbit-crypto-portfolio.onrender.com/api/markets) · [Bitcoin forecast](https://orbit-crypto-portfolio.onrender.com/api/analysis/bitcoin) · [Service health](https://orbit-crypto-portfolio.onrender.com/api/health)

![React](https://img.shields.io/badge/React-19-146c86) ![Node](https://img.shields.io/badge/Node.js-24-267849) ![MongoDB](https://img.shields.io/badge/MongoDB-optional-276147) ![Vite](https://img.shields.io/badge/Vite-8-6745c1)

Orbit helps you track hypothetical crypto holdings and see how forecast errors compare with the size of a predicted move. The original [Crypto Direction Lab](../README.md) remains a standalone direction classifier.

![Market dashboard with Bitcoin daily closes and a 30-day forecast](docs/markets.png)

## Explore the app
![Orbit home](docs/home1380.png)

[Mobile homepage](docs/home390.png) · Switch between daily gainers, losers and trading volume. Use the price simulator to explore hypothetical changes from −100% to +200%. Export your paper positions as a CSV from Portfolio. Downloads contain private holding information. Store them securely.


- Search, sort or filter up to 100 listings. Compare two assets and convert to USD, INR, EUR, GBP, AED or AUD.
- Star assets for your watchlist. Choose a supported pair for daily candles, closing prices, volume and interactive OHLC readings.
- Record units and cost in USD. Review unrealized returns, largest allocation and effective asset count, calculated as one divided by the sum of squared portfolio weights. This ignores correlations and fees. Missing quotes suppress incomplete totals.
- Switch between light and dark themes. [View the mobile layout](docs/mobile.png).
- Guest data uses browser storage. Account portfolios are separate and require MongoDB. Check the health endpoint for **connected** before relying on sync. In **guest** mode sign-in and server saves are unavailable.

## Forecast lab

![Model selection and technical readings](docs/forecast.png)

Kraken supplies daily USD candles. Orbit discards the open candle and rejects stale, invalid or discontinuous history. The features are 1-, 3-, 7-, 14- and 30-day log changes, distance from a 20-day mean and recent volatility. Each horizon predicts a future log return, converted back to dollars.

A fixed-seed 24-tree random forest and ridge regression compete with a last-close baseline. The baseline can win. The chronological split uses 60% / 20% / 20% boundaries with a horizon-sized purge before validation and test. Scaling uses training observations only. Validation MAE selects the model. Each candidate refits on eligible pre-test rows for the holdout, then on all resolved labels for the current estimate. No test errors drive model selection. Small models fit the free CPU service without GPU infrastructure.

### Historical evaluation

The following run used 720 daily candles per asset ending at 00:00 UTC on 23 December 2026. Mean absolute error (MAE) and root mean squared error (RMSE) are in USD per coin. Larger errors have more influence on RMSE.

| Pair | Days | Validation winner | Test origins | MAE | RMSE |
| --- | ---: | --- | ---: | ---: | ---: |
| BTC/USD | 1 | Last close | 138 | 1,215.81 | 1,832.69 |
| BTC/USD | 7 | Last close | 137 | 3,858.91 | 5,529.73 |
| BTC/USD | 30 | Ridge regression | 132 | 11,096.22 | 13,299.57 |
| ETH/USD | 1 | Ridge regression | 138 | 43.04 | 66.01 |
| ETH/USD | 7 | Last close | 137 | 128.72 | 183.83 |
| ETH/USD | 30 | Ridge regression | 132 | 340.77 | 428.56 |

For BTC over seven days, ridge had a lower test MAE ($3,615.85) than the validation winner. Rankings change across periods. Adjacent multi-day targets overlap within windows. The displayed band uses the 80th percentile of absolute relative test errors scaled by the most recent close. Future coverage is unknown.

**Technical signals** use independent rules. Buy requires a close above SMA(20), MACD(12,26) above its 9-day signal and RSI(14) below 70. Sell reverses the first two comparisons and requires RSI above 30. Other cases give Hold. EMA(20), Bollinger bands at two standard deviations and annualized 30-day volatility provide context.

## Architecture

```mermaid
flowchart TD
  A[React and Vite] -->|HTTPS| B[Express on Render]
  A --> G[Guest storage]
  B --> C[CoinGecko and CoinMarketCap]
  B --> D[Kraken OHLC]
  D --> E[Node forecast engine]
  E --> B
  B --> F[MongoDB accounts and sessions]
```

| Location | Purpose |
| --- | --- |
| src/ | React dashboard, charts, account forms and portfolios |
| server/market.js | Quote retrieval, fallback providers, validation, caching and timeouts |
| server/model.js and server/evaluate.js | Indicators, forecasting and repeatable evaluation |
| server/app.js, server/accounts.js and server/index.js | API, authentication and static hosting |
| tests/ and docs/ | Automated checks and browser screenshots |

CoinGecko spot data and Kraken daily closes can differ. Market listings cache for five minutes on the server. Each browser also keeps its last successful public market snapshot for up to 30 minutes, and labels it as delayed if a provider throttles a refresh. Analysis data caches for up to ten minutes. Public providers can still throttle requests; CoinMarketCap backup listings may omit sparklines. The analysis selector covers a subset of USD pairs.

## Run locally

Use Node.js 24 and npm. From the repository root run the following commands.

```sh
cd portfolio
npm ci
npm run build
npm test
npm start
```

Open http://localhost:5000. For development run npm run dev in a second terminal in portfolio. Run npm run evaluate to recompute the table from current history. The account test uses TEST_MONGODB_URI pointing to an isolated local MongoDB on 127.0.0.1 and skips if unset. It writes disposable test records.

Copy .env.example to .env only for local settings. Supply MONGODB_URI for account sync with read/write access to orbit_portfolio. CMC_API is optional for backup quotes. Keep keys server-side and rotate exposed values. Never commit credentials.

## Deploy and maintain

Use the existing Render Node service with the portfolio root on main. Build with npm ci --include=dev && npm run build and start with npm start. Set NODE_ENV to production. Render sets PORT and RENDER_EXTERNAL_URL. Set APP_ORIGIN to the exact public HTTPS origin for a custom domain. Use /api/health for liveness. Authorize the service's specific outbound addresses in Atlas. Free instances may take time to wake up.

Run tests, npm audit and the production build before merging changes. After automatic deployment, check health, market listings and a forecast. Verify accounts separately. A successful liveness check alone does not establish database access.

Passwords use salted scrypt. The server stores hashed, expiring session identifiers and uses HttpOnly cookies with Secure enabled in production. Same-origin checks, request limits and versioned per-account writes protect the API. Rate limits and caches are per process. Shared rate limiting, rolling backtests and account recovery are future improvements.

**Educational use only.** Forecasts can be wrong and losses can be substantial. Orbit cannot place trades or connect to funds. Its signals are not personalized financial advice.

Developed by **Vedavyas**.
