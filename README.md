# @llms-txt-wg/validator

Zero-dependency TypeScript validator for `llms.txt` files, aligned with the [llms-txt-wg specification](https://github.com/llms-txt-wg/spec) (Working Draft 1.0).

## CLI Usage

```sh
npx @llms-txt-wg/validator ./llms.txt
npx @llms-txt-wg/validator https://example.com/llms.txt
```

Options:

- `--json`: Output structured JSON diagnostics
- `--strict`: Exit with code `1` when warnings are present
- `--level <core|recommended|extended>`: Enforce a minimum conformance level

## GitHub Action

```yaml
- uses: llms-txt-wg/validator@main
  with:
    target: llms.txt
    level: recommended
```

Inputs: `target` (default `llms.txt`), `level` (`core` | `recommended` | `extended`), `strict` (`false`), `json` (`false`).

## Badges

After validating your site (manually or via the GitHub Action above), add a badge to your README:

```markdown
[![llms.txt: extended](https://img.shields.io/badge/llms.txt-extended-14532d?style=flat-square)](https://llms-txt-wg.github.io/)
[![llms.txt: recommended](https://img.shields.io/badge/llms.txt-recommended-1d4ed8?style=flat-square)](https://llms-txt-wg.github.io/)
[![llms.txt: core](https://img.shields.io/badge/llms.txt-core-4b5d76?style=flat-square)](https://llms-txt-wg.github.io/)
```

Or show the live GitHub Actions workflow status (replace `<owner>` and `<repo>`):

```markdown
[![Validate llms.txt](https://github.com/<owner>/<repo>/actions/workflows/validate-llms.yml/badge.svg)](https://github.com/<owner>/<repo>/actions/workflows/validate-llms.yml)
```

## Programmatic Usage

```ts
import { validateLlmsTxt, validateUrl } from "@llms-txt-wg/validator";

const local = validateLlmsTxt("# My Project\n\n> Summary.\n");
const remote = await validateUrl("https://example.com/llms.txt");

console.log(local.level, remote.diagnostics);
```

## Conformance Levels

- `core`: Non-empty UTF-8 Markdown, not HTML, single H1 title, HTTP 200 when fetched
- `recommended`: Core plus blockquote summary, H2 sections, entry descriptions, and Markdown/plain-text media type
- `extended`: Recommended plus `Base URL:`, `Last-Updated:`, or RFC 8288 link relation headers

## Development

```sh
npm install
npm run build
npm test
```

## License

Dedicated to the public domain under [CC0 1.0 Universal](LICENSE).
