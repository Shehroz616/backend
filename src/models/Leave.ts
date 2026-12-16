import { Schema, model, InferSchemaType } from "mongoose";

const leaveSchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    startDate: { type: String, required: true }, // "YYYY-MM-DD"
    endDate: { type: String, required: true }, // inclusive, same as startDate for one day
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "approved" },
    source: { type: String, enum: ["manual", "slack"], default: "manual" },
    note: { type: String, trim: true },
    // only filled for leaves detected from Slack (Part 2)
    slack: {
      key: { type: String }, // channel + message + start date: stops the same message being imported twice
      userId: { type: String },
      channelId: { type: String },
      ts: { type: String },
      text: { type: String },
      postedOn: { type: String }, // the day the message was posted ("YYYY-MM-DD", company timezone)
    },
  },
  { timestamps: true }
);

leaveSchema.index(
  { "slack.key": 1 },
  { unique: true, partialFilterExpression: { "slack.key": { $type: "string" } } }
);

export type LeaveDoc = InferSchemaType<typeof leaveSchema>;
export const Leave = model("Leave", leaveSchema);