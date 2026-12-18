import { Request, Response } from "express";
import { User } from "../models/User";
import {
  COOKIE_NAME,
  burnPasswordCheck,
  clearCookieOptions,
  cookieOptions,
  hashPassword,
  signSession,
  verifyPassword,
} from "../services/auth.service";
import { ApiError } from "../utils/ApiError";
import { ChangePasswordInput, LoginInput } from "../schemas/auth.schema";

const publicUser = (u: { _id: unknown; name: string; email: string }) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
});

// POST /api/auth/login
export async function login(req: Request, res: Response) {
  const { email, password } = req.body as LoginInput;
  const user = await User.findOne({ email });

  let ok = false;
  if (user && user.isActive) ok = await verifyPassword(password, user.passwordHash);
  else await burnPasswordCheck(password);

  // same message whether the email or the password was wrong
  if (!user || !ok) throw new ApiError(401, "Invalid email or password");

  user.lastLoginAt = new Date();
  await user.save();

  res.cookie(COOKIE_NAME, signSession({ id: String(user._id), tokenVersion: user.tokenVersion }), cookieOptions());
  res.json(publicUser(user));
}

// POST /api/auth/logout
export function logout(_req: Request, res: Response) {
  res.clearCookie(COOKIE_NAME, clearCookieOptions());
  res.json({ message: "Signed out" });
}

// GET /api/auth/me
export function me(req: Request, res: Response) {
  res.json(req.user);
}

// POST /api/auth/change-password
export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = req.body as ChangePasswordInput;
  const user = await User.findById(req.user!.id);
  if (!user) throw new ApiError(401, "Please sign in");

  // 400, not 401: a 401 would make the app think the session ended and sign the user out
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new ApiError(400, "Your current password is wrong");
  }

  user.passwordHash = await hashPassword(newPassword);
  user.tokenVersion += 1; // every other signed-in device is signed out
  await user.save();

  res.cookie(COOKIE_NAME, signSession({ id: String(user._id), tokenVersion: user.tokenVersion }), cookieOptions());
  res.json({ message: "Password changed" });
}