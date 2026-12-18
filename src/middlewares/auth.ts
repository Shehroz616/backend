import { RequestHandler } from "express";
import { env } from "../config/env";
import { User } from "../models/User";
import { COOKIE_NAME, verifySession } from "../services/auth.service";
import { ApiError } from "../utils/ApiError";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: { id: string; name: string; email: string };
    }
  }
}

/** Lets a request through only if it carries a valid session for an active user. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    const session = typeof token === "string" ? verifySession(token) : null;
    if (!session) throw new ApiError(401, "Please sign in");

    const user = await User.findById(session.sub);
    // tokenVersion differs after a password change, so old sessions stop working
    if (!user || !user.isActive || user.tokenVersion !== session.v) throw new ApiError(401, "Please sign in");

    req.user = { id: String(user._id), name: user.name, email: user.email };
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Defence in depth against cross-site requests: anything that changes data must come from our own
 * frontend. (The cookie is already SameSite=Lax, this is a second lock.)
 */
export const sameOriginOnly: RequestHandler = (req, _res, next) => {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  const origin = req.headers.origin;
  if (origin && origin !== env.CLIENT_URL.replace(/\/$/, "")) {
    return next(new ApiError(403, "Request blocked: it did not come from the app"));
  }
  next();
};