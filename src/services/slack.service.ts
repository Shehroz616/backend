import { WebClient } from "@slack/web-api";
import { env } from "../config/env";
import { Employee } from "../models/Employee";
import { Leave } from "../models/Leave";
import { ApiError } from "../utils/ApiError";
import { parseLeaveMessage } from "./leaveParser.service";

export interface SlackMessage {
  ts: string;
  user?: string;
  text?: string;
  subtype?: string;
  bot_id?: string;
}

export interface LeaveDraft {
  employeeId: string;
  startDate: string;
  endDate: string;
  note?: string;
  slack: { key: string; userId: string; channelId: string; ts: string; text: string; postedOn: string };
}

export interface SkippedMessage {
  postedOn: string;
  text: string;
  reason: string;
}

export interface SyncResult {
  scanned: number; // messages read from the channel
  imported: number; // new pending leaves created
  alreadyImported: number; // same message was imported before
  alreadyCovered: number; // an existing leave already covers those days
  ignored: number; // normal chat that isn't about leave
  skipped: SkippedMessage[]; // leave-related messages that need a human look
}

const UNCERTAIN_NOTE = "⚠ Dates guessed, please check the message";

export const isSlackConfigured = () => !!(env.SLACK_BOT_TOKEN && env.SLACK_LEAVE_CHANNEL_ID);

/** Slack timestamps look like "1700000000.000200" (UTC seconds). Returns the calendar day in `timeZone`. */
export function localDate(ts: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(parseFloat(ts) * 1000)
  );
}

export const isUserMessage = (m: SlackMessage) => !!m.user && !!m.text && !m.bot_id && !m.subtype;

/** Pure step: turns channel messages into leave drafts (no database or Slack calls). */
export function draftLeaves(
  messages: SlackMessage[],
  opts: {
    channelId: string;
    timeZone: string;
    emailOf: (userId: string) => string | undefined;
    employeeIdByEmail: Map<string, string>;
  }
) {
  const drafts: LeaveDraft[] = [];
  const skipped: SkippedMessage[] = [];
  let ignored = 0;

  for (const m of messages) {
    if (!isUserMessage(m)) continue;
    const text = m.text!;
    const postedOn = localDate(m.ts, opts.timeZone);
    const parsed = parseLeaveMessage(text, postedOn);

    if (parsed.kind === "ignored") {
      if (parsed.reason) skipped.push({ postedOn, text, reason: parsed.reason });
      else ignored++;
      continue;
    }

    const email = opts.emailOf(m.user!);
    const employeeId = email ? opts.employeeIdByEmail.get(email) : undefined;
    if (!employeeId) {
      skipped.push({
        postedOn,
        text,
        reason: email ? `No employee has the email ${email}.` : "Couldn't read this Slack user's email.",
      });
      continue;
    }

    for (const r of parsed.ranges) {
      drafts.push({
        employeeId,
        startDate: r.start,
        endDate: r.end,
        note: parsed.uncertain ? UNCERTAIN_NOTE : undefined,
        slack: {
          key: `${opts.channelId}:${m.ts}:${r.start}`,
          userId: m.user!,
          channelId: opts.channelId,
          ts: m.ts,
          text,
          postedOn,
        },
      });
    }
  }
  return { drafts, skipped, ignored };
}

export async function fetchHistory(
  client: WebClient,
  channel: string,
  oldestMs: number,
  latestMs?: number
): Promise<SlackMessage[]> {
  const out: SlackMessage[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 30; page++) {
    const res = await client.conversations.history({
      channel,
      oldest: String(oldestMs / 1000),
      ...(latestMs ? { latest: String(latestMs / 1000) } : {}),
      limit: 200,
      cursor,
    });
    out.push(...((res.messages ?? []) as unknown as SlackMessage[]));
    cursor = res.response_metadata?.next_cursor || undefined;
    if (!res.has_more || !cursor) break;
  }
  return out;
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const data = (err as { data?: { error?: string; needed?: string } })?.data;
  switch (data?.error) {
    case "invalid_auth":
    case "not_authed":
    case "token_revoked":
    case "account_inactive":
      return new ApiError(502, "Slack rejected the bot token. Check SLACK_BOT_TOKEN in the backend .env.");
    case "channel_not_found":
      return new ApiError(502, "Slack can't find that channel. Check SLACK_LEAVE_CHANNEL_ID in the backend .env.");
    case "not_in_channel":
      return new ApiError(502, "The bot isn't in the leave channel yet. In Slack, open the channel and type /invite @YourBotName.");
    case "missing_scope":
      return new ApiError(
        502,
        `The Slack app is missing a permission${data.needed ? ` (${data.needed})` : ""}. Add it under OAuth & Permissions, then reinstall the app.`
      );
    default:
      return new ApiError(502, `Slack error: ${data?.error ?? (err instanceof Error ? err.message : "unknown error")}`);
  }
}

/** Slack user id -> lower-case email, for the given users. */
export async function resolveSlackEmails(client: WebClient, userIds: string[]): Promise<Map<string, string>> {
  const emails = new Map<string, string>();
  for (const id of userIds) {
    try {
      const res = await client.users.info({ user: id });
      const email = res.user?.profile?.email;
      if (email) emails.set(id, email.toLowerCase());
    } catch (err) {
      if ((err as { data?: { error?: string } })?.data?.error !== "user_not_found") throw err;
    }
  }
  return emails;
}

let syncing = false;

/** Reads the leave channel and creates PENDING leaves for a human to approve or reject. */
export async function syncLeavesFromSlack(days: number): Promise<SyncResult> {
  if (!isSlackConfigured()) {
    throw new ApiError(400, "Slack isn't set up yet. Add SLACK_BOT_TOKEN and SLACK_LEAVE_CHANNEL_ID to the backend .env and restart.");
  }
  if (syncing) throw new ApiError(409, "A Slack sync is already running");
  syncing = true;

  try {
    const client = new WebClient(env.SLACK_BOT_TOKEN);
    const channelId = env.SLACK_LEAVE_CHANNEL_ID as string;
    const messages = await fetchHistory(client, channelId, Date.now() - days * 86_400_000);

    // who wrote the messages? Slack user id -> email
    const emails = new Map<string, string>();
    for (const id of new Set(messages.filter(isUserMessage).map((m) => m.user!))) {
      try {
        const res = await client.users.info({ user: id });
        const email = res.user?.profile?.email;
        if (email) emails.set(id, email.toLowerCase());
      } catch (err) {
        if ((err as { data?: { error?: string } })?.data?.error !== "user_not_found") throw err;
      }
    }

    const employees = await Employee.find().select("email");
    const employeeIdByEmail = new Map(employees.map((e) => [e.email.toLowerCase(), String(e._id)]));

    const { drafts, skipped, ignored } = draftLeaves(messages, {
      channelId,
      timeZone: env.TIMEZONE,
      emailOf: (id) => emails.get(id),
      employeeIdByEmail,
    });

    // don't import the same message twice, and don't add what an existing leave already covers
    const existingKeys = new Set(
      (await Leave.find({ "slack.key": { $in: drafts.map((d) => d.slack.key) } }).select("slack.key").lean()).map(
        (l) => l.slack?.key
      )
    );
    const existing = (
      await Leave.find({
        employee: { $in: [...new Set(drafts.map((d) => d.employeeId))] },
        status: { $ne: "rejected" },
      })
        .select("employee startDate endDate")
        .lean()
    ).map((l) => ({ employee: String(l.employee), startDate: l.startDate, endDate: l.endDate }));

    const fresh: LeaveDraft[] = [];
    let alreadyImported = 0;
    let alreadyCovered = 0;
    for (const d of drafts) {
      if (existingKeys.has(d.slack.key)) alreadyImported++;
      else if (existing.some((l) => l.employee === d.employeeId && l.startDate <= d.startDate && l.endDate >= d.endDate)) {
        alreadyCovered++;
      } else {
        fresh.push(d);
        existing.push({ employee: d.employeeId, startDate: d.startDate, endDate: d.endDate });
      }
    }

    if (fresh.length > 0) {
      try {
        await Leave.insertMany(
          fresh.map((d) => ({
            employee: d.employeeId,
            startDate: d.startDate,
            endDate: d.endDate,
            status: "pending",
            source: "slack",
            note: d.note,
            slack: d.slack,
          })),
          { ordered: false }
        );
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err; // duplicates from a double sync are fine
      }
    }

    return { scanned: messages.length, imported: fresh.length, alreadyImported, alreadyCovered, ignored, skipped };
  } catch (err) {
    throw toApiError(err);
  } finally {
    syncing = false;
  }
}