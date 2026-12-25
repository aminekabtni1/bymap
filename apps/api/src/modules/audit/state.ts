import { Schema } from "mongoose";
import { count } from "../../database/fields.js";
import { postStatuses, userStatuses, moderationActions } from "../domain.js";
const nested = { _id: false, strict: "throw" } as const;
export const moderationFields = [
  "postStatus",
  "authorStatus",
  "warningCount",
  "openReports",
  "version",
] as const;
export const campaignFields = [
  "planState",
  "audience",
  "scheduled",
  "capped",
] as const;
const totals = { audience: count, scheduled: count, capped: count };
export const snapshot = new Schema(
  {
    postStatus: { type: String, enum: postStatuses },
    authorStatus: { type: String, enum: userStatuses },
    warningCount: count,
    openReports: count,
    version: count,
    planState: { type: String, enum: ["absent", "planned"] },
    ...totals,
  },
  nested,
);
const plan = {
  title: { type: String, trim: true, maxlength: 120, minlength: 1 },
  targetType: { type: String, enum: ["city", "zone"] },
  targetId: Schema.Types.ObjectId,
  requestedAt: Date,
};
export const canonical = new Schema(
  { expectedVersion: count, ...plan },
  nested,
);
const positive = { ...count, min: 1 };
export const receipt = new Schema(
  {
    decisionId: Schema.Types.ObjectId,
    postId: Schema.Types.ObjectId,
    action: { type: String, enum: moderationActions },
    closedCount: positive,
    postVersion: positive,
    closedAt: Date,
    campaignId: Schema.Types.ObjectId,
    ...plan,
    candidateAt: Date,
    ...totals,
    simulationOnly: {
      type: Boolean,
      validate: (value: boolean) => value === true,
    },
  },
  nested,
);
export const planKeys = Object.keys(plan);
export const moderationReceiptKeys = [
  "decisionId",
  "postId",
  "action",
  "closedCount",
  "postVersion",
  "closedAt",
];
export const campaignReceiptKeys = [
  "campaignId",
  ...planKeys,
  "candidateAt",
  ...Object.keys(totals),
  "simulationOnly",
];
