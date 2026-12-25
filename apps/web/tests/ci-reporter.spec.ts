import { test, expect } from "@playwright/test";
import { diagnostic, safeTitle } from "./ci-reporter";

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
