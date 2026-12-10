import { Schema, model, InferSchemaType } from "mongoose";

const employeeSchema = new Schema(
  {
    // The ID the fingerprint machine uses (the "ID" column in the Excel file)
    machineId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true }, // optional
    image: { type: String }, // e.g. "/uploads/employees/abc.jpg"
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type EmployeeDoc = InferSchemaType<typeof employeeSchema>;
export const Employee = model("Employee", employeeSchema);