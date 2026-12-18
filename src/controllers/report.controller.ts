import { Request, Response } from "express";
import { Employee } from "../models/Employee";
import { Report } from "../models/Report";
import { getSettings } from "../models/Settings";
import { parseAttendanceFile } from "../services/excelParser.service";
import {
  buildReport,
  recalculateDays,
  summarize,
  DayResult,
  Rules,
  DEFAULT_CREDITS,
  LeaveMap,
  missingReport
} from "../services/attendanceEngine.service";
import { ApiError } from "../utils/ApiError";
import { transporter } from "../config/mailer";
import { previewReportEmail, sendReportEmails } from "../services/email.service";
import { CreateReportInput, SendEmailsInput } from "../schemas/report.schema";
import { buildReportWorkbook, ExportReport } from "../services/export.service";
import { loadLeaveMap } from "../services/leave.service";
import { prepareReportCheck } from "../services/dailyReport.service";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

async function currentRules(): Promise<Rules> {
  const s = await getSettings();
  return {
    lateAfter: s.lateAfter,
    shortLeaveArrivalFrom: s.shortLeaveArrivalFrom,
    shortLeaveArrivalUntil: s.shortLeaveArrivalUntil,
    earlyCheckoutBefore: s.earlyCheckoutBefore,
    checkoutOnlyCutoff: s.checkoutOnlyCutoff,
    weeklyOffDays: [...s.weeklyOffDays],
    credits: { ...DEFAULT_CREDITS, ...(s.toObject().credits ?? {}) },
  };
}

// POST /api/reports   (multipart/form-data: file = the .xls, title = optional)
export async function createReport(req: Request, res: Response) {
  if (!req.file) throw new ApiError(400, 'Please upload the Excel file (form-data field "file")');

  const parsed = parseAttendanceFile(req.file.buffer);
  const from = parsed.dates[0];
  const to = parsed.dates[parsed.dates.length - 1];
  const [rules, employees, leaves, daily] = await Promise.all([
    currentRules(),
    Employee.find(),
    loadLeaveMap(from, to),
    prepareReportCheck(from, to),
  ]);

  const built = buildReport(parsed, employees, rules, leaves, daily.check);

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
    notices: daily.notices,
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

// what makes two saved days "the same" for the purpose of detecting changes
const dayKey = (d: DayResult) =>
  `${d.checkIn ?? ""}|${d.checkOut ?? ""}|${d.statuses.join(",")}|${d.note ?? ""}`;

// POST /api/reports/:id/recalculate
export async function recalculateReport(req: Request, res: Response) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new ApiError(404, "Report not found");

  const rules = await currentRules();
  const plain = report.toObject();

  const allDates = plain.records.flatMap((r) => r.days.map((d) => d.date)).sort();
  const leaves: LeaveMap = allDates.length
    ? await loadLeaveMap(allDates[0], allDates[allDates.length - 1])
    : new Map();
  const daily = allDates.length
    ? await prepareReportCheck(allDates[0], allDates[allDates.length - 1])
    : undefined;
  let changedEmployees = 0;
  let emailsReset = 0;

  const records = plain.records.map((rec) => {
    const oldDays = rec.days as unknown as DayResult[];
    const id = String(rec.employee);
    const days = recalculateDays(oldDays, rules, leaves.get(id), (d) => missingReport(daily?.check, id, d));
    const summary = summarize(days);

    if (!days.some((d, i) => dayKey(d) !== dayKey(oldDays[i]))) return { ...rec, days, summary };

    changedEmployees++;
    let email = rec.email;
    if (email?.status === "sent") {
      emailsReset++; // their sent email is now out of date, so mark it unsent
      email = { status: "pending" };
    }
    return { ...rec, days, summary, email };
  });

  await Report.updateOne(
    { _id: report._id },
    { $set: { records, rulesSnapshot: rules, notices: daily?.notices ?? [] } }
  );

  res.json({ report: await Report.findById(report._id), changedEmployees, emailsReset });
}

// GET /api/reports/:id/export
export async function exportReport(req: Request, res: Response) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new ApiError(404, "Report not found");

  const buffer = await buildReportWorkbook(report.toObject() as unknown as ExportReport);
  const filename = `attendance-${report.year}-${String(report.month).padStart(2, "0")}.xlsx`;

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(buffer);
}