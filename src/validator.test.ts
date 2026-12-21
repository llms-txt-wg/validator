import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateLlmsTxt } from "./validator.js";

describe("validateLlmsTxt", () => {
  it("accepts a full extended-level file with Base URL and relative links", () => {
    const sample = `# Example Project

> Short summary of the project.

Base URL: https://example.com/docs/
Last-Updated: 2026-12-21

## Guides

- [Quickstart](quickstart.md): Get started quickly.
- [Config](config.md): Configuration options.
`;
    const res = validateLlmsTxt(sample);
    assert.equal(res.valid, true);
    assert.equal(res.level, "extended");
    assert.equal(res.parsed.entries[0]?.resolvedUrl, "https://example.com/docs/quickstart.md");
  });

  it("rejects an HTML shell response", () => {
    const res = validateLlmsTxt("<!DOCTYPE html><html><body>404</body></html>");
    assert.equal(res.valid, false);
    assert.equal(res.level, "none");
    assert.equal(res.diagnostics[0]?.code, "html-body");
  });

  it("flags missing H1 heading as a core error", () => {
    const res = validateLlmsTxt("## Docs\n\n- [A](https://example.com/a.md): Desc\n");
    assert.equal(res.valid, false);
    assert.ok(res.diagnostics.some((d) => d.code === "missing-h1"));
  });
});
