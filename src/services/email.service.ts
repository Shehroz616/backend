import { Types } from "mongoose";
import { env } from "../config/env";
import { transporter } from "../config/mailer";
import { Employee } from "../models/Employee";
import { Report } from "../models/Report";
import { buildAttendanceEmail } from "../templates/attendanceEmail";
import { ApiError } from "../utils/ApiError";
import { Rules } from "./attendanceEngine.service";

export interface SendResult {
  employeeId: string;
  name: string;
  email?: string;
  status: "sent" | "failed";
  error?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Stops a double-click from sending everything twice at the same time
const sending = new Set<string>();

async function setEmailStatus(
  reportId: string,
  employeeId: Types.ObjectId,
  status: "sent" | "failed",
  error?: string
) {
  const update =
    status === "sent"
      ? {
          $set: { "records.$[r].email.status": "sent", "records.$[r].email.sentAt": new Date() },
          $unset: { "records.$[r].email.error": "" },
        }
      : { $set: { "records.$[r].email.status": "failed", "records.$[r].email.error": error } };

  await Report.updateOne({ _id: reportId }, update, { arrayFilters: [{ "r.employee": employeeId }] });
}

/**
 * Sends the report email one employee at a time.
 * - employeeIds given   -> exactly those employees (re-sends even if already sent)
 * - employeeIds omitted -> everyone who has not been sent yet (pending or failed)
 */
export async function sendReportEmails(reportId: string, employeeIds?: string[]): Promise<SendResult[]> {
  if (sending.has(reportId)) throw new ApiError(409, "Emails for this report are already being sent");

  const report = (await Report.findById(reportId))?.toObject();
  if (!report) throw new ApiError(404, "Report not found");

  const wanted = employeeIds ? new Set(employeeIds) : null;
  const targets = report.records.filter((r) =>
    wanted ? wanted.has(String(r.employee)) : r.email?.status !== "sent"
  );
  if (targets.length === 0) return [];

  const employees = await Employee.find({ _id: { $in: targets.map((t) => t.employee) } });
  const byId = new Map(employees.map((e) => [String(e._id), e]));
  const rules = report.rulesSnapshot as Rules;

  sending.add(reportId);
  const results: SendResult[] = [];
  try {
    for (const record of targets) {
      const employee = byId.get(String(record.employee));
      const base = { employeeId: String(record.employee), name: record.name, email: employee?.email };

      try {
        if (!employee) throw new Error("Employee no longer exists");

        const { subject, html, text } = buildAttendanceEmail({
          name: record.name,
          month: report.month,
          year: report.year,
          summary: record.summary as any,
          days: record.days as any,
          rules,
        });
        await transporter.sendMail({ from: env.MAIL_FROM, to: employee.email, subject, html, text });

        await setEmailStatus(reportId, record.employee, "sent");
        results.push({ ...base, status: "sent" });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        await setEmailStatus(reportId, record.employee, "failed", message);
        results.push({ ...base, status: "failed", error: message });
      }

      await sleep(500); // be gentle with the SMTP provider's rate limits
    }
  } finally {
    sending.delete(reportId);
  }
  return results;
}

/** Renders one employee's email without sending it (for previewing in the browser). */
export async function previewReportEmail(reportId: string, employeeId: string) {
  const report = (await Report.findById(reportId))?.toObject();
  if (!report) throw new ApiError(404, "Report not found");

  const record = report.records.find((r) => String(r.employee) === employeeId);
  if (!record) throw new ApiError(404, "This employee is not in the report");

  return buildAttendanceEmail({
    name: record.name,
    month: report.month,
    year: report.year,
    summary: record.summary as any,
    days: record.days as any,
    rules: report.rulesSnapshot as Rules,
  });
}