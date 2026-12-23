import { createApp } from "./app.js";
const { app, accounts } = createApp({
  uri: process.env.MONGODB_URI,
  origin: process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL,
  production: process.env.NODE_ENV === "production" || !!process.env.RENDER,
});
const server = app.listen(Number(process.env.PORT) || 5000, "0.0.0.0", () =>
  console.log("Orbit server started"),
);
process.on("SIGTERM", () => server.close(() => accounts.close()));
