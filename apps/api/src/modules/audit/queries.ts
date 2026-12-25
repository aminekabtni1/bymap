import { AppError } from "../../errors.js";
import { selectHistory } from "./events.js";
import { publicEvent } from "./mapper.js";
import type { auditCursor, AuditFilters } from "./validation.js";

export async function historyPage(
  filters: AuditFilters,
  cursor: ReturnType<typeof auditCursor>,
) {
  const last = cursor.decode(filters);
  const rows = await selectHistory(filters, last).catch(() => {
    throw new AppError(503, "AUDIT_UNAVAILABLE", "Audit history unavailable");
  });
  const items = rows.slice(0, filters.limit).map(publicEvent);
  const tail = items.at(-1);
  return {
    items,
    nextCursor:
      tail && rows.length > filters.limit ? cursor.encode(tail, filters) : null,
  };
}
