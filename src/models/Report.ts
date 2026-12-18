import { Schema, model, InferSchemaType } from "mongoose";

export const DAY_STATUSES = ["present", "late", "absent", "leave", "warning", "short_leave", "no_report", "off"] as const;

const dayRecordSchema = new Schema(
  {
    date: { type: String, required: true }, // "YYYY-MM-DD"
    checkIn: { type: String, default: null }, // "HH:mm"
    checkOut: { type: String, default: null }, // "HH:mm"
    statuses: { type: [String], enum: DAY_STATUSES, default: [] }, // a day can be both late AND short leave
    note: { type: String }, // e.g. "Missing check-in"
  },
  { _id: false }
);

const employeeReportSchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    machineId: { type: String, required: true },
    name: { type: String, required: true }, // snapshot, in case the employee is edited later
    days: { type: [dayRecordSchema], default: [] },
    summary: {
      present: { type: Number, default: 0 },
      late: { type: Number, default: 0 },
      absent: { type: Number, default: 0 },
      leave: { type: Number, default: 0 },
      warning: { type: Number, default: 0 },
      shortLeave: { type: Number, default: 0 },
      off: { type: Number, default: 0 },
      noReport: { type: Number, default: 0 },
    },
    email: {
      status: { type: String, enum: ["pending", "sent", "failed"], default: "pending" },
      sentAt: { type: Date },
      error: { type: String },
    },
  },
  { _id: false }
);

const reportSchema = new Schema(
  {
    title: { type: String, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    sourceFileName: { type: String },
    rulesSnapshot: { type: Schema.Types.Mixed }, // the rules used, so old reports stay reproducible
    records: { type: [employeeReportSchema], default: [] },
    // People in the Excel file whose machine ID doesn't match any employee in the system
    unmatched: { type: [{ machineId: String, name: String, _id: false }], default: [] },
    notices: { type: [String], default: [] }, // things the admin should know (e.g. Slack couldn't be read)
        // Active employees in the system who don't appear in the Excel file at all
    missingFromFile: { type: [{ machineId: String, name: String, _id: false }], default: [] },
  },
  { timestamps: true }
);

export type ReportDoc = InferSchemaType<typeof reportSchema>;
export const Report = model("Report", reportSchema);
