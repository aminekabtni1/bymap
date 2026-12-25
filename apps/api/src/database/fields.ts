import { Schema } from "mongoose";
export const documentOptions = {
  timestamps: true,
  versionKey: false,
  strict: "throw",
  autoIndex: false,
  autoCreate: false,
} as const;
export const label = {
  type: String,
  trim: true,
  required: true,
  maxlength: 100,
} as const;
export const count = {
  type: Number,
  min: 0,
  validate: Number.isSafeInteger,
} as const;
export const counter = { ...count, required: true, default: 0 } as const;
export function reference(ref: string) {
  return { type: Schema.Types.ObjectId, ref, required: true } as const;
}
export const location = {
  cityId: reference("City"),
  zoneId: reference("Zone"),
} as const;
