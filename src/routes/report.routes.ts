import { Router } from "express";
import {
  createReport,
  listReports,
  getReport,
  deleteReport,
  sendEmails,
  previewEmail,
  verifyEmailConnection,
  recalculateReport,
  exportReport,
} from "../controllers/report.controller";
import { uploadExcel } from "../middlewares/upload";
import { validate } from "../middlewares/validate";
import { idParamSchema } from "../schemas/employee.schema";
import {
  createReportBodySchema,
  sendEmailsBodySchema,
  reportEmployeeParamsSchema,
} from "../schemas/report.schema";

const router = Router();

router.get("/email/verify", verifyEmailConnection);

router.get("/", listReports);
router.post(
  "/",
  uploadExcel.single("file"),
  validate({ body: createReportBodySchema }),
  createReport
);

router.get("/:id", validate({ params: idParamSchema }), getReport);
router.delete("/:id", validate({ params: idParamSchema }), deleteReport);

router.get("/:id/preview/:employeeId", validate({ params: reportEmployeeParamsSchema }), previewEmail);
router.post(
  "/:id/send-emails",
  validate({ params: idParamSchema, body: sendEmailsBodySchema }),
  sendEmails
);
router.post("/:id/recalculate", validate({ params: idParamSchema }), recalculateReport);
router.get("/:id/export", validate({ params: idParamSchema }), exportReport);

export default router;