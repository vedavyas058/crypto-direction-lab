import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { fileURLToPath } from "node:url";
import { installAccounts } from "./accounts.js";
import { markets, history, convert } from "./market.js";

const limit = (n, minutes = 1) =>
  rateLimit({
    windowMs: minutes * 60000,
    limit: n,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many requests. Please try again later." },
  });
export function createApp({ uri, origin, production = false } = {}) {
  const app = express();
  app.disable("x-powered-by");
  if (production) app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          imgSrc: [
            "'self'",
            "data:",
            "https://coin-images.coingecko.com",
            "https://assets.coingecko.com",
            "https://s2.coinmarketcap.com",
          ],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          scriptSrc: ["'self'"],
          upgradeInsecureRequests: production ? [] : null,
        },
      },
    }),
  );
  app.use(
    "/api",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      const allowed = origin || req.protocol + "://" + req.get("host");
      if (
        (req.get("origin") && req.get("origin") !== allowed) ||
        (!["GET", "HEAD"].includes(req.method) &&
          (!req.is("application/json") || req.get("X-Orbit") !== "1"))
      ) {
        return res
          .status(403)
          .json({ error: "Use the same-origin application." });
      }
      next();
    },
    limit(100),
    express.json({ limit: "48kb" }),
    cookieParser(),
  );
  const accounts = installAccounts(app, uri, production, limit(10, 15));
  app.get("/api/markets", async (req, res) => res.json(await markets()));
  app.get("/api/price", async (req, res) =>
    res.json(await convert(req.query.convert, req.query.ids)),
  );
  app.get("/api/analysis/:id", limit(35), async (req, res) =>
    res.json(await history(req.params.id)),
  );
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "Unknown endpoint." }),
  );
  app.use(
    express.static(fileURLToPath(new URL("../dist/", import.meta.url)), {
      dotfiles: "deny",
    }),
  );
  app.use((err, req, res, next) => {
    const status =
      err.publicStatus || ([400, 413].includes(err.status) ? err.status : 503);
    if (status === 429) res.set("Retry-After", "60");
    res
      .status(status)
      .json({
        error: err.publicStatus
          ? err.message
          : status < 500
            ? "Invalid request."
            : "Service temporarily unavailable. Please retry.",
      });
  });
  return { app, accounts };
}
