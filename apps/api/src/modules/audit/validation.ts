import { z } from "zod";
import { eventKinds } from "../domain.js";
import {
  objectId,
  pageParams,
  parsePage,
  signedCursor,
} from "../../pagination.js";
const filters = z.strictObject({
  kind: z.enum(eventKinds).optional(),
  actorId: objectId.optional(),
  ...pageParams,
});
export type AuditFilters = z.infer<typeof filters>;
export function auditFilters(query: unknown) {
  return parsePage(filters, query);
}
export function auditCursor(secret: string) {
  return signedCursor(
    secret,
    "bymap:/api/v1/audit:at.desc,id.desc:v1",
    z.object({ at: z.iso.datetime(), id: objectId }),
    ({ kind, actorId }: AuditFilters) => [kind, actorId],
  );
}
