import type { Reporter, TestModule } from "vitest/node";

// A long list would push itself out of the tail verify keeps.
const LIMIT = 30;

/** Ends stdout with one line per failed test, or per file that failed without one (an import or a hook). */
export default class FailedNames implements Reporter {
  onTestRunEnd(modules: ReadonlyArray<TestModule>): void {
    const names = modules.flatMap((module) => {
      const tests = [...module.children.allTests("failed")].map((test) => `${module.relativeModuleId} > ${test.fullName}`);
      return tests.length || module.state() !== "failed" ? tests : [module.relativeModuleId];
    });
    if (!names.length) return;
    const lines = names.slice(0, LIMIT).map((name) => `FAILED ${name}`);
    if (names.length > LIMIT) lines.push(`FAILED ... and ${names.length - LIMIT} more`);
    process.stdout.write(`\n${lines.join("\n")}\n`);
  }
}
