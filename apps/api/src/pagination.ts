import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { AppError } from "./errors.js";

export const objectId = z.string().regex(/^[0-9a-f]{24}$/);
export const pageParams = {
  cursor: z.string().min(1).max(1024).optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(z.int().max(100))
    .default(25),
};
function invalidCursor() {
  return new AppError(
    400,
    "INVALID_CURSOR",
    "Invalid cursor for these filters",
  );
}
export function parsePage<T>(schema: z.ZodType<T>, query: unknown): T {
  const result = schema.safeParse(query);
  if (result.success) return result.data;
  if (result.error.issues.some((issue) => issue.path[0] === "cursor"))
    throw invalidCursor();
  throw new AppError(400, "INVALID_FILTER", "Invalid query filters");
}

export function signedCursor<F extends { cursor?: string }, P>(
  secret: string,
  scope: string,
  position: z.ZodType<P>,
  binding: (filters: F) => (string | undefined)[],
) {
  const key = createHmac("sha256", Buffer.from(secret, "hex"))
    .update(scope)
    .digest();
  function sign(payload: string, filters: F) {
    return createHmac("sha256", key)
      .update(JSON.stringify([...binding(filters), payload]))
      .digest("base64url");
  }
  return {
    encode(row: P, filters: F) {
      const payload = Buffer.from(JSON.stringify(position.parse(row))).toString(
        "base64url",
      );
      return payload + "." + sign(payload, filters);
    },
    decode(filters: F) {
      if (!filters.cursor) return;
      const [payload, signature, ...rest] = filters.cursor.split(".");
      if (!payload || !signature || rest.length) throw invalidCursor();
      const expected = Buffer.from(sign(payload, filters));
      const actual = Buffer.from(signature);
      if (
        actual.length !== expected.length ||
        !timingSafeEqual(expected, actual)
      )
        throw invalidCursor();
      try {
        return position.parse(
          JSON.parse(Buffer.from(payload, "base64url").toString()),
        );
      } catch {
        throw invalidCursor();
      }
    },
  };
}
