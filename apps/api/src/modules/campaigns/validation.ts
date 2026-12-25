import { z } from "zod";
import { Types } from "mongoose";
import { AppError } from "../../errors.js";
import {
  objectId,
  pageParams,
  parsePage,
  signedCursor,
} from "../../pagination.js";
import { targets } from "./models.js";
const input = z.strictObject({
  title: z.string().trim().min(1).max(120),
  targetType: z.enum(targets),
  targetId: objectId.transform((id) => new Types.ObjectId(id)),
  requestedAt: z.iso
    .datetime()
    .regex(/T\d\d:\d\d:\d\d(\.\d+)?Z$/)
    .pipe(z.coerce.date()),
});
export function command(body: unknown, key: unknown) {
  const parsed = input.safeParse(body),
    retry = z.uuid().toLowerCase().safeParse(key);
  if (!parsed.success || !retry.success)
    throw new AppError(
      400,
      "INVALID_PLAN",
      "Supply a title, target, UTC timestamp and UUID idempotency key",
    );
  return { input: parsed.data, retryKey: retry.data };
}
export type Command = ReturnType<typeof command>;
export function filters(id: unknown, query: unknown) {
  const campaignId = objectId.safeParse(id);
  if (!campaignId.success)
    throw new AppError(400, "INVALID_CAMPAIGN", "Invalid campaign identifier");
  return {
    ...parsePage(z.strictObject(pageParams), query),
    campaignId: campaignId.data,
  };
}
export function planCursor(secret: string) {
  return signedCursor(
    secret,
    "bymap:/api/v1/campaigns:user.asc:v1",
    objectId,
    (f: ReturnType<typeof filters>) => [f.campaignId],
  );
}
