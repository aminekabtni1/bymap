import { test, expect } from "@playwright/test";
import {
  diagnostic,
  failureContext,
  navigationDiagnostic,
  safeTitle,
} from "./ci-reporter";

test("reporter derives assertion metadata without passing through request or DOM data", () => {
  const marker = "private-marker";
  const error = diagnostic({
    message:
      "expect(locator).toHaveText(expected) failed\nTimeout: 5000ms\nAuthorization: Bearer " +
      marker +
      "\nCookie: " +
      marker +
      "\nReceived: " +
      marker,
    stack:
      "Error: " +
      marker +
      "\n    at /home/" +
      marker +
      "/tests/insights.spec.ts:301:19\n    at /home/" +
      marker +
      "/secret.ts:4:1",
    snippet: marker,
    value: marker,
  });
  expect(error).toEqual({
    category: "assertion",
    matcher: "toHaveText",
    message: "toHaveText assertion failed",
    timeoutMs: 5000,
    location: { file: "insights.spec.ts", line: 301, column: 19 },
    stack: [{ file: "insights.spec.ts", line: 301, column: 19 }],
  });
  expect(safeTitle("insights.spec.ts", 1, marker)).toBe("Parameterized test");
});
test("reporter classifies timeouts and drops unknown messages", () => {
  expect(
    diagnostic({ message: "Test timeout of 30000ms exceeded." }),
  ).toMatchObject({ category: "timeout", timeoutMs: 30000 });
  expect(
    diagnostic({
      message: "private body",
      location: { file: "/tmp/private.ts", line: 1, column: 1 },
    }),
  ).toMatchObject({
    message: "execution failed",
    location: { file: "unknown" },
  });
});

test("navigation diagnostics expose only known routes, flags and HTTP status codes", () => {
  const inspect = (text: string) =>
    navigationDiagnostic([
      {
        name: "navigation",
        contentType: "application/json",
        body: Buffer.from(text),
      },
    ]);
  const privateValue = "Bearer private-marker";
  const sample = {
    previous: "/login",
    intended: "/reports",
    actual: "/login",
    hasQuery: true,
    hasHash: false,
    cookie: privateValue,
    password: privateValue,
    expected: privateValue,
    responses: [
      { endpoint: "/api/v1/auth/login", status: 401, body: privateValue },
      { endpoint: "/api/v1/stats?secret=" + privateValue, status: 200 },
      { endpoint: "/api/v1/audit", status: privateValue },
    ],
  };
  expect(inspect(JSON.stringify(sample))).toEqual({
    previous: "/login",
    intended: "/reports",
    expected: "exact /reports",
    actual: "/login",
    hasQuery: true,
    hasHash: false,
    responses: [{ endpoint: "/api/v1/auth/login", status: 401 }],
  });
  expect(
    inspect(
      JSON.stringify({
        ...sample,
        actual: "/login?token=" + privateValue,
        previous: "/home/private-marker",
        hasQuery: privateValue,
      }),
    ),
  ).toMatchObject({ actual: "unknown", previous: "unknown", hasQuery: false });
  expect(
    inspect(JSON.stringify({ ...sample, intended: privateValue })),
  ).toBeUndefined();
  expect(inspect(privateValue)).toBeUndefined();
});

test("only approved browser facts and accessibility selectors reach CI", () => {
  const secret = "private-marker";
  expect(
    diagnostic({
      message:
        "expect(locator).toHaveCount(expected)\nExpected: 25\nReceived: 0",
    }),
  ).toMatchObject({ matcher: "toHaveCount", expected: 25, actual: 0 });
  expect(
    diagnostic({
      message:
        "expect(locator).toHaveText(expected)\nExpected: " +
        secret +
        "\nReceived: " +
        secret,
    }),
  ).not.toHaveProperty("actual");
  const attach = (name: string, value: unknown) => ({
    name,
    contentType: "application/json",
    body: Buffer.from(JSON.stringify(value)),
  });
  const data = failureContext([
    attach("axe", {
      screen: "login",
      violations: [
        {
          id: "color-contrast",
          count: 1,
          targets: ["button", "#" + secret],
          html: secret,
        },
        { id: secret, targets: [secret] },
      ],
    }),
    attach("browser", {
      browser: "chromium",
      width: 1440,
      height: 900,
      route: "/login?token=" + secret,
      errors: ["TypeError", secret],
      responses: [
        { endpoint: "/api/v1/stats", status: 503, body: secret },
        { endpoint: secret, status: 401 },
      ],
    }),
    attach("axe", { screen: secret, violations: [null] }),
    attach("browser", secret),
  ]);
  expect(JSON.stringify(data)).not.toContain(secret);
  expect(data.browser).toEqual({
    browser: "chromium",
    width: 1440,
    height: 900,
    route: "unknown",
    errors: ["TypeError", "unknown"],
    responses: [{ endpoint: "/api/v1/stats", status: 503 }],
  });
  expect(data.accessibility[0]).toMatchObject({
    screen: "login",
    expected: 0,
    actual: 2,
    violations: [
      { id: "color-contrast", count: 1, targets: ["button", "unknown"] },
      { id: "unknown" },
    ],
  });
});
