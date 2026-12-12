import express from "express";
import path from "path";
import cors from "cors";
import cookieParser from "cookie-parser";
import env from "./config/env.js";
import apiRoutes from "./routes/index.js";
import { errorHandler, notFound } from "./middleware/error.middleware.js";

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

// Basic security headers without external dependencies
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

app.use(
  cors({
    origin: env.corsOrigin,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(cookieParser());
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
