export interface DateRange {
  start: string; // "YYYY-MM-DD"
  end: string; // inclusive
}

export type ParsedMessage =
  | { kind: "leave"; ranges: DateRange[]; uncertain: boolean }
  // `reason` is set when the message is worth showing to the admin (cancellations, half days...)
  | { kind: "ignored"; reason?: string };

/* ------------------------------ date helpers ------------------------------ */

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const parts = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return { y, m, d };
};
const toUtc = (s: string) => {
  const { y, m, d } = parts(s);
  return Date.UTC(y, m - 1, d);
};
const addDays = (s: string, n: number) => new Date(toUtc(s) + n * DAY_MS).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / DAY_MS); // b - a
const weekdayOf = (s: string) => new Date(toUtc(s)).getUTCDay();
const isReal = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const onOrAfter = (from: string, wd: number) => addDays(from, (wd - weekdayOf(from) + 7) % 7);
const strictlyAfter = (from: string, wd: number) => addDays(from, ((wd - weekdayOf(from) + 6) % 7) + 1);

const MONTH_NAMES = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec";
const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};
// "sat" and "sun" are left out on purpose: they are ordinary words and weekends are off days anyway
const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6,
};
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

/** "5 oct" / "oct 5" without a year: use the posting year, or next year if that would be far in the past. */
function resolveDayMonth(day: number, month: number, year: number | undefined, posted: string): string | null {
  if (year !== undefined) {
    const y = year < 100 ? 2000 + year : year;
    return isReal(y, month, day) ? fmt(y, month, day) : null;
  }
  const py = parts(posted).y;
  if (!isReal(py, month, day)) return null;
  const candidate = fmt(py, month, day);
  if (diffDays(candidate, posted) > 90 && isReal(py + 1, month, day)) return fmt(py + 1, month, day);
  return candidate;
}

/* ------------------------------ text helpers ------------------------------ */

function clean(raw: string): string {
  return raw
    .replace(/<![^>]*>/g, " ") // <!channel>, <!here>
    .replace(/<@[^>]*>/g, " ") // <@U123> mentions
    .replace(/<#[^>]*>/g, " ") // <#C123|channel>
    .replace(/<https?:[^>]*>/g, " ") // links
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/:[a-z0-9_+-]+:/g, " ") // :emoji:
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const INTENT =
  /\b(leaves?|days? off|off (?:today|tomorrow|tmrw|on|from)|sick|unwell|ill|fever|flu|not feeling well|not well|vacation|holiday|absent|chutti|chuti|chhutti|not coming|(?:won'?t|wont|will not|cant|can'?t|cannot|unable to) (?:be )?(?:coming|come|available|in|there|able to come|make it))\b/;
const CANCEL = /\b(cancel(?:l?ed)?|call(?:ed)? off|not (?:taking|on) (?:a )?leave|no longer|withdraw|revoke)\b/;
const PARTIAL =
  /\b(short leave|half[- ]?day|half leave|early leave|leave early|leaving early|leave (?:the )?office|will be late|coming late|come late|running late|late (?:today|tomorrow)|wfh|work(?:ing)? from home|remote(?:ly)?)\b/;
const VAGUE = /\b(next week|this week|few days|couple of days|rest of the week|whole week|a week|week|month)\b/;
const RETURNING = /(?:back|return(?:ing)?|rejoin(?:ing)?|join(?:ing)?|resum(?:e|ing)|report(?:ing)?)\s+(?:to (?:work|office)\s+)?(?:on|by|from|in|at)?\s*$/;
const CONNECTOR = /^\s*(?:to|till|until|through|thru|up to|upto|-|–|—)\s*$/;
const TILL = /(?:till|until|upto|up to|through|thru)\s*$/;

const ORD = "(?:st|nd|rd|th)?";
const SEP = "(?:to|till|until|through|thru|-|–|—)";
const R1 = new RegExp(`\\b(\\d{1,2})${ORD}\\s*${SEP}\\s*(\\d{1,2})${ORD}\\s+(?:of\\s+)?(${MONTH_NAMES})\\b(?:,?\\s+(\\d{4}))?`, "g");
const R2 = new RegExp(`\\b(${MONTH_NAMES})\\s+(\\d{1,2})${ORD}\\s*${SEP}\\s*(\\d{1,2})${ORD}\\b(?:,?\\s+(\\d{4}))?`, "g");
const M1 = new RegExp(`\\b(\\d{1,2})${ORD}\\s+(?:of\\s+)?(${MONTH_NAMES})\\b(?:,?\\s+(\\d{4}))?`, "g");
const M2 = new RegExp(`\\b(${MONTH_NAMES})\\s+(\\d{1,2})${ORD}\\b(?:,?\\s+(\\d{4}))?`, "g");
const M3 = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
const M3B = /\b(\d{1,2})-(\d{1,2})-(\d{4}|\d{2})\b/g;
const M4 = /\b(\d{1,2})(?:st|nd|rd|th)\b/g;
const REL2 = /\bday after (?:tomorrow|tmrw|tmr)\b/g;
const REL = /\b(today|tomorrow|tomorow|tommorow|tmrw|tmr|yesterday|aaj|kal)\b/g;
const WD = new RegExp(`\\b(?:(next|this|coming)\\s+)?(${Object.keys(WEEKDAYS).join("|")})\\b`, "g");

interface Item {
  start: number;
  end: number;
  date?: string;
  range?: DateRange;
  weekday?: number;
  uncertain?: boolean;
}

/** Finds every match of `re` in `masked`, records it as an item, and blanks it out so later patterns skip it. */
function scan(
  masked: string,
  re: RegExp,
  make: (m: RegExpMatchArray) => Omit<Item, "start" | "end"> | null,
  items: Item[]
): string {
  let out = masked;
  for (const m of masked.matchAll(re)) {
    const made = make(m);
    if (!made) continue;
    const start = m.index ?? 0;
    const end = start + m[0].length;
    items.push({ start, end, ...made });
    out = out.slice(0, start) + " ".repeat(m[0].length) + out.slice(end);
  }
  return out;
}

/* --------------------------------- parser --------------------------------- */

/**
 * Reads one Slack message and works out which days it announces as leave.
 * `posted` is the calendar day the message was sent ("YYYY-MM-DD", in the company's timezone).
 * Everything goes through human review afterwards, so when in doubt we guess and flag `uncertain`.
 */
export function parseLeaveMessage(raw: string, posted: string): ParsedMessage {
  const text = clean(raw);
  if (!INTENT.test(text)) return { kind: "ignored" };
  if (CANCEL.test(text)) {
    return { kind: "ignored", reason: "Looks like a cancellation. Reject the earlier leave if it was already imported." };
  }
  if (PARTIAL.test(text)) {
    return { kind: "ignored", reason: "Short leave, half day or late-arrival notice, not a full-day leave." };
  }

  let uncertain = false;
  const items: Item[] = [];
  const P = parts(posted);
  let masked = text;

  // 1) ranges that share a month: "12-14 oct", "5 to 7 november", "oct 12 to 14"
  masked = scan(masked, R1, (m) => {
    const month = MONTHS[m[3]];
    const start = resolveDayMonth(+m[1], month, m[4] ? +m[4] : undefined, posted);
    if (!start) return null;
    const end = fmt(parts(start).y, month, +m[2]);
    return isReal(parts(start).y, month, +m[2]) ? { range: { start, end } } : null;
  }, items);
  masked = scan(masked, R2, (m) => {
    const month = MONTHS[m[1]];
    const start = resolveDayMonth(+m[2], month, m[4] ? +m[4] : undefined, posted);
    if (!start) return null;
    const end = fmt(parts(start).y, month, +m[3]);
    return isReal(parts(start).y, month, +m[3]) ? { range: { start, end } } : null;
  }, items);

  // 2) single dates, most specific pattern first
  masked = scan(masked, M1, (m) => {
    const date = resolveDayMonth(+m[1], MONTHS[m[2]], m[3] ? +m[3] : undefined, posted);
    return date ? { date } : null;
  }, items);
  masked = scan(masked, M2, (m) => {
    const date = resolveDayMonth(+m[2], MONTHS[m[1]], m[3] ? +m[3] : undefined, posted);
    return date ? { date } : null;
  }, items);
  masked = scan(masked, M3, (m) => {
    const date = resolveDayMonth(+m[1], +m[2], m[3] ? +m[3] : undefined, posted); // day-first: 15/10
    return date ? { date } : null;
  }, items);
  masked = scan(masked, M3B, (m) => {
    const date = resolveDayMonth(+m[1], +m[2], +m[3], posted);
    return date ? { date } : null;
  }, items);
  masked = scan(masked, M4, (m) => {
    // "on the 15th": this month, or next month if that day has already passed
    const day = +m[1];
    let { y, m: mo } = P;
    const passed = day < P.d;
    if (passed) {
      mo += 1;
      if (mo > 12) {
        mo = 1;
        y += 1;
      }
    }
    return isReal(y, mo, day) ? { date: fmt(y, mo, day), uncertain: passed } : null;
  }, items);
  masked = scan(masked, REL2, () => ({ date: addDays(posted, 2) }), items);
  masked = scan(masked, REL, (m) => {
    const w = m[1];
    if (w === "yesterday") return { date: addDays(posted, -1) };
    if (w === "today" || w === "aaj") return { date: posted };
    return { date: addDays(posted, 1), uncertain: w === "kal" }; // "kal" can also mean yesterday in Urdu
  }, items);
  masked = scan(masked, WD, (m) => {
    const wd = WEEKDAYS[m[2]];
    const date = m[1] === "next" ? strictlyAfter(posted, wd) : onOrAfter(posted, wd);
    return { date, weekday: wd };
  }, items);
  void masked;

  items.sort((a, b) => a.start - b.start);
  if (items.some((i) => i.uncertain)) uncertain = true;

  // 3) dates that are about coming BACK ("back on monday") are not leave days
  const returns: string[] = [];
  const used: Item[] = [];
  for (const it of items) {
    const before = text.slice(Math.max(0, it.start - 30), it.start);
    if (!it.range && RETURNING.test(before)) returns.push(it.date!);
    else used.push(it);
  }

  // "monday and wednesday": the later weekday follows the earlier one, never the other way round
  for (let i = 1; i < used.length; i++) {
    const prev = used[i - 1];
    const it = used[i];
    if (it.weekday !== undefined && prev.weekday !== undefined && it.date! < prev.date!) {
      it.date = strictlyAfter(prev.date!, it.weekday);
    }
  }

  // 4) join "X to Y" / "till X" into ranges, keep other dates as single days
  let ranges: DateRange[] = [];
  for (let i = 0; i < used.length; i++) {
    const it = used[i];
    if (it.range) {
      ranges.push(it.range);
      continue;
    }
    const next = used[i + 1];
    if (next && !next.range && CONNECTOR.test(text.slice(it.end, next.start))) {
      const start = it.date!;
      // "monday to wednesday": the second weekday is the first one on/after the start
      const end = next.weekday !== undefined ? onOrAfter(start, next.weekday) : next.date!;
      ranges.push({ start, end });
      i++;
      continue;
    }
    if (TILL.test(text.slice(Math.max(0, it.start - 12), it.start)) && it.date! >= posted) {
      ranges.push({ start: posted, end: it.date! }); // "on leave till friday"
      continue;
    }
    ranges.push({ start: it.date!, end: it.date! });
  }

  // 5) "back on monday" or "for 3 days" can give the end of a single-day leave
  const singleStart = ranges.length === 0 ? posted : ranges.length === 1 && ranges[0].start === ranges[0].end ? ranges[0].start : null;
  if (singleStart && returns.length) {
    const end = addDays(returns[0], -1);
    if (end >= singleStart) ranges = [{ start: singleStart, end }];
  } else if (singleStart) {
    const dur = text.match(/\b(\d{1,2}|one|two|three|four|five|six|seven)\s*[- ]?\s*days?\b(?!\s+ago)/);
    if (dur) {
      const n = NUMBER_WORDS[dur[1]] ?? Number(dur[1]);
      if (n >= 2 && n <= 31) ranges = [{ start: singleStart, end: addDays(singleStart, n - 1) }];
    }
  }

  if (ranges.length === 0) {
    ranges = [{ start: posted, end: posted }]; // "I'm on leave" with no date means today
    if (VAGUE.test(text)) uncertain = true; // "next week", "a few days": we can't tell which days
  }

  // 6) tidy up: fix reversed ranges, cap the length, merge touching ranges
  ranges = ranges.map((r) => {
    let { start, end } = r;
    if (end < start) {
      [start, end] = [end, start];
      uncertain = true;
    }
    if (diffDays(start, end) > 61) {
      end = addDays(start, 61);
      uncertain = true;
    }
    return { start, end };
  });
  ranges.sort((a, b) => a.start.localeCompare(b.start));
  const merged: DateRange[] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start <= addDays(last.end, 1)) last.end = r.end > last.end ? r.end : last.end;
    else merged.push({ ...r });
  }

  return { kind: "leave", ranges: merged, uncertain };
}