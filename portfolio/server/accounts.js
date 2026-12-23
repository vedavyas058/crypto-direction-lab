import { MongoClient } from "mongodb";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { failure } from "./market.js";
const digest = (value) => createHash("sha256").update(value).digest("hex");
const key = () => randomBytes(32).toString("hex");
const week = 7 * 86400000;
const invalid = () => failure(400, "Check the values and try again.");
const unavailable = () =>
  failure(
    503,
    "Account sync is unavailable. You can still use a guest portfolio.",
  );
const idOK = (id) => typeof id === "string" && /^[a-z0-9_-]{1,100}$/.test(id);
const validNumber = (n) => Number.isFinite(n) && n > 0 && n <= 1e12;
let hashing = 0;
async function hash(password, salt) {
  if (hashing >= 3) throw failure(429, "Sign-in is busy. Try again shortly.");
  hashing++;
  try {
    return await promisify(scrypt)(password, salt, 64, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 ** 2,
    });
  } finally {
    hashing--;
  }
}
export function validatePortfolio(body) {
  const { lots, watch, version } = body || {};
  if (
    !Number.isSafeInteger(version) ||
    version < 0 ||
    !Array.isArray(lots) ||
    lots.length > 200 ||
    !Array.isArray(watch) ||
    watch.length > 100 ||
    !watch.every(idOK)
  )
    throw invalid();
  return {
    watch: [...new Set(watch)],
    lots: lots.map((l) => {
      if (!l || !idOK(l.id) || !validNumber(l.units) || !validNumber(l.cost))
        throw invalid();
      return { id: l.id, units: l.units, cost: l.cost };
    }),
  };
}
export function installAccounts(app, uri, secure, loginLimit) {
  let ready = false,
    client,
    users,
    sessions,
    attempt;
  const cookie = secure ? "__Host-orbit" : "orbit";
  const options = { secure, httpOnly: true, sameSite: "lax", path: "/" };
  async function connect() {
    if (!uri || ready || attempt) return attempt;
    attempt = (async () => {
      try {
        client = new MongoClient(uri, {
          maxPoolSize: 8,
          serverSelectionTimeoutMS: 5000,
          connectTimeoutMS: 5000,
        });
        const db = client.db("orbit_portfolio");
        await db.command({ ping: 1 });
        users = db.collection("accounts");
        sessions = db.collection("sessions");
        await users.createIndex({ email: 1 }, { unique: true });
        await sessions.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
        ready = true;
      } catch {
        await client?.close().catch(() => {});
        console.warn("Account database unavailable. Guest mode active.");
      }
    })();
    await attempt;
    attempt = null;
  }
  const init = connect();
  const timer = setInterval(connect, 60000);
  timer.unref();
  const tokenId = (req) => digest(req.cookies[cookie] || "");
  const profile = ({ name, lots, watch, version }) => ({
    name,
    lots,
    watch,
    version,
  });
  async function owner(req) {
    if (!ready) throw unavailable();
    const s = await sessions.findOne({
      _id: tokenId(req),
      expires: { $gt: new Date() },
    });
    if (!s) throw failure(401, "Please sign in again.");
    return s.user;
  }
  app.get("/api/health", async (req, res) => {
    let connected = false;
    if (ready)
      try {
        await client.db("orbit_portfolio").command({ ping: 1 });
        connected = true;
      } catch {}
    res.json({ status: "ok", accounts: connected ? "connected" : "guest" });
  });
  app.get("/api/session", async (req, res) => {
    if (!req.cookies[cookie]) return res.json({ user: null, available: ready });
    try {
      const user = await users?.findOne({ _id: await owner(req) });
      if (!user) throw failure(401, "Please sign in again.");
      res.json({ user: profile(user), available: true });
    } catch (e) {
      if (e.publicStatus !== 401) throw unavailable();
      res.clearCookie(cookie, options).json({ user: null, available: true });
    }
  });
  app.post("/api/auth/logout", async (req, res) => {
    res.clearCookie(cookie, options);
    if (ready) await sessions.deleteOne({ _id: tokenId(req) });
    res.json({ ok: true });
  });
  for (const action of ["signup", "login"])
    app.post("/api/auth/" + action, loginLimit, async (req, res) => {
      if (!ready) throw unavailable();
      const { email, password, name } = req.body || {};
      if (
        typeof email !== "string" ||
        email.length > 254 ||
        !/^\S+@[^@\s]+\.[^@\s]+$/.test(email) ||
        typeof password !== "string" ||
        password.length < 12 ||
        password.length > 128
      )
        throw invalid();
      const address = email.toLowerCase();
      let user;
      if (action === "signup") {
        if (typeof name !== "string" || !name.trim() || name.length > 60)
          throw invalid();
        const salt = key();
        user = {
          email: address,
          salt,
          hash: (await hash(password, salt)).toString("hex"),
          name: name.trim(),
          lots: [],
          watch: [],
          version: 0,
        };
        try {
          await users.insertOne(user);
        } catch (e) {
          if (e.code === 11000)
            throw failure(409, "Unable to register. Try signing in.");
          throw e;
        }
      } else {
        user = await users.findOne({ email: address });
        const candidate = await hash(password, user?.salt || key());
        if (!user || !timingSafeEqual(candidate, Buffer.from(user.hash, "hex")))
          throw failure(401, "Invalid email or password.");
      }
      const token = key();
      await sessions.deleteOne({ _id: tokenId(req) });
      await sessions.insertOne({
        _id: digest(token),
        user: user._id,
        expires: new Date(Date.now() + week),
      });
      res
        .cookie(cookie, token, { ...options, maxAge: week })
        .json(profile(user));
    });
  app.get("/api/portfolio", async (req, res) => {
    const id = await owner(req);
    res.json(profile(await users.findOne({ _id: id })));
  });
  app.put("/api/portfolio", async (req, res) => {
    const id = await owner(req);
    const data = validatePortfolio(req.body);
    const updated = await users.findOneAndUpdate(
      { _id: id, version: req.body.version },
      { $set: data, $inc: { version: 1 } },
      { returnDocument: "after" },
    );
    if (!updated)
      throw failure(409, "Newer changes exist. Reload before saving.");
    res.json(profile(updated));
  });
  return {
    init,
    close: async () => {
      clearInterval(timer);
      await client?.close();
    },
  };
}
