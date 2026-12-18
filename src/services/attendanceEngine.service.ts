import { ApiError } from "../utils/ApiError";
import { isAfter, isBefore, isAtOrAfter, weekdayOf } from "../utils/time";
import { ParsedSheet, normalizeMachineId } from "./excelParser.service";

export interface CreditRules {
  total: number; // credits every employee gets per month
  late: number; // deducted per late day
  shortLeave: number; // deducted per short-leave day
  absent: number; // deducted per absent day
  leave: number; // deducted per approved-leave day
  warning: number; // deducted per warning day (0 = nothing)
  noReport: number; // deducted per attended day without a daily report in Slack
}

export const DEFAULT_CREDITS: CreditRules = { total: 6, late: 1, shortLeave: 2, absent: 8, leave: 4, warning: 0, noReport: 1 };

export interface Rules {
  lateAfter: string;
  shortLeaveArrivalFrom: string;
  shortLeaveArrivalUntil: string;
  earlyCheckoutBefore: string;
  checkoutOnlyCutoff: string;
  weeklyOffDays: number[];
  credits: CreditRules;
}

export type DayStatus = "present" | "late" | "absent" | "leave" | "warning" | "short_leave" | "no_report" | "off";

export interface DayResult {
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  statuses: DayStatus[];
  note?: string;
}

export interface Summary {
  present: number; // days attended (includes late / short leave / warning days)
  late: number;
  absent: number;
  leave: number;
  warning: number;
  shortLeave: number;
  noReport: number;
  off: number;
}

// Minimal shape of an Employee document, so this file does not depend on mongoose
export interface EmployeeLike {
  _id: unknown;
  machineId: string;
  name: string;
  isActive: boolean;
}

/** employee _id -> the "YYYY-MM-DD" days on which they have an approved leave */
export type LeaveMap = Map<string, Set<string>>;

/**
 * Who posted a daily report on which day.
 * `covered` = days on which at least one employee posted. A day nobody posted on (holiday, Slack outage,
 * history no longer available) is never held against anyone.
 */
export interface ReportCheck {
  covered: Set<string>;
  posts: Map<string, Set<string>>; // employee _id -> days they posted
}

export const missingReport = (check: ReportCheck | undefined, employeeId: string, date: string) =>
  !!check && check.covered.has(date) && !check.posts.get(employeeId)?.has(date);

/** Applies the rules to ONE employee on ONE day. `times` are all valid punches that day. */
export function evaluateDay(
  date: string,
  times: string[],
  rules: Rules,
  onLeave = false,
  reportMissing = false
): DayResult {
  const sorted = [...times].sort(); // zero-padded HH:mm sorts correctly as text
  let checkIn: string | null = null;
  let checkOut: string | null = null;
  let note: string | undefined;

  if (sorted.length >= 2) {
    checkIn = sorted[0];
    checkOut = sorted[sorted.length - 1];
  } else if (sorted.length === 1) {
    // A lone punch is either a forgotten check-in or a forgotten check-out
    if (isAtOrAfter(sorted[0], rules.checkoutOnlyCutoff)) {
      checkOut = sorted[0];
      note = "Missing check-in";
    } else {
      checkIn = sorted[0];
      note = "Missing check-out";
    }
  }

  if (rules.weeklyOffDays.includes(weekdayOf(date))) {
    return { date, checkIn, checkOut, statuses: ["off"] };
  }
  if (sorted.length === 0) {
    // no punches on a working day: an approved leave turns the absence into a leave
    return { date, checkIn: null, checkOut: null, statuses: [onLeave ? "leave" : "absent"] };
  }

  const flags = new Set<DayStatus>();
  if (note) flags.add("warning");

  if (checkIn) {
    if (isAfter(checkIn, rules.shortLeaveArrivalFrom) && isBefore(checkIn, rules.shortLeaveArrivalUntil)) {
      flags.add("short_leave"); // arrived between 10:30 and 13:00
    } else if (isAfter(checkIn, rules.lateAfter)) {
      flags.add("late");
    }
  }
  if (checkOut && isBefore(checkOut, rules.earlyCheckoutBefore)) {
    flags.add("short_leave"); // left before 16:30
  }
  if (reportMissing) flags.add("no_report"); // attended, but no daily report in Slack

  return { date, checkIn, checkOut, statuses: flags.size ? [...flags] : ["present"], note };
}

export function summarize(days: DayResult[]): Summary {
  const s: Summary = { present: 0, late: 0, absent: 0, leave: 0, warning: 0, shortLeave: 0, noReport: 0, off: 0 };
  for (const d of days) {
    if (d.statuses.includes("off")) s.off++;
    else if (d.statuses.includes("absent")) s.absent++;
    else if (d.statuses.includes("leave")) s.leave++;
    else {
      s.present++;
      if (d.statuses.includes("late")) s.late++;
      if (d.statuses.includes("warning")) s.warning++;
      if (d.statuses.includes("short_leave")) s.shortLeave++;
      if (d.statuses.includes("no_report")) s.noReport++;
    }
  }
  return s;
}

export function buildReport(
  parsed: ParsedSheet,
  employees: EmployeeLike[],
  rules: Rules,
  leaves: LeaveMap = new Map(),
  reportCheck?: ReportCheck
) {
  const months = new Set(parsed.dates.map((d) => d.slice(0, 7)));
  if (months.size > 1) {
    throw new ApiError(400, "This file covers more than one month. Export one month at a time.");
  }
  const [year, month] = parsed.dates[0].split("-").map(Number);

  // If the file was exported mid-month, don't count the unfinished days as absences
  const dates = parsed.createdOn ? parsed.dates.filter((d) => d < parsed.createdOn!) : parsed.dates;
  if (dates.length === 0) {
    throw new ApiError(400, "This file has no completed days yet.");
  }

  const byMachineId = new Map(employees.map((e) => [normalizeMachineId(e.machineId), e]));
  const inFile = new Set(parsed.rows.map((r) => r.machineId));

  const records = [];
  const unmatched: { machineId: string; name: string }[] = [];

  for (const row of parsed.rows) {
    const employee = byMachineId.get(row.machineId);
    if (!employee) {
      unmatched.push({ machineId: row.machineId, name: row.name });
      continue;
    }
    if (!employee.isActive) continue;

    const id = String(employee._id);
    const leaveDays = leaves.get(id);
    const days = dates.map((date) =>
      evaluateDay(date, row.punches[date] ?? [], rules, leaveDays?.has(date) ?? false, missingReport(reportCheck, id, date))
    );
    records.push({
      employee: employee._id,
      machineId: employee.machineId,
      name: employee.name,
      days,
      summary: summarize(days),
    });
  }

  // Active employees who don't appear in the file at all (wrong machine ID? not enrolled?)
  const missingFromFile = employees
    .filter((e) => e.isActive && !inFile.has(normalizeMachineId(e.machineId)))
    .map((e) => ({ machineId: e.machineId, name: e.name }));

  return { month, year, records, unmatched, missingFromFile };
}

/** Re-applies rules (and approved leaves) to days that were saved earlier. */
export function recalculateDays(
  days: DayResult[],
  rules: Rules,
  leaveDays?: Set<string>,
  reportMissing?: (date: string) => boolean
): DayResult[] {
  return days.map((d) =>
    evaluateDay(
      d.date,
      [d.checkIn, d.checkOut].filter((t): t is string => !!t),
      rules,
      leaveDays?.has(d.date) ?? false,
      reportMissing?.(d.date) ?? false
    )
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Credits deducted for one day (a day that is both late and short leave pays for both). */
export function creditsForDay(statuses: DayStatus[], c: CreditRules): number {
  let used = 0;
  if (statuses.includes("late")) used += c.late;
  if (statuses.includes("short_leave")) used += c.shortLeave;
  if (statuses.includes("absent")) used += c.absent;
  if (statuses.includes("leave")) used += c.leave;
  if (statuses.includes("warning")) used += c.warning;
  if (statuses.includes("no_report")) used += c.noReport;
  return round2(used);
}

export function creditsUsed(days: DayResult[], c: CreditRules): number {
  return round2(days.reduce((total, d) => total + creditsForDay(d.statuses, c), 0));
}