import { Schema, model } from "mongoose";
import { documentOptions, reference } from "../../database/fields.js";
import { reportStatuses, reportReasons } from "../domain.js";
const report = new Schema(
  {
    postId: reference("Post"),
    reporterId: reference("User"),
    cityId: { ...reference("City"), immutable: true },
    reason: { type: String, required: true, enum: reportReasons },
    status: {
      type: String,
      required: true,
      enum: reportStatuses,
      default: "open",
    },
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
      immutable: true,
    },
    closedAt: { type: Date, default: null },
    decisionId: { ...reference("AuditEvent"), required: false, default: null },
  },
  { ...documentOptions, collection: "reports" },
);
report.pre("validate", function () {
  const closed = this.status === "closed";
  if (closed !== Boolean(this.decisionId))
    this.invalidate("decisionId", "Decision must match closure");
  if (
    closed !== Boolean(this.closedAt) ||
    (this.closedAt && this.closedAt < this.createdAt)
  )
    this.invalidate("closedAt", "Invalid closure date");
});
report.index({ status: 1, createdAt: 1, _id: 1 });
report.index({ status: 1, cityId: 1, createdAt: 1, _id: 1 });
report.index({ status: 1, reason: 1, createdAt: 1, _id: 1 });
report.index({ postId: 1, status: 1 });
report.index({ createdAt: 1, _id: 1 });
report.index(
  { closedAt: 1, cityId: 1 },
  { partialFilterExpression: { closedAt: { $type: "date" } } },
);
report.index(
  { decisionId: 1 },
  { partialFilterExpression: { decisionId: { $type: "objectId" } } },
);
export const Report = model("Report", report);
