import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env";

export const COOKIE_NAME = "session";
const COST = 12;

export const hashPassword = (password: string) => bcrypt.hash(password, COST);
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);

// Checked when the email doesn't exist, so "unknown email" takes as long as "wrong password"
// and an attacker can't tell which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", COST);
export const burnPasswordCheck = (password: string) => bcrypt.compare(password, DUMMY_HASH);

export function signSession(user: { id: string; tokenVersion: number }) {
  return jwt.sign({ sub: user.id, v: user.tokenVersion }, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: `${env.SESSION_DAYS}d`,
  });
}

export function verifySession(token: string): { sub: string; v: number } | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof payload === "string" || typeof payload.sub !== "string" || typeof payload.v !== "number") return null;
    return { sub: payload.sub, v: payload.v };
  } catch {
    return null; // expired, tampered with, or signed with another secret
  }
}

const secure = () => (env.COOKIE_SECURE ? env.COOKIE_SECURE === "true" : env.NODE_ENV === "production");

// httpOnly: JavaScript on the page can never read the session cookie, even if a script gets injected
export const cookieOptions = () =>
  ({ httpOnly: true, sameSite: "lax", secure: secure(), path: "/", maxAge: env.SESSION_DAYS * 86_400_000 }) as const;

export const clearCookieOptions = () =>
  ({ httpOnly: true, sameSite: "lax", secure: secure(), path: "/" }) as const;