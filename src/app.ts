import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import path from "path";
import { env } from "./config/env";
import routes from "./routes";
import { errorHandler } from "./middlewares/errorHandler";
import { sameOriginOnly } from "./middlewares/auth";
import { ApiError } from "./utils/ApiError";

const app = express();

// Behind a reverse proxy (nginx, Cloudflare...) set TRUST_PROXY=true, so the sign-in lockout
// sees each visitor's real address instead of the proxy's.
if (env.TRUST_PROXY === "true") app.set("trust proxy", 1);

// cross-origin policy lets the Next.js app (another port) display employee photos
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
// credentials: true lets the browser send the sign-in cookie
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use(morgan("dev"));

// Employee photos are public (their file names are random and unguessable).
// uploads/temp is never served.
app.use("/uploads/employees", express.static(path.join(process.cwd(), "uploads", "employees")));

// API answers are private: never let a CDN or browser cache them
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.use("/api", sameOriginOnly, routes);

app.use((_req, _res, next) => next(new ApiError(404, "Route not found")));
app.use(errorHandler);

export default app;