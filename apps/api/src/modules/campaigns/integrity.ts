import type { ClientSession } from "mongoose";
import { Campaign, PlanItem, Planner, plannerId } from "./models.js";
import { adjusted, windowMs } from "./scheduling.js";
import { campaignHistory } from "../audit/events.js";
import type { Data } from "../../database/seed/inspect.js";

// Offline validation of the bounded demo, separate from request-time queries.
export async function verifyPlans(
  session: ClientSession,
  data: Data,
  violations: string[],
) {
  const plans = await Campaign.find().session(session).lean();
  const items = await PlanItem.find()
    .session(session)
    .sort({ userId: 1, scheduledAt: 1 })
    .lean();
  const history = await campaignHistory(session);
  const revision = await Planner.findById(plannerId).session(session);
  if (
    (revision?.revision ?? 0) !== plans.length ||
    history.length !== plans.length
  )
    violations.push("Campaign revision or audit count");
  const residents = new Set(data.users.map((u) => String(u._id)));
  const byCampaign = new Map(
    plans.map((p) => [String(p._id), new Array<(typeof items)[number]>()]),
  );
  const slots = new Map<string, number[]>();
  for (const item of items) {
    const group = byCampaign.get(String(item.campaignId));
    if (!group || !residents.has(String(item.userId)))
      violations.push("Orphan plan item");
    group?.push(item);
    if (item.scheduledAt) {
      const key = String(item.userId),
        times = slots.get(key) ?? [];
      times.push(+item.scheduledAt);
      const first = times.at(-3);
      if (first !== undefined && +item.scheduledAt - first < windowMs)
        violations.push("Rolling frequency limit");
      slots.set(key, times);
    }
  }
  for (const p of plans) {
    const rows = byCampaign.get(String(p._id)) ?? [];
    const target = p.targetType === "city" ? data.cities : data.zones;
    const events = history.filter((e) => e.targetId?.equals(p._id));
    const event = events[0];
    if (
      !target.some((t) => t._id.equals(p.targetId)) ||
      !p.simulationOnly ||
      +adjusted(p.requestedAt) !== +p.candidateAt ||
      p.scheduled + p.capped !== p.audience ||
      rows.length !== p.audience ||
      new Set(rows.map((r) => String(r.userId))).size !== p.audience ||
      rows.filter((i) => i.outcome === "scheduled").length !== p.scheduled ||
      rows.some((i) =>
        i.outcome === "scheduled"
          ? i.scheduledAt?.getTime() !== +p.candidateAt
          : i.scheduledAt !== null,
      ) ||
      events.length !== 1 ||
      !event?.actorId?.equals(p.createdBy) ||
      event.after?.scheduled !== p.scheduled ||
      event.after?.capped !== p.capped ||
      event.after?.audience !== p.audience
    )
      violations.push("Inconsistent simulation " + p._id);
  }
}
