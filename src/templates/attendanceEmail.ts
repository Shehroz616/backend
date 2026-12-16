import { DayResult, DayStatus, Rules, Summary } from "../services/attendanceEngine.service";

interface EmailInput {
  name: string;
  month: number;
  year: number;
  summary: Summary;
  days: DayResult[];
  rules: Rules;
}

type FlagStatus = Exclude<DayStatus, "present" | "off">;

const STATUS_STYLE: Record<FlagStatus, { label: string; color: string; bg: string }> = {
  late: { label: "Late", color: "#92400e", bg: "#fef3c7" },
  absent: { label: "Absent", color: "#991b1b", bg: "#fee2e2" },
  leave: { label: "Leave", color: "#5b21b6", bg: "#ede9fe" },
  warning: { label: "Warning", color: "#9a3412", bg: "#ffedd5" },
  short_leave: { label: "Short leave", color: "#1e40af", bg: "#dbeafe" },
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function fmtDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}

const badge = (s: FlagStatus) =>
  `<span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:12px;font-weight:600;` +
  `color:${STATUS_STYLE[s].color};background:${STATUS_STYLE[s].bg};margin-right:4px;">${STATUS_STYLE[s].label}</span>`;

const flagsOf = (d: DayResult) => d.statuses.filter((s): s is FlagStatus => s in STATUS_STYLE);

export function buildAttendanceEmail({ name, month, year, summary, days, rules }: EmailInput) {
  const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const subject = `Attendance Report – ${monthLabel}`;
  const issues = days.filter((d) => flagsOf(d).length > 0);
  const workingDays = summary.present + summary.absent + (summary.leave ?? 0);

  const stat = (label: string, value: number, color: string) =>
    `<td align="center" style="padding:12px 6px;border:1px solid #e5e7eb;">` +
    `<div style="font-size:22px;font-weight:700;color:${color};">${value}</div>` +
    `<div style="font-size:12px;color:#6b7280;">${label}</div></td>`;

  const issueRows = issues
    .map(
      (d) =>
        `<tr>` +
        `<td style="padding:8px;border-bottom:1px solid #e5e7eb;white-space:nowrap;">${fmtDate(d.date)}</td>` +
        `<td style="padding:8px;border-bottom:1px solid #e5e7eb;">${d.checkIn ?? "—"}</td>` +
        `<td style="padding:8px;border-bottom:1px solid #e5e7eb;">${d.checkOut ?? "—"}</td>` +
        `<td style="padding:8px;border-bottom:1px solid #e5e7eb;">${flagsOf(d).map(badge).join("")}` +
        `${d.note ? `<div style="font-size:12px;color:#6b7280;margin-top:2px;">${esc(d.note)}</div>` : ""}</td>` +
        `</tr>`
    )
    .join("");

  const issuesBlock = issues.length
    ? `<h3 style="margin:24px 0 8px;font-size:15px;">Days that need your attention</h3>
       <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;">
         <tr style="background:#f9fafb;text-align:left;">
           <th style="padding:8px;">Date</th><th style="padding:8px;">Check-in</th>
           <th style="padding:8px;">Check-out</th><th style="padding:8px;">Status</th>
         </tr>${issueRows}
       </table>`
    : `<p style="margin:24px 0;padding:12px;background:#ecfdf5;color:#065f46;border-radius:6px;">
         No issues this month. Thank you for your consistency!</p>`;

  const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">
    <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px;">
      <tr><td style="padding:24px 28px;border-bottom:1px solid #e5e7eb;">
        <div style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:1px;">Monthly Attendance Report</div>
        <div style="font-size:22px;font-weight:700;margin-top:4px;">${monthLabel}</div>
      </td></tr>
      <tr><td style="padding:24px 28px;font-size:14px;line-height:1.5;">
        <p style="margin:0 0 16px;">Hi ${esc(name)},</p>
        <p style="margin:0 0 16px;">Here is your attendance summary for ${monthLabel}
           (${workingDays} working days).</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>
          ${stat("Days attended", summary.present, "#065f46")}
          ${stat("Late", summary.late, "#92400e")}
          ${stat("Absent", summary.absent, "#991b1b")}
          ${stat("Leave", summary.leave ?? 0, "#5b21b6")}
          ${stat("Short leave", summary.shortLeave, "#1e40af")}
          ${stat("Warnings", summary.warning, "#9a3412")}
        </tr></table>
        ${issuesBlock}
        <p style="margin:24px 0 0;font-size:12px;color:#6b7280;line-height:1.6;">
          <strong>How this is calculated:</strong> Late = check-in after ${rules.lateAfter}.
          Short leave = arrival between ${rules.shortLeaveArrivalFrom} and ${rules.shortLeaveArrivalUntil},
          or check-out before ${rules.earlyCheckoutBefore}.
          Warning = a check-in or check-out is missing.
          Absent = no attendance recorded on a working day.
          Leave = an absence you informed us about.
        </p>
        <p style="margin:16px 0 0;font-size:13px;">If you think any entry is incorrect, please let HR know.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  const text = [
    `Hi ${name},`,
    ``,
    `Attendance summary for ${monthLabel} (${workingDays} working days):`,
    `Days attended: ${summary.present} | Late: ${summary.late} | Absent: ${summary.absent} | Short leave: ${summary.shortLeave} | Warnings: ${summary.warning}`,
    ``,
    issues.length
      ? `Days that need your attention:\n` +
        issues
          .map(
            (d) =>
              `- ${fmtDate(d.date)}: in ${d.checkIn ?? "—"}, out ${d.checkOut ?? "—"} (${flagsOf(d)
                .map((s) => STATUS_STYLE[s].label)
                .join(", ")}${d.note ? `; ${d.note}` : ""})`
          )
          .join("\n")
      : `No issues this month. Thank you!`,
    ``,
    `If you think any entry is incorrect, please let HR know.`,
  ].join("\n");

  return { subject, html, text };
}