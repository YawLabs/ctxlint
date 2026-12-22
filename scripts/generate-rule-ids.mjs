/**
 * Generate src/core/rule-ids.generated.ts from the rule catalogs.
 *
 * The catalogs are the source of truth for which rules exist; `LintIssue.ruleId`
 * is the string a check emits. Typing that field as a literal union turns a
 * typo'd rule ID in a check (or a dropped one, or a renamed catalog entry) into
 * a compile error at the emit site itself, instead of a test-only failure. This
 * is the generated-file alternative to a TypeScript content mapper: no
 * `contentMappers` tsconfig key, no `--runExternalCode` flag, so tsc, tsgo /
 * `oam check` and oxlint all see the same union (a content mapper is invisible
 * to tsgo and to `oam check`).
 *
 * Two sets are emitted:
 *   RULE_IDS        the IDs the checks emit (`LintIssue.ruleId`). For most rules
 *                   this is the catalog ID; the session and ci pillars emit
 *                   implementation-namespaced IDs, documented in
 *                   AGENT_SESSION_LINT_SPEC.md section 3 and CONTEXT_LINT_SPEC.md
 *                   section 4 and carried in the alias tables below.
 *   CATALOG_RULE_IDS  the published catalog IDs, verbatim from the four catalogs.
 *
 * The alias tables are exported so the catalog-consistency test checks the same
 * mapping this generator used -- one source of truth, not a copy in the test.
 *
 * Usage:
 *   node scripts/generate-rule-ids.mjs          # write the file in place
 *   node scripts/generate-rule-ids.mjs --check  # exit 1 if out of sync
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './lib/main-module.mjs';
import { CATALOGS } from './generate-catalog-prose.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The generated file, relative to the repo root. */
export const RULE_IDS_FILE = 'src/core/rule-ids.generated.ts';

/**
 * Session-pillar ruleId mapping. The catalog publishes pillar-stable
 * `session/<slug>` IDs; the reference implementation namespaces emitted
 * ruleIds by check module (`<check>/<slug>`) and splits memory-index-overflow
 * into one slug per cap dimension. Documented in AGENT_SESSION_LINT_SPEC.md
 * section 3.
 */
export const SESSION_IMPL_RULE_IDS = {
  'session/missing-secret': ['session-missing-secret/missing-secret'],
  'session/diverged-file': ['session-diverged-file/diverged-file'],
  'session/missing-workflow': ['session-missing-workflow/missing-workflow'],
  'session/stale-memory': ['session-stale-memory/stale-memory'],
  'session/duplicate-memory': ['session-duplicate-memory/duplicate-memory'],
  'session/consecutive-repeat': ['session-loop-detection/consecutive-repeat'],
  'session/cyclic-pattern': ['session-loop-detection/cyclic-pattern'],
  'session/memory-index-overflow': [
    'session-memory-index-overflow/line-overflow',
    'session-memory-index-overflow/byte-overflow',
  ],
  'session/shared-temp-path': ['session-shared-temp-path/shared-temp-path'],
  'session/unverified-gate-claimed-clean': [
    'session-unverified-gate-claimed-clean/unverified-gate-claimed-clean',
  ],
  'session/default-branch-accumulation': [
    'session-default-branch-accumulation/default-branch-accumulation',
  ],
  'session/unresolvable-sha': ['session-unresolvable-sha/unresolvable-sha'],
  'session/large-read': ['session-large-read/large-read'],
};

/**
 * Context-pillar ruleId mapping. Only the `ci` rules diverge: the catalog
 * publishes pillar-stable `ci/<slug>` IDs while the checks emit ruleIds
 * namespaced by check module. Documented in CONTEXT_LINT_SPEC.md section 4.
 */
export const CI_IMPL_RULE_IDS = {
  'ci/no-release-docs': ['ci-coverage/no-release-docs'],
  'ci/undocumented-secret': ['ci-secrets/undocumented-secret'],
};

/** Every emitted ruleId a catalog rule ID expands to (itself unless aliased). */
export function implIdsFor(catalogId) {
  return SESSION_IMPL_RULE_IDS[catalogId] ?? CI_IMPL_RULE_IDS[catalogId] ?? [catalogId];
}

function readCatalogRuleIds(catalogFile) {
  const c = JSON.parse(readFileSync(join(ROOT, catalogFile), 'utf-8'));
  return Array.isArray(c.rules) ? c.rules.map((r) => r.id) : [];
}

/** Every published catalog rule ID, sorted and de-duplicated. */
export function catalogRuleIds() {
  const ids = new Set();
  for (const { catalog } of CATALOGS) {
    for (const id of readCatalogRuleIds(catalog)) ids.add(id);
  }
  return [...ids].sort();
}

/** Every rule ID the checks emit, sorted and de-duplicated. */
export function emittedRuleIds() {
  const ids = new Set();
  for (const id of catalogRuleIds()) {
    for (const emitted of implIdsFor(id)) ids.add(emitted);
  }
  return [...ids].sort();
}

/** Catalog rule IDs are `category/slug`, lowercase kebab-case (see the catalog schema). */
const RULE_ID_RE = /^[a-z0-9-]+\/[a-z0-9-]+$/;

function quoteList(ids) {
  return ids
    .map((id) => {
      if (!RULE_ID_RE.test(id)) {
        throw new Error(`rule ID ${JSON.stringify(id)} does not match ${RULE_ID_RE}`);
      }
      return `  '${id}',`;
    })
    .join('\n');
}

/** The exact text of src/core/rule-ids.generated.ts. */
export function renderRuleIdsFile() {
  const emitted = emittedRuleIds();
  const catalog = catalogRuleIds();
  return (
    '// Generated by scripts/generate-rule-ids.mjs from the rule catalogs. Do not edit\n' +
    '// by hand: run `pnpm run generate` (or `node scripts/generate-rule-ids.mjs`)\n' +
    '// after changing a *-rules.json catalog or a rule-ID alias.\n' +
    '\n' +
    '/** Rule IDs the checks emit in `LintIssue.ruleId`. */\n' +
    'export const RULE_IDS = [\n' +
    `${quoteList(emitted)}\n` +
    '] as const;\n' +
    '\n' +
    'export type RuleId = (typeof RULE_IDS)[number];\n' +
    '\n' +
    '/** Rule IDs published in the four *-rules.json catalog files. */\n' +
    'export const CATALOG_RULE_IDS = [\n' +
    `${quoteList(catalog)}\n` +
    '] as const;\n' +
    '\n' +
    'export type CatalogRuleId = (typeof CATALOG_RULE_IDS)[number];\n'
  );
}

/** { file, current, generated } for the generated rule-ID module. */
export function computeRuleIdsTarget() {
  const file = join(ROOT, RULE_IDS_FILE);
  let current = '';
  try {
    current = readFileSync(file, 'utf-8');
  } catch (err) {
    // Only a MISSING generated file is drift: the next --check (or build)
    // treats it as out of sync. Any other read failure (permissions, a
    // directory, a locked file) is a real error and must not be reported as
    // "out of sync", which would send the user to regenerate for no reason.
    if (/** @type {{ code?: string }} */ (err)?.code !== 'ENOENT') throw err;
  }
  return { file, current, generated: renderRuleIdsFile() };
}

function main() {
  const check = process.argv.includes('--check');
  const { file, current, generated } = computeRuleIdsTarget();
  if (current === generated) {
    console.log('Rule ID union is in sync.');
    return;
  }
  if (check) {
    console.error(
      'Rule ID union is out of sync. Run: node scripts/generate-rule-ids.mjs (pnpm run generate)',
    );
    console.error('  ' + relative(ROOT, file));
    process.exit(1);
  }
  writeFileSync(file, generated, 'utf-8');
  console.log('regenerated ' + relative(ROOT, file));
}

// Only run main when invoked directly, not when imported by the test or by
// build.mjs (the same isMainModule guard the other scripts use).
if (isMainModule(process.argv[1], import.meta.url)) {
  main();
}
