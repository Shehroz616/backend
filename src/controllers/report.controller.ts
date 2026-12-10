import { Request, Response } from "express";
import { Employee } from "../models/Employee";
import { Report } from "../models/Report";
import { getSettings } from "../models/Settings";
import { parseAttendanceFile } from "../services/excelParser.service";
import { buildReport, Rules } from "../services/attendanceEngine.service";
import { ApiError } from "../utils/ApiError";
import { transporter } from "../config/mailer";
import { previewReportEmail, sendReportEmails } from "../services/email.service";
import { CreateReportInput, SendEmailsInput } from "../schemas/report.schema";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// POST /api/reports   (multipart/form-data: file = the .xls, title = optional)
export async function createReport(req: Request, res: Response) {
  if (!req.file) throw new ApiError(400, 'Please upload the Excel file (form-data field "file")');

  const parsed = parseAttendanceFile(req.file.buffer);
  const [settings, employees] = await Promise.all([getSettings(), Employee.find()]);

  const rules: Rules = {
    lateAfter: settings.lateAfter,
    shortLeaveArrivalFrom: settings.shortLeaveArrivalFrom,
    shortLeaveArrivalUntil: settings.shortLeaveArrivalUntil,
    earlyCheckoutBefore: settings.earlyCheckoutBefore,
    checkoutOnlyCutoff: settings.checkoutOnlyCutoff,
    weeklyOffDays: [...settings.weeklyOffDays],
  };

  const built = buildReport(parsed, employees, rules);
  const { title } = req.body as CreateReportInput;

  const report = await Report.create({
    title: title ?? `${MONTHS[built.month - 1]} ${built.year} Attendance Report`,
    month: built.month,
    year: built.year,
    sourceFileName: req.file.originalname,
    rulesSnapshot: rules,
    records: built.records,
    unmatched: built.unmatched,
    missingFromFile: built.missingFromFile,
  });

  res.status(201).json(report);
}

// GET /api/reports   (list without the heavy per-day data)
export async function listReports(_req: Request, res: Response) {
  const reports = await Report.aggregate([
    { $sort: { createdAt: -1 } },
    {
      $project: {
        title: 1, month: 1, year: 1, sourceFileName: 1, createdAt: 1,
        employeeCount: { $size: "$records" },
        emailsSent: {
          $size: {
            $filter: { input: "$records", cond: { $eq: ["$$this.email.status", "sent"] } },
          },
        },
      },
    },
  ]);
  res.json(reports);
}

// GET /api/reports/:id
export async function getReport(req: Request, res: Response) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new ApiError(404, "Report not found");
  res.json(report);
}

// DELETE /api/reports/:id
export async function deleteReport(req: Request, res: Response) {
  const report = await Report.findByIdAndDelete(req.params.id);
  if (!report) throw new ApiError(404, "Report not found");
  res.json({ message: "Report deleted" });
}

// GET /api/reports/email/verify
export async function verifyEmailConnection(_req: Request, res: Response) {
  try {
    await transporter.verify();
    res.json({ ok: true, message: "SMTP connection works" });
  } catch (err) {
    throw new ApiError(502, `SMTP connection failed: ${err instanceof Error ? err.message : "unknown error"}`);
  }
}

// POST /api/reports/:id/send-emails   body: {} or { "employeeIds": ["..."] }
export async function sendEmails(req: Request, res: Response) {
  const { employeeIds } = req.body as SendEmailsInput;
  const results = await sendReportEmails(String(req.params.id), employeeIds);

  const sent = results.filter((r) => r.status === "sent").length;
  const failed = results.length - sent;
  res.json({
    message:
      results.length === 0
        ? "Nothing to send: every email was already sent"
        : `${sent} sent, ${failed} failed`,
    sent,
    failed,
    results,
  });
}

// GET /api/reports/:id/preview/:employeeId   -> returns the email as a web page
export async function previewEmail(req: Request, res: Response) {
  const { html } = await previewReportEmail(String(req.params.id), String(req.params.employeeId));
  res.type("html").send(html);
}