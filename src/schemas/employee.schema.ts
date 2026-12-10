import { z } from "zod";

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");
export const idParamSchema = z.object({ id: objectIdSchema });

// multipart forms send "" for an empty field, so treat "" as "not provided"
const phoneSchema = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.string().trim().regex(/^\+?[\d\s\-()]{7,20}$/, "Invalid phone number").optional()
);

export const createEmployeeSchema = z.object({
  machineId: z.string().trim().min(1, "Machine ID is required"),
  name: z.string().trim().min(2, "Name is required"),
  email: z.string().trim().toLowerCase().email("Invalid email"),
  phone: phoneSchema,
});

export const updateEmployeeSchema = createEmployeeSchema.partial().extend({
  // multipart sends booleans as strings
  isActive: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;