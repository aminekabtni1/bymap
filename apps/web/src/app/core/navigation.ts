export const navigation = [
  {
    label: "Moderation",
    permission: "reports.read",
    path: "/reports",
    icon: "shield",
  },
  {
    label: "Statistics",
    permission: "statistics.read",
    path: "/stats",
    icon: "chart",
  },
  {
    label: "Audit History",
    permission: "audit.read",
    path: "/audit",
    icon: "history",
  },
  {
    label: "Campaigns",
    permission: "campaigns.read",
    path: "/campaigns",
    icon: "campaign",
  },
] as const;
export type Item =
  | (typeof navigation)[number]
  | { label: string; icon: "blocks"; permission?: never };
export type Permission =
  "campaigns.create" | (typeof navigation)[number]["permission"];
export interface Account {
  displayName?: string;
  username: string;
  role: "admin" | "moderator";
  initials: string;
}

export function permissionsFor(role?: Account["role"]): Permission[] {
  const visible: Permission[] = navigation
    .filter(
      (n) =>
        role === "admin" ||
        (role === "moderator" &&
          (n.permission === "reports.read" ||
            n.permission === "statistics.read")),
    )
    .map((n) => n.permission);
  if (role === "admin") visible.push("campaigns.create");
  return visible;
}

export function canModerate(
  role: Account["role"] | undefined,
  action: "dismiss" | "warn" | "remove" | "suspend",
) {
  return role === "admin" || (role === "moderator" && action !== "suspend");
}
