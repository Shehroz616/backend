import { Router } from "express";
import {
  getSettingsHandler,
  updateSettings,
  resetSettings,
} from "../controllers/settings.controller";
import { validate } from "../middlewares/validate";
import { settingsSchema } from "../schemas/settings.schema";

const router = Router();

router.get("/", getSettingsHandler);
router.put("/", validate({ body: settingsSchema }), updateSettings);
router.post("/reset", resetSettings);

export default router;