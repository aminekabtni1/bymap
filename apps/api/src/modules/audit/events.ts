import type { AuditFilters } from "./validation.js";
import {
  Schema,
  model,
  type ClientSession,
  type InferSchemaType,
  Types,
} from "mongoose";
import { z } from "zod";
import { documentOptions, label, reference } from "../../database/fields.js";
import {
  roles,
  eventKinds,
  outcomes,
  moderationActions,
  campaignActions,
  accessActions,
} from "../domain.js";
import {
  snapshot,
  canonical,
  receipt,
  moderationFields,
  campaignFields,
  planKeys,
  moderationReceiptKeys,
  campaignReceiptKeys,
} from "./state.js";

const actions = {
  moderation: moderationActions,
  campaign: campaignActions,
  access: accessActions,
};
const state = { type: snapshot, required: true, default: () => ({}) } as const;
const schema = new Schema(
  {
    actorId: { ...reference("Staff"), required: false, default: null },
    role: { type: String, enum: roles },
    kind: { type: String, enum: eventKinds, required: true },
    action: { ...label, enum: Object.values(actions).flat() },
    targetId: Schema.Types.ObjectId,
    sourceReportId: { ...reference("Report"), required: false },
    authorId: { ...reference("User"), required: false },
    reason: { ...label, maxlength: 500, required: false },
    before: state,
    after: state,
    outcome: { type: String, enum: outcomes, required: true },
    requestId: label,
    at: { type: Date, required: true, default: Date.now },
    retryKey: {
      type: String,
      lowercase: true,
      select: false,
      validate: (value: string) => z.uuid().safeParse(value).success,
    },
    canonical: { type: canonical, select: false },
    receipt: { type: receipt, select: false },
  },
  {
    ...documentOptions,
    timestamps: false,
    minimize: false,
    collection: "auditEvents",
  },
);

function exactFields(
  value: object | null | undefined,
  keys: readonly string[],
) {
  return (
    value &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Reflect.get(value, key) != null)
  );
}
schema.pre("validate", function () {
  const data = this.toObject({ minimize: false });
  const moderation = this.kind === "moderation";
  const access = this.kind === "access";
  const success = this.outcome === "success";
  const allowed: readonly string[] = actions[this.kind] ?? [];
  if (!allowed.includes(this.action))
    this.invalidate("action", "Action does not match event kind");
  if (
    !(access && this.action === "login" && !success) &&
    (!this.actorId || !this.role)
  )
    this.invalidate("actorId", "Known operator and role required");
  if (!access && !this.targetId)
    this.invalidate("targetId", "Command target required");
  if (moderation && (!this.sourceReportId || !this.authorId || !this.reason))
    this.invalidate(
      "reason",
      "Moderation requires source report, author and reason",
    );
  if (!moderation && (this.sourceReportId || this.authorId || this.reason))
    this.invalidate("kind", "Unexpected moderation details");
  const keys = access ? [] : moderation ? moderationFields : campaignFields;
  for (const field of ["before", "after"] as const) {
    if (!exactFields(data[field], keys))
      this.invalidate(field, "Snapshot does not match event kind");
  }
  if (access || !success) {
    if (this.retryKey != null || this.canonical || this.receipt)
      this.invalidate("retryKey", "Only successful commands store replay data");
    return;
  }
  if (
    moderation &&
    (this.after?.openReports !== 0 ||
      this.receipt?.closedCount !== this.before?.openReports ||
      this.after?.version !== (this.before?.version ?? 0) + 1)
  )
    this.invalidate(
      "after",
      "Decision must close the open reports and advance one version",
    );
  if (
    !moderation &&
    this.receipt &&
    (this.receipt.audience !==
      (this.receipt.capped ?? 0) + (this.receipt.scheduled ?? 0) ||
      !this.targetId?.equals(this.receipt.campaignId))
  )
    this.invalidate("receipt", "Invalid campaign totals or ID");
  if (!this.retryKey) this.invalidate("retryKey", "Command key required");
  if (!exactFields(data.canonical, moderation ? ["expectedVersion"] : planKeys))
    this.invalidate("canonical", "Invalid canonical command");
  if (
    !exactFields(
      data.receipt,
      moderation ? moderationReceiptKeys : campaignReceiptKeys,
    )
  )
    this.invalidate("receipt", "Incomplete receipt");
  if (
    moderation &&
    this.receipt &&
    (!this._id.equals(this.receipt.decisionId) ||
      !this.targetId?.equals(this.receipt.postId) ||
      this.action !== this.receipt.action ||
      this.after?.version !== this.receipt.postVersion ||
      this.before?.version !== this.canonical?.expectedVersion)
  )
    this.invalidate("receipt", "Receipt does not match decision");
});
schema.index({ at: -1, _id: -1 });
schema.index(
  { actorId: 1, retryKey: 1 },
  { unique: true, partialFilterExpression: { retryKey: { $type: "string" } } },
);
const Event = model("AuditEvent", schema);
export type AuditRecord = InferSchemaType<typeof schema>;
export async function initializeAudit() {
  await Event.createCollection();
  await Event.createIndexes();
}
export async function appendEvent(
  input: Partial<AuditRecord> & { _id?: Types.ObjectId },
  session?: ClientSession,
) {
  const event = new Event(input);
  await event.save({ session });
  return event._id;
}
export async function readEvent(id: Types.ObjectId, session?: ClientSession) {
  return Event.findById(id, null, { session }).lean().exec();
}
export async function readReceipt(
  actorId: Types.ObjectId,
  retryKey: string,
  session?: ClientSession,
) {
  return Event.findOne({ actorId, retryKey }, "+canonical +receipt", {
    session,
  })
    .lean()
    .exec();
}
export async function insertHistory(
  records: AuditRecord[],
  session: ClientSession,
) {
  await Event.insertMany(records, { session });
}
export function moderationHistory(session: ClientSession) {
  return Event.find({ kind: "moderation", outcome: "success" })
    .select("+receipt +canonical")
    .sort({ at: 1, _id: 1 })
    .session(session)
    .exec();
}

export async function selectHistory(
  { kind, actorId, limit }: AuditFilters,
  last?: { at: string; id: string },
) {
  const at = last ? new Date(last.at) : undefined;
  return Event.find({
    ...(kind ? { kind } : {}),
    ...(actorId ? { actorId: new Types.ObjectId(actorId) } : {}),
    ...(last
      ? {
          $or: [
            { at: { $lt: at } },
            { at, _id: { $lt: new Types.ObjectId(last.id) } },
          ],
        }
      : {}),
  })
    .select(
      "at actorId role kind action targetId sourceReportId authorId reason outcome requestId before after",
    )
    .sort({ at: -1, _id: -1 })
    .limit(limit + 1)
    .lean()
    .exec();
}

export function campaignHistory(session: ClientSession) {
  return Event.find({ kind: "campaign", outcome: "success" })
    .select("targetId actorId after")
    .session(session)
    .lean();
}
