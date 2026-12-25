import { Schema, model } from "mongoose";
import { documentOptions, label } from "../../database/fields.js";
import { roles } from "../domain.js";
const staff = new Schema(
  {
    username: { ...label, lowercase: true, maxlength: 80 },
    displayName: label,
    passwordHash: { type: String, required: true, select: false, match: /\S/ },
    role: { type: String, required: true, enum: roles },
    active: { type: Boolean, required: true, default: true },
  },
  {
    ...documentOptions,
    collection: "staff",
  },
);
staff.set("toJSON", {
  transform(_doc, obj) {
    Reflect.deleteProperty(obj, "passwordHash");
    return obj;
  },
});
staff.index({ username: 1 }, { unique: true });
export const Staff = model("Staff", staff);
