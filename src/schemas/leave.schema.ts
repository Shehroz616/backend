import { z } from "zod";
import { objectIdSchema } from "./employee.schema";

const DAY_MS = 86_400_000;
const toMs = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const isRealDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine(isRealDate, "Not a real date");

const note = z.string().trim().max(300).optional();

type Range = { startDate: string; endDate?: string };
const endNotBeforeStart = (v: Range) => !v.endDate || v.endDate >= v.startDate;
const notTooLong = (v: Range) => !v.endDate || (toMs(v.endDate) - toMs(v.startDate)) / DAY_MS < 62;

export const createLeaveSchema = z
  .object({ employee: objectIdSchema, startDate: dateStr, endDate: dateStr.optional(), note })
  .refine(endNotBeforeStart, { message: "End date can't be before the start date", path: ["endDate"] })
  .refine(notTooLong, { message: "A leave can be at most 62 days", path: ["endDate"] });

export const updateLeaveSchema = z
  .object({ startDate: dateStr, endDate: dateStr, note })
  .refine(endNotBeforeStart, { message: "End date can't be before the start date", path: ["endDate"] })
  .refine(notTooLong, { message: "A leave can be at most 62 days", path: ["endDate"] });

export const leaveStatusSchema = z.object({ status: z.enum(["pending", "approved", "rejected"]) });
export const listLeavesQuerySchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});

export type CreateLeaveInput = z.infer<typeof createLeaveSchema>;
export type UpdateLeaveInput = z.infer<typeof updateLeaveSchema>;
export const syncSlackBodySchema = z.object({ days: z.number().int().min(1).max(365).optional() }).default({});
export type SyncSlackInput = z.infer<typeof syncSlackBodySchema>;