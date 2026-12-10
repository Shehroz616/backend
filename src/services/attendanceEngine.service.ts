import { ApiError } from "../utils/ApiError";
import { isAfter, isBefore, isAtOrAfter, weekdayOf } from "../utils/time";
import { ParsedSheet, normalizeMachineId } from "./excelParser.service";

export interface Rules {
  lateAfter: string;
  shortLeaveArrivalFrom: string;
  shortLeaveArrivalUntil: string;
  earlyCheckoutBefore: string;
  checkoutOnlyCutoff: string;
  weeklyOffDays: number[];
}

export type DayStatus = "present" | "late" | "absent" | "warning" | "short_leave" | "off";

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
  warning: number;
  shortLeave: number;
  off: number;
}

// Minimal shape of an Employee document, so this file does not depend on mongoose
export interface EmployeeLike {
  _id: unknown;
  machineId: string;
  name: string;
  isActive: boolean;
}

/** Applies the rules to ONE employee on ONE day. `times` are all valid punches that day. */
export function evaluateDay(date: string, times: string[], rules: Rules): DayResult {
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
    return { date, checkIn: null, checkOut: null, statuses: ["absent"] };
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

  return { date, checkIn, checkOut, statuses: flags.size ? [...flags] : ["present"], note };
}

export function summarize(days: DayResult[]): Summary {
  const s: Summary = { present: 0, late: 0, absent: 0, warning: 0, shortLeave: 0, off: 0 };
  for (const d of days) {
    if (d.statuses.includes("off")) s.off++;
    else if (d.statuses.includes("absent")) s.absent++;
    else {
      s.present++;
      if (d.statuses.includes("late")) s.late++;
      if (d.statuses.includes("warning")) s.warning++;
      if (d.statuses.includes("short_leave")) s.shortLeave++;
    }
  }
  return s;
}

export function buildReport(parsed: ParsedSheet, employees: EmployeeLike[], rules: Rules) {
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

    const days = dates.map((date) => evaluateDay(date, row.punches[date] ?? [], rules));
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

/** Re-applies rules to days that were saved earlier (only first/last punch matter to evaluateDay). */
export function recalculateDays(days: DayResult[], rules: Rules): DayResult[] {
  return days.map((d) =>
    evaluateDay(d.date, [d.checkIn, d.checkOut].filter((t): t is string => !!t), rules)
  );
}