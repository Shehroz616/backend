import { z } from "zod";
import { objectIdSchema } from "./employee.schema";

export const markReportSchema = z.object({
  employee: objectIdSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
});
export type MarkReportInput = z.infer<typeof markReportSchema>;