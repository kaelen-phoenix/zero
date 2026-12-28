import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findSecret, REDACTED, redact } from "../src/secrets.js";

/**
 * Every fake credential here is assembled from parts at run time, so neither
 * zero nor any other secret scanner takes this file for a leak.
 */
const SHAPES: [name: string, credential: string][] = [
  ["sk-ant-", "sk-ant-" + "aB3_-".repeat(5)],
  ["sk-", "sk-" + "aB3x".repeat(6)],
  ["sk-proj-", "sk-proj-" + "aB3_-".repeat(5)],
  ["ghp_", "ghp_" + "aB3".repeat(12)],
  ["github_pat_", "github_pat_" + "aB3_".repeat(10)],
  ["AKIA", "AKIA" + "X".repeat(16)],
  ["AIza", "AIza" + "aB3_-".repeat(7)],
  ["IGAA", "IGAA" + "aB3_-".repeat(5)],
  ["EAA", "EAA" + "aB3x".repeat(6)],
  ["xoxb-", "xoxb-" + "12ab-".repeat(4) + "cd"],
];

/** Matches no credential shape, so only the assignment rule can hide it. */
const PLAIN_VALUE = "plain.value.123";

function pemBlock(label: string): string {
  const dashes = "-".repeat(5);
  const body = ["M".repeat(64), "a+/9".repeat(16), "Zz0=".repeat(4)];
  return [`${dashes}BEGIN ${label}${dashes}`, ...body, `${dashes}END ${label}${dashes}`].join("\n");
}

describe("credential shapes", () => {
  // Neutral words around the credential: after `token:` the assignment rule would hide a broken pattern.
  it.each(SHAPES)("finds and redacts exactly a %s credential", (_, credential) => {
    const text = `before ${credential} after`;
    expect(findSecret(text)).toBe(credential);
    expect(redact(text)).toBe("before [REDACTED] after");
  });

  it.each(["PRIVATE KEY", "RSA PRIVATE KEY"])("finds and redacts a whole multi-line %s block", (label) => {
    const block = pemBlock(label);
    const text = `line before\n${block}\nline after`;
    expect(findSecret(text)).toBe(block);
    expect(redact(text)).toBe("line before\n[REDACTED]\nline after");
  });
});

describe("credential assignments", () => {
  it.each([
    ["quoted", 'api_key="', '"'],
    ["colon", "token: ", ""],
    ["uppercase", "PASSWORD=", ""],
  ])("hides only the value of a %s assignment", (_, before, after) => {
    const line = (value: string) => `use ${before}${value}${after} to connect`;
    expect(findSecret(line(PLAIN_VALUE))).toBeUndefined();
    expect(redact(line(PLAIN_VALUE))).toBe(line(REDACTED));
  });

  it("hides a value of exactly 8 characters", () => {
    expect(redact(`token: ${"v".repeat(8)}`)).toBe("token: [REDACTED]");
  });
});

describe("harmless text", () => {
  it.each([
    ["a 7-character value", `token: ${"v".repeat(7)}`],
    ["a quoted 7-character value", `api_key="${"v".repeat(7)}"`],
    ["a sentence without secrets", "The build finished and every test passed."],
  ])("leaves %s unchanged", (_, text) => {
    expect(redact(text)).toBe(text);
    expect(findSecret(text)).toBeUndefined();
  });
});

it("this file holds no literal that looks like a credential", () => {
  expect(findSecret(readFileSync(new URL(import.meta.url), "utf8"))).toBeUndefined();
});
