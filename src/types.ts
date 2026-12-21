export type Severity = "error" | "warning" | "info";

export type ConformanceLevel = "none" | "core" | "recommended" | "extended";

export interface Diagnostic {
  code: string;
  severity: Severity;
  level: Exclude<ConformanceLevel, "none">;
  line?: number;
  message: string;
}

export interface LlmsEntry {
  title: string;
  url: string;
  resolvedUrl?: string;
  description?: string;
  section: string;
  optional: boolean;
  line: number;
}

export interface ParsedLlmsTxt {
  hasBom: boolean;
  title?: string;
  titleLine?: number;
  summary?: string;
  baseUrl?: string;
  lastUpdated?: string;
  sections: string[];
  entries: LlmsEntry[];
}

export interface ValidateOptions {
  /** Source URL used for relative link resolution when Base URL is absent. */
  sourceUrl?: string;
  /** HTTP status code when validating a fetched URL. */
  httpStatus?: number;
  /** HTTP Content-Type header value when validating a fetched URL. */
  contentType?: string | null;
  /** Whether any caching header (ETag, Last-Modified, Cache-Control) was present. */
  hasCachingHeader?: boolean;
  /** Raw byte length if known. */
  byteLength?: number;
  /** Optional Link header presence indicating rel="describedby" or rel="alternate". */
  hasLinkHeader?: boolean;
}

export interface ValidationResult {
  valid: boolean;
  level: ConformanceLevel;
  diagnostics: Diagnostic[];
  parsed: ParsedLlmsTxt;
}
