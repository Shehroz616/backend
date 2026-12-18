import { Schema, model, InferSchemaType } from "mongoose";

const settingsSchema = new Schema(
  {
    lateAfter: { type: String, default: "09:05" }, // check-in after this = Late
    shortLeaveArrivalFrom: { type: String, default: "10:30" }, // arrival after this...
    shortLeaveArrivalUntil: { type: String, default: "13:00" }, // ...and before this = Short Leave
    earlyCheckoutBefore: { type: String, default: "16:30" }, // check-out before this = Short Leave
    checkoutOnlyCutoff: { type: String, default: "12:00" }, // lone punch at/after this = it's a check-out → Warning
    weeklyOffDays: { type: [Number], default: [0, 6] }, // 0 = Sunday ... 6 = Saturday
    credits: {
      total: { type: Number, default: 6, min: 0 },
      late: { type: Number, default: 1, min: 0 },
      shortLeave: { type: Number, default: 2, min: 0 },
      absent: { type: Number, default: 8, min: 0 },
      leave: { type: Number, default: 4, min: 0 },
      warning: { type: Number, default: 0, min: 0 },
      noReport: { type: Number, default: 1, min: 0 },
    },
  },
  { timestamps: true }
);

export type SettingsDoc = InferSchemaType<typeof settingsSchema>;
export const Settings = model("Settings", settingsSchema);

// Only one settings document ever exists; it gets created with defaults on first use.
export async function getSettings() {
  return (await Settings.findOne()) ?? (await Settings.create({}));
}