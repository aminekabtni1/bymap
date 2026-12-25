import { writeFileSync } from "node:fs";
import { basename } from "node:path";
import type {
  Reporter,
  TestCase,
  TestResult,
  FullResult,
} from "@playwright/test/reporter";

// Never serialize Playwright errors, attachments, titles or captured HTTP traffic.
export default class CIReporter implements Reporter {
  private readonly results: {
    file: string;
    line: number;
    status: TestResult["status"];
  }[] = [];
  onTestEnd(test: TestCase, result: TestResult) {
    const { file, line } = test.location;
    const entry = { file: basename(file), line, status: result.status };
    this.results.push(entry);
    if (result.status !== "passed") console.log(entry);
  }
  onError() {
    console.error("Playwright runner error. Reproduce locally for details.");
  }
  onEnd({ status }: FullResult) {
    console.log("Browser suite", status, this.results.length, "results");
    writeFileSync(
      "ci-browser-results.json",
      JSON.stringify({ status, results: this.results }),
    );
  }
}
