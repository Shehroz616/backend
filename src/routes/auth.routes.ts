import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { changePassword, login, logout, me } from "../controllers/auth.controller";
import { requireAuth } from "../middlewares/auth";
import { validate } from "../middlewares/validate";
import { changePasswordSchema, loginSchema } from "../schemas/auth.schema";

const router = Router();

// 10 wrong attempts per 15 minutes per address; successful sign-ins don't count
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many sign-in attempts. Try again in 15 minutes." },
});

router.post("/login", loginLimiter, validate({ body: loginSchema }), login);
router.post("/logout", logout);
router.get("/me", requireAuth, me);
router.post("/change-password", requireAuth, validate({ body: changePasswordSchema }), changePassword);

export default router;