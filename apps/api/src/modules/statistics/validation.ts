import { z } from "zod";
import { objectId } from "../../pagination.js";
import { AppError } from "../../errors.js";
import { calendar } from "./dates.js";
const schema = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  cityId: objectId.optional(),
});
export function filters(query: unknown) {
  const parsed = schema.safeParse(query);
  if (parsed.success) {
    const { from, to, cityId } = parsed.data;
    const range = calendar(from, to);
    if (range) return { ...range, cityId };
  }
  throw new AppError(
    400,
    "INVALID_FILTER",
    "Expected 1 to 90 Tunis calendar days and an optional cityId",
  );
}
export type Filters = ReturnType<typeof filters>;
