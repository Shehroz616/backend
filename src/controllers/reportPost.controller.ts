import { Request, Response } from "express";
import { Employee } from "../models/Employee";
import { ReportPost } from "../models/ReportPost";
import { ApiError } from "../utils/ApiError";
import { MarkReportInput } from "../schemas/reportPost.schema";

// POST /api/report-posts   body: { employee, date }
export async function markReportSubmitted(req: Request, res: Response) {
  const { employee, date } = req.body as MarkReportInput;
  if (!(await Employee.exists({ _id: employee }))) throw new ApiError(404, "Employee not found");
  await ReportPost.updateOne({ employee, date }, { $setOnInsert: { source: "manual" } }, { upsert: true });
  res.status(201).json({ message: "Marked as submitted" });
}