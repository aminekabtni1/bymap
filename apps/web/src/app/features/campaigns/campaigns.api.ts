import { inject, Injectable } from "@angular/core";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { feedback } from "../../core/auth/http";
export interface Input {
  title: string;
  targetType: "city" | "zone";
  targetId: string;
  requestedAt: string;
}
export interface Receipt extends Input {
  campaignId: string;
  candidateAt: string;
  audience: number;
  scheduled: number;
  capped: number;
  simulationOnly: true;
}
export interface Page {
  plan: Receipt;
  items: {
    userId: string;
    outcome: "scheduled" | "capped";
    scheduledAt: string | null;
  }[];
  nextCursor: string | null;
}
const endpoint = "/api/v1/campaigns";
@Injectable()
export class CampaignApi {
  private readonly http = inject(HttpClient);
  create(body: Input, key: string) {
    return this.http.post<Receipt>(endpoint, body, {
      headers: { "Idempotency-Key": key },
      timeout: 15000,
    });
  }
  page(id: string, limit: number, cursor?: string) {
    return this.http.get<Page>(endpoint + "/" + id, {
      params: { limit, ...(cursor ? { cursor } : {}) },
      timeout: 15000,
    });
  }
}
export function failure(error: unknown) {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 400)
      return "Check the title, target and future scheduling time.";
    if (error.status === 404) return "This location is no longer available.";
    if (error.status === 409)
      return "This request key is already in use. Check the existing plan or change your inputs.";
  }
  return feedback(error);
}
