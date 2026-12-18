import { Request, Response } from "express";
import { Employee } from "../models/Employee";
import { Leave } from "../models/Leave";
import { ApiError } from "../utils/ApiError";
import { CreateLeaveInput, UpdateLeaveInput, SyncSlackInput } from "../schemas/leave.schema";
import { isSlackConfigured, syncLeavesFromSlack } from "../services/slack.service";

const populateEmployee = { path: "employee", select: "name machineId email image" };

// GET /api/leaves?status=pending
const LEAVE_STATUSES = ["pending", "approved", "rejected"] as const;
type LeaveStatus = (typeof LEAVE_STATUSES)[number];

// GET /api/leaves?status=pending
export async function listLeaves(req: Request, res: Response) {
  const { status } = req.query;
  const filter =
    typeof status === "string" && (LEAVE_STATUSES as readonly string[]).includes(status)
      ? { status: status as LeaveStatus }
      : {};

  const leaves = await Leave.find(filter)
    .populate(populateEmployee)
    .sort({ startDate: -1, createdAt: -1 });
  res.json(leaves);
}

// POST /api/leaves   (manual entry: approved straight away)
export async function createLeave(req: Request, res: Response) {
  const { employee, startDate, endDate, note } = req.body as CreateLeaveInput;
  if (!(await Employee.exists({ _id: employee }))) throw new ApiError(404, "Employee not found");

  const leave = await Leave.create({
    employee,
    startDate,
    endDate: endDate ?? startDate,
    note,
    source: "manual",
    status: "approved",
  });
  await leave.populate(populateEmployee);
  res.status(201).json(leave);
}

// PUT /api/leaves/:id   (change dates or note)
export async function updateLeave(req: Request, res: Response) {
  const { startDate, endDate, note } = req.body as UpdateLeaveInput;
  const leave = await Leave.findById(req.params.id);
  if (!leave) throw new ApiError(404, "Leave not found");

  leave.startDate = startDate;
  leave.endDate = endDate;
  leave.note = note;
  await leave.save();
  await leave.populate(populateEmployee);
  res.json(leave);
}

// PATCH /api/leaves/:id/status   body: { status: "approved" | "rejected" | "pending" }
export async function setLeaveStatus(req: Request, res: Response) {
  const leave = await Leave.findByIdAndUpdate(
    req.params.id,
    { status: req.body.status },
    { new: true }
  ).populate(populateEmployee);
  if (!leave) throw new ApiError(404, "Leave not found");
  res.json(leave);
}

// DELETE /api/leaves/:id
export async function deleteLeave(req: Request, res: Response) {
  const leave = await Leave.findByIdAndDelete(req.params.id);
  if (!leave) throw new ApiError(404, "Leave not found");
  res.json({ message: "Leave deleted" });
}

// GET /api/leaves/slack/status
export function slackStatus(_req: Request, res: Response) {
  res.json({ configured: isSlackConfigured() });
}

// POST /api/leaves/slack/sync   body: {} or { "days": 90 }   (default: last 60 days)
export async function syncSlack(req: Request, res: Response) {
  const { days } = req.body as SyncSlackInput;
  res.json(await syncLeavesFromSlack(days ?? 60));
}