# Contributing

Thanks for your interest in contributing! This guide covers the workflow for both human contributors and AI coding agents.

## Quick Start

```bash
# 1. Fork this repo on GitHub, then clone your fork
git clone https://github.com/<your-username>/<repo-name>.git
cd <repo-name>

# 2. Install dependencies -- pnpm, from the lockfile (package.json `packageManager`
#    pins the version; `corepack enable` provides it). npm ignores pnpm-lock.yaml and
#    the `overrides` security pins in pnpm-workspace.yaml, so it installs a different tree.
pnpm install --frozen-lockfile

# 3. Create a branch
git checkout -b your-branch-name

# 4. Make your changes, then verify everything passes
pnpm run format && pnpm run lint && pnpm run typecheck:scripts
pnpm exec tsc --noEmit
pnpm run test:run
```

## Submitting a Pull Request

1. **One PR per change.** Keep PRs focused — a bug fix, a new feature, or a refactor, not all three.
2. **Branch from `main`** (or `master` if that's the default branch).
3. **Run `pnpm run format && pnpm run lint && pnpm run typecheck:scripts && pnpm exec tsc --noEmit`** before committing. This repo has no CI — `release.sh` is the single quality gate (lint, type-check, build, tests) and it only runs at release time, so run the checks locally before opening a PR.
4. **Run `pnpm run test:run`** and confirm all tests pass (`pnpm test` is the same suite in watch mode).
5. **Write a clear PR title and description** — explain _what_ changed and _why_.
6. **All PRs require approval** from a maintainer before merging.

## Development Workflow

| Command                          | What it does                                                            |
| -------------------------------- | ----------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | Install dependencies exactly as locked                                  |
| `pnpm run build`                 | Bundle `src/` → `dist/index.js` via esbuild                             |
| `pnpm run dev`                   | Same as `build` — one-shot rebuild                                      |
| `pnpm test`                      | Run the test suite (vitest, watch mode)                                 |
| `pnpm run test:run`              | Run the test suite once (no watch)                                      |
| `pnpm run test:coverage`         | Run tests with v8 coverage report                                       |
| `pnpm run lint`                  | oxlint (`--type-aware`) over `src/`, `bin/`, `scripts/` and `build.mjs` |
| `pnpm run typecheck:scripts`     | Type-check `bin/`, `scripts/` and `build.mjs` (checkJs)                 |
| `pnpm run format`                | Auto-format via Prettier                                                |

## Code Style

- TypeScript, strict mode
- Formatting and linting are enforced by Prettier + oxlint — run `pnpm run format && pnpm run lint` and let the tooling handle it
- No unnecessary abstractions — keep code simple and direct
- Add tests for new functionality

## For AI Coding Agents

If you're an AI agent (Claude Code, Copilot, Cursor, etc.) submitting a PR:

1. **Fork the repo** and work on a branch, then open a PR. `main` has no branch protection, but only maintainers can push to this repo, so outside changes arrive as PRs. (The maintainer's own agents commit and push directly, per `CLAUDE.md`.)
2. **Always run `pnpm run format && pnpm run lint && pnpm run typecheck:scripts && pnpm exec tsc --noEmit && pnpm run test:run`** before committing. Do not skip this.
3. **Do not add unrelated changes** — no drive-by refactors, no extra comments, no unrelated formatting fixes.
4. **PR description must explain the change clearly** — what problem does it solve, how does it work, how was it tested.
5. **One logical change per PR.** If you're fixing a bug and adding a feature, that's two PRs.

## Writing a new check

A "check" is a single lint category (e.g., `paths`, `tokens`, `tier-tokens`). Each check lives in its own file under `src/core/checks/` and can emit one or more **rules** — specific issue variants identified by `ruleId` like `paths/not-found` or `tier-tokens/section-breakdown`. Here's the end-to-end recipe.

### Rule ID format (canonical)

ctxlint rule IDs use **`category/slug`** — a single forward-slash separating the category from the rule slug, both lowercase kebab-case (e.g. `paths/not-found`, `tier-tokens/hard-enforcement-missing`). Two distinct things enforce this, and they cover different ground:

- The catalog schema (`schemas/ctxlint-catalog.schema.json`, the `rule.id` `pattern`) enforces only the **shape** — lowercase kebab-case with exactly one `/`. It cannot see whether the prefix matches the rule's `category`.
- The **prefix-equals-category invariant** is enforced separately by `checkRuleIdPrefixes` (asserted in `src/core/__tests__/catalog-schema.test.ts`, which `release.sh` runs via `pnpm run test:run`; there is no CI). Two published legacy IDs are explicitly allowlisted there: `ci/no-release-docs` (category `ci-coverage`) and `ci/undocumented-secret` (category `ci-secrets`). They predate the convention; their IDs are published API and stay as-is. Do not add new entries to that allowlist — new rules must use their full category as the prefix.

> **Why this differs from mcp-compliance.** The sibling [`mcp-compliance`](https://github.com/YawLabs/mcp-compliance) project uses **`category-suffix`** (a hyphen, no slash) for its rule IDs. The difference is **deliberate, not drift**: ctxlint lints static config/context files on disk, mcp-compliance tests live servers over the wire, and the two rule namespaces are intentionally kept visually distinct so a `category/slug` ID is unambiguously a ctxlint rule and a `category-suffix` ID is unambiguously an mcp-compliance rule. Do not "harmonize" them. This note is the single canonical statement of the difference; other docs link here rather than restating it.

### 1. Pick a check name and rule IDs

- Check name: short, kebab-case, matches the directory it'd live in (e.g., `staleness`, `ci-coverage`).
- Rule IDs: `<check>/<specific-thing>` (e.g., `tier-tokens/aggregate`).
- If the matching logic is heuristic or likely to evolve, mark rules `"stability": "experimental"` in the catalog. Experimental rules bump patch; stable rules bump minor (see `CHANGELOG.md` → Versioning policy).

### 2. Create the check file

`src/core/checks/<name>.ts`:

```ts
import type { ParsedContextFile, LintIssue } from '../types.js';

export async function checkYourName(
  file: ParsedContextFile,
  projectRoot: string,
): Promise<LintIssue[]> {
  const issues: LintIssue[] = [];
  // Detection logic here.
  issues.push({
    severity: 'warning', // 'error' | 'warning' | 'info'
    check: 'your-name',
    ruleId: 'your-name/specific-thing',
    line: 1, // 1-indexed source line
    message: 'human-readable',
    suggestion: 'what to do instead',
    detail: 'optional extra context',
  });
  return issues;
}
```

Cross-file checks (run once across all parsed files) take `files: ParsedContextFile[]` and return `LintIssue[]`. See `src/core/checks/contradictions.ts` for an example.

### 3. Wire into the type system and audit

Edit **`src/core/types.ts`**:

```ts
export type CheckName =
  | 'paths'
  | ...existing...
  | 'your-name';           // add here
```

Edit **`src/core/audit.ts`**:

```ts
import { checkYourName } from './checks/your-name.js';

export const ALL_CHECKS: CheckName[] = [
  ...existing,
  'your-name', // add here so it runs by default
];

// inside runAudit's per-file loop:
if (activeChecks.includes('your-name')) checkPromises.push(checkYourName(file, projectRoot));
```

For cross-file or session/MCP checks, use the corresponding cross-file block or the `ALL_SESSION_CHECKS` / `ALL_MCP_CHECKS` array.

### 4. Add to the rule catalog

Edit **`context-lint-rules.json`** (or `mcp-config-lint-rules.json` / `agent-session-lint-rules.json` / `agent-skill-lint-rules.json`, depending on the check's domain):

```json
{
  "id": "your-name/specific-thing",
  "category": "your-name",
  "severity": "warning",
  "description": "What this rule catches and why.",
  "trigger": "The exact condition that fires the rule.",
  "message": "Template with {placeholders}.",
  "fixable": false,
  "stability": "stable"
}
```

Also add a category entry at the top of the same file if you introduced a new check name. The catalog is consumed by downstream integrations — keep it accurate.

After editing a catalog, run `pnpm run generate` (which runs `scripts/generate-catalog-prose.mjs` and `scripts/generate-rule-ids.mjs`) to resync the derived rule counts in the spec headers and README family table and the generated rule-ID union in `src/core/rule-ids.generated.ts` (that union types `LintIssue.ruleId`). The build (`build.mjs`) fails loudly when any of those have drifted — it deliberately does not rewrite them for you, so the regenerated output gets reviewed and committed alongside the catalog change.

### 5. Write tests

- **Unit test** at `src/core/checks/__tests__/<name>.test.ts` — feed in a fabricated `ParsedContextFile` and assert on the emitted issues. Do not read real files unless you must; use a `tmpDir` fixture when you do.
- **Integration test** in `src/core/__tests__/integration.test.ts` — drive the CLI against a fixture and assert the rule fires (or doesn't, for negative cases).
- Add a **fixture** under `fixtures/<scenario>/` if your check needs a real project shape (`package.json`, context files, etc.).
- Run `pnpm run test:coverage` — new check files should land above 90% line coverage.

### 6. Ship it

- `pnpm run format && pnpm run lint && pnpm run typecheck:scripts && pnpm exec tsc --noEmit && pnpm run test:run` (the test scripts build first) — confirm everything is green before committing.
- The commit message should call out the new rule IDs and whether they're stable or experimental.
- New **stable** check → minor bump; new **experimental** check → patch bump. Per the versioning policy in `CHANGELOG.md`.

## Reporting Issues

Open an issue on GitHub. Include:

- What you expected to happen
- What actually happened
- Steps to reproduce
- Environment details (OS, Node version, etc.)

## License

By contributing, you agree that your contributions will be licensed under the same license as this project.
