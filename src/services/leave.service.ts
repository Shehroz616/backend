import { Leave } from "../models/Leave";
import { LeaveMap } from "./attendanceEngine.service";

/** Every "YYYY-MM-DD" from start to end, inclusive. */
export function eachDay(start: string, end: string): string[] {
  const out: string[] = [];
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const last = Date.UTC(ey, em - 1, ed);
  while (cur.getTime() <= last) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

/** Approved leave days inside [minDate, maxDate], grouped by employee id. */
export async function loadLeaveMap(minDate: string, maxDate: string): Promise<LeaveMap> {
  const leaves = await Leave.find({
    status: "approved",
    startDate: { $lte: maxDate },
    endDate: { $gte: minDate },
  }).lean();

  const map: LeaveMap = new Map();
  for (const l of leaves) {
    const key = String(l.employee);
    const set = map.get(key) ?? new Set<string>();
    for (const d of eachDay(l.startDate, l.endDate)) {
      if (d >= minDate && d <= maxDate) set.add(d);
    }
    map.set(key, set);
  }
  return map;
}