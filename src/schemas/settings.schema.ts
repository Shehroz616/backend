import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm (24-hour)");

export const settingsSchema = z
  .object({
    lateAfter: time,
    shortLeaveArrivalFrom: time,
    shortLeaveArrivalUntil: time,
    earlyCheckoutBefore: time,
    checkoutOnlyCutoff: time,
    weeklyOffDays: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
  })
  // zero-padded HH:mm strings compare correctly as plain strings
  .refine((s) => s.lateAfter <= s.shortLeaveArrivalFrom, {
    message: "Short leave start must be at or after the late time",
    path: ["shortLeaveArrivalFrom"],
  })
  .refine((s) => s.shortLeaveArrivalFrom < s.shortLeaveArrivalUntil, {
    message: "Short leave end must be after its start",
    path: ["shortLeaveArrivalUntil"],
  });

export type SettingsInput = z.infer<typeof settingsSchema>;