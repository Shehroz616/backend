import { Router } from "express";
import {
  listLeaves,
  createLeave,
  updateLeave,
  setLeaveStatus,
  deleteLeave,
  syncSlack,
  slackStatus,
} from "../controllers/leave.controller";
import { validate } from "../middlewares/validate";
import { idParamSchema } from "../schemas/employee.schema";
import {
  createLeaveSchema,
  updateLeaveSchema,
  leaveStatusSchema,
  listLeavesQuerySchema,
  syncSlackBodySchema,
} from "../schemas/leave.schema";

const router = Router();

router.get("/", validate({ query: listLeavesQuerySchema }), listLeaves);
router.post("/", validate({ body: createLeaveSchema }), createLeave);
router.put("/:id", validate({ params: idParamSchema, body: updateLeaveSchema }), updateLeave);
router.patch("/:id/status", validate({ params: idParamSchema, body: leaveStatusSchema }), setLeaveStatus);
router.delete("/:id", validate({ params: idParamSchema }), deleteLeave);
router.get("/slack/status", slackStatus);
router.post("/slack/sync", validate({ body: syncSlackBodySchema }), syncSlack);

export default router;