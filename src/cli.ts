#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { validateLlmsTxt, validateUrl } from "./validator.js";
import type { ConformanceLevel } from "./types.js";

const LEVEL_RANK: Record<ConformanceLevel, number> = {
  none: 0,
  core: 1,
  recommended: 2,
  extended: 3,
};

function printUsage(): void {
  console.log(`Usage: llms-txt-validator <file-or-url> [options]

Options:
  --json                       Output result as JSON
  --strict                     Exit with code 1 if any warning is present
  --level <core|recommended|extended>
                               Require minimum conformance level
  -h, --help                   Show help`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let target: string | undefined;
  let json = false;
  let strict = false;
  let minLevel: ConformanceLevel = "core";

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-h" || arg === "--help") {
      printUsage();
      process.exit(0);
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--strict") {
      strict = true;
    } else if (arg === "--level") {
      const next = args[++i];
      if (next === "core" || next === "recommended" || next === "extended") {
        minLevel = next;
      } else {
        console.error(`Invalid --level value: ${next ?? "(missing)"}`);
        process.exit(2);
      }
    } else if (arg.startsWith("-")) {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    } else if (!target) {
      target = arg;
    } else {
      console.error(`Unexpected argument: ${arg}`);
      process.exit(2);
    }
  }

  if (!target) {
    printUsage();
    process.exit(2);
  }

  const isUrl = /^https?:\/\//i.test(target);
  const result = isUrl
    ? await validateUrl(target)
    : validateLlmsTxt(await readFile(target, "utf8"));

  const warnings = result.diagnostics.filter((d) => d.severity === "warning");
  const meetsLevel = LEVEL_RANK[result.level] >= LEVEL_RANK[minLevel];
  const passed = result.valid && meetsLevel && (!strict || warnings.length === 0);

  if (json) {
    console.log(JSON.stringify({ target, passed, ...result }, null, 2));
  } else {
    console.log(`Target: ${target}`);
    console.log(`Level:  ${result.level}`);
    console.log(
      `Summary: ${result.parsed.sections.length} section(s), ${result.parsed.entries.length} entry/entries`,
    );
    for (const d of result.diagnostics) {
      const loc = d.line ? `:${d.line}` : "";
      console.log(`  [${d.severity.toUpperCase()}] (${d.code}${loc}) ${d.message}`);
    }
    console.log(passed ? "PASS" : "FAIL");
  }

  process.exit(passed ? 0 : 1);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
