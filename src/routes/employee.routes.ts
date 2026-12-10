import { Router } from "express";
import {
  listEmployees,
  getEmployee,
  createEmployee,
  updateEmployee,
  deleteEmployee,
} from "../controllers/employee.controller";
import { uploadEmployeeImage } from "../middlewares/upload";
import { validate } from "../middlewares/validate";
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  idParamSchema,
} from "../schemas/employee.schema";

const router = Router();

router.get("/", listEmployees);
router.get("/:id", validate({ params: idParamSchema }), getEmployee);

// multer must run BEFORE validate, because it is what parses the multipart body
router.post(
  "/",
  uploadEmployeeImage.single("image"),
  validate({ body: createEmployeeSchema }),
  createEmployee
);
router.put(
  "/:id",
  uploadEmployeeImage.single("image"),
  validate({ params: idParamSchema, body: updateEmployeeSchema }),
  updateEmployee
);
router.delete("/:id", validate({ params: idParamSchema }), deleteEmployee);

export default router;