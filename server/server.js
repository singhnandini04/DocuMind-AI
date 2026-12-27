import { validateConfig } from "./config/env.js";
import mongoose from "mongoose";
import connectDB from "./config/db.js";

validateConfig();
const { app } = await import("./app.js");
await connectDB();
export const server = app.listen(Number(process.env.PORT || 5000), process.env.HOST, () => {
  console.log("DocuMind API ready");
});

function shutdown() {
  const timeout = setTimeout(() => process.exit(1), 30000);
  timeout.unref();
  server.close(async () => {
    await mongoose.disconnect();
    clearTimeout(timeout);
  });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
