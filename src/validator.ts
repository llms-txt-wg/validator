import type {
  ConformanceLevel,
  Diagnostic,
  LlmsEntry,
  ParsedLlmsTxt,
  ValidateOptions,
  ValidationResult,
} from "./types.js";

const HTML_SHELL_RE = /^\s*(?:<!doctype\s+html|<html[\s>])/i;
const H1_RE = /^#\s+(.+?)\s*$/;
const H2_RE = /^##\s+(.+?)\s*$/;
const H3_RE = /^###\s+(.+?)\s*$/;
const HEADING_RE = /^#{1,6}\s+/;
const LIST_ENTRY_RE = /^[-*]\s+\[([^\]]+)\]\(([^)\s]+)\)(?:\s*:\s*(.*))?$/;
const META_LINE_RE = /^([A-Za-z][A-Za-z0-9 -]*):\s*(.+?)\s*$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const DISALLOWED_SCHEME_RE = /^(?:javascript|data|file|vbscript):/i;
const ABSOLUTE_HTTP_RE = /^https?:\/\//i;
const MAX_RECOMMENDED_BYTES = 1024 * 1024; // 1 MiB

function isValidHttpUrl(raw: string): boolean {
  if (!ABSOLUTE_HTTP_RE.test(raw)) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateLlmsTxt(
  rawContent: string,
  options: ValidateOptions = {},
): ValidationResult {
  const diagnostics: Diagnostic[] = [];
  const hasBom = rawContent.startsWith("\uFEFF");
  const content = hasBom ? rawContent.slice(1) : rawContent;
  const byteLength = options.byteLength ?? Buffer.byteLength(rawContent, "utf8");

  const parsed: ParsedLlmsTxt = {
    hasBom,
    sections: [],
    entries: [],
  };

  if (options.httpStatus !== undefined && options.httpStatus !== 200) {
    diagnostics.push({
      code: "http-status",
      severity: "error",
      level: "core",
      message: `Expected HTTP 200 OK, received ${options.httpStatus}.`,
    });
  }

  if (options.contentType) {
    const mime = options.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
    if (mime === "text/html" || mime === "application/xhtml+xml") {
      diagnostics.push({
        code: "html-content-type",
        severity: "error",
        level: "core",
        message: `Content-Type MUST NOT be HTML (${options.contentType}).`,
      });
    } else if (mime !== "text/markdown" && mime !== "text/plain") {
      diagnostics.push({
        code: "unexpected-content-type",
        severity: "warning",
        level: "recommended",
        message: `Expected text/markdown or text/plain Content-Type, received "${options.contentType}".`,
      });
    }
  }

  if (byteLength > MAX_RECOMMENDED_BYTES) {
    diagnostics.push({
      code: "file-too-large",
      severity: "warning",
      level: "recommended",
      message: `File size (${byteLength} bytes) exceeds recommended 1 MiB limit.`,
    });
  }

  if (hasBom) {
    diagnostics.push({
      code: "utf8-bom",
      severity: "warning",
      level: "recommended",
      line: 1,
      message: "Leading UTF-8 BOM detected; publishers SHOULD omit BOM for new files.",
    });
  }

  if (content.trim().length === 0) {
    diagnostics.push({
      code: "empty-file",
      severity: "error",
      level: "core",
      message: "llms.txt content is empty.",
    });
    return { valid: false, level: "none", diagnostics, parsed };
  }

  if (HTML_SHELL_RE.test(content)) {
    diagnostics.push({
      code: "html-body",
      severity: "error",
      level: "core",
      line: 1,
      message: "Response body appears to be an HTML document rather than Markdown.",
    });
    return { valid: false, level: "none", diagnostics, parsed };
  }

  const lines = content.split(/\r?\n/);

  if (lines[0]?.trim() === "---") {
    diagnostics.push({
      code: "yaml-frontmatter",
      severity: "warning",
      level: "extended",
      line: 1,
      message: "YAML frontmatter is discouraged; use plain Key: Value lines in the preamble instead.",
    });
  }

  let inSection = false;
  let currentSection = "";
  let currentOptional = false;
  let h1Count = 0;
  let sawFirstNonEmpty = false;
  let expectingSummary = false;
  const summaryLines: string[] = [];
  const seenUrls = new Set<string>();
  let usedRelativeUrls = false;
  let entriesWithoutDesc = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();

    if (trimmed.length === 0) {
      if (summaryLines.length > 0) expectingSummary = false;
      continue;
    }

    const h1Match = H1_RE.exec(rawLine);
    if (h1Match) {
      h1Count++;
      if (!sawFirstNonEmpty) {
        parsed.title = h1Match[1];
        parsed.titleLine = lineNo;
        expectingSummary = true;
      } else {
        diagnostics.push({
          code: "multiple-h1",
          severity: "warning",
          level: "core",
          line: lineNo,
          message: "Multiple H1 headings found; llms.txt should have a single H1 title.",
        });
      }
      sawFirstNonEmpty = true;
      continue;
    }

    if (!sawFirstNonEmpty) {
      sawFirstNonEmpty = true;
      diagnostics.push({
        code: "h1-not-first",
        severity: "warning",
        level: "core",
        line: lineNo,
        message: "The H1 title should be the first non-empty line in the document.",
      });
    }

    if (expectingSummary && trimmed.startsWith(">")) {
      summaryLines.push(trimmed.replace(/^>\s?/, ""));
      continue;
    }
    if (summaryLines.length > 0 && expectingSummary) {
      expectingSummary = false;
    }

    const h2Match = H2_RE.exec(rawLine);
    if (h2Match) {
      inSection = true;
      expectingSummary = false;
      currentSection = h2Match[1];
      currentOptional = currentSection.toLowerCase() === "optional";
      parsed.sections.push(currentSection);
      continue;
    }

    const h3Match = H3_RE.exec(rawLine);
    if (h3Match) {
      if (!inSection) {
        diagnostics.push({
          code: "preamble-heading",
          severity: "warning",
          level: "recommended",
          line: lineNo,
          message: "Headings MUST NOT appear in the preamble before the first H2 section.",
        });
      } else {
        currentSection = h3Match[1];
      }
      continue;
    }

    if (!inSection) {
      if (HEADING_RE.test(rawLine)) {
        diagnostics.push({
          code: "preamble-heading",
          severity: "warning",
          level: "recommended",
          line: lineNo,
          message: "Headings MUST NOT appear in the preamble before the first H2 section.",
        });
        continue;
      }

      const metaMatch = META_LINE_RE.exec(trimmed);
      if (metaMatch) {
        const key = metaMatch[1].trim().toLowerCase();
        const val = metaMatch[2].trim();
        if (key === "base url") {
          if (isValidHttpUrl(val)) {
            parsed.baseUrl = val;
          } else {
            diagnostics.push({
              code: "invalid-base-url",
              severity: "error",
              level: "extended",
              line: lineNo,
              message: `Base URL must be an absolute http:// or https:// URL, got "${val}".`,
            });
          }
        } else if (key === "last-updated") {
          if (ISO_DATE_RE.test(val)) {
            parsed.lastUpdated = val;
          } else {
            diagnostics.push({
              code: "invalid-last-updated",
              severity: "warning",
              level: "extended",
              line: lineNo,
              message: `Last-Updated should use ISO-8601 format (e.g., 2026-12-21), got "${val}".`,
            });
          }
        }
      }
      continue;
    }

    const entryMatch = LIST_ENTRY_RE.exec(trimmed);
    if (entryMatch) {
      const title = entryMatch[1].trim();
      const url = entryMatch[2].trim();
      const description = entryMatch[3]?.trim() || undefined;

      if (DISALLOWED_SCHEME_RE.test(url)) {
        diagnostics.push({
          code: "disallowed-scheme",
          severity: "error",
          level: "core",
          line: lineNo,
          message: `Disallowed URL scheme in entry "${title}": ${url}`,
        });
        continue;
      }

      let resolvedUrl: string | undefined;
      if (ABSOLUTE_HTTP_RE.test(url)) {
        resolvedUrl = url;
      } else {
        usedRelativeUrls = true;
        const base = parsed.baseUrl ?? options.sourceUrl;
        if (base && isValidHttpUrl(base)) {
          try {
            resolvedUrl = new URL(url, base).href;
          } catch {
            diagnostics.push({
              code: "invalid-entry-url",
              severity: "warning",
              level: "recommended",
              line: lineNo,
              message: `Could not resolve relative URL "${url}" against "${base}".`,
            });
          }
        }
      }

      const dedupeKey = resolvedUrl ?? url;
      if (seenUrls.has(dedupeKey)) {
        diagnostics.push({
          code: "duplicate-link",
          severity: "warning",
          level: "recommended",
          line: lineNo,
          message: `Duplicate link URL: ${dedupeKey}`,
        });
      }
      seenUrls.add(dedupeKey);

      if (!description) {
        entriesWithoutDesc++;
      }

      const entry: LlmsEntry = {
        title,
        url,
        resolvedUrl,
        description,
        section: currentSection,
        optional: currentOptional,
        line: lineNo,
      };
      parsed.entries.push(entry);
    }
  }

  if (summaryLines.length > 0) {
    parsed.summary = summaryLines.join(" ");
  }

  if (h1Count === 0) {
    diagnostics.push({
      code: "missing-h1",
      severity: "error",
      level: "core",
      message: "Missing required H1 heading (# Project Name).",
    });
  }

  if (!parsed.summary) {
    diagnostics.push({
      code: "missing-summary",
      severity: "warning",
      level: "recommended",
      message: "Missing recommended blockquote summary (> ...) after the H1 title.",
    });
  }

  if (parsed.sections.length === 0) {
    diagnostics.push({
      code: "missing-sections",
      severity: "warning",
      level: "recommended",
      message: "No H2 sections found; group links under descriptive ## headings.",
    });
  }

  if (entriesWithoutDesc > 0) {
    diagnostics.push({
      code: "missing-descriptions",
      severity: "warning",
      level: "recommended",
      message: `${entriesWithoutDesc} link entr${entriesWithoutDesc === 1 ? "y is" : "ies are"} missing a ': description' note.`,
    });
  }

  if (options.httpStatus !== undefined && options.hasCachingHeader === false) {
    diagnostics.push({
      code: "missing-caching-header",
      severity: "info",
      level: "recommended",
      message: "No caching header (ETag, Last-Modified, or Cache-Control) detected.",
    });
  }

  if (usedRelativeUrls && !parsed.baseUrl) {
    diagnostics.push({
      code: "relative-without-base-url",
      severity: "info",
      level: "extended",
      message: "Relative links used without a Base URL: line in the preamble; links resolve against the retrieval URL.",
    });
  }

  const hasCoreError = diagnostics.some((d) => d.level === "core" && d.severity === "error");
  const hasAnyError = diagnostics.some((d) => d.severity === "error");
  const hasRecommendedIssue = diagnostics.some(
    (d) => d.level === "recommended" && (d.severity === "error" || d.severity === "warning"),
  );
  const hasExtendedSignal = Boolean(parsed.baseUrl || parsed.lastUpdated || options.hasLinkHeader);

  let level: ConformanceLevel = "none";
  if (!hasCoreError) {
    level = "core";
    if (!hasRecommendedIssue && parsed.summary && parsed.sections.length > 0 && parsed.entries.length > 0) {
      level = "recommended";
      if (!hasAnyError && hasExtendedSignal) {
        level = "extended";
      }
    }
  }

  return {
    valid: !hasAnyError,
    level,
    diagnostics,
    parsed,
  };
}

export async function validateUrl(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ValidationResult> {
  if (!isValidHttpUrl(url)) {
    return {
      valid: false,
      level: "none",
      diagnostics: [
        {
          code: "invalid-url",
          severity: "error",
          level: "core",
          message: `URL must be an absolute http:// or https:// URL: ${url}`,
        },
      ],
      parsed: { hasBom: false, sections: [], entries: [] },
    };
  }

  const res = await fetchImpl(url, {
    headers: { Accept: "text/markdown, text/plain;q=0.9, */*;q=0.1" },
  });
  const content = await res.text();
  const hasCachingHeader = Boolean(
    res.headers.get("etag") || res.headers.get("last-modified") || res.headers.get("cache-control"),
  );
  const linkHeader = res.headers.get("link") ?? "";
  const hasLinkHeader = /rel=["']?(?:describedby|alternate)["']?/i.test(linkHeader);

  return validateLlmsTxt(content, {
    sourceUrl: res.url || url,
    httpStatus: res.status,
    contentType: res.headers.get("content-type"),
    hasCachingHeader,
    hasLinkHeader,
  });
}
