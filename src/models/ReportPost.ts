import { Schema, model } from "mongoose";

// One row = "this employee posted a daily report on this day". The report text is never stored.
const reportPostSchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD" (company timezone)
    source: { type: String, enum: ["slack", "manual"], default: "slack" },
    ts: { type: String }, // Slack timestamp of the first message that day
  },
  { timestamps: true }
);
reportPostSchema.index({ employee: 1, date: 1 }, { unique: true });
reportPostSchema.index({ date: 1 });

export const ReportPost = model("ReportPost", reportPostSchema);