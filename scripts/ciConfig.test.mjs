import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Guards the CI setup against a failure that already happened once: scripts ran
// `npx firebase-tools` with no version, so CI silently picked up whatever was
// newest. firebase-tools 16 (Dec 2026) dropped support for Java < 25, the
// workflow had Java 21, and the rules tests broke on a PR that touched nothing
// related. Pinning makes a CI-tool upgrade a deliberate, reviewed change.

const ROOT = join(import.meta.dirname, "..");
const read = (relative) => readFileSync(join(ROOT, relative), "utf8");

const packageJson = JSON.parse(read("package.json"));
const workflowDir = join(ROOT, ".github", "workflows");
const workflows = readdirSync(workflowDir)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => ({
    name,
    text: readFileSync(join(workflowDir, name), "utf8"),
  }));

// Comments may mention the command (e.g. to explain the pin); only real
// invocations count, so full-line comments are dropped before scanning.
const withoutComments = (text) =>
  text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");

// every place CI or a script invokes the firebase CLI
const invocations = [
  ...Object.entries(packageJson.scripts).map(([name, command]) => ({
    where: `package.json script "${name}"`,
    command,
  })),
  ...workflows.map(({ name, text }) => ({
    where: `.github/workflows/${name}`,
    command: withoutComments(text),
  })),
].flatMap(({ where, command }) =>
  [...command.matchAll(/npx\s+(?:--yes\s+)?firebase-tools(@\S+)?/g)].map(
    (match) => ({ where, version: match[1]?.slice(1) ?? null }),
  ),
);

const EXACT_VERSION = /^\d+\.\d+\.\d+$/;

describe("firebase-tools in CI", () => {
  it("is actually used somewhere (so this guard is not vacuous)", () => {
    expect(invocations.length).toBeGreaterThanOrEqual(2);
  });

  it("is always pinned to an exact version, never 'latest' or a range", () => {
    invocations.forEach(({ where, version }) => {
      expect(version, `${where} runs firebase-tools unpinned`).toMatch(
        EXACT_VERSION,
      );
    });
  });

  it("uses one single version everywhere, so tests and deploy cannot drift apart", () => {
    const versions = new Set(invocations.map(({ version }) => version));
    expect([...versions]).toHaveLength(1);
  });

  it("has a Java version new enough for the pinned firebase-tools (16+ needs Java 25+)", () => {
    const [{ version }] = invocations;
    const major = Number(version.split(".")[0]);
    const javaVersions = workflows.flatMap(({ text }) =>
      [...text.matchAll(/java-version:\s*['"]?(\d+)/g)].map((m) =>
        Number(m[1]),
      ),
    );

    expect(javaVersions.length).toBeGreaterThan(0);
    const required = major >= 16 ? 25 : 21;
    javaVersions.forEach((java) =>
      expect(java).toBeGreaterThanOrEqual(required),
    );
  });
});
