import ExcelJS from "exceljs";
import { DayResult, DayStatus, Rules, Summary } from "./attendanceEngine.service";

export interface ExportReport {
  title: string;
  month: number;
  year: number;
  sourceFileName?: string;
  createdAt?: Date;
  rulesSnapshot: Rules;
  records: {
    name: string;
    machineId: string;
    days: DayResult[];
    summary: Summary;
    email?: { status?: string };
  }[];
  unmatched: { machineId: string; name: string }[];
  missingFromFile: { machineId: string; name: string }[];
}

const FILL: Record<DayStatus, string> = {
  present: "FFD1FAE5",
  late: "FFFEF3C7",
  absent: "FFFEE2E2",
  warning: "FFFFEDD5",
  short_leave: "FFDBEAFE",
  off: "FFF1F5F9",
};
const LABEL: Record<DayStatus, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  warning: "Warning",
  short_leave: "Short leave",
  off: "Off",
};
const CODE: Record<DayStatus, string> = { present: "P", late: "L", absent: "A", warning: "W", short_leave: "S", off: "–" };
const PRIORITY: DayStatus[] = ["absent", "warning", "short_leave", "late", "present", "off"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const primary = (statuses: DayStatus[]): DayStatus => PRIORITY.find((p) => statuses.includes(p)) ?? "present";
const solid = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const thin: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE5E7EB" } },
  bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
  left: { style: "thin", color: { argb: "FFE5E7EB" } },
  right: { style: "thin", color: { argb: "FFE5E7EB" } },
};

const toDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
};
const weekdayShort = (d: string) =>
  toDate(d).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = solid("FF1F2937");
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = thin;
  });
}

function addTitle(ws: ExcelJS.Worksheet, text: string, subtitle: string, lastCol: number) {
  ws.mergeCells(1, 1, 1, lastCol);
  ws.getCell(1, 1).value = text;
  ws.getCell(1, 1).font = { size: 16, bold: true };
  ws.mergeCells(2, 1, 2, lastCol);
  ws.getCell(2, 1).value = subtitle;
  ws.getCell(2, 1).font = { size: 10, color: { argb: "FF6B7280" } };
}

export async function buildReportWorkbook(report: ExportReport): Promise<Buffer> {
  const monthName = new Date(Date.UTC(report.year, report.month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const generated = (report.createdAt ?? new Date()).toISOString().slice(0, 10);
  const subtitle = `Generated ${generated}${report.sourceFileName ? ` from ${report.sourceFileName}` : ""}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Attendance System";
  wb.created = new Date();

  /* ---------------- Summary ---------------- */
  {
    const ws = wb.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 4 }] });
    addTitle(ws, `Attendance Report – ${monthName}`, subtitle, 9);

    const header = ws.getRow(4);
    header.values = ["Employee", "Machine ID", "Working days", "Attended", "Late", "Absent", "Short leave", "Warnings", "Email"];
    styleHeaderRow(header);
    [26, 12, 14, 11, 9, 9, 13, 11, 12].forEach((w, i) => (ws.getColumn(i + 1).width = w));

    const emailLabel = (s?: string) => (s === "sent" ? "Sent" : s === "failed" ? "Failed" : "Not sent");
    const totals = { work: 0, present: 0, late: 0, absent: 0, shortLeave: 0, warning: 0 };

    report.records.forEach((r, i) => {
      const s = r.summary;
      const row = ws.getRow(5 + i);
      row.values = [r.name, r.machineId, s.present + s.absent, s.present, s.late, s.absent, s.shortLeave, s.warning, emailLabel(r.email?.status)];
      row.eachCell((c, col) => {
        c.border = thin;
        if (col >= 2) c.alignment = { horizontal: "center" };
      });
      if (s.late) row.getCell(5).fill = solid(FILL.late);
      if (s.absent) row.getCell(6).fill = solid(FILL.absent);
      if (s.shortLeave) row.getCell(7).fill = solid(FILL.short_leave);
      if (s.warning) row.getCell(8).fill = solid(FILL.warning);

      totals.work += s.present + s.absent;
      totals.present += s.present;
      totals.late += s.late;
      totals.absent += s.absent;
      totals.shortLeave += s.shortLeave;
      totals.warning += s.warning;
    });

    const totalRow = ws.getRow(5 + report.records.length);
    totalRow.values = ["Total", "", totals.work, totals.present, totals.late, totals.absent, totals.shortLeave, totals.warning, ""];
    totalRow.eachCell({ includeEmpty: true }, (c, col) => {
      if (col > 9) return;
      c.font = { bold: true };
      c.border = { ...thin, top: { style: "medium", color: { argb: "FF1F2937" } } };
      if (col >= 2) c.alignment = { horizontal: "center" };
    });

    if (report.records.length > 0) {
      ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + report.records.length, column: 9 } };
    }
  }

  /* ---------------- Calendar ---------------- */
  {
    const dates = report.records[0]?.days.map((d) => d.date) ?? [];
    const lastCol = 1 + dates.length;
    const ws = wb.addWorksheet("Calendar", { views: [{ state: "frozen", xSplit: 1, ySplit: 4 }] });
    addTitle(
      ws,
      `Attendance Calendar – ${monthName}`,
      "P present · L late · A absent · S short leave · W warning · – off day (combined, e.g. L+S, when a day has more than one)",
      Math.max(lastCol, 2)
    );

    const header = ws.getRow(4);
    header.values = ["Employee", ...dates.map((d) => `${d.slice(8)}\n${weekdayShort(d)}`)];
    styleHeaderRow(header);
    header.height = 32;
    ws.getColumn(1).width = 26;
    dates.forEach((_, i) => (ws.getColumn(i + 2).width = 6.5));

    report.records.forEach((r, i) => {
      const row = ws.getRow(5 + i);
      row.getCell(1).value = r.name;
      row.getCell(1).border = thin;
      r.days.forEach((d, j) => {
        const cell = row.getCell(j + 2);
        const flagged = d.statuses.filter((s) => s !== "present" && s !== "off");
        cell.value = flagged.length ? flagged.map((s) => CODE[s]).join("+") : CODE[d.statuses[0] ?? "present"];
        cell.fill = solid(FILL[primary(d.statuses)]);
        cell.alignment = { horizontal: "center" };
        cell.border = thin;
      });
    });
  }

  /* ---------------- Daily Log ---------------- */
  {
    const ws = wb.addWorksheet("Daily Log", { views: [{ state: "frozen", ySplit: 4 }] });
    addTitle(ws, `Daily Log – ${monthName}`, "One row per employee per day. Use the filters to narrow down.", 8);

    const header = ws.getRow(4);
    header.values = ["Employee", "Machine ID", "Date", "Day", "Check-in", "Check-out", "Status", "Note"];
    styleHeaderRow(header);
    [26, 12, 14, 12, 11, 11, 22, 22].forEach((w, i) => (ws.getColumn(i + 1).width = w));

    let rowNo = 5;
    for (const r of report.records) {
      for (const d of r.days) {
        const row = ws.getRow(rowNo++);
        row.values = [
          r.name,
          r.machineId,
          toDate(d.date),
          WEEKDAYS[toDate(d.date).getUTCDay()],
          d.checkIn ?? "",
          d.checkOut ?? "",
          d.statuses.map((s) => LABEL[s]).join(", "),
          d.note ?? "",
        ];
        row.getCell(3).numFmt = "dd mmm yyyy";
        row.eachCell((c, col) => {
          c.border = thin;
          if (col >= 2 && col <= 6) c.alignment = { horizontal: "center" };
        });
        row.getCell(7).fill = solid(FILL[primary(d.statuses)]);
        if (d.statuses.includes("off")) row.font = { color: { argb: "FF9CA3AF" } };
      }
    }
    if (rowNo > 5) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: rowNo - 1, column: 8 } };
  }

  /* ---------------- Rules & Notes ---------------- */
  {
    const ws = wb.addWorksheet("Rules & Notes");
    ws.getColumn(1).width = 46;
    ws.getColumn(2).width = 40;
    const r = report.rulesSnapshot;

    ws.getCell("A1").value = "Rules used for this report";
    ws.getCell("A1").font = { size: 14, bold: true };
    const rules: [string, string][] = [
      ["Late if check-in is after", r.lateAfter],
      ["Short leave if arrival is after", r.shortLeaveArrivalFrom],
      ["…and before", r.shortLeaveArrivalUntil],
      ["Short leave if check-out is before", r.earlyCheckoutBefore],
      ["A single punch at/after this time counts as a check-out", r.checkoutOnlyCutoff],
      ["Weekly off days", r.weeklyOffDays.map((d) => WEEKDAYS[d]).join(", ") || "None"],
    ];
    rules.forEach(([k, v], i) => {
      ws.getCell(3 + i, 1).value = k;
      ws.getCell(3 + i, 2).value = v;
      ws.getCell(3 + i, 2).alignment = { horizontal: "left" };
    });

    let row = 4 + rules.length;
    const list = (title: string, people: { machineId: string; name: string }[]) => {
      if (people.length === 0) return;
      ws.getCell(row, 1).value = title;
      ws.getCell(row, 1).font = { bold: true };
      row++;
      for (const p of people) ws.getCell(row++, 1).value = `${p.name} (ID ${p.machineId})`;
      row++;
    };
    list("In the Excel file but not added as employees (skipped):", report.unmatched);
    list("Active employees not found in the Excel file:", report.missingFromFile);
  }

  // print-friendly: landscape, one page wide
  wb.eachSheet((ws) => {
    ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}