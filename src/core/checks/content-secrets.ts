import type { ParsedContextFile, LintIssue } from '../types.js';
import type { RuleId } from '../rule-ids.generated.js';
import { classifyLines } from '../../utils/markdown.js';
import { SECRET_FORMATS, secretFormat, type SecretFormat } from '../secret-patterns.js';

/**
 * The slugs still to be prefixed with `content-secrets/`, derived from the
 * generated RuleId union so a slug that names no catalog rule is a compile
 * error at its PATTERNS entry instead of a silently untyped `ruleId`.
 */
type ContentSecretsSlug =
  Extract<RuleId, `content-secrets/${string}`> extends `content-secrets/${infer S}` ? S : never;

/**
 * Content-secret detection for context files (CLAUDE.md / AGENTS.md /
 * .cursorrules / etc.). ctxlint already catches secrets in MCP server configs
 * (`mcp/security.ts`); this check covers the other common leak surface: a user
 * pasting `AKIA...`, `sk-ant-...`, etc. directly into a heading or code block
 * of a file that usually ends up committed to git.
 *
 * Patterns chosen to be well-defined and low-false-positive. Random
 * high-entropy detection is deliberately omitted -- it bites build IDs,
 * commit SHAs, and version strings. We prefer precision over recall here:
 * a missed exotic format is fine, a noisy false positive that trains users
 * to ignore the check is not.
 *
 * Never include the actual matched secret value in any emitted issue field.
 * The user already knows what they typed; the value landing in ctxlint's
 * stderr/SARIF would itself be a leak vector. Show a 6-char redacted prefix
 * + ellipsis at most.
 */

interface SecretPattern extends SecretFormat {
  /** Stable label slugged into ruleId. */
  ruleSlug: ContentSecretsSlug;
  /** Human-readable name for the message field. */
  label: string;
}

// The formats this check reports, drawn from the shared list (secret-patterns.ts)
// so detection here, in mcp-security, and in redaction cannot drift. The rest
// of SECRET_FORMATS (GitLab, Square, age, JWT) are still redacted by
// redactSecrets but not reported in context files.
const PATTERNS: SecretPattern[] = [
  { ...secretFormat('aws-akia'), ruleSlug: 'aws-access-key', label: 'AWS access key' },
  { ...secretFormat('aws-asia'), ruleSlug: 'aws-access-key', label: 'AWS access key' },
  {
    ...secretFormat('github-ghp'),
    ruleSlug: 'github-pat',
    label: 'GitHub personal access token',
  },
  {
    ...secretFormat('github-fine-grained'),
    ruleSlug: 'github-pat',
    label: 'GitHub personal access token',
  },
  { ...secretFormat('github-ghs'), ruleSlug: 'github-pat', label: 'GitHub token' },
  { ...secretFormat('github-gho'), ruleSlug: 'github-pat', label: 'GitHub token' },
  { ...secretFormat('github-ghu'), ruleSlug: 'github-pat', label: 'GitHub token' },
  { ...secretFormat('github-ghr'), ruleSlug: 'github-pat', label: 'GitHub token' },
  { ...secretFormat('anthropic'), ruleSlug: 'anthropic-key', label: 'Anthropic API key' },
  { ...secretFormat('openai'), ruleSlug: 'openai-key', label: 'OpenAI API key' },
  { ...secretFormat('npm'), ruleSlug: 'npm-token', label: 'npm token' },
  { ...secretFormat('slack'), ruleSlug: 'slack-token', label: 'Slack token' },
  { ...secretFormat('google'), ruleSlug: 'google-api-key', label: 'Google API key' },
  { ...secretFormat('stripe-live'), ruleSlug: 'stripe-secret', label: 'Stripe live secret key' },
];

// Private key header is line-based, not bounded -- handle separately so the
// whole line gets the issue without trying to redact-prefix the BEGIN string.
// Any run of uppercase qualifiers -- RSA / EC / DSA / OPENSSH / ENCRYPTED
// (PKCS#8) -- plus PGP's `PRIVATE KEY BLOCK` form.
const PRIVATE_KEY_HEADER = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/;

// Order matters for sk- precedence: Anthropic (`sk-ant-`) precedes OpenAI
// (`sk-`) in PATTERNS, and the per-line dedup in checkContentSecrets lets the
// first pattern to claim a start offset win, so one key is flagged once.

const PLACEHOLDER_TOKENS = [
  'example',
  'placeholder',
  'your-key',
  '<replace',
  'redacted',
  'xxxx',
  '****',
];

// `#` opens a comment only inside a code fence (shell, YAML, Python...). In
// markdown prose it opens a heading, so `## Fake tokens: ghp_<real>` must not
// pass as a commented-out example.
const COMMENT_PREFIX = /^\s*(?:\/\/|--|<!--)/;
const FENCED_COMMENT_PREFIX = /^\s*(?:#|\/\/|--|<!--)/;

/**
 * Line-scoped placeholder guard: returns true if ANY placeholder token appears
 * anywhere on the line, suppressing the whole line.
 *
 * RECALL GAP (deliberate): this is line-scoped, not token-scoped. A real secret
 * that happens to share its line with a benign "example"/"redacted"/etc. word
 * elsewhere on the line (e.g. `Example value: AKIA<real-key>`) is suppressed.
 * A token-scoped tightening — only treating the match as a placeholder when the
 * placeholder token is adjacent to the matched secret (as `isPlaceholderWrapped`
 * already does for `${...}`/`<...>` wrappers) — was considered, but the existing
 * false-positive corpus deliberately relies on line-scoped suppression: lines
 * like `Placeholder token: ghp_...` and `Your-key here: ASIA...` mention the
 * placeholder word NON-adjacent to the secret and must stay suppressed.
 * Tightening to adjacency would re-flag all of
 * those, trading the (rare) recall miss for a wave of false positives that
 * trains users to ignore the check — the opposite of this module's
 * precision-over-recall stance (see file header).
 *
 * The "never leaks a real secret value" guarantee is unaffected: this only
 * controls WHETHER a line is scanned, never what an emitted issue contains.
 */
function lineLooksLikePlaceholder(line: string): boolean {
  const lower = line.toLowerCase();
  for (const tok of PLACEHOLDER_TOKENS) {
    if (lower.includes(tok)) return true;
  }
  return false;
}

function isCommentedExample(line: string, inFence: boolean): boolean {
  if (!(inFence ? FENCED_COMMENT_PREFIX : COMMENT_PREFIX).test(line)) return false;
  const lower = line.toLowerCase();
  return lower.includes('fake') || lower.includes('example');
}

/**
 * Was the matched literal wrapped in a placeholder context like `${SECRET}`,
 * `<your-key>`, etc.? Checks the chars immediately adjacent to the match.
 */
function isPlaceholderWrapped(line: string, start: number, end: number): boolean {
  const before2 = line.slice(Math.max(0, start - 2), start);
  const after2 = line.slice(end, end + 2);
  // Immediate-neighbor opens/closes -- `<AKIA...>`, `${AKIA...}`.
  if (before2.endsWith('<') && after2.startsWith('>')) return true;
  if (before2.endsWith('${') && after2.startsWith('}')) return true;
  if (before2.endsWith('{') && after2.startsWith('}')) return true;
  // Looser: any `${...}` or `<...>` containing the match. Scan backwards for
  // `${` or `<` and forwards for the matching close, with the match enclosed.
  const dollarOpen = line.lastIndexOf('${', start);
  if (dollarOpen !== -1) {
    const close = line.indexOf('}', dollarOpen);
    if (close !== -1 && close >= end) return true;
  }
  const angleOpen = line.lastIndexOf('<', start);
  if (angleOpen !== -1) {
    const close = line.indexOf('>', angleOpen);
    if (close !== -1 && close >= end) {
      // The '<' and '>' must look like a placeholder wrapper, not a stray
      // comparison-operator pair ("retries < max ... timeout > 30") that
      // happens to straddle the match. A wrapper is the innermost bracket
      // pair (no '<' inside the span -- e.g. an unrelated <docs> tag after
      // the match), hugs its content (comparison operators carry boundary
      // whitespace, placeholders like <your-key> never do), and is short.
      const span = line.slice(angleOpen + 1, close);
      if (
        span.length > 0 &&
        !span.includes('<') &&
        span === span.trim() &&
        close - angleOpen <= 80
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Fence languages where copy-paste of a secret would actually run / configure
 * something -- those still flag. `text`/`txt`/`example`/`pseudocode`/`none`
 * are illustrative-only. Untagged fences (a bare ```) are NOT illustrative:
 * a bare fence is the most common way real `.env` contents, export lines, or
 * whole key files get pasted into a context file, so only an explicit
 * illustrative tag earns the skip.
 */
const ILLUSTRATIVE_FENCES = new Set(['text', 'txt', 'example', 'pseudocode', 'none']);

/**
 * Per-line fence language for the "illustrative fence skip" rule: the
 * enclosing fence's info string, lowercased, on each content line of a fence,
 * and `null` on delimiter lines and outside fences. Built on the shared
 * markdown.ts scanner (classifyLines), so a one-line ```npm test``` span does
 * not open a fence that swallows the rest of the file.
 */
function computeFenceLanguages(lines: string[]): (string | null)[] {
  return classifyLines(lines).map((c) =>
    c.fence && !c.fenceDelimiter ? c.fenceInfo.toLowerCase() : null,
  );
}

function redactedPrefix(value: string): string {
  const head = value.slice(0, 6);
  return `${head}...`;
}

/**
 * Body-length floor for redaction. Detection demands the full documented
 * length (36 chars for ghp_, 20 for sk-, ...) to stay precise; redaction
 * cannot, because callers echo truncated text and a token cut short of its
 * floor would otherwise leak almost whole. The formats whose short form also
 * occurs in ordinary text are guarded instead (see shouldRedact).
 */
const REDACT_MIN_BODY = 8;

/**
 * One alternation of every SECRET_FORMATS regex (not just the formats this
 * check reports: output must never carry any known token), rewritten for
 * redaction: each alternative is a capture group (so the replacer knows which
 * format hit), the trailing `\b` is dropped and the final quantifier's floor
 * lowered to REDACT_MIN_BODY. Without a trailing assertion each attempt either
 * takes the whole greedy run or fails within REDACT_MIN_BODY chars, so the
 * global replace is linear in the input; a format whose derived form would
 * backtrack supplies its own redactSource. The guards run in the replacer on
 * a match already consumed, so they add no backtracking. Anthropic precedes
 * OpenAI in SECRET_FORMATS, so `sk-ant-` keys take the more specific
 * alternative.
 */
const REDACTION_REGEX = new RegExp(
  SECRET_FORMATS.map(
    ({ regex, redactSource }) =>
      `(${
        redactSource ??
        regex.source
          .replace(/\\b$/, '')
          .replace(
            /\{(\d+)(?:,\d*)?\}$/,
            (_m, n: string) => `{${Math.min(Number(n), REDACT_MIN_BODY)},}`,
          )
      })`,
  ).join('|'),
  'g',
);

/** Each format's detection regex anchored to a whole string. */
const FULL_MATCH = SECRET_FORMATS.map((p) => new RegExp(`^(?:${p.regex.source})$`));

/**
 * Should a redaction-regex match of SECRET_FORMATS[index] be rewritten? A match with
 * the full detection shape always is (checkContentSecrets reports it, so no
 * other output may carry it), whatever follows it. Unguarded formats always
 * are too: their prefixes (ghp_, AKIA, xoxb-, ...) do not occur in prose. A
 * sub-floor match of a guarded format is left alone when it is followed by a
 * path separator or a file extension (it names a file:
 * `scripts/sk-Deploy2026.sh`), and otherwise needs its pattern's
 * shortLooksRandom: a truncated real token is random, while
 * `$npm_lifecycle_event`, `sk-learn-v2-compat` and `ASIA2025SUMMIT` are not.
 */
function shouldRedact(index: number, match: string, next: string): boolean {
  const pattern = SECRET_FORMATS[index];
  if (pattern.accept && !pattern.accept(match)) return false;
  if (FULL_MATCH[index].test(match)) return true;
  if (!pattern.shortLooksRandom) return true;
  if (/^(?:\/|\.[A-Za-z0-9])/.test(next)) return false;
  return pattern.shortLooksRandom(match);
}

/**
 * Replace every known-format secret in `text` with its 6-char prefix plus an
 * ellipsis (the same form checkContentSecrets reports). Linear-time and
 * idempotent: a redacted prefix is shorter than any pattern's body floor and
 * the ellipsis is outside every body class, so a second pass matches nothing.
 *
 * The audit applies this to the text fields of every issue, and the output
 * serializers to fix values, so a check that quotes source text cannot put a
 * token into ctxlint's own output. Known gap: a guarded match that is left
 * alone keeps its whole run, so a real token glued into that same run
 * (`sk-name-ghp_<token>/x`) is not rewritten either.
 */
export function redactSecrets(text: string): string {
  return text.replace(REDACTION_REGEX, (m: string, ...rest: unknown[]) => {
    // rest is [group 1 .. group N, offset, input]: exactly one group is set.
    const index = rest.findIndex((g, i) => i < SECRET_FORMATS.length && g !== undefined);
    const offset = rest[SECRET_FORMATS.length] as number;
    const next = text.slice(offset + m.length, offset + m.length + 2);
    return shouldRedact(index, m, next) ? redactedPrefix(m) : m;
  });
}

/**
 * Redact a value that is a secret by definition (e.g. the old text of a fix
 * emitted by a secret rule), whether or not any known pattern matches it.
 * Short values reveal nothing, since six characters may be most of them.
 */
export function redactSecretValue(value: string): string {
  return value.length >= 12 ? redactedPrefix(value) : '...';
}

// `_projectRoot` is unused (the check reads only the file's content); it keeps
// the signature every per-file check shares.
export async function checkContentSecrets(
  file: ParsedContextFile,
  _projectRoot: string,
): Promise<LintIssue[]> {
  const issues: LintIssue[] = [];
  const lines = file.content.split(/\r?\n/);
  const fenceLangs = computeFenceLanguages(lines);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    const fenceLang = fenceLangs[i];

    // Conservative double-guard: a commented line marked as fake/example.
    if (isCommentedExample(line, fenceLang !== null)) continue;

    // Inside a fence that's purely illustrative -- skip.
    if (fenceLang !== null && ILLUSTRATIVE_FENCES.has(fenceLang)) continue;

    // Cheap line-level placeholder guard.
    if (lineLooksLikePlaceholder(line)) continue;

    // Private key header is line-level only -- no offset/redaction needed.
    if (PRIVATE_KEY_HEADER.test(line)) {
      issues.push({
        severity: 'error',
        check: 'content-secrets',
        ruleId: 'content-secrets/private-key-header',
        line: lineNo,
        message: `Private key header detected in ${file.relativePath}`,
        suggestion:
          'Move the secret to a `.env` or secret manager and reference it by name. ' +
          'If this token is real, rotate it immediately.',
      });
      continue;
    }

    // Start offsets already flagged on this line: the first pattern to claim
    // an offset wins, so overlapping patterns (sk-ant- before sk-) don't
    // double-fire.
    const claimed = new Set<number>();

    for (const pattern of PATTERNS) {
      const re = new RegExp(pattern.regex.source, pattern.regex.flags);
      let m: RegExpExecArray | null;
      while ((m = re.exec(line)) !== null) {
        const matched = m[0];
        const start = m.index;
        const end = start + matched.length;
        if (claimed.has(start)) continue;
        if (pattern.accept && !pattern.accept(matched)) continue;
        if (isPlaceholderWrapped(line, start, end)) continue;

        claimed.add(start);

        issues.push({
          severity: 'error',
          check: 'content-secrets',
          ruleId: `content-secrets/${pattern.ruleSlug}`,
          line: lineNo,
          message: `${pattern.label} detected in ${file.relativePath} (${redactedPrefix(matched)})`,
          suggestion:
            'Move the secret to a `.env` or secret manager and reference it by name. ' +
            'If this token is real, rotate it immediately.',
        });
      }
    }
  }

  return issues;
}
