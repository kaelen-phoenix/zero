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

describe("prefixed credential keys", () => {
  it.each(["GITHUB_TOKEN=", "client_secret=", "MY_API_KEY: ", "accessToken=", "x-api-key: "])("hides only the value after %s", (before) => {
    const line = (value: string) => `use ${before}${value} to connect`;
    expect(redact(line(PLAIN_VALUE))).toBe(line(REDACTED));
  });

  it("hides two secrets on one line", () => {
    const line = (a: string, b: string) => `A_TOKEN=${a} B_SECRET=${b}`;
    expect(redact(line(PLAIN_VALUE, "other.value.456"))).toBe(line(REDACTED, REDACTED));
  });
});

describe("serialised credentials", () => {
  it.each([["compact", undefined], ["indented", 2]])("hides the quoted values of %s JSON and keeps it valid", (_, indent) => {
    const json = (value: string) => JSON.stringify({ password: value, name: "harmless value", client_secret: value }, null, indent);
    expect(redact(json(PLAIN_VALUE))).toBe(json(REDACTED));
  });

  it("leaves unquoted JSON values unchanged", () => {
    const nested = '{"a":'.repeat(4) + '{"token":null}' + "}".repeat(4);
    for (const text of ['{"token":12345678}', nested]) {
      JSON.parse(text);
      expect(redact(text)).toBe(text);
    }
  });

  it("hides an assignment inside a serialised string", () => {
    const json = (value: string) => JSON.stringify({ command: `run token="${value}" now` });
    expect(redact(json(PLAIN_VALUE))).toBe(json(REDACTED));
  });

  it("hides a value in JSON serialised twice", () => {
    const json = (value: string) => JSON.stringify(JSON.stringify({ password: value }));
    expect(redact(json(PLAIN_VALUE))).toBe(json(REDACTED));
  });

  it("keeps the JSON valid when the value ends in a backslash", () => {
    const json = (value: string) => JSON.stringify({ command: `password=${value}\\` });
    expect(redact(json(PLAIN_VALUE))).toBe(json(REDACTED));
  });
});

describe("redaction time", () => {
  const LENGTH = 200_000;
  const fill = (part: string) => part.repeat(Math.ceil(LENGTH / part.length)).slice(0, LENGTH);
  const timed = (text: string) => {
    const start = performance.now();
    const out = redact(text);
    expect(performance.now() - start).toBeLessThan(1000);
    return out;
  };

  // Compared with a boolean, so a failure does not print 200,000 characters.
  it.each([
    ["a repeated letter", fill("a")],
    ["repeated token", fill("token")],
    ["repeated a-", fill("a-")],
    ["token and spaces", "token" + " ".repeat(LENGTH - 5)],
    ["token and backslashes", "token" + "\\".repeat(LENGTH - 5)],
  ])("stays linear on %s without a separator", (_, text) => {
    expect(timed(text) === text).toBe(true);
  });

  it("stays linear on a long assigned value", () => {
    expect(timed("token=" + "a".repeat(LENGTH)) === "token=[REDACTED]").toBe(true);
    timed("token=" + "\\".repeat(LENGTH) + '"');
  });
});

describe("harmless text", () => {
  it.each([
    ["a counter in camel case", "maxTokens: 12345678"],
    ["a counter in snake case", "token_count: 12345678"],
    ["a 7-character value after a prefixed key", `GITHUB_TOKEN=${"v".repeat(7)}`],
    ["a 7-character JSON value", JSON.stringify({ password: "v".repeat(7) })],
    ["a 7-character value between escaped quotes", `token=\\"${"v".repeat(7)}\\"`],
    ["a 7-character value", `token: ${"v".repeat(7)}`],
    ["a quoted 7-character value", `api_key="${"v".repeat(7)}"`],
    ["a sentence without secrets", "The build finished and every test passed."],
  ])("leaves %s unchanged", (_, text) => {
    expect(redact(text)).toBe(text);
    expect(findSecret(text)).toBeUndefined();
  });
});

it.each([
  ["a prefixed key", `GITHUB_TOKEN=${PLAIN_VALUE}`],
  ["a JSON key", JSON.stringify({ password: PLAIN_VALUE })],
  ["escaped quotes", `token=\\"${PLAIN_VALUE}\\"`],
])("findSecret does not reject an assignment with %s", (_, text) => {
  expect(redact(text)).toContain(REDACTED);
  expect(findSecret(text)).toBeUndefined();
});

it("this file holds no literal that looks like a credential", () => {
  expect(findSecret(readFileSync(new URL(import.meta.url), "utf8"))).toBeUndefined();
});

describe("quoted values redacted whole", () => {
  const phrase = "una frase larga";
  it.each([
    [`use password="${phrase}" now`, `use password="${REDACTED}" now`],
    [`api_key: '${phrase}'`, `api_key: '${REDACTED}'`],
    [`token=\\"${phrase}\\" fin`, `token=\\"${REDACTED}\\" fin`],
    [`password="frase con d'espacios aqui"`, `password="${REDACTED}"`],
    [`{"password": "${REDACTED} muy larga"}`, `{"password": "${REDACTED}"}`],
    [`"password": "${phrase}"`, `"password": "${REDACTED}"`],
    [`password="${phrase}" token='otra ${phrase}'`, `password="${REDACTED}" token='${REDACTED}'`],
    [`password="a b c d"`, `password="a b c d"`],
    [`token: abcdefgh ijk`, `token: ${REDACTED} ijk`],
    [`password="abcdefghij klm`, `password="${REDACTED} klm`],
    [`password="abcdefghij klm\nx "`, `password="${REDACTED} klm\nx "`],
  ])("redacts %j", (input, expected) => {
    expect(redact(input)).toBe(expected);
  });

  it("keeps serialised JSON valid, once and twice", () => {
    const once = JSON.stringify({ password: phrase, name: "harmless value" });
    expect(redact(once)).toBe(JSON.stringify({ password: REDACTED, name: "harmless value" }));
    const twice = JSON.stringify(JSON.stringify({ password: phrase }));
    const result = redact(twice);
    expect(result).toBe(JSON.stringify(JSON.stringify({ password: REDACTED })));
    expect(JSON.parse(JSON.parse(result))).toEqual({ password: REDACTED });
  });

  it("stays linear with unclosed quotes", () => {
    for (const unit of ['token="', "password=\"a "]) {
      const text = unit.repeat(Math.ceil(200_000 / unit.length));
      const started = Date.now();
      redact(text);
      expect(Date.now() - started).toBeLessThan(1000);
    }
  });

  it("findSecret does not reject a quoted phrase", () => {
    expect(findSecret(`password="${phrase}"`)).toBeUndefined();
  });
});
