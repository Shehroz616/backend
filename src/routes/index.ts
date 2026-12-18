import { Router } from "express";
import { requireAuth } from "../middlewares/auth";
import authRoutes from "./auth.routes";
import employeeRoutes from "./employee.routes";
import settingsRoutes from "./settings.routes";
import reportRoutes from "./report.routes";
import leaveRoutes from "./leave.routes";
import reportPostRoutes from "./reportPost.routes";

const router = Router();

// public
router.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});
router.use("/auth", authRoutes);

// everything below needs a signed-in user
router.use(requireAuth);
router.use("/employees", employeeRoutes);
router.use("/settings", settingsRoutes);
router.use("/reports", reportRoutes);
router.use("/leaves", leaveRoutes);
router.use("/report-posts", reportPostRoutes);

export default router;