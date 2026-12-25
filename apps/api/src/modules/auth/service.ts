import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { Staff } from "../staff/staff.js";
import { hashPassword, verifyPassword } from "../staff/password.js";
import { appendEvent } from "../audit/events.js";
import {
  roles,
  type Role,
  type Outcome,
  type AccessAction,
} from "../domain.js";
import { AppError } from "../../errors.js";
import { lifetime, type Tokens } from "./tokens.js";

export const credentials = z.strictObject({
  username: z.string().max(80).trim().toLowerCase().min(1),
  password: z.string().min(1).max(256),
});
export type Identity = {
  staffId: string;
  role: Role;
  username: string;
  displayName: string;
};

function unavailable(): never {
  throw new AppError(
    503,
    "AUTH_UNAVAILABLE",
    "Authentication service unavailable",
  );
}
export async function recordAccess(
  requestId: string,
  action: AccessAction,
  outcome: Outcome,
  actor?: Pick<Identity, "staffId" | "role">,
  targetId?: string,
) {
  const actorId = actor ? new Types.ObjectId(actor.staffId) : null;
  await appendEvent({
    kind: "access",
    action,
    outcome,
    actorId,
    role: actor?.role,
    requestId,
    targetId: targetId ? new Types.ObjectId(targetId) : undefined,
  }).catch(unavailable);
}

export async function currentStaff(staffId: string): Promise<Identity | null> {
  try {
    const staff = await Staff.findOne({ _id: staffId, active: true })
      .select("username role displayName")
      .lean()
      .exec();
    if (!staff || !roles.includes(staff.role)) return null;
    return {
      staffId,
      username: staff.username,
      displayName: staff.displayName,
      role: staff.role,
    };
  } catch {
    return unavailable();
  }
}

export async function loginService(jwt: Tokens) {
  const dummy = await hashPassword(randomBytes(32).toString("hex"));
  return async function login(
    { username, password }: z.infer<typeof credentials>,
    requestId: string,
  ) {
    const account = await Staff.findOne({ username })
      .select("role active +passwordHash")
      .lean()
      .exec()
      .catch(unavailable);
    const encoded = account?.passwordHash;
    const valid = await verifyPassword(
      typeof encoded === "string" ? encoded : dummy,
      password,
    ).catch(unavailable);
    const actor = account
      ? { staffId: String(account._id), role: account.role }
      : undefined;
    if (!actor || !account?.active || !valid || !roles.includes(actor.role)) {
      await recordAccess(
        requestId,
        "login",
        valid && account && !account.active ? "denied" : "failure",
        actor,
        actor?.staffId,
      );
      throw new AppError(
        401,
        "INVALID_CREDENTIALS",
        "Invalid username or password",
      );
    }
    const accessToken = await jwt.issue(actor.staffId).catch(unavailable);
    await recordAccess(requestId, "login", "success", actor, actor.staffId);
    return { accessToken, tokenType: "Bearer", expiresIn: lifetime, ...actor };
  };
}
