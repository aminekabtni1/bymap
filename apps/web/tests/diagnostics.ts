import { safeResponses, safeRoute } from "./navigation-data";

function oneOf(value: unknown, choices: string[]) {
  return typeof value === "string" && choices.includes(value)
    ? value
    : "unknown";
}
function dimension(value: unknown) {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 8192
    ? value
    : undefined;
}
const rules = [
  "aria-allowed-attr",
  "aria-allowed-role",
  "aria-command-name",
  "aria-dialog-name",
  "aria-hidden-body",
  "aria-hidden-focus",
  "aria-input-field-name",
  "aria-required-attr",
  "aria-required-children",
  "aria-required-parent",
  "aria-roles",
  "aria-valid-attr",
  "aria-valid-attr-value",
  "button-name",
  "color-contrast",
  "document-title",
  "duplicate-id-aria",
  "html-has-lang",
  "image-alt",
  "label",
  "link-name",
  "nested-interactive",
  "select-name",
  "svg-img-alt",
  "target-size",
  "td-headers-attr",
  "valid-lang",
];
const selectors = [
  "#username",
  "#password",
  "#justification",
  "button",
  "form > button",
  'button[type="submit"]',
  'button[data-tone="primary"]',
  'button[data-size="large"]',
  'button[variant="ghost"]',
  'button[aria-label="Show password"]',
  "input",
  "select",
  "textarea",
  "dialog",
  "svg",
  "a",
  "form",
  "table",
  "app-account",
  "app-trend",
  "nav",
  "label",
  "h1",
  "h2",
  "small",
  "p",
  "span",
  "div",
  "body",
  "html",
];
export function safeScan(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !("screen" in value) ||
    !("violations" in value) ||
    !Array.isArray(value.violations)
  )
    return;
  const screen = oneOf(value.screen, [
    "login",
    "queue",
    "decision",
    "account",
    "stats",
    "audit",
    "campaigns",
    "navigation",
  ]);
  const violations = value.violations.slice(0, 20).map((v: unknown) => {
    if (!v || typeof v !== "object" || !("id" in v)) return { id: "unknown" };
    const targets =
      "targets" in v && Array.isArray(v.targets)
        ? v.targets.slice(0, 4).map((s: unknown) => oneOf(s, selectors))
        : [];
    return {
      id: oneOf(v.id, rules),
      count: dimension("count" in v && v.count),
      targets,
    };
  });
  return { screen, expected: 0, actual: value.violations.length, violations };
}
export function safeBrowser(value: unknown) {
  if (!value || typeof value !== "object" || !("browser" in value)) return;
  const errors =
    "errors" in value && Array.isArray(value.errors)
      ? value.errors
          .slice(0, 5)
          .map((n: unknown) =>
            oneOf(n, [
              "Error",
              "TypeError",
              "RangeError",
              "ReferenceError",
              "SyntaxError",
              "console.error",
              "pageerror",
            ]),
          )
      : [];
  return {
    browser: oneOf(value.browser, ["chromium", "webkit", "firefox"]),
    width: dimension("width" in value && value.width),
    height: dimension("height" in value && value.height),
    route: safeRoute("route" in value && value.route),
    responses: safeResponses("responses" in value && value.responses),
    errors,
  };
}
