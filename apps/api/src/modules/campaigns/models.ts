import { model, Schema } from "mongoose";
import {
  documentOptions,
  reference,
  count,
  label,
  counter,
} from "../../database/fields.js";
export const targets = ["city", "zone"] as const;
const options = {
  ...documentOptions,
  timestamps: { createdAt: true, updatedAt: false },
} as const;
const total = { ...count, required: true } as const;
const campaign = new Schema(
  {
    title: { ...label, maxlength: 120 },
    targetType: { type: String, enum: targets, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    requestedAt: { type: Date, required: true },
    candidateAt: { type: Date, required: true },
    audience: total,
    scheduled: total,
    capped: total,
    simulationOnly: {
      type: Boolean,
      required: true,
      validate: (v: boolean) => v === true,
    },
    createdBy: reference("Staff"),
  },
  { ...options, collection: "campaigns" },
);
campaign.pre("validate", function () {
  if (this.scheduled + this.capped !== this.audience)
    this.invalidate("audience", "Plan counts must reconcile");
});
export const Campaign = model("Campaign", campaign);
const item = new Schema(
  {
    campaignId: reference("Campaign"),
    userId: reference("User"),
    outcome: { type: String, enum: ["scheduled", "capped"], required: true },
    scheduledAt: { type: Date, default: null },
  },
  { ...options, collection: "planItems" },
);
item.pre("validate", function () {
  if (
    this.outcome === "scheduled"
      ? !(this.scheduledAt instanceof Date)
      : this.scheduledAt !== null
  )
    this.invalidate("scheduledAt", "Time must match outcome");
});
item.index({ campaignId: 1, userId: 1 }, { unique: true });
item.index(
  { userId: 1, scheduledAt: 1 },
  { partialFilterExpression: { outcome: "scheduled" } },
);
export const PlanItem = model("PlanItem", item);
export const Planner = model(
  "Planner",
  new Schema(
    { _id: { type: String, required: true }, revision: counter },
    { ...documentOptions, timestamps: false, collection: "plannerState" },
  ),
);
export const plannerId = "global";
