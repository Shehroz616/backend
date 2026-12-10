import { Router } from "express";
import employeeRoutes from "./employee.routes";
import settingsRoutes from "./settings.routes";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

router.use("/employees", employeeRoutes);
router.use("/settings", settingsRoutes);

// report routes get mounted here in step 4

export default router;