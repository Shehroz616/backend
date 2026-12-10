import * as XLSX from "xlsx";
import { ApiError } from "../utils/ApiError";
import { extractTimes } from "../utils/time";

export interface ParsedRow {
  machineId: string;
  name: string;
  punches: Record<string, string[]>; // "YYYY-MM-DD" -> ["09:03", "18:13"]
}

export interface ParsedSheet {
  createdOn: string | null; // "YYYY-MM-DD" from the "Create Time:" line, if present
  dates: string[];
  rows: ParsedRow[];
}

const DATE_RE = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/;

// "01", "1" and the number 1 all become "1", so they match each other
export function normalizeMachineId(value: unknown): string {
  const s = String(value ?? "").trim();
  return /^\d+$/.test(s) ? String(Number(s)) : s;
}

export function parseAttendanceFile(buffer: Buffer): ParsedSheet {
  let matrix: unknown[][];
  try {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true });
  } catch {
    throw new ApiError(400, "Could not read this file. Upload the original .xls export from the fingerprint machine.");
  }

  const headerIdx = matrix.findIndex(
    (row) => String(row[0] ?? "").trim().toLowerCase() === "employee id"
  );
  if (headerIdx === -1) {
    throw new ApiError(400, 'This does not look like a fingerprint export (no "Employee ID" header row found).');
  }

  // date columns come from the header row
  const dateCols: { col: number; date: string }[] = [];
  matrix[headerIdx].forEach((cell, col) => {
    const m = String(cell ?? "").trim().match(DATE_RE);
    if (m) dateCols.push({ col, date: `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` });
  });
  if (dateCols.length === 0) {
    throw new ApiError(400, "No date columns found in the file (expected headers like 2026/10/01).");
  }

  // "Create Time:2026-11-02 09:48:59" in the title area
  let createdOn: string | null = null;
  for (const row of matrix.slice(0, headerIdx)) {
    for (const cell of row) {
      const m = String(cell ?? "").match(/Create Time:\s*(\d{4})-(\d{2})-(\d{2})/);
      if (m) createdOn = `${m[1]}-${m[2]}-${m[3]}`;
    }
  }

  const rows: ParsedRow[] = [];
  const seen = new Set<string>();
  for (const row of matrix.slice(headerIdx + 1)) {
    const machineId = normalizeMachineId(row[0]);
    if (!machineId || seen.has(machineId)) continue; // skips the "SW - EW" sub-header row and blanks
    seen.add(machineId);

    const punches: Record<string, string[]> = {};
    for (const { col, date } of dateCols) punches[date] = extractTimes(row[col]);

    rows.push({ machineId, name: String(row[2] ?? "").trim(), punches });
  }

  return { createdOn, dates: dateCols.map((d) => d.date).sort(), rows };
}