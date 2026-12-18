import { Router } from "express";
import { markReportSubmitted } from "../controllers/reportPost.controller";
import { validate } from "../middlewares/validate";
import { markReportSchema } from "../schemas/reportPost.schema";

const router = Router();
router.post("/", validate({ body: markReportSchema }), markReportSubmitted);
export default router;