import { inject, Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
export interface Snapshot {
  postStatus?: string;
  version?: number;
  authorStatus?: string;
  warningCount?: number;
  openReports?: number;
  planState?: string;
  audience?: number;
  scheduled?: number;
  capped?: number;
}
export interface AuditEvent {
  id: string;
  at: string;
  actorId: string | null;
  role?: "admin" | "moderator";
  kind: "access" | "moderation" | "campaign";
  action: string;
  outcome: "success" | "denied" | "failure";
  targetId?: string;
  sourceReportId?: string;
  authorId?: string;
  reason?: string;
  requestId: string;
  before: Snapshot;
  after: Snapshot;
}
export interface AuditPage {
  items: AuditEvent[];
  nextCursor: string | null;
}
export interface Filters {
  kind: string;
  actorId: string;
  limit: number;
}
@Injectable()
export class AuditApi {
  private readonly http = inject(HttpClient);
  read({ kind, actorId, limit }: Filters, cursor?: string) {
    return this.http.get<AuditPage>("/api/v1/audit", {
      params: {
        limit,
        ...(kind ? { kind } : {}),
        ...(actorId ? { actorId } : {}),
        ...(cursor ? { cursor } : {}),
      },
    });
  }
}
