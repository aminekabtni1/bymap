import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import type { StatisticsResponse } from "./calculations";
@Injectable()
export class StatisticsApi {
  private readonly http = inject(HttpClient);
  read(from: string, to: string, cityId: string) {
    return this.http.get<StatisticsResponse>("/api/v1/stats", {
      params: { from, to, ...(cityId ? { cityId } : {}) },
    });
  }
}
