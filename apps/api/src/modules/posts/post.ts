import { Schema, model } from "mongoose";
import {
  documentOptions,
  label,
  location,
  counter,
  reference,
} from "../../database/fields.js";
import { postStatuses } from "../domain.js";
const post = new Schema(
  {
    authorId: reference("User"),
    ...location,
    text: { ...label, maxlength: 5000 },
    status: {
      type: String,
      enum: postStatuses,
      required: true,
      default: "published",
    },
    version: counter,
    removedAt: { type: Date, default: null },
  },
  { ...documentOptions, collection: "posts" },
);
post.pre("validate", function () {
  if ((this.status === "removed") !== this.removedAt instanceof Date)
    this.invalidate("removedAt", "Removal date must match status");
});
export const Post = model("Post", post);
