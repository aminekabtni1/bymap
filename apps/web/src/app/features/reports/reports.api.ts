import { Geography } from "../../core/reference";
export { received } from "../../core/reference";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { feedback } from "../../core/auth/http";

export const reasons = {
  spam: "Spam",
  scam: "Scam",
  hateful_content: "Hateful content",
  other: "Other",
};
export const statuses = { open: "Open", closed: "Closed", all: "All reports" };
export type Action = "dismiss" | "remove" | "warn" | "suspend";
export interface Filters {
  status: keyof typeof statuses;
  reason: keyof typeof reasons | "";
  cityId: string;
}
export interface Report {
  id: string;
  postId: string;
  cityId: string;
  reason: keyof typeof reasons;
  status: "open" | "closed";
  createdAt: string;
  closedAt: string | null;
}
export interface Detail {
  report: Report;
  post: {
    id: string;
    text: string;
    status: "published" | "removed";
    version: number;
    zoneId: string;
  };
  author: {
    alias: string;
    status: "active" | "suspended";
    warningCount: number;
  };
  openReportCount: number;
  allowedActions: Action[];
}
export interface Command {
  action: Action;
  reason: string;
  expectedVersion: number;
}
export interface Receipt {
  decisionId: string;
  action: Action;
  closedCount: number;
  postId: string;
  postVersion: number;
  closedAt: string;
}
const endpoint = "/api/v1/reports";
export function errorCode(error: unknown): unknown {
  return error instanceof HttpErrorResponse ? error.error?.code : undefined;
}
export function issue(error: unknown) {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 404) return "This report is no longer available.";
    if (error.status === 400)
      return "Invalid request. Check the filters or justification and try again.";
  }
  return feedback(error);
}
@Injectable()
export class ReportsApi {
  private readonly http = inject(HttpClient);
  readonly geography = inject(Geography).geography;
  page({ status, cityId, reason }: Filters, limit: number, cursor: string) {
    return this.http.get<{ items: Report[]; nextCursor: string | null }>(
      endpoint,
      {
        params: {
          status,
          ...(reason ? { reason } : {}),
          ...(cityId ? { cityId } : {}),
          limit,
          ...(cursor ? { cursor } : {}),
        },
      },
    );
  }
  detail(id: string) {
    return this.http.get<Detail>(endpoint + "/" + id);
  }
  decide(id: string, body: Command, key: string) {
    return this.http.post<Receipt>(endpoint + "/" + id + "/decisions", body, {
      timeout: 15000,
      headers: { "Idempotency-Key": key },
    });
  }
}
