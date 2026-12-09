/**
 * Known secret-token formats, shared by every scanner and redactor:
 * content-secrets (context-file detection and the redactSecrets pass applied
 * to all ctxlint output) and mcp-security (hardcoded keys in MCP configs).
 * One list keeps the two from drifting -- each used to miss prefixes the
 * other knew.
 *
 * Formats last reviewed 2026-12-08 against the vendors' published token
 * shapes (AWS, GitHub, Anthropic, OpenAI, npm, Slack, Google, Stripe, GitLab,
 * Square, age, JWT). Refresh when a vendor announces a new prefix or length,
 * and add a positive test plus a redactSecrets SAMPLES entry for every format
 * added here.
 */

export interface SecretFormat {
  /** Stable key a consumer picks the format by (see secretFormat). */
  id: string;
  /**
   * The detection regex, global, with `\b` boundaries on alphanumeric tails.
   * redactSecrets derives its own form from it (see redactSource).
   */
  regex: RegExp;
  /**
   * Extra test a match must pass, for formats whose prefix and body class also
   * fit ordinary identifiers (`sk-learn-compatible-estimator-api`). Applied by
   * detection and redaction alike.
   */
  accept?: (match: string) => boolean;
  /**
   * Set when the prefix plus a short body also occurs in ordinary text
   * (`sk-dashboard`, `$npm_lifecycle_event`, `ASIAPACIFIC...`). Redaction,
   * which lowers the body floor, then rewrites a sub-floor match only when
   * this says it looks random.
   */
  shortLooksRandom?: (match: string) => boolean;
  /**
   * Redaction regex source, when the generic derivation (drop the trailing
   * `\b`, lower the final floor) would backtrack: a format with a quantified
   * run FOLLOWED by more pattern (a JWT's dot-separated segments) re-scans
   * each run from every start offset, which is quadratic on adversarial input.
   */
  redactSource?: string;
}

/** A random key tail has an uppercase letter or a digit; a kebab name has neither. */
export function hasUpperOrDigit(match: string): boolean {
  return /[A-Z0-9]/.test(match.replace(/^sk-/, ''));
}

/** Changes between uppercase, lowercase and digit runs (`AbC1` has 3). */
export function classTransitions(s: string): number {
  const cls = (c: string) =>
    /[A-Z]/.test(c) ? 'u' : /[a-z]/.test(c) ? 'l' : /\d/.test(c) ? 'd' : 'o';
  let n = 0;
  for (let i = 1; i < s.length; i++) if (cls(s[i]) !== cls(s[i - 1])) n++;
  return n;
}

/**
 * A cut-short sk- key: some `-`/`_`-separated segment of the body is 8+ chars
 * that switch character class at least 3 times (`AbCdEf12`). Hyphenated words
 * with a version tag (`sk-learn-v2-compat`, `sk-2024-roadmap-v3`) have no such
 * segment.
 */
export function skShortLooksRandom(match: string): boolean {
  return match
    .replace(/^sk-/, '')
    .split(/[-_]/)
    .some((seg) => seg.length >= 8 && classTransitions(seg) >= 3);
}

/**
 * A cut-short ASIA key: its uppercase/digit body interleaves digits with
 * letters (`IOSFODNN7Z`), not just a leading or trailing number
 * (`ASIA2025SUMMIT`, `ASIAPACIFIC2`).
 */
function asiaShortLooksRandom(match: string): boolean {
  return classTransitions(match.slice(4)) >= 2;
}

/** A cut-short npm token carries a digit; `$npm_lifecycle_event` does not. */
function npmShortLooksRandom(match: string): boolean {
  return /\d/.test(match.slice(4));
}

// Order matters where prefixes overlap: Anthropic (`sk-ant-`) precedes OpenAI
// (`sk-`), so the first format to claim a match is the more specific one.
export const SECRET_FORMATS: readonly SecretFormat[] = [
  // AWS access key (long-lived) -- AKIA prefix + 16 uppercase alphanum chars.
  { id: 'aws-akia', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  // AWS STS temporary access key -- ASIA prefix.
  { id: 'aws-asia', regex: /\bASIA[0-9A-Z]{16}\b/g, shortLooksRandom: asiaShortLooksRandom },
  // GitHub classic PAT.
  { id: 'github-ghp', regex: /\bghp_[A-Za-z0-9]{36,}\b/g },
  // GitHub fine-grained PAT.
  { id: 'github-fine-grained', regex: /\bgithub_pat_[A-Za-z0-9_]{82,}\b/g },
  // GitHub server-to-server / OAuth / user / refresh tokens.
  { id: 'github-ghs', regex: /\bghs_[A-Za-z0-9]{36,}\b/g },
  { id: 'github-gho', regex: /\bgho_[A-Za-z0-9]{36,}\b/g },
  { id: 'github-ghu', regex: /\bghu_[A-Za-z0-9]{36,}\b/g },
  { id: 'github-ghr', regex: /\bghr_[A-Za-z0-9]{36,}\b/g },
  // Anthropic API keys.
  {
    id: 'anthropic',
    regex: /\bsk-ant-[A-Za-z0-9\-_]{20,}\b/g,
    accept: hasUpperOrDigit,
    shortLooksRandom: skShortLooksRandom,
  },
  // OpenAI API keys (project-scoped or classic). Match sk- or sk-proj- with at
  // least 20 random chars to avoid catching `sk-...` ellipses in docs. The
  // tail must carry an uppercase letter or a digit: an all-lowercase
  // hyphenated run (`sk-learn-compatible-estimator-api`) is a name, not a key.
  {
    id: 'openai',
    regex: /\bsk-(?:proj-)?[A-Za-z0-9_\-]{20,}\b/g,
    accept: hasUpperOrDigit,
    shortLooksRandom: skShortLooksRandom,
  },
  // npm automation tokens.
  { id: 'npm', regex: /\bnpm_[A-Za-z0-9]{36,}\b/g, shortLooksRandom: npmShortLooksRandom },
  // Slack tokens (bot, user, app, admin, refresh).
  { id: 'slack', regex: /\bxox[bpoasr]-[A-Za-z0-9\-]{10,}\b/g },
  // Google API keys.
  { id: 'google', regex: /\bAIza[0-9A-Za-z\-_]{35}\b/g },
  // Stripe live secret keys.
  { id: 'stripe-live', regex: /\bsk_live_[0-9a-zA-Z]{24,}\b/g },
  // GitLab personal / project / group access tokens.
  { id: 'gitlab-pat', regex: /\bglpat-[A-Za-z0-9_\-]{20,}/g },
  // Square access tokens.
  { id: 'square', regex: /\bsq0atp-[A-Za-z0-9_\-]{22,}/g },
  // age encryption identity (bech32; age prints it upper-case).
  { id: 'age-secret-key', regex: /\bAGE-SECRET-KEY-1[0-9A-Za-z]{50,}\b/g },
  // JWT (Supabase anon/service keys, many API gateways): base64url header and
  // payload both start with `{"` -> `eyJ`. Redaction drops the segment
  // structure (see redactSource): a run of `eyJ` plus 8 base64url chars is a
  // JSON header in base64 and never prose, and the dotted tail rides along.
  {
    id: 'jwt',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
    redactSource: '\\beyJ[A-Za-z0-9_-]{8,}(?:\\.[A-Za-z0-9_-]*)*',
  },
];

/** The format with this id; throws on an unknown id (a programming error). */
export function secretFormat(id: string): SecretFormat {
  const format = SECRET_FORMATS.find((f) => f.id === id);
  if (!format) throw new Error(`unknown secret format: ${id}`);
  return format;
}
