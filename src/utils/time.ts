const TIME_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;

// "10:50 18:02\n--:-- --:--" -> ["10:50", "18:02"]  ("--:--" means no punch and never matches)
export function extractTimes(cell: unknown): string[] {
  const times: string[] = [];
  for (const m of String(cell ?? "").matchAll(TIME_RE)) {
    times.push(`${m[1].padStart(2, "0")}:${m[2]}`);
  }
  return times;
}

export const toMinutes = (t: string): number => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

export const isAfter = (a: string, b: string) => toMinutes(a) > toMinutes(b);
export const isBefore = (a: string, b: string) => toMinutes(a) < toMinutes(b);
export const isAtOrAfter = (a: string, b: string) => toMinutes(a) >= toMinutes(b);

// 0 = Sunday ... 6 = Saturday, for a "YYYY-MM-DD" string (no timezone surprises)
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}