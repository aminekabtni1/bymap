import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const dir = new URL("../apps/web/dist/web/browser/", import.meta.url);
assert.match(readFileSync(new URL("index.html", dir), "utf8"), /<script\b/);
const code = readdirSync(dir)
  .filter((name) => name.endsWith(".js"))
  .map((name) => readFileSync(new URL(name, dir), "utf8"))
  .join("");
assert.ok(code.includes("Backoffice"), "Missing production application");
assert.ok(
  !/ui-preview|Fictional reports|Preview role|Yasmine B/.test(code),
  "Development content in production bundle",
);
