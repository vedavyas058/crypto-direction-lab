import { history } from "./market.js";
for (const id of process.argv.length > 2
  ? process.argv.slice(2)
  : ["bitcoin", "ethereum"]) {
  const { closeTime, candles, forecasts } = await history(id);
  console.log(
    id,
    candles.length,
    "Kraken daily candles through",
    new Date(closeTime).toISOString(),
  );
  for (const f of forecasts) {
    console.log(
      f.days + " days",
      f.train,
      f.validation,
      f.test,
      "winner:",
      f.model,
    );
    console.table(
      f.scores.map(({ name, validationMAE, mae, rmse }) => ({
        name,
        validationMAE,
        mae,
        rmse,
      })),
    );
  }
}
