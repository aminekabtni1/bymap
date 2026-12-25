import type { ModerationAction, Role } from "../domain.js";
const common = [
  "reports.read",
  "reports.dismiss",
  "reports.remove",
  "reports.warn",
  "statistics.read",
] as const;
const admin = [
  ...common,
  "reports.suspend",
  "audit.read",
  "campaigns.create",
  "campaigns.read",
] as const;
export type Permission = (typeof admin)[number];
const grants: Record<Role, ReadonlySet<Permission>> = {
  moderator: new Set(common),
  admin: new Set(admin),
};
export function can(role: Role, permission: Permission) {
  return Object.hasOwn(grants, role) && grants[role].has(permission);
}
export function decisionPermission(action: ModerationAction): Permission {
  return `reports.${action}`;
}
