# Crypto Direction Lab

**[Open Orbit · AI crypto portfolio](https://orbit-crypto-portfolio.onrender.com/)** · [Portfolio documentation and evaluation](portfolio/README.md) · [API health](https://orbit-crypto-portfolio.onrender.com/api/health)

[![Orbit dashboard](portfolio/docs/home1380.png)](https://orbit-crypto-portfolio.onrender.com/)

If a public quote provider temporarily throttles requests, the dashboard keeps the last successful market snapshot in the browser for up to 30 minutes and marks it as delayed. It never labels the saved snapshot as live.

## Original direction lab

A free, zero-dependency, educational web app for exploring **deterministic machine learning** on public Kraken OHLC data (`BTC/USD` and `ETH/USD`) for two horizons:
- **1-hour** (`interval=60`, horizon = 1 candle)
- **7-day** (`interval=1440`, horizon = 7 candles)

No API keys, no accounts, no paid services, no trading, and no wallet access.

## Disclaimer & Limitations
- Output is an **uncalibrated model score** in `[0, 1]`, not a calibrated probability and not a buy/sell signal.
- Past holdout accuracy **does not guarantee future results**.
- This app makes no claim that regularized logistic regression is the best model for crypto markets.
- Kraken's public OHLC endpoint returns up to the 720 most recent completed candles plus the current incomplete candle. This limits historical sample size (especially for the 7-day non-overlapping holdout).
- Only empirically measured holdout metrics from the fetched data are displayed.

## Architecture
- `api/market.js` — Vercel Node.js serverless function that strictly whitelists `pair` (`BTCUSD`, `ETHUSD`) and `horizon` (`1h`, `7d`), fetches Kraken's public OHLC REST API with an 8-second timeout, excludes the incomplete current candle, validates candle integrity, and handles errors/rate limits.
- `frontend/index.html` — Single-file responsive, accessible HTML/CSS/JS frontend implementing L2-regularized logistic regression, train-only standardization, chronological holdout evaluation with an embargo gap, non-overlapping 7-day test sampling, a separate full-history refit for the current score, fail-closed staleness checks, and deterministic self-tests.
- `vercel.json` — Routing and security header configuration for Vercel.

## Local Testing
1. Install the Vercel CLI (optional for local full-stack preview):
   ```bash
   npm i -g vercel
   ```
2. Run `vercel dev` in the repository root. The separate portfolio has its own setup guide above.
