import { Schema, model } from "mongoose";
import { documentOptions, label, reference } from "../../database/fields.js";
const place = {
  name: label,
  slug: {
    ...label,
    lowercase: true,
    match: /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u,
  },
} as const;
const city = new Schema(place, { ...documentOptions, collection: "cities" });
city.index({ slug: 1 }, { unique: true });
export const City = model("City", city);
const zone = new Schema(
  { ...place, cityId: reference("City") },
  { ...documentOptions, collection: "zones" },
);
zone.index({ cityId: 1, slug: 1 }, { unique: true });
export const Zone = model("Zone", zone);
