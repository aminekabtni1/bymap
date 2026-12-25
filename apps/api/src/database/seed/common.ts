import { midnight as tunisMidnight } from "../../modules/statistics/dates.js";
import { Types } from "mongoose";
export const day = 86400000;
export const minute = 60000;
export function oid(kind: number, index: number) {
  return new Types.ObjectId(String(kind) + String(index + 1).padStart(23, "0"));
}
export function item<T>(values: readonly T[], i: number): T {
  const value = values[i % values.length];
  if (value === undefined) throw new Error("Missing fixture item");
  return value;
}
export function randomSource() {
  let seed = 202701;
  return (limit: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * limit);
  };
}
export function timestamps(time: number) {
  return { createdAt: new Date(time), updatedAt: new Date(time) };
}
export function tunisDay(date: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Tunis" }).format(
    date,
  );
}
export function referenceDate(value?: string) {
  const today = tunisDay(new Date());
  const date = value || today;
  let midnight: number;
  try {
    midnight = +tunisMidnight(date);
  } catch {
    throw Error("Invalid seed reference");
  }
  if (
    !Number.isFinite(midnight) ||
    tunisDay(new Date(midnight)) !== date ||
    date > today
  )
    throw new Error("Invalid seed reference");
  return midnight;
}
