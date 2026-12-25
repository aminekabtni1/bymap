export const userStatuses = ["active", "suspended"] as const;
export type UserStatus = (typeof userStatuses)[number];
export const postStatuses = ["published", "removed"] as const;
export type PostStatus = (typeof postStatuses)[number];
export const reportStatuses = ["open", "closed"] as const;
export type ReportStatus = (typeof reportStatuses)[number];
export const reportReasons = [
  "spam",
  "scam",
  "hateful_content",
  "other",
] as const;
export type ReportReason = (typeof reportReasons)[number];
export const roles = ["admin", "moderator"] as const;
export type Role = (typeof roles)[number];
export const moderationActions = [
  "dismiss",
  "remove",
  "warn",
  "suspend",
] as const;
export type ModerationAction = (typeof moderationActions)[number];
export const eventKinds = ["moderation", "campaign", "access"] as const;
export type EventKind = (typeof eventKinds)[number];
export const outcomes = ["success", "denied", "failure"] as const;
export type Outcome = (typeof outcomes)[number];
export const accessActions = [
  "login",
  "logout",
  "read_audit",
  "read_reports",
  "read_stats",
  "read_campaign",
  "access_denied",
] as const;
export type AccessAction = (typeof accessActions)[number];
export const campaignActions = ["simulate"] as const;
export type CampaignAction = (typeof campaignActions)[number];
