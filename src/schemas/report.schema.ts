import { z } from "zod";
import { objectIdSchema } from "./employee.schema";

// text fields sent alongside the uploaded Excel file
export const createReportBodySchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
});

// omit employeeIds to email everyone in the report
export const sendEmailsBodySchema = z.object({
  employeeIds: z.array(objectIdSchema).optional(),
});

export type CreateReportInput = z.infer<typeof createReportBodySchema>;
export type SendEmailsInput = z.infer<typeof sendEmailsBodySchema>;