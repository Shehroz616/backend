import { WebClient } from "@slack/web-api";
import { env } from "../config/env";
import { Employee } from "../models/Employee";
import { ReportPost } from "../models/ReportPost";
import { ReportCheck } from "./attendanceEngine.service";
import { SlackMessage, fetchHistory, localDate, resolveSlackEmails, toApiError } from "./slack.service";

export const isReportChannelConfigured = () => !!(env.SLACK_BOT_TOKEN && env.SLACK_REPORT_CHANNEL_ID);

// A report may be text, an image or a file: only "who posted" matters, never what was written.
const isPoster = (m: SlackMessage) =>
  !!m.user && !m.bot_id && (!m.subtype || m.subtype === "file_share" || m.subtype === "thread_broadcast");

export interface FoundPost {
  employeeId: string;
  date: string;
  ts: string;
}

/** Pure step: which employee posted on which day (first message of the day wins). */
export function collectPosts(
  messages: SlackMessage[],
  opts: {
    from: string;
    to: string;
    timeZone: string;
    emailOf: (userId: string) => string | undefined;
    employeeIdByEmail: Map<string, string>;
  }
) {
  const found = new Map<string, FoundPost>();
  const unmatchedUsers = new Set<string>();

  for (const m of messages) {
    if (!isPoster(m)) continue;
    const date = localDate(m.ts, opts.timeZone);
    if (date < opts.from || date > opts.to) continue;

    const email = opts.emailOf(m.user!);
    const employeeId = email ? opts.employeeIdByEmail.get(email) : undefined;
    if (!employeeId) {
      unmatchedUsers.add(m.user!);
      continue;
    }
    const key = `${employeeId}|${date}`;
    const prev = found.get(key);
    if (!prev || m.ts < prev.ts) found.set(key, { employeeId, date, ts: m.ts });
  }
  return { posts: [...found.values()], unmatchedUsers: unmatchedUsers.size };
}

/** Reads the daily-report channel for [from, to] and records who posted on which day. */
export async function syncReportPosts(from: string, to: string) {
  const client = new WebClient(env.SLACK_BOT_TOKEN);
  const channel = env.SLACK_REPORT_CHANNEL_ID as string;
  const PAD = 36 * 3_600_000; // extra margin around the dates, so timezone edges are never cut off
  const messages = await fetchHistory(
    client,
    channel,
    Date.parse(`${from}T00:00:00Z`) - PAD,
    Date.parse(`${to}T00:00:00Z`) + 24 * 3_600_000 + PAD
  );

  const userIds = [...new Set(messages.filter(isPoster).map((m) => m.user!))];
  const emails = await resolveSlackEmails(client, userIds);
  const employees = await Employee.find().select("email");
  const employeeIdByEmail = new Map(employees.map((e) => [e.email.toLowerCase(), String(e._id)]));

  const { posts, unmatchedUsers } = collectPosts(messages, {
    from,
    to,
    timeZone: env.TIMEZONE,
    emailOf: (id) => emails.get(id),
    employeeIdByEmail,
  });

  if (posts.length > 0) {
    await ReportPost.bulkWrite(
      posts.map((p) => ({
        updateOne: {
          filter: { employee: p.employeeId, date: p.date },
          update: { $setOnInsert: { source: "slack", ts: p.ts } },
          upsert: true,
        },
      }))
    );
  }
  return { scanned: messages.length, recorded: posts.length, unmatchedUsers };
}

/** Saved posts for [from, to], shaped for the attendance engine. */
export async function loadReportCheck(from: string, to: string): Promise<ReportCheck> {
  const rows = await ReportPost.find({ date: { $gte: from, $lte: to } }).select("employee date source").lean();
  const posts = new Map<string, Set<string>>();
  const covered = new Set<string>();
  for (const r of rows) {
    const id = String(r.employee);
    const set = posts.get(id) ?? new Set<string>();
    set.add(r.date);
    posts.set(id, set);
    // only real Slack posts show that the channel was in use that day; a manual "excuse" must not
    // turn a day nobody posted on into a day everybody is judged on
    if (r.source === "slack") covered.add(r.date);
  }
  return { posts, covered };
}

/**
 * Refreshes the data from Slack (if the channel is set up) and loads it.
 * Never throws: when Slack can't be read, the report is still made and says so in `notices`.
 */
export async function prepareReportCheck(from: string, to: string) {
  const notices: string[] = [];
  if (isReportChannelConfigured()) {
    try {
      const r = await syncReportPosts(from, to);
      if (r.recorded === 0) {
        notices.push(
          "The daily-report channel had no posts from employees for these dates, so the missing-report rule was not applied."
        );
      }
      if (r.unmatchedUsers > 0) {
        notices.push(
          `${r.unmatchedUsers} Slack user(s) posting in the daily-report channel don't match any employee email, so their posts were not counted.`
        );
      }
    } catch (err) {
      notices.push(`The daily-report check couldn't read Slack (${toApiError(err).message}). Posts saved earlier were used, if any.`);
    }
  }
  return { check: await loadReportCheck(from, to), notices };
}