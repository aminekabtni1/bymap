import { z } from "zod";
import { signedCursor, objectId } from "../../pagination.js";
import type { Filters } from "./validation.js";
export function reportCursor(secret: string) {
  return signedCursor(
    secret,
    "bymap:/api/v1/reports:createdAt.asc,id.asc:v1",
    z.object({ createdAt: z.iso.datetime(), id: objectId }),
    ({ status, cityId, reason }: Filters) => [status, cityId, reason],
  );
}
export type Cursor = ReturnType<typeof reportCursor>;
