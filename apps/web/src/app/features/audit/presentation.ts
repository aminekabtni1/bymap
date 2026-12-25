import type { AuditEvent } from "./audit.api";
const actions = new Map(
  Object.entries({
    login: "Signed in",
    logout: "Signed out",
    read_audit: "Viewed audit history",
    read_campaign: "Viewed campaign plan",
    read_stats: "Viewed statistics",
    read_reports: "Viewed reports",
    access_denied: "Access denied",
    dismiss: "Dismissed report",
    remove: "Removed post",
    warn: "Warned author",
    suspend: "Suspended author",
    simulate: "Simulated campaign",
  }),
);
export function action(e: AuditEvent) {
  if (e.action === "login" && e.outcome !== "success") return "Login failed";
  if (e.action === "read_reports" && e.targetId) return "Viewed report details";
  return actions.get(e.action) ?? e.action.replaceAll("_", " ");
}
export { short } from "../../core/reference";
export const tones = {
  success: "success",
  denied: "warning",
  failure: "danger",
  access: "info",
  moderation: "primary",
  campaign: "accent",
} as const;
