import mongoose from "mongoose";
import env, { validateEnv } from "./config/env.js";
import connectDB from "./config/db.js";
import app from "./app.js";
import { ensureEnvSuperAdmin } from "./services/bootstrapAdmin.service.js";

let server;

const startServer = async () => {
  validateEnv();
  await connectDB();
  await ensureEnvSuperAdmin();

  server = app.listen(env.port, () => {
    console.log(
      `Cartify server running in ${env.nodeEnv} mode on port ${env.port}`
    );
  });
};

const shutdown = async (signal) => {
  console.log(`${signal} received. Shutting down gracefully...`);
  if (server) {
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Rejection:", reason);
  shutdown("UNHANDLED_REJECTION");
});

startServer().catch((err) => {
  console.error("Failed to start server:", err.message);
  process.exit(1);
});
