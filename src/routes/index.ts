import { Router } from "express";
import employeeRoutes from "./employee.routes";
import settingsRoutes from "./settings.routes";
import reportRoutes from "./report.routes";
import leaveRoutes from "./leave.routes";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

router.use("/employees", employeeRoutes);
router.use("/settings", settingsRoutes);

// report routes get mounted here in step 4
router.use("/reports", reportRoutes);
router.use("/leaves", leaveRoutes);

export default router;