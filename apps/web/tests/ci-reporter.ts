import { safeScan, safeBrowser } from "./diagnostics";
import { safeNavigation } from "./navigation-data";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import type {
  Reporter,
  TestCase,
  TestResult,
  TestError,
  FullResult,
  Suite,
  FullConfig,
} from "@playwright/test/reporter";

const directory = join(process.cwd(), "tests");
const sources = new Map(
  readdirSync(directory)
    .filter((name) => /^[\w-]+(?:\.spec)?\.(?:ts|mts)$/.test(name))
    .map((name) => [
      name,
      readFileSync(join(directory, name), "utf8").split(/\r?\n/),
    ]),
);
function sourceFile(path: string) {
  const file = basename(path);
  return sources.has(file) ? file : "unknown";
}

// Accept static test names from checked-in code only. Never print interpolated values.
export function safeTitle(file: string, line: number, title: string) {
  const source = sources
    .get(file)
    ?.slice(line - 1, line + 1)
    .join(" ");
  if (
    !source?.includes(JSON.stringify(title)) ||
    /[\r\n]|::|password\s*[:=]|cookie\s*[:=]|authorization\s*[:=]|bearer\s+\S{12}|[\w-]{32}/i.test(
      title,
    )
  )
    return "Parameterized test";
  return title;
}
function location(file: string, line: number, column: number) {
  return { file: sourceFile(file), line, column };
}

// Only expose small element counts and fixed state words, never arbitrary matcher values.
function comparison(matcher: string | undefined, text: string) {
  if (!matcher) return;
  const value = (label: string) => {
    const line = text.split("\n").find((row) => row.startsWith(label + ":"));
    const word = line?.slice(label.length + 1).trim();
    if (!word) return;
    if (matcher === "toHaveCount" && /^\d{1,3}$/.test(word))
      return Number(word);
    if (
      [
        "visible",
        "hidden",
        "enabled",
        "disabled",
        "true",
        "false",
        "focused",
        "editable",
      ].includes(word)
    )
      return word;
    return;
  };
  const expected = value("Expected"),
    actual = value("Received");
  if (expected !== undefined && actual !== undefined)
    return { expected, actual };
}

// Construct messages from a small vocabulary. Raw errors can include DOM, tokens and response bodies.
export function diagnostic(error: TestError) {
  const text = stripVTControlCharacters(error.message ?? "");
  const matcher =
    /\b(to(?:BeVisible|BeHidden|BeFocused|BeEnabled|BeDisabled|BeEditable|BeAttached|HaveAccessibleName|HaveAccessibleDescription|BeEmpty|BeNull|HaveLength|HaveURL|HaveCount|HaveText|ContainText|HaveValue|HaveAttribute|HaveCSS|Equal|Be|MatchObject|Match|BeTruthy|BeGreaterThan|BeLessThanOrEqual))\s*\(/.exec(
      text,
    )?.[1];
  const timeout = /\b(?:Timeout|timeout|Timeout:)\s*(?:of )?(\d{1,7})ms\b/.exec(
    text,
  )?.[1];
  const operation =
    /\b(locator\.(?:click|fill|press|selectOption|waitFor)|page\.(?:goto|waitForResponse|waitForRequest|waitForURL)):/.exec(
      text,
    )?.[1];
  const category =
    matcher || /^expect\(/.test(text)
      ? "assertion"
      : timeout
        ? "timeout"
        : text.includes("strict mode violation")
          ? "ambiguous locator"
          : "execution";
  const stack = [];
  for (const match of (error.stack ?? "").matchAll(
    /^\s*at .*[/\\]([\w.-]+):(\d+):(\d+)\)?$/gm,
  )) {
    const [, file, line, column] = match;
    if (file && sources.has(file))
      stack.push(location(file, Number(line), Number(column)));
    if (stack.length === 4) break;
  }
  const at = error.location;
  return {
    category,
    ...(matcher ? { matcher, ...comparison(matcher, text) } : {}),
    message: matcher
      ? matcher + " assertion failed"
      : timeout
        ? (operation ?? "Operation") + " timed out"
        : category + " failed",
    timeoutMs: timeout ? Number(timeout) : undefined,
    location: at ? location(at.file, at.line, at.column) : stack[0],
    stack,
  };
}
type Attachments = TestResult["attachments"];
function decode(attachment: Attachments[number]): unknown {
  const { body, contentType } = attachment;
  if (!body || body.length > 8192 || contentType !== "application/json") return;
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    return;
  }
}
export function navigationDiagnostic(attachments: Attachments) {
  const nav = attachments.find((a) => a.name === "navigation");
  return nav && safeNavigation(decode(nav));
}
export function failureContext(attachments: Attachments) {
  const browser = attachments.find((a) => a.name === "browser");
  return {
    browser: browser && safeBrowser(decode(browser)),
    accessibility: attachments
      .filter((a) => a.name === "axe")
      .slice(0, 8)
      .map((a) => safeScan(decode(a)))
      .filter(Boolean),
  };
}
function entry(test: TestCase, result: TestResult) {
  const { file, line, column } = test.location;
  const source = location(file, line, column);
  return {
    ...source,
    title: safeTitle(source.file, line, test.title),
    status: result.status,
    durationMs: result.duration,
    retry: result.retry,
    testTimeoutMs: test.timeout,
    navigation: navigationDiagnostic(result.attachments),
    ...(result.status !== "passed" ? failureContext(result.attachments) : {}),
    errors: result.errors.slice(0, 3).map(diagnostic),
  };
}
export default class CIReporter implements Reporter {
  private readonly results: ReturnType<typeof entry>[] = [];
  private readonly errors: ReturnType<typeof diagnostic>[] = [];
  private tests: TestCase[] = [];
  onBegin(_config: FullConfig, suite: Suite) {
    this.tests = suite.allTests();
  }
  onTestEnd(test: TestCase, result: TestResult) {
    const record = entry(test, result);
    this.results.push(record);
    if (result.status !== "passed") console.log(JSON.stringify(record));
  }
  onError(error: TestError) {
    const safe = diagnostic(error);
    this.errors.push(safe);
    console.error(JSON.stringify(safe));
  }
  onEnd({ status }: FullResult) {
    const counts = { passed: 0, failed: 0, skipped: 0, flaky: 0 };
    for (const test of this.tests) {
      const outcome = test.outcome();
      counts[
        outcome === "expected"
          ? "passed"
          : outcome === "unexpected"
            ? "failed"
            : outcome
      ]++;
    }
    console.log("Browser suite", status, counts);
    writeFileSync(
      "ci-browser-results.json",
      JSON.stringify({
        status,
        counts,
        errors: this.errors,
        results: this.results,
      }),
    );
  }
}
