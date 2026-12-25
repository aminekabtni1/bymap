import { applicationRoutes } from "./routes";
import type { Routes } from "@angular/router";
export const routes: Routes = [
  {
    path: "ui-preview",
    loadComponent: () => import("./preview/preview").then((m) => m.Preview),
  },
  ...applicationRoutes,
];
