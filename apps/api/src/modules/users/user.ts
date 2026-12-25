import { Schema, model } from "mongoose";
import {
  documentOptions,
  label,
  location,
  counter,
} from "../../database/fields.js";
import { userStatuses } from "../domain.js";
const user = new Schema(
  {
    alias: label,
    ...location,
    status: {
      type: String,
      enum: userStatuses,
      required: true,
      default: "active",
    },
    warningCount: counter,
    suspendedAt: { type: Date, default: null },
  },
  { ...documentOptions, collection: "users" },
);
user.pre("validate", function () {
  if ((this.status === "suspended") !== this.suspendedAt instanceof Date)
    this.invalidate("suspendedAt", "Suspension date must match status");
});
user.index({ cityId: 1, status: 1 });
user.index({ zoneId: 1, status: 1 });
export const User = model("User", user);
