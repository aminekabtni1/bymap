import { z } from "zod";
import { AppError } from "../../errors.js";
import { moderationActions, reportReasons, reportStatuses } from "../domain.js";

import { objectId, pageParams, parsePage } from "../../pagination.js";
export function reportId(value: unknown) {
  const result = objectId.safeParse(value);
  if (!result.success)
    throw new AppError(400, "INVALID_REPORT_ID", "Invalid report identifier");
  return result.data;
}
const filters = z.strictObject({
  status: z.enum([...reportStatuses, "all"]).default("open"),
  reason: z.enum(reportReasons).optional(),
  cityId: objectId.optional(),
  ...pageParams,
});
export type Filters = z.infer<typeof filters>;
export function parseFilters(query: unknown) {
  return parsePage(filters, query);
}
const input = z.strictObject({
  action: z.enum(moderationActions),
  reason: z.string().trim().min(1).max(500),
  expectedVersion: z.int().nonnegative(),
});
export function parseDecision(id: unknown, body: unknown, key: unknown) {
  const selected = reportId(id);
  const command = input.safeParse(body);
  const retry = z.uuid().toLowerCase().safeParse(key);
  if (!command.success || !retry.success)
    throw new AppError(
      400,
      "INVALID_DECISION",
      "Supply a valid action, written reason, version and UUID idempotency key",
    );
  return { ...command.data, reportId: selected, retryKey: retry.data };
}
export type Decision = ReturnType<typeof parseDecision>;
