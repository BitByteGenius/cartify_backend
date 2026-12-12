import express from "express";
import path from "path";
import cookieParser from "cookie-parser";
import env from "./config/env.js";
import apiRoutes from "./routes/index.js";
import { errorHandler, notFound } from "./middleware/error.middleware.js";
import {
  corsMiddleware,
  globalApiLimiter,
  helmetMiddleware,
  nosqlSanitizeMiddleware,
} from "./middleware/security.middleware.js";

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(helmetMiddleware);
app.use(corsMiddleware);

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(cookieParser());
app.use(nosqlSanitizeMiddleware);
app.use("/api", globalApiLimiter);
app.use("/uploads", express.static(path.resolve("uploads")));

if (env.nodeEnv !== "test") {
  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      const duration = Date.now() - start;
      console.log(
        `${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`
      );
    });
    next();
  });
}

// Health check
app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Cartify Backend API Running",
  });
});

// Mount all API routes under /api
app.use("/api", apiRoutes);

// 404 & Global Error Handling
app.use(notFound);
app.use(errorHandler);

export default app;
