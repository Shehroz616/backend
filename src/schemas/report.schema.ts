import { z } from "zod";
import { objectIdSchema } from "./employee.schema";

export const createReportBodySchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
});

// body may be empty: no employeeIds = everyone who hasn't been emailed yet
export const sendEmailsBodySchema = z
  .object({ employeeIds: z.array(objectIdSchema).min(1).optional() })
  .default({});

export const reportEmployeeParamsSchema = z.object({
  id: objectIdSchema,
  employeeId: objectIdSchema,
});

export type CreateReportInput = z.infer<typeof createReportBodySchema>;
export type SendEmailsInput = z.infer<typeof sendEmailsBodySchema>;