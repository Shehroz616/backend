import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import path from "path";
import { env } from "./config/env";
import routes from "./routes";
import { errorHandler } from "./middlewares/errorHandler";
import { ApiError } from "./utils/ApiError";

const app = express();

// cross-origin policy lets the Next.js app (another port) display employee photos
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: env.CLIENT_URL }));
app.use(express.json());
app.use(morgan("dev"));

// Only employee photos are public. uploads/temp (the Excel files) is never served.
app.use("/uploads/employees", express.static(path.join(process.cwd(), "uploads", "employees")));

app.use("/api", routes);

app.use((_req, _res, next) => next(new ApiError(404, "Route not found")));
app.use(errorHandler);

export default app;