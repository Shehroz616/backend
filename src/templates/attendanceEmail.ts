import {
  CreditRules,
  DEFAULT_CREDITS,
  DayResult,
  DayStatus,
  Rules,
  Summary,
  creditsForDay,
  creditsUsed,
} from "../services/attendanceEngine.service";

interface EmailInput {
  name: string;
  month: number;
  year: number;
  // reports saved before leave / no-report / credits existed lack some fields; defaults are used for those
  summary: Omit<Summary, "leave" | "noReport"> & { leave?: number; noReport?: number };
  days: DayResult[];
  rules: Omit<Rules, "credits"> & { credits?: Partial<CreditRules> };
}

type FlagStatus = Exclude<DayStatus, "present" | "off">;

const STATUS_STYLE: Record<FlagStatus, { label: string; color: string; bg: string }> = {
  late: { label: "Late", color: "#92400e", bg: "#fef3c7" },
  absent: { label: "Absent", color: "#991b1b", bg: "#fee2e2" },
  leave: { label: "Leave", color: "#5b21b6", bg: "#ede9fe" },
  warning: { label: "Warning", color: "#9a3412", bg: "#ffedd5" },
  short_leave: { label: "Short leave", color: "#1e40af", bg: "#dbeafe" },
  no_report: { label: "No report", color: "#9d174d", bg: "#fce7f3" },
};

// the order credits are listed in, with the setting each one is charged from
const BREAKDOWN: { status: FlagStatus; label: string; key: keyof CreditRules }[] = [
  { status: "late", label: "Late", key: "late" },
  { status: "short_leave", label: "Short leave", key: "shortLeave" },
  { status: "absent", label: "Absent", key: "absent" },
  { status: "leave", label: "Leave", key: "leave" },
  { status: "no_report", label: "No daily report", key: "noReport" },
  { status: "warning", label: "Warning", key: "warning" },
];

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// 3 -> "3", 2.5 -> "2.5", -23 -> "−23" (a real minus sign, easier to read than a hyphen)
const num = (n: number) => String(Math.round(n * 100) / 100);
const signed = (n: number) => (n < 0 ? `−${num(Math.abs(n))}` : num(n));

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
  const leaveDays = summary.leave ?? 0;
  const workingDays = summary.present + summary.absent + leaveDays;

  // ----- credits (calculated from the days, so it always matches the Excel report) -----
  const credits: CreditRules = { ...DEFAULT_CREDITS, ...(rules.credits ?? {}) };
  const used = creditsUsed(days, credits);
  const left = Math.round((credits.total - used) * 100) / 100;
  const lines = BREAKDOWN.map((b) => {
    const count = days.filter((d) => d.statuses.includes(b.status)).length;
    return { ...b, count, cost: Math.round(count * credits[b.key] * 100) / 100 };
  }).filter((l) => l.count > 0 && l.cost > 0);
  const over = left < 0;

  const stat = (label: string, value: number, color: string) =>
    `<td align="center" style="padding:12px 6px;border:1px solid #e5e7eb;">` +
    `<div style="font-size:22px;font-weight:700;color:${color};">${value}</div>` +
    `<div style="font-size:12px;color:#6b7280;">${label}</div></td>`;

  const creditsBlock = `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0;border:1px solid ${over ? "#fecaca" : "#bbf7d0"};background:${over ? "#fef2f2" : "#f0fdf4"};border-radius:6px;">
      <tr><td style="padding:16px 18px;">
        <div style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:1px;">Your credits this month</div>
        <div style="margin-top:6px;">
          <span style="font-size:30px;font-weight:700;color:${over ? "#991b1b" : "#065f46"};">${signed(left)}</span>
          <span style="font-size:14px;color:#374151;"> left of ${num(credits.total)}</span>
        </div>
        ${over ? `<div style="margin-top:4px;font-size:13px;color:#991b1b;font-weight:600;">You are ${num(Math.abs(left))} credit${Math.abs(left) === 1 ? "" : "s"} over the limit.</div>` : ""}
        ${
          lines.length
            ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;font-size:13px;border-top:1px solid ${over ? "#fecaca" : "#bbf7d0"};">
                ${lines
                  .map(
                    (l) =>
                      `<tr><td style="padding:6px 0;color:#374151;">${l.label} × ${l.count}</td>` +
                      `<td align="right" style="padding:6px 0;color:#374151;">−${num(l.cost)}</td></tr>`
                  )
                  .join("")}
                <tr><td style="padding:8px 0 0;font-weight:700;border-top:1px solid ${over ? "#fecaca" : "#bbf7d0"};">Total used</td>
                    <td align="right" style="padding:8px 0 0;font-weight:700;border-top:1px solid ${over ? "#fecaca" : "#bbf7d0"};">−${num(used)}</td></tr>
              </table>`
            : `<div style="margin-top:8px;font-size:13px;color:#065f46;">You didn't lose any credits this month.</div>`
        }
      </td></tr>
    </table>`;

  const issueRows = issues
    .map((d) => {
      const cost = creditsForDay(d.statuses, credits);
      return (
        `<tr>` +
        `<td style="padding:8px;border-bottom:1px solid #e5e7eb;white-space:nowrap;">${fmtDate(d.date)}</td>` +
        `<td style="padding:8px;border-bottom:1px solid #e5e7eb;">${d.checkIn ?? "—"}</td>` +
        `<td style="padding:8px;border-bottom:1px solid #e5e7eb;">${d.checkOut ?? "—"}</td>` +
        `<td style="padding:8px;border-bottom:1px solid #e5e7eb;">${flagsOf(d).map(badge).join(" ")}` +
        `${d.note ? `<div style="font-size:12px;color:#6b7280;margin-top:2px;">${esc(d.note)}</div>` : ""}</td>` +
        `<td align="right" style="padding:8px;border-bottom:1px solid #e5e7eb;white-space:nowrap;">${cost > 0 ? `−${num(cost)}` : "—"}</td>` +
        `</tr>`
      );
    })
    .join("");

  const issuesBlock = issues.length
    ? `<h3 style="margin:24px 0 8px;font-size:15px;">Days that need your attention</h3>
       <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;">
         <tr style="background:#f9fafb;text-align:left;">
           <th style="padding:8px;">Date</th><th style="padding:8px;">Check-in</th>
           <th style="padding:8px;">Check-out</th><th style="padding:8px;">Status</th>
           <th style="padding:8px;text-align:right;">Credits</th>
         </tr>${issueRows}
       </table>`
    : `<p style="margin:24px 0 0;padding:12px;background:#ecfdf5;color:#065f46;border-radius:6px;">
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
          ${stat("Leave", leaveDays, "#5b21b6")}
          ${stat("Short leave", summary.shortLeave, "#1e40af")}
          ${stat("Warnings", summary.warning, "#9a3412")}
        </tr></table>
        ${creditsBlock}
        ${issuesBlock}
        <p style="margin:24px 0 0;font-size:12px;color:#6b7280;line-height:1.6;">
          <strong>How this is calculated:</strong> Late = check-in after ${rules.lateAfter}.
          Short leave = arrival between ${rules.shortLeaveArrivalFrom} and ${rules.shortLeaveArrivalUntil},
          or check-out before ${rules.earlyCheckoutBefore}.
          Warning = a check-in or check-out is missing.
          Absent = no attendance recorded on a working day.
          Leave = an absence you informed us about.
          No report = you attended but didn't post your daily report.
        </p>
        <p style="margin:8px 0 0;font-size:12px;color:#6b7280;line-height:1.6;">
          <strong>Credits:</strong> everyone starts each month with ${num(credits.total)}.
          Late −${num(credits.late)}, short leave −${num(credits.shortLeave)}, absent −${num(credits.absent)},
          leave −${num(credits.leave)}, no daily report −${num(credits.noReport)}, warning −${num(credits.warning)} (per day).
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
    `Days attended: ${summary.present} | Late: ${summary.late} | Absent: ${summary.absent} | Leave: ${leaveDays} | Short leave: ${summary.shortLeave} | Warnings: ${summary.warning}`,
    ``,
    `Your credits this month: ${signed(left)} left of ${num(credits.total)}${over ? ` (${num(Math.abs(left))} over the limit)` : ""}`,
    ...(lines.length
      ? [...lines.map((l) => `  ${l.label} × ${l.count}: −${num(l.cost)}`), `  Total used: −${num(used)}`]
      : [`  You didn't lose any credits this month.`]),
    ``,
    issues.length
      ? `Days that need your attention:\n` +
        issues
          .map((d) => {
            const cost = creditsForDay(d.statuses, credits);
            return `- ${fmtDate(d.date)}: in ${d.checkIn ?? "—"}, out ${d.checkOut ?? "—"} (${flagsOf(d)
              .map((s) => STATUS_STYLE[s].label)
              .join(", ")}${d.note ? `; ${d.note}` : ""})${cost > 0 ? ` [−${num(cost)} credit${cost === 1 ? "" : "s"}]` : ""}`;
          })
          .join("\n")
      : `No issues this month. Thank you!`,
    ``,
    `If you think any entry is incorrect, please let HR know.`,
  ].join("\n");

  return { subject, html, text };
}