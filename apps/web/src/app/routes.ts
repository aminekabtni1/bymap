import { Workspace } from "./core/workspace";
import type { Routes } from "@angular/router";
import { guest, requires } from "./core/auth/guards";
const campaigns = () =>
  import("./features/campaigns/campaigns").then((m) => m.Campaigns);
export const applicationRoutes: Routes = [
  {
    path: "login",
    canActivate: [guest],
    loadComponent: () => import("./features/login/login").then((m) => m.Login),
  },
  {
    path: "",
    component: Workspace,
    children: [
      {
        path: "campaigns",
        canActivate: [requires("campaigns.create")],
        loadComponent: campaigns,
      },
      {
        path: "campaigns/:campaignId",
        canActivate: [requires("campaigns.read")],
        loadComponent: campaigns,
      },
      {
        path: "reports",
        canActivate: [requires("reports.read")],
        loadComponent: () =>
          import("./features/reports/queue").then((m) => m.Queue),
      },
      {
        path: "stats",
        canActivate: [requires("statistics.read")],
        loadComponent: () =>
          import("./features/statistics/statistics").then((m) => m.Statistics),
      },
      {
        path: "audit",
        canActivate: [requires("audit.read")],
        loadComponent: () =>
          import("./features/audit/audit").then((m) => m.Audit),
      },
    ],
  },
  { path: "**", redirectTo: "login" },
];
