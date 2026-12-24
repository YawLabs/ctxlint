# Changelog

All notable changes to `@yawlabs/ctxlint` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
See [Versioning policy](#versioning-policy) below.

## [Unreleased]

## [0.31.4] - 2026-12-23

### Changed

- **The `ctxlint` launcher's oam floor is now 0.29.0, up from 0.28.0.** `OAM_MIN` in `bin/ctxlint.mjs` moves to `[0, 29, 0]`; an oam host older than 0.29.0 now hands off or falls back to Node instead of running the CLI in-process. 0.29.0 changes no runtime behavior: the v0.28.0..v0.29.0 diff is conformance-harness only (`xtask/` -- the #546 watchdog-probe distinction and two HTTP/2 GOAWAY cases), with every `crates/` runtime file byte-identical between the tags (measured on the local oam checkout), so nothing in the launcher calls anything new. Verified on the installed oam 0.29.0 (`oam --version` -> "oam 0.29.0") hosted as `oam run dist/index.js`: a full MCP handshake, typecheck clean, suite green. 0.28.0 and older are now below the floor and passed over.
- **Tested with Yaw MCP 1.2.13 or newer**, up from 1.2.12. Yaw MCP 1.2.13 still pins `@yawlabs/mcp-compliance` `0.21.5` exactly, so the grader and `YAW_MCP_COMPLIANCE_RANGE` are unchanged; `YAW_MCP_MIN` in `scripts/check-yaw-mcp-floor.mjs` and the README claim move to 1.2.13. 1.2.13's changes are the gateway's own oam floor moving to 0.29.0 plus re-measured 0.29.0 notes: nothing in the server-repo contract changes.

## [0.31.3] - 2026-12-21

### Changed

- **The `ctxlint` launcher's oam floor is now 0.28.0, up from 0.27.0.** `OAM_MIN` in `bin/ctxlint.mjs` moves to `[0, 28, 0]`; an oam host older than 0.28.0 now hands off or falls back to Node instead of running the CLI in-process. 0.28.0's changes are runtime and package-manager fixes (eval flags in `process.execArgv` / `process._eval`, `Hash#update` on detached views, single-read `windowsVerbatimArguments`, fs.open layout-memo invalidation on write, a code-cache sweep that keeps the newest blob, an O(1) HTTP pool idle reaper, `oam update` skipping missing optional peers, `oam install` pruning extraneous lockfile entries, a missing `OAM_TRUST_FILE` reporting `OAM-PKG0007`); the hostable node-flag tables are byte-identical to 0.27.0. Nothing in ctxlint uses any of those surfaces, so no code change. Verified on the installed oam 0.28.0: `npm run verify:oam-floor` ran initialize + tools/list on `oam run bin/ctxlint.mjs serve` and listed the same seven tools as on Node, and `oam run dist/index.js --mcp-server` completed the handshake with the same seven tools.
- **Tested with Yaw MCP 1.2.12 or newer**, up from 1.2.11. Yaw MCP 1.2.12 still pins `@yawlabs/mcp-compliance` `0.21.5` exactly (checked with `npm view @yawlabs/mcp@1.2.12 dependencies`), so the grader and `YAW_MCP_COMPLIANCE_RANGE` are unchanged; `YAW_MCP_MIN` in `scripts/check-yaw-mcp-floor.mjs` and the README claim move to 1.2.12. 1.2.12's changes are the `yaw-mcp logs --follow` rotation-gap fix and its own oam floor move to 0.28.0: nothing server-side changes.
- **TypeScript is already `^7.1.2`** (no package.json change). Re-verified: local `tsc --noEmit` (TypeScript 7.1.2) and `npm run typecheck:scripts` are clean, `npm run lint` exits 0, both offline floor checkers report no drift, and the full `npm test` passes 2866 tests (3 skipped) across 94 files.
- **`LintIssue.ruleId` is typed from the rule catalogs.** A new generator, `scripts/generate-rule-ids.mjs`, emits `src/core/rule-ids.generated.ts` from the four `*-rules.json` catalogs plus the session/ci rule-ID alias tables (now a single copy, shared with `catalog-consistency.test.ts`). The file exports `RULE_IDS` (the IDs the checks emit; `RuleId`) and `CATALOG_RULE_IDS` (the published IDs; `CatalogRuleId`), and `LintIssue.ruleId` is now `RuleId`. A typo'd or removed rule ID in a check, or a catalog entry the checks no longer emit, is now a compile error at the emit site, and a compile error in any comparison; `content-secrets`' `ruleSlug` is also constrained to the `content-secrets/*` members. `pnpm run generate` runs both generators, `build.mjs` fails on drift, and `catalog-consistency.test.ts` pins the union against the catalogs, the generator's derived lists and the AST-extracted emit sites. Verified: `tsc --noEmit`, `tsc -p tsconfig.scripts.json` and `npm run lint` clean; full suite passes 2867 tests (3 skipped) across 94 files. A generated file was chosen over a TypeScript 7.1 content mapper because `oam check` and its tsgo reject `--runExternalCode` and ignore `contentMappers`, and a mapper extension cannot end in `.json`.

## [0.31.2] - 2026-12-20

### Changed

- **The `ctxlint` launcher's oam floor is now 0.27.0, up from 0.25.0.** `OAM_MIN` tracks the latest oam release. An oam host older than 0.27.0 now hands off or falls back to Node instead of running the CLI in-process. 0.27.0's changes are outside the launcher's path (per-invocation lifecycle-script trust for `oam install`, `--enable-source-maps` / `--process-timeout` / `--pending-deprecation` hostable node flags, `process.execArgv` in argv order, `child.unref()`/`ref()`, POSIX `detached` setsid, `windowsVerbatimArguments` honored on non-shell Windows spawns, a capped bytecode cache, cheaper `Hash#update` / `new URL()` / resolver lookups); `oam run`, `oam compile`, `oam check` and `oam self-update` are unchanged. Verified on the installed oam 0.27.0 (aarch64-pc-windows-msvc): `oam run dist/index.js` completed the MCP handshake listing the same seven tools as on Node, and `oam check` left the working tree clean.
- **Tested with Yaw MCP 1.2.11 or newer**, up from 1.2.10. Yaw MCP 1.2.11 still pins `@yawlabs/mcp-compliance` `0.21.5` exactly, so the grader and `YAW_MCP_COMPLIANCE_RANGE` are unchanged. 1.2.11's changes are the gateway's own oam launch surface (its oam floor to 0.27.0, `--pending-deprecation` / `--process-timeout` hostable flags, the Windows `npx` rewrite gated on the host oam version): nothing server-side changes. All seven ctxlint tools keep their `readOnlyHint` / `destructiveHint` annotations as recorded at 1.2.10.
- **TypeScript 7.1.2** (devDependency `^6.0.3` -> `^7.1.2`). TypeScript 7 no longer ships the classic in-process compiler API (`ts.createSourceFile` / `ts.forEachChild`), so `src/core/__tests__/catalog-consistency.test.ts` now parses the emit sites and scanner sources through `typescript/sync`'s `API` + `typescript/ast` (`parseText` / `node.forEachChild`), with one worker session opened for the file and closed in `afterAll`; its 225 tests pass. `tsc --noEmit` is clean and the full suite passes.

## [0.31.1] - 2026-12-16

### Changed

- **The `ctxlint` launcher's oam floor is now 0.25.0, up from 0.23.1.** `OAM_MIN` tracks the latest oam release. An oam host at 0.24.0 or earlier now hands off or falls back to Node instead of running the CLI in-process. oam 0.25.0 is a package-manager release (lockfile, registry, `.npmrc` and the `add`/`install`/`update`/`remove` commands); `oam run`, `oam compile`, `oam check`, the node-flag tables and `oam self-update` are unchanged, and the launcher uses none of the package commands.
- **Tested with Yaw MCP 1.2.10 or newer**, up from 1.1.18. The `@yawlabs/mcp-compliance` grader moves to `0.21.5` (exact), the version Yaw MCP 1.2.10 pins. Yaw MCP 1.2.8's `readOnly` tool policy refuses any tool whose `readOnlyHint` is not exactly true and `confirmDestructive` prompts only tools carrying `destructiveHint: true`; all seven ctxlint tools already carry both hints (`ctxlint_fix` is the only write: `readOnlyHint: false, destructiveHint: true`), so no server change is needed. The 0.21.5 grader's only change is that the legacy resources-read check accepts an empty `text: ""` content field as content.

## [0.31.0] - 2026-12-08

### Security

- **`mcp-security/empty-auth-credential` no longer echoes the Authorization value.** For a scheme glued to a ref (`Basic${USER}:password`) the message and suggestion named the whole header value, so a literal password after the ref reached CLI, SARIF and MCP output. They now name only the scheme and the ref.
- **`session-unverified-gate-claimed-clean` masks the gate command.** The detail showed the raw first 120 characters of the command, so `NPM_TOKEN=... npm test` printed the token; it now shows the masked command head, like `session-loop-detection`.
- **One shared list of key formats.** `mcp-security/hardcoded-api-key` now detects `npm_`, `AIza` (Google), `sk_live_` (Stripe), `ghs_`/`gho_`/`ghr_` (GitHub), `ASIA` (AWS STS) and `sk-svcacct-` keys, and output redaction now also masks GitLab (`glpat-`), Square (`sq0atp-`), age (`AGE-SECRET-KEY-`) and JWT tokens.
- **`ctxlint_validate_path` rejects paths that leave the project root through a symlink or junction.**

### Added

- **`mcp-schema/server-not-object`.** A server entry whose value is not an object has its own rule instead of `mcp-schema/unknown-transport`.
- **`mcp-env/not-interpolated`.** Claude Desktop, Cline and Amazon Q pass `${VAR}` to the server literally; this warning fires whether or not the variable is set, and `mcp-env/unset-variable` no longer fires for those clients.
- **A warning when both `.ctxlintrc` and `.ctxlintrc.json` exist**, since only `.ctxlintrc` is read.
- **JSON results carry a `kind` on each file row** (`context`, `settings`, `mcp`, `session`, `skill`).

### Changed

- **The `ctxlint` launcher's oam floor is now 0.23.1, up from 0.23.0.** `OAM_MIN` tracks the latest oam release. An oam host at 0.23.0 or earlier now hands off or falls back to Node instead of running the CLI in-process. `verify:oam-floor` hosted `ctxlint serve` on oam 0.23.1 through `oam run` (initialize + tools/list, 7 tools) on 2026-12-08.
- **`mcp-security/hardcoded-api-key` needs a key-shaped value for the no-prefix heuristic.** Config words like `oauth-client-credentials` under `AUTH_MODE` are no longer flagged, and values flagged only by the heuristic are no longer autofixed to an unset `${VAR}` (which broke a working config).
- **`mcp-security/http-no-tls` fires when an env ref sits only in the path, query or fragment**; it is skipped only when the ref is in the scheme or host.
- **`--tokens` with `--format json|sarif` exits 2** instead of printing the text table where a JSON/SARIF document was expected. **`--depth` rejects** a value that is not a non-negative integer with exit 2.
- **Staleness dates a file by its committer date**, so a recently rebased or cherry-picked doc no longer reads as months old.
- **An ignore rule that matches a finding another rule already dropped counts as fired**, so a `.ctxlintignore` rule shadowed by a config `ignoreRules` entry is no longer reported as "never fired".
- **Commands:** `my-`/`sample-`/`example-` module names are checked unless they are generic stand-ins (`my-module`, `my-app`, ...); `.mvn/maven.config` is read from the nearest `.mvn` at or above the Maven working dir; an unparseable `.claude/settings.json` is ignored whole when reading denies, as tier-tokens and hook-coverage already did.
- **tier-tokens:** a folder-style Cursor rule (`.cursor/rules/<name>/RULE.md`) without `alwaysApply: true` is on-demand, like an `.mdc` rule.
- **`session-default-branch-accumulation`** ignores files that are clean in the live working tree (committed by hand after the session), and counts one file once whatever its slash style.
- **`session-shared-temp-path`** pairs a write and a read only within one session, in line order.
- **Session audits read only the current project's memories** unless `session-duplicate-memory` runs.

### Fixed

- **hook-coverage no longer reports working hooks as dead.** Only the script a hook runs is checked, not path-shaped arguments (`gate.sh --out ./reports/last.json`, `test -f ./lock && exit 2`); `${CLAUDE_PROJECT_DIR:-.}/...` resolves to the project dir; `cmd &> log ./x.sh` and `sudo -h ./x.sh` are tokenized correctly.
- **Staleness counts `@`-imports** (`@./rules/x.md`, `@rules/x.md`), so an import-heavy CLAUDE.md can go stale; an absolute ref outside the root is no longer passed to git, and a file under a symlinked directory is dated by its real path.
- **`commands/exit-status-masked`:** a 4-backtick fence holding a 3-backtick block is one block, so `set -o pipefail` scoping is right; verifiers run as `npx @biomejs/biome`, `npx eslint@9`, or through `env`/`nohup`/`exec` are caught.
- **JVM selectors:** `./mvnw -pl core\` (continuation glued to the word) no longer checks `core\` as a module; `./gradlew --rerun :a:test` and similar options no longer swallow the task path.
- **`tsc-alias`, `eslint-*` and `npx-cli` are no longer read as `tsc` / `eslint` / `npx`.**
- **tier-tokens:** `.junie/AGENTS.md` is attributed to Junie, not Codex; hook script paths are split shell-style.
- **MCP:** Cline's `"type": "streamableHttp"` is accepted; `.vscode/mcp.json` reads `servers` when a stray `mcpServers` key is also present; git-tracked detection runs under the C locale; `args-path-missing` no longer flags model ids (`meta-llama/Llama-3.1`) or globs and checks `.\x` paths on Windows; `identical-across-scopes` treats `${K}`, `${env:K}` and `${{ secrets.K }}` as the same ref and respects differing `${VAR:-default}` defaults; `unset-variable` is reported once per server and variable; the `disabled-server` message names its file.
- **`ctxlint_token_report` honours `.ctxlintrc` `exclude` and `contextFiles`**, and `ctxlint_audit` / `ctxlint_fix` honour `contextFiles` as the CLI does.
- **`--fix` applies line-1 fixes in files that start with a BOM**, and its skip messages name the file once, relative to the root.
- **Reporting:** a clean Cline MCP config is no longer counted as a context file; SARIF findings in user-global MCP configs point at the real file and line; symlinked MCP configs are reported as symlinks; the token report says when counts are estimates rather than claiming cl100k_base.
- **An audit no longer aborts when a file is deleted mid-scan**, and library callers running several audits in one process no longer get a stale file list. The LSP buffer audit reports version skew.
- **Context checks:** redundancy skips code fences and HTML comments; skill frontmatter is not closed by an indented `---` in a block scalar; skill refs in powershell/cmd/fish/text fences are skipped like bash; sibling packages that each disagree with the root are separate conflicts; a test-only `CI/CD` workflow is not a release workflow; the inline command column with leading spaces is right.
- **Session:** transcripts are no longer read twice on case-insensitive filesystems; `cp -f`/`copy /Y` flags no longer misparse temp-path writes; `npx --yes biome check` and `command -v tsc` are read correctly as gate / not a gate; Git Bash paths (`/c/Users/...`) in memories are checked as `C:/Users/...`; the two encodings of one project dir are not cross-project duplicates; `session-missing-secret` folds case on Windows only; `session-large-read` uses the shared truncation note.
- **Git:** a bare repository (or the inside of `.git`) is no longer treated as a work tree; ssh:// remotes with a port give the right org, looked up once per audit.

## [0.30.1] - 2026-12-02

### Fixed

- **A symlinked context file is dated by its target.** Git stores a symlink as a blob holding only the target path, which never changes when the target is edited, so `CLAUDE.md -> AGENTS.md` read as "last updated" at the commit that created the link and was reported stale right after `AGENTS.md` was updated (#93). The staleness check now uses the link's real target, following chains of links, including a target above the project root such as a monorepo package's `CLAUDE.md -> ../../AGENTS.md`. When git has no history for the target, the link's own history is used as before.
- **A stale symlinked pair is reported once.** A full audit no longer repeats the target's staleness warning on a symlink alias of another discovered context file; the target carries it.

### Changed

- **The `ctxlint` launcher's oam floor is now 0.23.0, up from 0.22.0.** `OAM_MIN` tracks the latest oam release. An oam host at 0.22.x or earlier now hands off or falls back to Node instead of running the CLI in-process. `verify:oam-floor` hosted `ctxlint serve` on oam 0.23.0 through `oam run` (initialize + tools/list, 7 tools) on 2026-12-02.

## [0.30.0] - 2026-11-29

### Added

- **Devin Desktop rule files.** Windsurf's successor reads `.devin/rules/*.md` and `.devin/global_rules.md` and still imports the legacy `.windsurf/` paths (docs.devin.ai, checked 2026-11-29). Both are now discovered as Windsurf context files: `.devin/rules/*.md` gets the same `trigger` frontmatter checks as `.windsurf/rules/*.md` and counts as always-loaded only for `trigger: always_on`, and `.devin/global_rules.md` is always-loaded.

### Changed

- **The `ctxlint` launcher's oam floor is now 0.22.0, up from 0.21.1.** `OAM_MIN` tracks the latest oam release. An oam host at 0.21.x or earlier now hands off or falls back to Node instead of running the CLI in-process. `verify:oam-floor` hosted `ctxlint serve` on oam 0.22.0 through `oam run` (initialize + tools/list, 7 tools) on 2026-11-29.
- **Tested with Yaw MCP 1.1.18 or newer**, up from 1.1.13. The `@yawlabs/mcp-compliance` grader stays on `^0.20.4`, the range Yaw MCP 1.1.18 pins.
- **Dev dependencies.** In-range updates: `@types/node` 26.6.11, `commander` 15.1.0, `eslint` 10.16.0, `glob` 14.0.6, `picomatch` 4.0.7, `prettier` 3.10.1, `simple-git` 4.1.0, `typescript-eslint` 8.74.0, `vite` 8.4.0, `vscode-languageserver` 10.1.2, `vscode-languageserver-textdocument` 1.0.16.

## [0.29.0] - 2026-11-23

### Security

- **Secrets are redacted at every output boundary.** Messages, suggestions and details in text, JSON, SARIF, MCP and LSP output pass through one redaction step (6-char prefix + `...`); `fix.oldText` / `fix.newText` in JSON and the MCP audit tools also mask URL passwords and secret-named query values everywhere, and key-shaped runs in `mcp-*` fixes only, so a CamelCase file name in a `paths/*` fix is not masked. `--fix` still edits with the real text in-process. The `--fix` / `--fix-dry-run` log no longer prints the raw secret it replaces, and the old and new text of every fix it logs (not only secret fixes) is redacted the same way, so a credential sitting next to a `${VAR}` in a URL or header is masked too.
- **`mcp-schema/invalid-json` no longer quotes source text.** Strict-JSON files report `MCP config is not valid JSON: <ErrorCode> at line L column C` instead of V8's message, which echoed 10 characters around the bad token.
- **`mcp-urls/malformed-url` echoes less.** Everything between the scheme and the last `@` before the query is cut, so a `/` inside an unencoded password no longer leaks the username or part of the password; when a `?` or `#` makes the userinfo and the query ambiguous, only the scheme is shown (`https://...`).
- **Loop findings mask credentials.** `session/consecutive-repeat` and `session/cyclic-pattern` show every `NAME=value` assignment as `NAME=...` (leading ones do not count toward the three-word head), URL userinfo as `https://...@`, and the value of `-u`, `-p`, `--user`, `--password`, `--token`, `--auth`, `--api-key` and `--secret` as `...`.
- **`redactSecrets` is narrower.** Short `sk-`, `sk-ant-`, `npm_` and `ASIA` runs are redacted only when they carry a digit (and, for `sk-`, an uppercase letter or digit) and are not a path or file name, so `sk-learn-v2-compat`, `$npm_lifecycle_event` and `ASIA2025SUMMIT` survive. Full-length tokens followed by `/` or `.ext` are redacted.

### Changed

- **The `ctxlint` launcher's oam floor is now 0.21.1, up from 0.20.2.** `OAM_MIN` tracks the latest oam release. An oam host at 0.21.0 or earlier now hands off or falls back to Node instead of running the CLI in-process.
- **Spec dates.** All four specs and catalogs carry `specDate` / **Date:** 2026-11-23 to reflect this revision; `specVersion` stays `1.0.0-draft`.
- **Fixtures.** `fixtures/claim-total-vs-parts/` and `fixtures/directive-conflict/` gain a `PROPOSED-RULE.md` pointing at the spec for their two not-yet-implemented rules (`git show a357c46:HANDOFF-session-derived-rules.md`). `fixtures/stale-sha/` is removed: `session/unresolvable-sha` reads memory files, not CLAUDE.md, and has its own tests. The `cross-client-drift`, `deprecated-sse`, `duplicate-names`, `wrong-env-syntax` and `untracked-secrets` MCP fixtures are now exercised end to end (`mcp-fixtures.test.ts`).
- **MCP security.** `mcp-security/hardcoded-api-key` also fires on a literal `Authorization` / `Proxy-Authorization` value with a non-Bearer or no scheme, on a high-entropy value under a secret-named header (`X-API-Key`, `X-Auth-Token`), and on JWTs. The high-entropy name gate matches whole name tokens (split on `_`, `-` and camelCase; adds PASSPHRASE and AUTHORIZATION), still counts separator-less compounds ending in TOKEN, SECRET, PASSWORD, PASSWD, APIKEY, CREDENTIALS, KEY or PASS (minus ordinary words such as MONKEY, BYPASS, COMPASS, HOTKEY), skips names ending in PATH, DIR, DIRECTORY, FILE, FILENAME, NAME, URL, URI, HOST, PORT or SERVICE, and never treats a filesystem path (two or more segments, no `+` or `=`) as a secret. Plural names count (`API_KEYS`, `DB_SECRETS`, `*_TOKENS`, `*_CREDS`) and `CRED` is a name token. An `Authorization` / `Proxy-Authorization` value that is only a scheme word (`Bearer`, `Basic`, `Token`, `Digest`, ...), with or without an adjacent `${VAR}`, is not reported as a secret and gets no fix. `mcp-security/secret-in-url` also fires on URL userinfo holding a literal password or a known token (`Server "{name}" has credentials in the URL userinfo`).
- **MCP secret autofix.** `hardcoded-bearer` / `hardcoded-api-key` fixes name the variable after its source (env key; `<SERVER>_TOKEN` for Bearer; `<SERVER>_CREDENTIALS` for other schemes; `<SERVER>_<HEADER>` without a leading `X-`; an arg's flag, else `<SERVER>_API_KEY`), de-duplicate with `_2`, `_3`, prefix a leading digit with `_`, write the reference in the client's own syntax, and replace only the literal run (scheme, spacing and adjacent `${VAR}` kept). The finding's line is the value's own line. No fix for Claude Desktop, Amazon Q or Cline, or for a literal split around a `${VAR}`.
- **MCP rules.** `mcp-urls/malformed-url` fires on a scheme other than http/https/ws/wss (`localhost:3000/mcp`, `file://`). `mcp-commands/windows-npx-no-wrapper` is no longer fixable; it is an error for user/global configs on a Windows host and a warning for project configs that are already Windows-specific, also matches `npx.cmd`, `bunx`, `pnpm` and `pnpx`, and reads `Server "{name}": {command} requires "cmd /c" wrapper on Windows`. `mcp-commands/args-path-missing` checks Windows absolute paths on Windows hosts, expands Cursor / VS Code built-ins first, and skips package specs, URIs, image refs and unresolvable `${...}`. New message variants for a non-string `command` and a non-object server entry. New rule `mcp-security/empty-auth-credential` (warning, not fixable, reported whether or not the file is git-tracked): an `Authorization` / `Proxy-Authorization` header that is only a scheme word (`Server "{name}": {header} header is "{scheme}" with no credential`) or a scheme glued to its env ref (`Bearer${TOKEN}`: `... has no space between the scheme and the credential`). `.vscode/mcp.json` is parsed as JSONC. `mcp-env/*` ignore client built-in variables and `${VAR:-default}`. `mcp-env/wrong-syntax` reports one finding per wrong reference instead of one per value, with the reference appended to the message (`Server "api": Cursor uses ${env:VAR}, not ${VAR} (${WORKSPACE})`), and its fix replaces only that reference at its exact column. `mcp-consistency` normalises env-ref syntaxes before comparing. The local-host definition also covers `localhost.`, `*.localhost`, `[::ffff:127.x]`, `0.0.0.0` and `[::]`.
- **MCP discovery.** New client `cline` (`saoudrizwan.claude-dev/` paths, `cline_mcp_settings.json`). `--mcp-global` adds Cline's VS Code and CLI settings (`$CLINE_MCP_SETTINGS_PATH` honoured), reads `~/.claude.json` when it has a top-level `mcpServers` or a non-empty `projects.*.mcpServers` (what `claude mcp add` writes), and reads Claude `settings.json` and `.claude.json` from `CLAUDE_CONFIG_DIR` when set. `mcp-schema/missing-root-key` and `empty-servers` are not reported for `~/.claude.json`. Config `exclude` also drops project MCP configs.
- **Tier tokens.** `tier-tokens/aggregate` reads `{count} always-loaded {tool} files total {N} tokens — loaded every session` and also fires when two or more root-level always-loaded files of one tool reach `tierAggregate` (heaviest tool only; nested files and same-tool symlinks skipped; `AGENTS.override.md` replaces `AGENTS.md`). A Cursor rule with `alwaysApply: true` is always-loaded; only agent rules dirs count. `section-breakdown` uses the shallowest heading level with at least two sections. `hard-enforcement-missing` quotes only the directive (span capped at 60 chars), tailors its suggestion to command / file / tool / code spans, credits a Bash deny/ask entry only when it is as broad as the rule, credits Edit/Write denies for file rules and hooks that see Bash for command rules (via the hook command or its script), treats curly `Don’t` as framing, and reads the user-global settings from `CLAUDE_CONFIG_DIR`. Dotted code identifiers (`console.log`, `JSON.parse`, `process.env`, `np.sum`) are code, not files; lockfiles and manifests (`go.sum`, `go.mod`, `bun.lockb`, `*.csproj`, `*.sln`, ...) are files, and an Edit/Write deny on any other dotted span is credited. A hook credits a file or code span only by a whole-word match and only when its matcher is empty, `*` or selects Edit, Write or MultiEdit (a Bash-only hook containing `company` no longer covers `any`).
- **Frontmatter.** Windsurf `trigger: model` is `frontmatter/invalid-value` (valid: `always_on`, `glob`, `model_decision`, `manual`). Copilot frontmatter is checked only on `.github/instructions/*.instructions.md`. Trailing `#` comments, quoted scalars, multi-line flow sequences and block-scalar continuations are understood. A closing `---` with trailing spaces closes; an indented one does not. An indented `Key: value` line after `description: >-`, `|` or an empty value is part of the description, not a new field (no false `frontmatter/missing-field`).
- **Commands.** `commands/script-not-found` also fires on npm pseudo-shorthands (`npm build`, `npm lint`, ...: "scripts other than test/start/stop/restart need `npm run`"), validates `npm t/tst/stop/restart`, resolves scripts against the nearest `package.json` up to the root, and skips dependency bins, placeholders and commands after a `cd`. `npx-not-in-deps` strips `@version`, counts the project's own package and bins, and knows common bin aliases. `tool-not-found` drops pytest. Makefile rules find `GNUmakefile`/`makefile`/`Makefile`, skip `make -C/-f`, stay silent on `include`/pattern/`$(...)` targets, and no longer read a target list across lines. `unknown-subcommand` reads `node <bin entry> <sub>`, `npx <pkg>[@ver] <sub>` and the word after a boolean flag (`mytool --verbose doctor`), and in an unprompted untagged fence reports only near-misses or flag-only lines. `exit-status-masked` knows more verifiers (vue-tsc, svelte-check, stylelint, mocha, ava, pyright, flake8, cargo build, deno, bun test, playwright, `python -m`, `prettier --check`) and filters (rg, sort, uniq, cut, tr), catches `echo $?` on the next fence line (also when that read is itself piped, as in `echo "status: $?" | tee status.txt`; a next line that is its own masked pipeline is reported once, on its own line), and still flags `0 errors` / `no issues` echoes, `No TypeScript errors - clean` and `Error-free, passed`. Fence scopes are computed once per file. Gradle and Maven checks see through `VAR=value`, `env`, `sudo` and `sh <script>`. A list under a prohibition lead is suppressed only when the prohibition governs the commands (`Never run these without approval:`), not under requirement leads (`Never push without running:`, `Don't forget to run:`). The same requirement exceptions (forget, skip, omit, neglect, until, unless, fail to) apply to a command on the prohibition's own line, so ``Don't forget to run `npx x` `` and ``Never push without running `npx x` `` are now checked (previously an accepted false negative); ``Never run `npx x` directly.`` stays suppressed.
- **Paths.** Existence is case-exact on every OS. Globs and dirs resolving outside the root and `@/` aliases are skipped; in-root names starting with `..` are checked. Unanchored globs skip the shared ignored dirs. The `paths/not-found` autofix is attached only for a git rename or a capped, unique match, and is project-root-relative. Rename chains resolve to the final name. Glob wildcards match case-exactly on every host (`src/*.TS` does not match `src/app.ts`). A ref that differs from a real file only in case reads `{ref} differs only in case from {real}, so it fails on case-sensitive file systems` and is fixed to the real spelling, written relative to the referencing file.
- **Staleness.** Counts distinct commits strictly after the context file's last commit, resolves `./` and `../` refs from the file's directory, works in a repo subdirectory, skips shallow clones, and pluralizes `N total commits`.
- **Tokens.** `tokens/large` suggests `Consider trimming — every token here is loaded into each session.`; counts use en-US grouping. `tokens/aggregate`, `summary.totalTokens` and the MCP token report count context files only, a symlink alias once (also one whose target is an absolute in-root path, as `ln -s "$PWD/CLAUDE.md" AGENTS.md` or `mklink` with a full path writes). The `--tokens` table omits MCP configs and settings files and marks symlinks `-> target (symlink)`.
- **Redundancy and contradictions.** `redundancy/tech-mention` reports once per line (new multi-tech message) and ignores directive lines; `discoverable-dir` needs the dir inside the project; `duplicate-content` skips a symlink pair. `contradictions/conflict` splits out an `e2e testing framework` category, scopes naming by object (`naming convention (python function)`; a general directive never conflicts with a scoped one), compares only files where one's directory contains the other's, needs a verb or indentation context for `2/4 spaces`, infers `no semicolons` only when the negation directly governs `use semicolons` (`Do not forget to use semicolons` agrees with `Always use semicolons`), and ignores fenced code and HTML comments.
- **CI checks.** `ci-coverage/no-release-docs` recognises release headings, process phrasings, `push <tag>`, `npm version`, `--follow-tags` and `release.sh`, but not passing mentions or negated forms. `ci-secrets/undocumented-secret` matches names case-insensitively, finds every `secrets.X` / `secrets['X']`, ignores YAML comments, reports `ACTIONS_*` secrets, and needs an exact or backticked mention for generic names such as `API_KEY`; a code span counts only when it is exactly `NAME`, `$NAME`, `${NAME}`, `secrets.NAME` or `NAME=...` (`gh auth token` does not document `TOKEN`).
- **Content secrets.** `private-key-header` matches any uppercase qualifier and `PRIVATE KEY BLOCK`; `openai-key` / `anthropic-key` need an uppercase letter or digit in the tail; a `#` line counts as a commented example only inside a code fence.
- **Hook coverage.** `hook-coverage/dead-hook` checks hook commands and `permissions.allow` entries (not deny/ask), resolves path rules with Claude Code's prefixes, reports a `Bash(...)` / `PowerShell(...)` allow entry only when the command executes the missing script (command position, behind `sudo` / `env`, or the script an interpreter such as `bash`, `node`, `python`, `npx` or `pwsh -File` runs; `Bash(ls /api/v1)` and `Bash(rm ./dist/bundle.js)` are not reported), keeps Windows UNC paths (`\\host\share\gate.ps1`, quoted or not) intact, reads `{origin} references "{path}" which does not exist on disk (in {settingsFile}) — {consequence}` (`the gate silently no-ops` for a hook, `the rule silently matches nothing` for a Read/Edit-style path rule, `the allowed command runs a script that is missing` for a Bash/PowerShell entry), is filed under the settings file it comes from, warns on stderr and skips an unparseable settings file, and reads the user-global file from `CLAUDE_CONFIG_DIR` (home resolved `USERPROFILE` first on Windows).
- **Skills.** A skill without frontmatter or `description` is info; agents are unchanged. `skill/dead-tool-restriction` covers agent `tools` / `disallowedTools` and skill `allowed-tools` / `disallowed-tools`, with a case-sensitivity hint instead of the full tool list. `skill/broken-ref` skips inline-code commands and HTML comments and recognises `~~~` fences; after `run` / `start` / `call` it skips only executable-shaped spans (`.sh`, `.py`, `.js`, ...), so `.md`, `.json` and trailing-`/` refs there are checked. In `skill/trigger-collision` a negation carries through a quoted list joined by `,`, `or`, `and` or `nor` and ends at `.`, `;`, `!`, `?`, `--`, an em dash, another unjoined quoted phrase or a re-opener such as `use on` or `but`. Skills and agents are read from `CLAUDE_CONFIG_DIR` when set.
- **Session checks.** `session/missing-secret` is a warning; `--repo` binds only that repo and `--org` binds nothing. `diverged-file` and `missing-workflow` compare only same-owner siblings (`.gitignore` / `tsconfig.json` use a 50-90% band). Loop checks consider only command-shaped entries and show the command head (credentials masked, see Security). Loop and `shared-temp-path` history entries match the project on Windows even when the drive letter or path case differs. `shared-temp-path` is limited to the current project, recognises more temp roots and readers, and skips scratchpad / UUID paths. `unverified-gate-claimed-clean` identifies gates by program, script, make target or cargo/go subcommand, adds `... but the invocation crashed`, and reports a claim naming a `make` target. Crash signatures anywhere in the output count only on a run the harness flagged as an error; otherwise only line-anchored banners count (`Segmentation fault`, `FATAL ERROR:`, `(core dumped)`, exit code `3221225477`, `npm error code 3221225477`), so a passing run with a crash-named test is not a crash. One gate's noun no longer pairs with another gate's pass word (`test helper and lint is clean` is not a test claim) while `build and tests pass` counts for both, and `build` / `types` end a test claim only with their own verb (`Tests against the new build now pass` is a test claim). `default-branch-accumulation` counts only in-project writes, resets on branch creation or a confirmed branch switch (never on a file restore or a failed checkout), and names the branch; a chained `git commit ... && git push` whose push fails counts as a commit when the full output carries git's `[branch sha]` line. `unresolvable-sha` treats ambiguous short SHAs as existing, skips shallow/partial clones and SHAs attached to another repo (`<sibling>@sha`, `owner/repo commit sha`, another repo's forge commit URL), and reports an exhausted lookup budget. `large-read` ignores subagent reads. Session data follows `CLAUDE_CONFIG_DIR` and `CODEX_HOME`; capped transcript reads keep the newest lines.
- **Config.** Wrong value types throw `Invalid config in <source>: "<key>" must be ...`; an unreadable config file is an error, not "absent"; unknown `tokenThresholds` keys and bad threshold values warn (the bad key reverts to its default). `exclude` and `.ctxlintignore` globs match case-insensitively on Windows and macOS.
- **Inline suppressions.** Directive targets can be rule IDs (`<!-- ctxlint-ignore-next-line paths/not-found -->`); a check name also matches its rule-ID prefix; directives in fenced code or inline code are ignored; a malformed `ctxlint-` directive warns on stderr with file and line, and so does a slash-form target that is not an inline-suppressible rule ID (`paths/file-not-found`, or a cross-file rule such as `tokens/aggregate`, `contradictions/conflict`, the CI rules or `hook-coverage/dead-hook`: `... which is unknown or a cross-file rule that cannot be suppressed inline -- it suppresses nothing`).
- **Discovery.** `.clinerules/*.md` is scanned. Files reached through an out-of-root symlinked or junctioned dir are skipped with `Warning: skipping <path>: resolves outside the project root` on stderr, files over 5 MB are dropped with a warning, `.next`, `.nuxt`, `coverage` and `__pycache__` are skipped, and results are sorted by code unit. `~~~` fences, CommonMark closers and one-line ` ``` ` spans are handled by one shared fence scanner, so a `#` line in a fence is no longer a heading.
- **Output.** SARIF `ruleId` is the specific rule (`ctxlint/tokens/aggregate`, was `ctxlint/tokens`) with a descriptor per rule, so existing code-scanning alerts close and reopen once under the new ids. Artifact URIs are percent-encoded with forward slashes, and `(project)`, `(mcp)`, session and skill findings carry a `physicalLocation` on an anchor file at line 1 alongside their `logicalLocations` label. JSON / MCP results gain `versionSkew: { checkoutVersion, runningVersion }` on a self-scan of a ctxlint checkout at another version. An issue can carry a `file` field: hook-coverage sets it to the project settings file it read, and the text report groups those settings files with the context files (no `Found 1 MCP config` when MCP checks did not run).
- **CLI.** `--fix` prompts only when stdin and stdout are both TTYs (also under `--quiet`, which is not consent; only `--yes` is), and a closed stdin answers no instead of hanging or applying; its log groups lines under a file header, rewrites only the first occurrence unless the fix asks for all, logs `Skipped: text not found on line N`, and judges a JSON edit against how well the original parsed (BOM / JSONC files). `--watch` watches the whole project tree, so nested context files, `contextFiles` patterns and files created after start are seen, and a rename-on-save editor no longer leaves it deaf; it also re-lints on `.claude/settings.json[.local]`, `.github/workflows/` and `.claude/hooks/`, keeps watching when the project has no context files yet (was: exit 0), no longer prints the JSON / SARIF document twice when there are no files, writes its banner to stderr in json/sarif modes so stdout carries only the reports (suppressed by `--quiet`), and exits 2 with `Error: cannot watch <root>: ...` when the watcher fails. `init` prints `Created pre-commit hook at <absolute path>` (plus `Hook: <path>` on append, update and already-installed), writes the hook where git runs hooks from (`git rev-parse --git-path hooks`), so it works in linked worktrees, submodules and repo subdirectories and honours `core.hooksPath`, writes `npx --yes @yawlabs/ctxlint@X --strict` so the hook never stalls on npx's install prompt (re-running `init` also adds `--yes` to an existing hook command, keeps an existing `-y`, and bumps the pin), refuses a hooks directory outside the repository (a shared user-level `core.hooksPath`; the error names where it is set) unless `--shared-hooks` is passed, resolves an MSYS-style `core.hooksPath` (`/c/...`) on Windows and fails rather than create a hooks dir whose parent is missing, writes the subdirectory's repo-root-relative path into the hook command when run for a subdirectory (so each monorepo package gets its own hook line), and exits 2 on a nonexistent path or a git error other than "not a git repository". Uncaught errors print `Error: <msg>` and exit 2 instead of a stack trace and exit 1. `ctxlint serve --help` / `--version` work, and the help says to lint a directory named `serve` as `ctxlint ./serve`. `--lsp` and `--mcp-server` start a server only as standalone options (`--checks --lsp` is a checks value, and options after `--` are operands), and with `--help` / `--version` they print help or the version instead. `--depth` help shows its default once.
- **MCP server.** The audit tools cap their text at 90,000 bytes and add `truncated: { droppedIssues, droppedFiles, reason }`. `ctxlint_mcp_audit` is `openWorldHint: true` and honours config `exclude`. `ctxlint_fix` has a new description. `projectPath` rejects UNC and device paths on Windows.
- **Packaging.** No runtime `dependencies` (picomatch and vscode-languageserver are bundled). The pre-commit framework hook is `language: system` and runs `npx --yes @yawlabs/ctxlint@X --strict`. `action.yml` uses the job's Node when it is 20 or newer, else installs `lts/*`.
- **Launcher.** A binary counts as oam only when `--version` prints `oam X.Y.Z`; the probe waits up to 30 s; the in-process failure reads `ctxlint: could not run the CLI (...)`.
- **Release tooling.** `release.sh` always takes a version argument (no CI mode), requires `main` level with `origin/main`, checks jq, gh, curl, npm and gh logins up front, refuses a resume with unrelated dirty files or a `v${VERSION}` tag not at HEAD (and says not to pull when that tag is already on origin), pushes `main` and the tag atomically, prettier-formats `server.json`, pins `mcp-publisher` v1.8.9 by SHA-256, and warns on `CTXLINT_ALLOW_STALE_OAM=1`. Step 3 checks the Yaw MCP floor: `scripts/check-yaw-mcp-floor.mjs` (`pnpm run check:yaw-mcp-floor`) fails on drift between `YAW_MCP_MIN` 1.1.13, the README's "Yaw MCP 1.1.13 or newer" and the `@yawlabs/mcp-compliance` devDependency (`^0.20.4`, the range Yaw MCP 1.1.13 pins), and warns without failing when a newer @yawlabs/mcp is published.

### Fixed

- **MCP and LSP results no longer go stale across calls.** The cross-call audit cache is gone: every audit re-reads and re-checks each file and always runs the cross-file checks, so a repeated `ctxlint_audit` no longer drops `(project)` findings or reports edits late.
- **LSP.** Plain `--lsp` starts without `--stdio`. Diagnostics use the editor buffer, the real project root (innermost workspace folder, else the nearest `.ctxlintrc` / `package.json` / `.git`) and that root's `.ctxlintrc`, instead of a temp copy. Results for an older document version, or for a document closed and reopened while its audit ran, are dropped, closing a file clears its diagnostics, non-file and malformed URIs are ignored, and `publishDiagnostics` carries the document version. Audits are debounced (300 ms per document) and run one at a time; project file and git caches persist across keystrokes and refresh on save, close, watched-file changes or after 30 s, and the server advertises save notifications.
- **CRLF files.** Frontmatter, sections, tier-tokens and memory frontmatter split on `\r?\n`, so CRLF files no longer produce spurious findings.
- **Single-file auditing** (`runAuditOnContent`, used by the LSP) honours `.ctxlintignore`, `ignoreRules` and the selected checks.
- **`tokens/aggregate`** counts a symlinked `AGENTS.md -> CLAUDE.md` once, also with an absolute target. `checkAggregateTokens` takes the project root, so a direct caller also counts an alias with an absolute in-root target once; the alias filter (`withoutSymlinkAliases`) has one definition, in `src/core/checks/tokens.ts`.
- **Malformed suppression warnings** name the file.
- **LSP git probes** are no longer cached for the server's lifetime (they refresh on save, close, watched-file changes or after 30 s). A git probe that fails for a transient reason is no longer remembered as "not a git repository".
- **`ignoreRules` `match`** is tested against both the raw and the redacted message, so rules written before redaction and rules copied from redacted output both fire; a rule is reported unused only when neither matched.
- **`ctxlint_validate_path`** reports a git rename relative to `projectPath`, not to the repo root, when the project is a subdirectory of the repo.

## [0.28.3] - 2026-11-15

### Changed

- **The `ctxlint` launcher's oam floor is now 0.20.2, up from 0.19.5.** `OAM_MIN` tracks the latest oam release, and ctxlint was re-verified on oam 0.20.2 through the launcher (`npm run verify:oam-floor`: initialize + tools/list). An oam host at 0.20.1 or earlier now hands off or falls back to Node instead of running the CLI in-process.

## [0.28.2] - 2026-11-11

### Changed

- **The `ctxlint` launcher's oam floor is now 0.19.5, up from 0.19.1.** `OAM_MIN` tracks the latest oam release, and ctxlint was re-verified on oam 0.19.5 through the launcher (`npm run verify:oam-floor`: initialize + tools/list). An oam host at 0.19.4 or earlier now hands off or falls back to Node instead of running the CLI in-process.

### Security

- Dev-dependency updates for the open Dependabot and `pnpm audit` advisories: vite 8.3.8, vitest and `@vitest/coverage-v8` 4.1.12, zod 4.6.7, and overrides for hono, `@hono/node-server` (now 2.x), fast-uri, undici, body-parser, qs, ip-address and minimatch, plus glob 14.0.5 (was 13.0.6). Of these, glob, zod, fast-uri and minimatch are bundled into `dist/index.js` and so reach the published package; the rest are build and test tooling only.

## [0.28.1] - 2026-10-30

### Changed

- **The `ctxlint` launcher's oam floor is now 0.19.1, up from 0.18.0.** `OAM_MIN` tracks the latest oam release, and ctxlint 0.28.0 was re-verified on oam 0.19.1 through the launcher (`npm run verify:oam-floor`: initialize + tools/list, plus a `tools/call`). An oam host at 0.19.0, a 0.19.0 dev build or 0.18.x now hands off or falls back to Node instead of running the CLI in-process.

### Fixed

- **`server.json` now launches the MCP server.** Its npm package carries the positional `serve` argument, so a registry client that runs `npx @yawlabs/ctxlint` from it starts the MCP server instead of a one-shot lint of its working directory.

### Internal

- `scripts/check-oam-floor.mjs` now runs when invoked through a junctioned or symlinked checkout. Its direct-run guard compared `process.argv[1]` with the main module's URL, which Node realpaths and `argv[1]` is not, so from such a path the check skipped `main()` and exited 0 with no output. Both sides are now realpath'd (ported from yaw-mcp 1.1.2's `verify-oam-floor` guard).

## [0.28.0] - 2026-10-09

### Changed

- **The MCP server now sends `instructions`, and the four audit tools return `summary` first.** The initialize result carries a short plain-ASCII routing note (well under 2000 bytes): which audit tool covers which file class, that `ctxlint_fix` writes unless `dryRun` is true, and that `ctxlint_token_report` is the cheap probe. Yaw MCP renders a server's instructions once per namespace per session. `ctxlint_audit`, `ctxlint_mcp_audit`, `ctxlint_session_audit` and `ctxlint_skill_audit` serialize their result as `{summary, version, scannedAt, projectRoot, files, ...}` without the two-space indent: Yaw MCP caps a tool result at 100000 bytes by default and cuts from the tail, so on a large project the summary counters used to be the first thing lost. The fields and their values are unchanged; a client that parses the JSON sees no difference, and one that read the raw text sees one compact line.
- **The `ctxlint` launcher's "no usable oam" error now names the fix for what it found.** Under `CTXLINT_RUNTIME=oam` it used to print "Install or update from https://oamjs.org" for every cause. It now says `oam self-update` when an outdated oam was found, to check the binary when one would not run, to point `OAM_BIN` somewhere real when it names a missing file, and to install oam only when none was found -- and on Linux other than x64, where oam publishes no build, that there is nothing to install. `CTXLINT_RUNTIME=node` is offered last in every case.
- **The launcher finds an oam installed to `OAM_INSTALL_DIR`.** oam's own install-target variable is now searched first, before `%LOCALAPPDATA%\oam\bin`, `~/.oam/bin` and PATH; an oam installed there and not on PATH was never found.
- **A handoff from an oam host no longer passes oam's permission flags on to Node.** oam 0.18.0 appends its `--permission` / `--allow-*` execArgv entries to every child's NODE_OPTIONS. When the launcher runs on oam (an oam below the floor, or `CTXLINT_RUNTIME=node`), it now spawns its child with those tokens removed from the inherited NODE_OPTIONS; Node 22 refuses to start at all with an oam-only flag such as `--allow-net` there (exit 9). It cannot stop the host oam re-adding its own flags, which happens only when the launcher itself was started under `--permission`.
- **The handoff from an oam host inherits stdio unless that oam is older than 0.9.0.** Piping was a workaround for pre-0.9.0 oam treating `stdio: 'inherit'` as `'pipe'`; from 0.9.0 on the launcher hands over the same fds instead of copying every MCP/LSP byte through itself. An oam host whose version cannot be read still pipes.

### Internal

- `release.sh` step 3 now also runs `scripts/check-oam-floor.mjs` (ported from @yawlabs/aws-mcp: `OAM_MIN` agrees with every floor claim in the launcher and its test, and is not behind the latest oam release -- `CTXLINT_ALLOW_STALE_OAM=1` releases on an old floor deliberately), `scripts/verify-oam-floor.mjs` (hosts `bin/ctxlint.mjs serve` through `oam run` on the release machine's oam and completes initialize + tools/list; a machine with no oam is a warning, an oam below the floor fails), and `@yawlabs/mcp-compliance` `^0.20.4`, now a devDependency on the line Yaw MCP grades with, at `--strict --min-grade A`, rewriting `compliance-badge.svg` from the run. An unreachable GitHub API, a missing oam, a missing mcp-compliance install and skipped compliance tests each print a warning rather than passing silently. The offline half of the floor check also runs in the test suite (`src/__tests__/oam-floor.test.ts`). New scripts: `check:oam-floor`, `verify:oam-floor`, `compliance`.
- The compliance badge is regraded with mcp-compliance 0.20.4 against the current seven tools: grade A (100%), 45/45 passed, 5 capability-gated tests skipped. The previous badge dated from 2026-04-16, before `ctxlint_skill_audit` existed.

## [0.27.6] - 2026-10-07

### Fixed

- HTML/XML comment stripping no longer mis-handles a malformed nested comment such as `<!<!-- x -->-- y`. Context-file line classification blanks complete `<!-- ... -->` pairs with length-preserving filler instead of deleting them before testing for an unclosed opener, so deletion can no longer splice `<!` and `--` into a `<!--` that was never written and latch the rest of the file as comment. The Maven POM reader (`maven-modules`) strips comments to a fixed point, so a comment re-formed by one removal pass is not read as live `<module>` entries, and treats a POM with an unclosed `<!--` as unreadable instead of reading the elements after it. `stripInlineHtmlComments` also loops to a fixed point; its output is unchanged, since its filler cannot form a new pair. Resolves CodeQL `js/incomplete-multi-character-sanitization` alerts #4, #5 and #6 (ctxlint renders no HTML, so these were correctness edge cases, not injection).

## [0.27.5] - 2026-10-07

### Internal

- The Windows 8.3 short-path probe in the `findRenames` tests now reads the temp-dir path with cmd delayed expansion (`cmd /d /v:on`, `!VAR!`) instead of `%VAR%`. cmd substitutes `%VAR%` before it parses the line, so moving the path into an environment variable (#89) kept the command text constant but still let a `&` or `)` in the path act as a command operator; a `!VAR!` value is substituted after parsing and stays data (CodeQL `js/shell-command-injection-from-environment`, alert #3). `/d` also skips any registry AutoRun command. Test-only; the CLI and server are unchanged.

## [0.27.4] - 2026-10-06

### Security

- **`simple-git` moves from 3.36.0 to 4.0.2, and `pnpm audit` goes from 10 findings (3 critical, 4 high, 3 moderate) to 0.** `simple-git` is bundled into `dist/index.js`, so this reaches every install. The bump closes GHSA-x6jw-m9v5-85vh (critical), GHSA-g4wm-2vf7-vfgr and GHSA-858h-whjf-mvg5 (high) in `simple-git` and GHSA-v5rq-49vh-5v5c (critical) in its `@simple-git/argv-parser`; no patched 3.x exists, since 3.36.0 is the last 3.x release and GHSA-x6jw is fixed only in 4.0.1. The bundled MCP SDK moves from 1.30.0 to 1.32.1 (GHSA-6qxp-vccf-f47h, high), and its bundled `fast-uri` from 3.1.7 to 3.1.8 (GHSA-hrr3-gc8f-f4qj). Development-scope only: `proxy-addr` 2.0.8 (GHSA-jqcg-44mw-7w3h), `ip-address` 10.7.3 (GHSA-j6r3-76f7-8jcv, GHSA-h3mg-xc3c-68pw) and `source-map-js` 1.2.2 (GHSA-68fv-2mgg-jv7q). The `pnpm.overrides` floors for `ip-address` and `fast-uri` move to the patched versions.

### Changed

- **git now runs without inherited `GIT_*` environment variables.** `simple-git` 4 strips every inherited `GIT_*` variable (and `EDITOR`, `VISUAL`, `PAGER`, `SSH_ASKPASS`) before it spawns git, and ctxlint accepts that rather than allow-listing any back. A repository reached only through `GIT_DIR`/`GIT_WORK_TREE`, or one that needs `GIT_CONFIG_COUNT`/`KEY`/`VALUE` (a common way to set `safe.directory` in containers), is no longer seen as a git repository: the staleness and rename checks skip, as they do outside any repository. Run ctxlint from inside the work tree, or set `safe.directory` in a git config file, instead. In return, a parent repository's `GIT_DIR` no longer leaks into ctxlint's lookups when it runs from a git hook.
- **The oam floor moves from 0.15.2 to 0.18.0, so the `ctxlint` launcher no longer runs the CLI on an older oam.** ctxlint is verified on one oam release at a time, and the floor keeps the launcher off anything older than that release. 0.18.0 is verified on the published aarch64-pc-windows-msvc binary, checksum matched against the release SHA256SUMS, through the launcher with `OAM_BIN` pointing at it and `CTXLINT_RUNTIME=oam`: `ctxlint serve` completes a full MCP handshake listing all 7 tools (the same 7 as on Node), `ctxlint_audit` on this repo answers identically to Node apart from its `scannedAt` timestamp (its git-backed checks run `git` through simple-git 4.0.2 on oam; the rename check answers identically to Node), and the server process is that binary (`oam-aarch64-pc-windows-msvc.exe run .../dist/index.js -- serve` as the launcher's child). A host that launches `oam run bin/ctxlint.mjs` on 0.18.0 runs the CLI in-process, as before. **If the launcher finds only an oam from 0.15.2 to 0.17.x, it now falls back to Node under the default `CTXLINT_RUNTIME=auto`, and exits with an error under `CTXLINT_RUNTIME=oam`** -- it says so on stderr, naming the version it found and the floor (measured with oam 0.17.0: `is oam 0.17.0, older than 0.18.0; using Node instead.`); an oam 0.17.x host running the launcher hands the CLI off to Node the same way. On Node every check and every MCP tool answers the same, so nothing is lost but the runtime. A client that runs `oam run /path/to/ctxlint/dist/index.js` directly bypasses the launcher and keeps the oam it names. Run `oam self-update`, or set `CTXLINT_RUNTIME=node` to make the choice explicit.

### Internal

- `release.sh` waits up to 600 s, not 120, for npm to serve a new version before the MCP Registry step, and polls npm's uncached per-version document up to 120 times 5 s apart in its final check instead of reading the CDN-cached `npm view` once after 3 s. On 2026-09-29 the @yawlabs/fetch-mcp 0.8.2 release spent 295 s of its 300 s gate waiting for npm to serve the new version. Release tooling only; the server itself is unchanged.
- `release.sh` runs every mcp-publisher call to the MCP Registry, each login and each publish attempt, under coreutils `timeout` (`MCP_PUBLISH_TIMEOUT_S`, default 90 s) where one (or Homebrew's `gtimeout`) is on PATH -- without one the call runs unbounded, and a warning says so -- because mcp-publisher waits for the registry's answer with no limit of its own and a registry that never answered would have hung the release. A publish attempt that gets no answer is retried on the same 30, 60 and 90 s clock as the registry's own 429-504: one the limit stopped, which used to hang the step, and one whose connection failed or dropped (the client's `error sending request` or `error reading response`), which used to fail it at once. A login the limit stopped says the registry did not answer; one that failed any other way says how to read mcp-publisher's output (a 401 is the registry refusing the token exchange; a 429, a 5xx or a connection error is the registry or the network) instead of naming token scopes, which never fail a login: the registry reads the org role at login and refuses only at publish. A publish refused with a 403 says what the io.github.YawLabs namespace takes: a YawLabs org Owner whose token can read org roles. Release tooling only; the server itself is unchanged.

## [0.27.3] - 2026-09-29

### Internal

- **`release.sh` reads npm's per-version document wherever it asks whether this version is published, and a resume no longer dies on npm's E403.** Step 6's "already published -- skipping" check used `npm view`, which reads the whole packument that registry.npmjs.org serves from Cloudflare's edge for up to 300s, so a re-run right after a later step failed could publish again and stop on npm's "cannot publish over the previously published versions" E403 as if it were a token problem. That check now goes through `npm_version_live` (the uncached per-version document the MCP Registry itself fetches, now also cache-busted and capped at 20s), and the workstation publish loop treats that E403 as the skip it should have been, with a warning in place of the success line. Step 8's MCP Registry retry now also waits out the live registry's (v1.8.1) wording for trouble on npm's side -- "Likely transient, retry later" (429, 5xx, an inconclusive 404) and "failed to fetch package metadata from NPM" -- and its not-found shape needs `not found (status: N)` with the version in the same output, so a package missing outright still fails on the first attempt. It also waits out the registry's own HTTP 429, 502, 503 and 504, and logs in again before the first attempt and every retry, since its login comes before the npm gate and registry tokens last 5 minutes.

### Documentation

- **The README's Add to Yaw MCP button now sits directly under the title, and the follow badge links to @YawLabs.** The one-click install button and its one-line caption moved up from further down the page, so they are the first thing under the name on npm and GitHub, and the X badge at the bottom points at [@YawLabs](https://x.com/YawLabs) instead of @TokenLimitNews, and the Token Limit News link is gone. npm shows the README from the published package, which is why it takes a release to carry this there; the package's code is unchanged from 0.27.2.

## [0.27.2] - 2026-09-15

### Security

- **The MCP SDK devDependency moves from `^1.29.0` to `^1.30.0`, and `pnpm audit` goes from 28 findings (10 high, 17 moderate, 1 low) to 0.** Every finding was development-scope, and all but the direct `vitest` devDependency were transitive, through the SDK or the build/test toolchain: `fast-uri` 3.1.2 -> 3.1.7, `hono` 4.12.25 -> 4.13.7, `@hono/node-server` 1.19.14 -> 1.19.17, `ip-address` 10.2.0 -> 10.7.0, `qs` 6.15.2 -> 6.16.0, `postcss` 8.5.19 -> 8.5.28, `nanoid` 3.3.16 -> 3.3.19, the lockfile's `brace-expansion` 5.0.7 -> 5.0.12, and `vitest` / `@vitest/coverage-v8` / `@vitest/mocker` 4.1.9 -> 4.1.11 (Dependabot auto-dismissed seven of its alerts -- `hono` GHSA-8j4g and GHSA-g6gw, `qs` x2, `nanoid` and `brace-expansion` x2 -- so those showed up only in `pnpm audit`). The `pnpm.overrides` floors are raised to each advisory's first patched version (`hono` `^4.13.5`, `@hono/node-server` `^1.19.15`, `fast-uri` `^3.1.6`, `ip-address` `^10.3.1`, `qs` `^6.16.0`, `postcss` `^8.5.23`, `brace-expansion` `^5.0.9`) so a lockfile refresh cannot slide back into the advised ranges; with pnpm, raising the SDK floor alone re-resolves nothing transitive. Of the alerted packages, only `fast-uri` (via the SDK's `ajv` validator) was inlined into the published 0.27.1 `dist/index.js`: that bundle carried 3.1.2, inside the advised range of six high-severity host-confusion and SSRF advisories, and the bundle now carries 3.1.7. ajv resolves only ctxlint's own tool schemas, so the vulnerable path was never reachable from user input, but the shipped copy is updated regardless. The lockfile's `brace-expansion` is inlined as well now, through the `glob/raw` change in the next entry; none of the others is in the bundle.
- **`dist/index.js` now bundles the lockfile's patched `brace-expansion` instead of the pre-5.0.6 copy vendored inside `glob`.** `glob`'s default entry point (since 13.0.2) is a self-contained `index.min.js` with its own `minimatch` and `brace-expansion` inlined, and the 0.27.1 bundle shipped that copy: its numeric-range loop has no `max` cap, so it is open to GHSA-jxxr-4gwj-5jf2 and the later `brace-expansion` DoS advisories. No `pnpm.overrides` floor can reach code vendored that way, so the 0.15.1 entry below was not accurate when it said the `>=5.0.6` override fixed "the bundled copy": the override only moved the lockfile's copy, which the bundle never used. `src/core/scanner.ts` and `src/core/checks/paths.ts` now import from `glob/raw`, `glob`'s unbundled entry that depends on `minimatch` as a normal package, so esbuild inlines the lockfile's `minimatch` 10.2.5 and `brace-expansion` 5.0.12, with the `max`, `maxLength`, `maxDepth` and `maxRewrites` caps. Same `glob` version and API; `dist/index.js` grows by about 107 KB against published 0.27.1, about 94 KB of it from this change, because the unminified modules replace `glob`'s minified one. Neither Dependabot nor `pnpm audit` sees vendored code, so this was found by reading the published bundle.
- `fixtures/masked-exit-status/package.json` moves its `vitest` range from `^2.0.0` to `^4.1.11`, closing the one Dependabot alert (GHSA-5xrq-8626-4rwp) raised against a manifest that is never installed: the fixture is linter input for the `commands/exit-status-masked` test, has no lockfile, is not a workspace, and is excluded from the npm tarball. The test reads only dependency key names, so the value is inert.
- Pre-commit users pin the version through `.pre-commit-hooks.yaml` (`npx @yawlabs/ctxlint@<version>`) and need to bump `rev` to pick up the patched bundle. GitHub Action users on the default `version: latest`, `npx` users and MCP Registry clients get it on their next resolve.

## [0.27.1] - 2026-09-14

### Changed

- npm and MCP Registry listing metadata: bugs URL, core keywords, and server.json title/repository/websiteUrl
- **`release.sh` writes a `## [x.y.z]` entry for every release, and the GitHub release notes come from it.** Step 4 promotes `[Unreleased]` when it has content, leaving a fresh, empty `[Unreleased]` heading above the new section for the next change, and otherwise generates the section from the commit subjects since the previous tag; Keep-a-Changelog link references, when the file has them, are moved along with it. Step 7 then takes the release notes from that entry instead of from `git log` subjects, and its backstop fails on any missing entry rather than only when `[Unreleased]` had content. Before this, a release with nothing under `[Unreleased]` got no entry at all -- the `[0.26.0]` section below was backfilled by hand in #75 -- and its release page listed raw commit subjects, its own version-bump commit included, which is how v0.26.0's was published. Promoting also consumed the `[Unreleased]` heading, so the next change had to add it back (#76).

### Internal

- **`release.sh` gives npm propagation twice the time before the MCP Registry publish.** Step 8 waits for npm to serve the new version before registering it, then retries the registry publish when it answers that the version is not on npm yet. The v0.27.0 release exhausted the 60s wait and succeeded only on the last of three retries, about 150s after the publish, while v0.25.4 the same day cleared the wait in under 60s. The wait is now 120s and there are four retries (30s, 60s, 90s apart), 300s in all; the extra time elapses only on a run that is still propagating. Both loops were exercised against a stubbed `mcp-publisher`: a publish that fails three times still succeeds on the fourth attempt, and one that fails four times exits through the existing failure message that names what has already landed.

## [0.27.0] - 2026-09-13

### Fixed

- **Glob-scoped `.ctxlintignore` rules show up in the "Ignore rules" report when they drop nothing.** A rule with a file glob (`tokens sub/*.md`) counted as fired as soon as its glob matched any file, whether or not it dropped a finding, so a rule that suppressed nothing was never listed as drift -- unlike every other ignore rule, which counts as fired only when it drops something. And when the only rules loaded were glob-scoped and none dropped anything, the report was skipped entirely, hiding a rule whose glob matched no file and any rule missing a reason. A glob-scoped rule now counts as fired only when it drops a finding, and the report is built whenever any rule is loaded. Glob-scoped rules are applied one at a time in file order, so the first matching rule still wins and is the one credited. As a result, JSON `_meta.ignoreReport` and the text footer now also appear for a run whose only rules are glob-scoped.

### Internal

- README: `.ctxlintignore` was named in the Options block and the `exclude` prose, but its format was documented nowhere. A new "Ignore file" section covers the `checkName [fileGlob] [# reason]` line format, what the glob is matched against, the space required before `#`, rule order relative to `ignoreRules`, the shared report, `--no-ignore-file` and `--watch`. `ignore-file.test.ts` (new) covers the parser and loads the README example expecting real check names and a reason on every line; `audit.test.ts` gains the first end-to-end `.ctxlintignore` tests, including both reporting fixes above.

## [0.26.0] - 2026-09-13

### Changed

- README: the X follow badge moved from the badge row at the top of the file to the bottom (#74). No code changed between 0.25.5 and this release; the heading is here so the version sequence in this file stays unbroken.

## [0.25.5] - 2026-09-13

### Fixed

- **The launcher always uses the newest oam, and the minimum is now the latest release, 0.15.2.** It used to take the FIRST oam binary it found and only then check its version, so a stale copy in an earlier location hid a current one: with oam 0.9.0 in `~/.oam/bin` and 0.15.2 on `PATH`, it ran 0.9.0. Every oam binary it can see (installed locations, then `PATH`, de-duplicated) is now asked for its version, and the newest at or above 0.15.2 wins; a tie keeps search order. Each `oam --version` probe is bounded at 5s, so a wedged binary on `PATH` cannot hang the launch.
- **An oam host older than the floor no longer runs the CLI itself.** When a host ran `oam run bin/ctxlint.mjs` with an older oam, ctxlint ran on it: directly when that oam cleared the old 0.9.0 floor, and below 0.9.0 whenever discovery found no usable oam or the one it found would not start. The floor is support policy -- only the latest oam is used and verified -- rather than a fix for an exposure: the CLI's only child process is `git`, started by simple-git through `spawn` with piped stdio, and on a real oam 0.8.2 `spawn` passes arguments through no shell (it is `execFile` that goes through one there, and ctxlint never calls it). An old host now hands off to the newest usable oam, or to Node on `PATH`, or exits 1 with a remedy when there is neither. The handoff pipes stdio, because oam before 0.9.0 treats `stdio: 'inherit'` as `'pipe'`: on `@yawlabs/aws-mcp`'s identical launcher an inherited handoff from a real oam 0.8.2 host never answered the MCP handshake. A Node host still inherits stdio, and the child's exit code is still passed through. If the chosen oam passes its version check but then cannot be spawned (deleted or replaced in between), the handoff still falls back to Node: piping, signal forwarding and the exit mirror all wait for the child's `spawn` event, because a failed spawn still emits `close` (with the negative errno) and the piped path exits on `close`.
- **A bad `OAM_BIN` is reported instead of ending discovery.** A path that does not exist (previously a silent drop to Node), an oam below the floor, or a binary that will not run is named on stderr, and discovery carries on to the installed locations and `PATH`.
- **`CTXLINT_RUNTIME=node` now always means Node.** Launched under `oam run`, it hands off to Node on `PATH` rather than staying on oam. The value stays case-insensitive.

### Internal

- The launcher's new `pickNewest()` choice has unit tests beside `runtimePlan()`'s, and the real bin is run with no real oam in reach. On a plain Node host, a missing `OAM_BIN` is named and `CTXLINT_RUNTIME=oam` exits 1. Posing as oam through a preloaded `process.versions.oam`, a below-floor host hands off to a Node child (or exits 1 with no Node on `PATH`), `CTXLINT_RUNTIME=node`/`NODE` hands off from a supported oam host, and a below-floor host whose chosen oam fails to spawn (a preload points the first `spawn` at a missing path) still runs the CLI through the Node fallback, with a note that the newer oam would not start. Reverting to first-found selection, letting a below-floor host run in-process, dropping the floor back to 0.9.0, letting the exit mirror act on a child that never spawned, or saying "no newer oam was found" after a found oam failed to start each turns the suite red.

## [0.25.4] - 2026-09-13

### Fixed

- **The README's pre-commit framework snippet pins the current release again (#63).** `rev:` pinned `v0.9.10` from April 2026 until a hand bump to `v0.25.0`, and was already three patch releases stale again by `0.25.3`, because `release.sh` synced the version into `package.json`, `.pre-commit-hooks.yaml` and `server.json` but never into `README.md`. Both the `rev:` and the example-output banner (`ctxlint vX.Y.Z`) are now rewritten to the version being released, every release.

### Internal

- README: the Options block was missing `--lsp` and `--no-ignore-file`, its `Commands:` list was missing `serve`, and its usage line was missing `[command]`; the Config Reference table was missing `ignoreRules` and `hooksGlobal` (#64). `ignoreRules` was named in prose but defined nowhere outside the code, so it now has rows for its four fields -- including that `pathPattern` is honored only for `session-stale-memory` -- and the example config uses one. Tests now fail when the two drift again: `entry.test.ts` compares the flag and command names in `--help` with the Options block (`serve` is the one README-only command, since `src/index.ts` routes it before commander), and `config.test.ts` compares the table's top-level fields with `KNOWN_CONFIG_KEYS`, now exported, and loads the example config expecting no warnings.
- **Pinned version refs are synced by `scripts/sync-version-refs.mjs`.** `release.sh` runs it with the version being released; it rewrites the `.pre-commit-hooks.yaml` npx pin (formerly an inline `node -e` block) plus the README `rev:` and banner, and writes nothing and exits 1 if any pattern matches nothing. The README `rev:` pattern is anchored to the `yawlabs/ctxlint` repo line, so another hook's `rev:` is never touched. `README.md` joins `BUMP_FILES` so the rewrite lands in the bump commit.
- **Resuming a release that died partway through step 4 no longer stops at step 3.** When a run bumped `package.json` and then failed before the version-file syncs finished (an interrupt, a locked file, `jq` missing from `PATH`), the re-run sees `CURRENT_VERSION == VERSION` and resumes -- but step 3's tests, which run before step 4, check that `server.json` matches `package.json`, so a resume could never get past them to reach the sync that would have fixed it. The version-file syncs (the refs above and `server.json`) now live in one idempotent `sync_version_files` function, which step 4 calls after the bump and a resume also calls during pre-flight, before step 1.
- The test suite fails when a pin drifts from `package.json` or a README edit breaks a pattern: `version-refs.test.ts` runs the script in `--check` mode, both against the repository and against a drifted scratch copy, and covers the rewrite, the missing-pattern failure (including that nothing is written), CRLF input, idempotence and running through a symlinked or junctioned checkout; a line-exact assertion beside the `server.json` check in `entry.test.ts` pins the checked-in values independently of the script's patterns.
- **`release.sh` no longer leaves `server.json` with CRLF line endings on Windows.** Its step-4 sync writes the file through `jq`, and a native Windows `jq.exe` (1.7.1, measured) emits CRLF. The committed blob is normalized to LF by `.gitattributes`, so nothing wrong reached the repository, but the working-tree copy stayed CRLF, and the next release's step 3 -- whose `test:run` begins with `prettier --check .` -- would fail on it. That was the state after the `0.25.3` release. The `jq` output is now piped through `tr -d '\r'`.

## [0.25.3] - 2026-09-13

### Added

- **Gradle and Maven commands are extracted and checked (#61).** The command extractor recognized a fixed tool list with no JVM build tool on it, so `./gradlew :server:test` and `./mvnw -pl flink-core-api test` were never extracted, and a JVM repository -- which rarely has a `package.json`, so every package.json-gated rule is silent there too -- linted clean by default. `./gradlew`, `gradle`, `./mvnw`, `mvn` and the Windows `gradlew.bat`/`mvnw.cmd`/`mvn.cmd` wrappers are now extracted. The tool name must be followed by whitespace or the end of the command, because `\b` also matches before `.` and `/`, and `gradle.properties` and `gradle/libs.versions.toml` are file names written in the same backticks. Two experimental rules consume the new references:
  - **`commands/gradle-project-not-found` (error).** A task path's project part (`:server` in `:server:test`) names no project of the build. The project set is read from `settings.gradle(.kts)` only when it is a closed set: literal `include`/`includeFlat` with implicit parents, literal `includeBuild` names (followed transitively, since Gradle addresses a build included by an included build from the root), literal renames, `buildSrc`, with conditionals flattened into a superset. Any construct that could add or rename an unseen project -- a non-literal include, a compound or scope-function rename, `apply from:`, a settings plugin outside a verified allowlist, a `buildscript` block, dynamic dispatch -- makes the rule silent for that build. Segments resolve the way Gradle's `NameMatcher` does (exact, case-insensitive, prefix, camelCase and kebab-case abbreviation), and only a segment matching nothing is reported; an ambiguous abbreviation is not. Skipped: commands that retarget the build (`-p`, `-c`, `-b`, `--include-build`, `-I`, in every spelling, or a `cd` earlier in the fence or prompt run), `./gradlew` in a nested build that has no wrapper of its own, relative paths outside the build root, and unmarked placeholders like `:module-name:jvmTest`.
  - **`commands/maven-module-not-found` (error).** A `-pl`/`-rf` selector matches no reactor project, by directory, POM file, `:artifactId` or `groupId:artifactId`. The reactor comes from `<modules>`/`<subprojects>` of the root POM and every profile, recursively, compared in the file system's own casing. A `${property}` in a module path, an unreadable or non-UTF-8 POM, an unbalanced element tree, or Maven 4 automatic subproject discovery (an aggregator on a model newer than 4.0.0, the version possibly implied by the namespace, with no top-level module list) makes it unknowable and the rule silent. A property inside an artifactId (`flink-dist-scala_${scala.binary.version}`) is matched as a wildcard rather than silencing every id selector in the repository. `-f` (including `-fpom.xml`), `-N`, `.mvn/maven.config` retargeting, `?`-optional selectors, placeholders (`<module>`, `%MODULE%`, `:module`, `path/to/module`), and paths that leave the linted directory are skipped.

  Measured against 25 JVM repositories with a root `AGENTS.md`, `CLAUDE.md` or `.github/copilot-instructions.md` (416 build-tool invocations): no findings, with 44 of 62 Gradle project references and all 78 Maven selectors actually evaluated. The other 18 Gradle references sit in elasticsearch, JabRef and grails-core, whose settings are not statically enumerable, and stay silent. Seeded typos in copies of kafka's and flink's docs fire with a `Did you mean` suggestion. On 69 real settings files the reader closes 23, every one also closed by an independent research classifier, with a project set containing that classifier's in every case. An adversarial review then independently reproduced 33 defects -- the Gradle ones against a real Gradle 8.14.3, the Maven ones against the Maven 3.9 and 4.0 sources -- including transitive included builds, renames that slipped the reader, Maven 4 discovery detection and attached option spellings; all are fixed here and pinned by tests. Neither tool is ever executed.

### Changed

- **`commands/exit-status-masked` can newly fire on a line that starts with a JVM command.** Such lines were not extracted before, so a masked verifier chained after one -- `./gradlew assemble && npx tsc --noEmit | tail -3 && echo "types ok"` -- was invisible. The finding is correct (the `tail` still discards `tsc`'s status), and a test pins it. A JVM command itself never triggers the rule: its verifier list has no Gradle or Maven entry and it ignores `||`, so `./gradlew test || true` stays silent. No other existing rule's output changes: a Gradle or Maven command matches none of the npm, npx, make or tool patterns, and `commands/package-json-missing` does not count one as needing a `package.json`.

## [0.25.2] - 2026-09-12

### Fixed

- **A host that launched the bin on oam got a second, nested oam.** A host can resolve this package's `bin` and run `oam run bin/ctxlint.mjs -- serve` instead of `node bin/ctxlint.mjs` -- Yaw MCP does, and so does oam's sidecar regression matrix. The launcher never asked what it was already running on: it discovered an oam binary and spawned it anyway, so one server cost two runtime boots, measured on Windows as `oam.exe` with a nested `oam.exe` + `conhost.exe` underneath it. The launcher now reads `process.versions.oam` first, and when it clears the same 0.9.0 floor a discovered binary has to, the CLI is imported into the current process exactly as the Node fallback is -- no discovery, no `oam --version` probe, no second oam. `CTXLINT_RUNTIME=oam` is satisfied by already running on oam, and `OAM_BIN` is not consulted on that path, since it is a discovery input and the host has already chosen which oam runs. This launcher has no sandbox, so nothing in it needs a fresh oam: the only case that still spawns is a host oam below the floor, which takes the discovery path exactly as before. On Node, where `process.versions.oam` is absent, nothing changes. The decision is a pure `runtimePlan()`, and one `parseVersion` now reads both a discovered binary's `oam --version` output and the host's own version string, so the two cannot disagree about what a version means or which floor it has to clear.

### Internal

- **Prettier formatting is gated in the test script (#69).** `test` and `test:run` now run `prettier --check .` before vitest, and a new `format:check` script runs it alone. The repo was formatted once to make the gate satisfiable. `.prettierignore` excludes generated output and `fixtures/`, whose deliberately malformed linter inputs `prettier --write` would repair -- it strips the trailing comma that `fixtures/mcp-configs/invalid-json/.mcp.json` exists to carry -- and `.gitattributes` pins `eol=lf`, so a `core.autocrlf=true` checkout does not fail the check on byte-identical content.
- **`src/core/types.ts` and `src/core/checks/commands.ts` pass that gate under the locked Prettier.** The repo-wide format in #69 ran on a stale Prettier 3.8.4 install, while `pnpm-lock.yaml` pins 3.9.5, which lays out a union type that fits on one line differently. The two files 3.8.4 accepted and 3.9.5 rejects left `test:run` red on a fresh install. Both are now formatted by the locked version; no code changed.
- **`pnpm-lock.yaml` installs with `--frozen-lockfile` again.** Snapshot keys still named `eslint@10.6.0` and `@types/node@26.1.0` as peers after both had been bumped to `10.7.0` and `26.1.1`, so a frozen install on a clean clone failed with `ERR_PNPM_LOCKFILE_MISSING_DEPENDENCY`. Only those peer suffixes changed; no resolved version did.
- The launcher's `runtimePlan()` decision has unit tests, and the wiring is covered by running the real bin under a preloaded `process.versions.oam`. Cutting the wiring or dropping the floor check turns the suite red.

## [0.25.0] - 2026-09-11

### Added

- **`session/large-read` (info).** A baseline of how much session context goes to whole-file Reads of large files, for anyone weighing read-routing before adopting it. A Read's result stays in the prompt of every later turn of its session; with prompt caching each re-send bills as a cache read, cheap per token but paid once per turn for the rest of the session. The check finds whole-file Reads (no `offset`, `limit` or `pages`) whose result is at least 4,000 tokens -- roughly 300 lines, at the median 13.5 tokens per line of Read output measured across 739 whole-file Reads in 149 transcripts -- and emits ONE info-level summary per project: how many there were, their total tokens, an estimated cache-read carry (each result's tokens times the later turns of its session that re-sent it), the top three files by tokens with their read counts, and the fix (`grep -n`, then Read just that range with `offset`/`limit`; or delegate the question to a subagent). It emits nothing when no Read qualifies, reports no dollar figures, and never fails CI. Token counts come from tiktoken where it resolves and a chars/4 estimate otherwise, which is what an installed ctxlint uses -- the encoder is a devDependency and esbuild leaves its `createRequire` lookup unbundled, so the published tarball carries no encoder. Under the estimate the same corpus crosses 4,000 tokens at roughly 330 lines instead of 300, and per-file totals shift by up to about a fifth. Three details keep the carry honest. Turns are distinct assistant `message.id`s, not records: Claude Code writes one API response as several records sharing an id (one measured transcript: 1,338 assistant records, 640 ids), so counting records would roughly double every carry, and harness-written `<synthetic>` records are not turns at all. The carry stops at the session's next `/compact` boundary, since a compacted history no longer holds the result -- 25 of 150 transcripts on the authoring machine compacted at least once. And a Read that a continued session copied into its own file under a new session id is counted once, with the smaller of its two carries. When the transcript read hit its cap, the finding says its figures cover only what was read.

### Fixed

- **Watch mode and the MCP server reused the first transcript read for the life of the process.** `readProjectTranscript` memoizes per project, and nothing outside the tests ever cleared it. The CLI's `--watch` reruns and the `ctxlint_session_audit` tool reset the git, paths, package.json and tokenizer caches between audits but not this one, so every later session audit in the same process judged the transcripts as they stood at the first. Both now clear it alongside the others.

### Changed

- The `ctxlint_session_audit` MCP tool description names the transcript-based checks, this one included. It previously listed only the first five sibling and memory checks.

### Internal

- **The transcript reader records Reads, result sizes and turns.** `TranscriptEvent` gains a `file-read` kind with `partial`, plus `toolUseId`, `outputChars`, `outputTokens`, `outputLines` and a per-session `turn` ordinal; `TranscriptRead` gains `sessionTurns` and `sessionCompactions`, and `turnsCarried` returns the later turns that re-sent a result. Every Read result is tokenized as it is paired, because the text is not kept on the memoized read; a probe doing the same tokenization over the five most recent transcripts of the slowest project directory on the authoring machine took 842ms. `session/default-branch-accumulation` and `session/unverified-gate-claimed-clean` walk the whole event stream -- one takes the branch stamp of every event it passes, the other counts a 12-event adjacency window -- so both now exclude `file-read` events and behave exactly as before; a regression test pins each.
- README: the session-checks table and the "Available checks" list were missing `session-shared-temp-path`, `session-unverified-gate-claimed-clean`, `session-default-branch-accumulation` and `session-unresolvable-sha`. All four are listed now, alongside `session-large-read`.
- `AGENT_SESSION_LINT_SPEC.md` gains section 2.13 for `session/large-read` -- trigger, message, the five-step detection algorithm, the threshold and turn-counting notes, and a catalog rule-ID table row. The spec's rule count moves 12 to 13 in three places: the intro summary, the section 2 header, and the spec-family table row in the README. Section 1 also amends its own scope exclusion: "Full session transcripts -- too large" now adds that rules whose signal is what the agent _did_ read a bounded, project-scoped slice instead. That is the load-bearing edit of the three -- it narrows a published DO-NOT-SCAN statement, and the transcript-based checks depend on the narrower reading.
- README: an X follow badge joins the badge row at the top of the file (#62). Unrelated to the large-read work -- it landed in this release's commit range and is user-visible on the GitHub and npm landing pages, so it is recorded here rather than left out.
- README: the "What It Checks" table -- a different table from the session one above, and the anchor every SARIF descriptor's `helpUri` points at -- listed none of the five transcript-based session checks, so a code-scanning alert linked to a table that never mentioned its rule. All five are listed now. The two `v0.9.10` pins are also current: the pre-commit `rev:` snippet, which had users running a 15-versions-old ctxlint, and the example-output banner. A paragraph under the session-data table names the transcript source and its bound.

## [0.24.1] - 2026-08-23

### Fixed

- **Ctrl-C aborted the child's shutdown on Windows, and every signal after the first was swallowed.** The launcher forwarded `SIGINT`/`SIGTERM` to the oam child with `if (!child.killed) child.kill(sig)`, under a comment asserting that "signals are a no-op on Windows but harmless to register". Both halves of that were wrong. There are no POSIX signals on Windows: `child.kill` IGNORES the name it is handed and calls `TerminateProcess`, so forwarding was an immediate hard kill that ABORTED the graceful shutdown the console's own Ctrl-C had already started in the child, skipping its `process.on("exit")` cleanup -- verified by observing a child with a SIGTERM handler never run it and die with `code=null, signal=SIGTERM`. Forwarding is now POSIX-only, where `kill` delivers a real, catchable signal and is what lets the child shut itself down; on Windows the console has already notified the child, so the launcher forwards nothing and the escalation `SIGKILL` below is the only kill it issues there. Registering ANY handler for those signals also suppresses Node's default terminate-on-signal, so the parent lost any exit path of its own and could only exit when the child did -- and `child.killed` records only that `kill()` was CALLED, never that the child is gone, so the guard dropped every subsequent signal and a wedged child wedged the launcher with no escape hatch. Escalation is now driven by a 2s timer (`ESCALATE_AFTER_MS`) rather than by counting signals: counting is ambiguous, since a supervisor routinely sends SIGINT then SIGTERM milliseconds apart and a terminal Ctrl-C reaches the whole process group, so reading "a second signal" as impatience hard-kills a child that is already shutting down cleanly. ONE press is enough, a child still alive after the grace window gets `SIGKILL` and the parent exits `128 + signal`, and the timer is cleared when the child exits on its own. `setTimeout` is monotonic, so a wall-clock step cannot mis-gate the window either.
- **A synchronous throw from `spawn()` killed the launcher instead of falling back to Node.** `spawn` raises some failures synchronously rather than emitting `'error'`, and the `'error'` listener was registered AFTER the call -- so it could never observe one. The uncaught throw ended the process with a raw stack trace on the exact path whose purpose is to degrade to the in-process Node fallback. The `spawn` call is now wrapped, and both outcomes route through a single `launchFailed` so the sync-throw path and the `'error'`-event path cannot drift apart; the child wiring that follows is guarded on a non-null `child`.
- **A failing fallback escaped as an unhandled rejection, replacing the launcher's diagnostic with a stack trace.** The `'error'` handler called `void runInProcess()`, discarding the promise. `runInProcess` is a bare `import()` of `dist/index.js` and rejects when that file is missing, and at ESM top level an unhandled rejection IS an uncaught exception -- so the one situation the fallback exists for (oam unlaunchable AND the CLI bundle absent) produced the failure mode the handling was written to prevent. Both `launchFailed` call sites now share one reporter, which prints `ctxlint: fallback to Node failed (<message>)` and sets `process.exitCode = 1` rather than calling `process.exit`, so the message is not truncated on its way out.
- **PATH discovery could hand back an `oam.cmd` the launcher cannot execute, then report oam as missing.** The Windows branch walked every entry in `PATHEXT` (defaulting to `.EXE`), so a shim-style install yielded `oam.cmd` or `oam.bat` -- and Node refuses to run either through `execFile`/`spawn` without `shell: true`, with EINVAL, and for `spawn` the refusal is a synchronous throw rather than an `'error'` event. Discovery has to agree with execution, so the PATH walk is now `oam.exe` only, deliberately narrower than `PATHEXT`. A skipped shim is reported rather than ignored, because "no oam binary was found" reads as "install oam" -- the one thing that will not help someone who already has it. The new `findOamShim` (Windows only; there is no such shim concept on POSIX) looks for exactly `oam.cmd`/`oam.bat` on PATH and names what it found: under `CTXLINT_RUNTIME=oam` the error is now "no runnable oam binary was found" followed by `Found <path>, but Node cannot execute a .cmd/.bat directly.` and `Install the native oam binary, or point OAM_BIN at one.`; under the default `auto` the same note prints before the Node fallback, since silence is how someone never learns their oam install is a shape this launcher skips.
- **"Older than 0.9.0" was reported for an oam that could not be run at all.** The version gate tested `atLeast(oamVersion(oam), OAM_MIN)`, and that gate is false for two unrelated reasons: a parsed version below the floor, or a null from `oamVersion` -- which never means "old", only that the binary could not be executed or did not print a version this launcher parses (not executable, wrong arch, a `.cmd`/`.bat` Node refuses, deleted between the stat and the probe). Both landed in the same branch with the same "older than" wording, and under `CTXLINT_RUNTIME=oam` both were told to run `oam self-update` -- the one remedy that definitely does not apply to the second, sending that user after the cause it is not. The version is now read ONCE, and only when discovery found something, so the branch can tell the two apart without a second subprocess: a parsed version reports `<path> is oam <x.y.z>, older than 0.9.0` and recommends `oam self-update`, while a null reports `<path> could not be run, or did not report a version this launcher understands` and recommends checking that it is an executable oam binary for this platform. Neither is worth failing over under `auto` -- both still say so on stderr and fall back to Node -- and both still exit 1 under `CTXLINT_RUNTIME=oam`. The floor itself is unchanged at oam 0.9.0.
- **A launch-failure diagnostic was truncated by the `process.exit` that followed it.** `process.stderr.write` is asynchronous for a TTY on Windows (and for a pipe on POSIX), so the launch-failure message under `CTXLINT_RUNTIME=oam` was written and then discarded by the immediate `process.exit(1)`, leaving a silent exit 1. That path and the version-gate failure beside it now go through a new `errSync`, as do the two notes on the `auto` fallback path; the missing-binary message under `CTXLINT_RUNTIME=oam` already wrote with a raw `writeSync` and still does. `errSync` is not a bare `writeSync`, because that call can short-write (it returns a byte count) and on macOS it can throw EAGAIN, since Node makes a piped stderr non-blocking there rather than blocking the write: it loops over the remaining bytes and retries EAGAIN, with an attempt cap so a permanently-full pipe cannot spin. Any other error gives up quietly -- failing to print a diagnostic is not worth crashing a stdio server over.

### Internal

- The six fixes above were found in the sibling `@yawlabs/ssh-mcp` launcher, which shares this file's shape, and ported here. One defect from that round does not exist in this copy and was confirmed absent rather than assumed: `bin/ctxlint.mjs` carries no literal `U+0008`, and no non-ASCII byte at all, at either v0.24.0 or v0.24.1.
- No automated coverage was added. The launcher's failure shapes each need a real subprocess and a real signal, and the only existing test that names it (`src/__tests__/entry.test.ts`) asserts packaging fields -- that `package.json#bin.ctxlint` and `files` both point at `bin/ctxlint.mjs`. Verification for this release was a signature scan per defect, `node --check`, and driving the real launcher through the failure cases by hand.

## [0.24.0] - 2026-08-22

### Fixed

- **The prohibition gate now covers every resolvability rule, not just `npx-not-in-deps`.** v0.23.0 taught `commands/npx-not-in-deps` to skip commands the doc cites only to forbid, but the guard sat inside the npx branch, so its four siblings kept firing on the same prose: "NEVER run `tsc --noEmit` here." still produced `commands/tool-not-found`. Every branch in the dispatch loop reports one thing in different words -- this command does not RESOLVE -- and for a command nobody is meant to run there is nothing to resolve. The deny-entry and prose-prohibition checks are now a single gate above the dispatch, covering `script-not-found`, `npx-not-in-deps`, `no-makefile`, `make-target-not-found`, and `tool-not-found`; `unknown-subcommand` (which runs its own pass, and whose invocations carry no column) gets the same treatment by locating the command through inline-code-span identity. A plain substring search picked the wrong occurrence in both directions whenever the text appeared twice on a line: "The `<bin> doctor` check is gone; never run \`<bin> doctor\`." matched the un-backticked prose mention at the head of the line and missed the prohibition after the `;`, while "Never run \`<bin> doctor --json\` in CI; run \`<bin> doctor\` locally." matched the second, affirmative invocation inside the FIRST span (the shorter command is a prefix of the longer one) and suppressed a finding that should fire. Fenced and `$`-prompt candidates have no prose prefix and fall through to the search, where a miss declines to suppress rather than guessing. `commands/package-json-missing` honors it too, so a forbidden command can no longer be the reference that triggers a "checks skipped" notice. `commands/exit-status-masked` is deliberately left OUTSIDE the gate: it reports the command's SHAPE, and a doc demonstrating a masked pipeline teaches the masked pipeline whether or not the reader is told to run it.
- **A contrast comma now ends a prohibition's scope.** `CLAUSE_TERMINATOR` recognized `;`, spaced `--`, and the em-dash but not the comma, which is how English most often separates "don't do X" from "do Y". "Don't edit dist by hand, run `npx build-tool` instead." suppressed the RECOMMENDED command, while the same sentence with a semicolon flagged correctly -- a split with no defensible basis. The comma could not simply join the terminator list, because it is equally how a prohibition LIST is written ("NEVER run `npx a`, `npx b`, or `npx c`" must keep suppressing every item). The discriminator is what follows the comma: a recommendation verb (`run`, `use`, `call`, `invoke`, `execute`, `prefer`, `deploy`, `install`) re-scopes the clause to after the comma; a bare list continuation leaves it intact. Narrowing is not un-suppressing -- the narrowed tail is still tested, so "Never commit secrets, and never run `npx leak-tool`" stays suppressed on its second negation. The pinned accepted false negative ("Don't forget to run `npx x`") is unaffected, having no comma. Three limits are accepted and documented at the function, all in the module's false-negative-preferred direction and all requiring the verb/coordination analysis this check deliberately avoids: only the LAST comma is considered, so in a post-contrast list the first item un-suppresses and later ones do not; a coordinated continuation whose tail carries a recommendation verb ("Never install X, or run `npx y`") un-suppresses; and, inherited from the existing `CLAUSE_TERMINATOR` rather than introduced here, any `.` ends a clause, so a version mid-sentence ("Never run the v1.2 tool `npx x`") truncates it.
- **`tier-tokens/hard-enforcement-missing` no longer lints fenced examples or HTML comments as if they were policy.** The check scans raw file content, so a ` ```markdown ` fence written to SHOW the reader what a rule looks like was reported as this repo's own unenforced rule -- a pure false positive in documentation that explains the rule itself. A directive can only be written in prose, so every fence is now skipped regardless of its info string (deliberately broader than `parser.ts`'s `isExampleCodeBlock`, which keeps bare and shell fences because they hold real path and command references worth validating). HTML comments are skipped for the same reason, and because Claude Code strips block-level comments before injecting a context file, so their contents never reach the agent. An unterminated fence masks the remainder of the file -- the conservative direction, matching the module's false-negative-over-false-positive posture. Comment handling needed two refinements beyond a naive substring test, each of which had been losing a real finding: markers are matched against a code-span-masked copy of the line, so a file that TALKS about comment syntax ("Use `<!--` to start an HTML comment") no longer opens a comment and latches it over every remaining line; and a line carrying a self-contained `<!-- ... -->` stays in scope, because "NEVER run `x`. <!-- reviewed 2026-08 -->" is a genuine rule with a note appended. Only an UNCLOSED opener puts the scanner into comment state; the annotation's own text is blanked in place by the new `stripInlineHtmlComments`, so it still cannot be read as an instruction. Known limitations, both consistent with the other two fence scanners in the codebase: `~~~` fences are not recognized, and a four-backtick outer fence toggles on its first three characters.

- **A nonexistent project path reported success.** `ctxlint /typo/d/path` resolved the argument without checking it, found nothing, and printed "No context files found." with exit 0 -- byte-identical to a genuinely empty project. A mistyped path in a CI step or a pre-commit hook therefore reported clean forever. The CLI now rejects a path that is not an existing directory with exit 2, the documented "invalid CLI option" code already used by `validateCheckNames` and the bad-`--config` path. The MCP server had this right at its own boundary (`validateProjectPath`); this closes the CLI side of the same gap.
- **A malformed auto-discovered `.ctxlintrc` printed a raw stack trace.** The underlying message was already good ("Invalid JSON in `<path>`: Expected property name or '}' at position 2"), but it escaped the action handler as an uncaught exception and surfaced with internal `dist/index.js:62673` frames. The explicit `--config` path has always had a clean `console.error` + exit 2; the discovered path never did. Both config sources now fail identically, including the rethrow-on-watch contract so a bad mid-watch edit still keeps the previous resolution active instead of killing the watcher.
- **`commands/*` had no HTML-comment awareness, so comments were linted in both directions.** `parser.ts` never tracked HTML comments, which left two defects with one root cause. A command written entirely inside a comment was reported as live documentation -- `<!-- TODO: we used to run \`npx old-tool\` here -->`produced`commands/npx-not-in-deps`against a commented-out note. And a negation written inside a comment governed a command outside it, so`<!-- never --> run \`npx foo\``suppressed a legitimate finding.`checkCommands`now skips references on comment lines and blanks self-contained comments before the prohibition scan. The mask is comment-only, deliberately NOT the fence-and-comment mask`tier-tokens`uses: the parser extracts commands from shell fences on purpose, so masking fences here would blind the entire check.`findBinInvocations` had already reached the same conclusion for its own scan, with fixture evidence; this brings the other two consumers in line.
- **Subprocess test ceilings were left at 15s when `testTimeout` was raised to 60s.** `vitest.config.ts` raises the per-test timeout to 60s on Windows because "Windows process spawn is slow", but the five `execFileSync` ceilings inside the test helpers -- `integration.test.ts`, `mcp/server.test.ts` (x2), `entry.test.ts`, `fix-cli.test.ts` -- were never raised with it. On a contended box a real `node dist/index.js` spawn got killed at 15s and surfaced as `ETIMEDOUT`, or as `exitCode 1` via the helpers' `err.status ?? 1` fallback: a load artifact indistinguishable from a genuine failure, and one that moved between runs (8 failures, then 2, then 3, then 40, then 1). All five now match the 60s config value; the outer `testTimeout` still catches a true hang, and the two deliberate 5s ceilings that assert the MCP server exits on stdin close are unchanged.
- **The Windows fork cap in `vitest.config.ts` was silently inert since the Vitest 4 upgrade.** The config carried `poolOptions: { forks: { maxForks: 4, minForks: 1 } }` with a comment explaining that uncapped fork-per-CPU parallelism oversubscribes a contended Windows box and blows past the test timeout -- "the flake that aborted the release". Vitest 4 REMOVED `test.poolOptions`; it logs a deprecation and ignores the block, so the suite had been running at full parallelism on Windows the whole time, which is precisely the condition the cap existed to prevent. Re-expressed as top-level `maxWorkers: 4` per the v4 migration. Observed symptom: 8 tests failing with `spawnSync node ETIMEDOUT` on one run and 2 unrelated CLI tests on the next, all passing in isolation -- the signature of a starved box, not a hang.

### Changed

- **Markdown lexing primitives moved to `src/utils/markdown.ts`.** `inlineCodeSpans` / `maskCodeSpans` were exported from `checks/tier-tokens.ts` and imported by `checks/commands.ts`, coupling two otherwise independent rule modules. They now live in utils alongside the new `nonProseLineMask` (fence and HTML-comment tracking), which is what the fix above is built on. No rule behavior depends on the move; `src/utils/__tests__/markdown.test.ts` covers the primitives directly, including the length-preserving `#` filler that keeps a masked span from bridging two prose fragments into a phantom `do not`.

## [0.23.0] - 2026-08-16

### Fixed

- **`commands/npx-not-in-deps` no longer fires on prohibited commands.** A CLAUDE.md line whose only mention of a command is a prohibition ("**NEVER run `npx netlify deploy` directly.**") demanded the dep be installed -- backwards: the doc exists to tell the reader that command must not run here. Mentions are now skipped when a negation token (`never`, `don't`, `do not`, `must not`, `avoid`) precedes the command within the same clause. The scope is deliberately tight, tuned by adversarial probes: inline code spans are masked first (so `avoid-cycles` in an earlier span cannot suppress a later mention), clause boundaries include `;`, spaced `--`, and the em-dash (so "NEVER guess -- run `npx x` to check" still flags the mandated command), and the comparative framings `instead of` / `rather than` are NOT negation tokens ("Instead of clicking around the UI, run `npx x`" recommends x). One accepted false negative is pinned by test: "Don't forget to run `npx x`" stays suppressed -- flipping it needs verb analysis, and the module's documented posture is false-negative-over-false-positive.
- **`tier-tokens/hard-enforcement-missing` no longer misfires on prose adverbs or code-span contents.** The framing search was a single case-insensitive regex over the raw line, so "the specs have always lived in `e2e/`" nominated a directory for a hook, "the always-on summary" matched a compound, and `applies-when.always === true` matched inside its own code span. Inline code spans are now masked before the search (length-preserving filler, so a masked span cannot bridge two prose fragments into a phantom `do not`), framing tokens must carry at least one uppercase letter (NEVER / Never / do NOT count; all-lowercase is prose), and lookarounds reject compounds and identifiers (`always-on`, `applies-when.always`). Genuine prohibitive framing ("Never calling `process.kill()`", "must NOT invoke `npm publish`") still fires, with ALWAYS-vs-prohibitive suggestion polarity preserved.

### Internal

- **`release.sh` rebuilds after the version bump and refuses to publish a dist that does not carry the version it claims.** Step 2 builds while `package.json` still holds the old version, and build.mjs bakes that version into the bundle via the `__VERSION__` define -- which is how the v0.22.0 publish shipped a dist reporting 0.21.0. Step 4 now rebuilds post-bump (step 2 stays as the fail-early gate; the post-bump build is the artifact that ships, and resume runs get a fresh dist too), step 6 gates publishing on `dist/index.js` containing the current `package.json` version's baked literal (re-read at the step boundary, not cached from script start), and a new `prepublishOnly` script backstops ANY `npm publish` -- including a manual one outside release.sh -- with a rebuild from the current tree.
- Regression tests pinning the MSYS dead-hook false-positive fixes that landed in v0.19.0: `Bash(cd /c/<dir>*)` directory targets on win32 resolve through the MSYS drive translation (existing directory audits clean, missing directory still flags).

## [0.21.0] - 2026-08-07

### Added

- **`exclude` config key -- drop context files from the corpus before any check runs.** An array of globs matched against each discovered file's project-relative path; the counterpart to `contextFiles`, which ADDS discovery patterns. The distinction from every existing suppression mechanism is that this removes FILES, not FINDINGS, and that is the whole reason it had to exist: `contradictions` and `redundancy/duplicate-content` are cross-file checks that compare the discovered set and report against the literal `(project)` path, which no per-file glob can ever match. `.ctxlintignore`'s grammar is `checkName [fileGlob]`, so it can quiet a noisy finding on a real context file but cannot reach a project-level conflict between two files you never wanted linted in the first place -- the only alternative was suppressing `contradictions` and `redundancy` repo-wide, which would have taken the genuine findings with them. Excluding at scan time makes both halves disappear for the right reason: the files are not this project's agent context, so there is nothing to compare. Motivating case is a repo whose fixtures ARE deliberately-broken context files. ctxlint's own repo is the first consumer -- see Internal below. Matching shares `matchesGlob` with the `.ctxlintignore` path so both surfaces agree on semantics, notably `{ dot: true }`, without which `.claude/**` would silently match nothing; globs are tested against the forward-slash form of the relative path, since `path.relative` yields backslashes on Windows and `fixtures/**` would never match them. Plumbed through `ScanOptions`, `AuditOptions`, the CLI (including `--watch`'s live config reload), and the MCP server's three context-running tools; the `mcpOnly` / `sessionOnly` / `skillsOnly` paths never reach context discovery and deliberately do not forward it. Nine new tests, including a negative control confirming that excluding one operand of a conflict still reports the conflict against a non-excluded sibling -- exclusion must not become a blanket off-switch for the check.

### Internal

- **ctxlint now ships a `.ctxlintrc` excluding `fixtures/**`.** The repo audited its own 24 deliberately-broken test fixtures on every run, so a session-start hook reported 24 findings that were all test data -- noise that trains a reader to ignore the tool's output. Self-audit is now 1 context file (`CLAUDE.md`, 100 tokens) and zero findings. Verified the exclusion drops nothing legitimate: an audit with an empty config finds 25 context files, 24 of them under `fixtures/`.
- **`release.sh` now promotes the CHANGELOG heading itself instead of aborting because a human did not.** Renaming `## [Unreleased]` to `## [<version>] - <date>` uses two things the script already knows, making it the same class of mechanical version stamp as the `package.json` bump it sits beside -- so the guard that refused to release on an unpromoted heading was demanding an edit the script was perfectly capable of making. Worse, it demanded it from step 7 (`gh release create`), which runs AFTER step 5 pushes the tag and step 6 publishes to npm: v0.19.0 and v0.20.0 both aborted there with the version already immutable, each needing a follow-up promote-and-resume. New `promote_changelog` runs in step 4 beside the version bump, and `CHANGELOG.md` joins `BUMP_FILES` so the edit is committed rather than left as working-tree dirt that fails the next run's clean-tree pre-flight. Placed OUTSIDE the bump's `CURRENT_VERSION != VERSION` branch, matching the `server.json` sync directly above it and for the same reason: a resume has already-bumped `package.json` and skips that branch, which is exactly the state v0.20.0 was stuck in. Every release promoting its own heading also removes the failure mode that produced the v0.18.3-through-v0.18.7 mess, where `[Unreleased]` silently accumulated five tags' worth of entries. Only the FIRST `## [Unreleased]` line is rewritten, so a stray later occurrence (a link reference, a quoted example) cannot become a second bogus version heading. Step 1's check is now informational -- it names which notes the run will publish and does not abort, since aborting would block the script from doing the fix. `assert_changelog_promoted` survives as a step 7 backstop for the case where promotion never ran. Two non-failures preserved: a CHANGELOG with neither a version entry nor `[Unreleased]` content still falls through to commit subjects with a warning, and an `[Unreleased]` section coexisting with a promoted entry passes, since accumulating the next release's notes during the current one is normal. Ten cases verified against fabricated CHANGELOGs, each under `set -euo pipefail` so a helper leaking a non-zero status surfaces as an abort rather than a pass -- including that the step 7 backstop accepts step 4's output, which is the pairing that was broken.

## [0.20.0] - 2026-08-07

### Added

- **`commands/exit-status-masked` (warning).** Flags a documented verification command whose own shape discards the exit status it exists to report. A shell pipeline's status is the LAST command's, so `npx tsc --noEmit | head -20 && echo "tsc clean"` reports `head`'s success: the `&&` fires and prints "tsc clean" over a real type error, and because the chain continues, whatever followed was silently skipped. The same discard happens with `npx biome check src/ 2>&1 | tail -5; echo "exit=$?"` -- that `$?` is `tail`'s status, not biome's. Both shapes were produced live in the sessions this rule came from. Four conditions must ALL hold, which is what keeps it quiet: a verifier heads the pipeline (`tsc`, `eslint`, `biome`, `vitest`, `jest`, `pytest`, `mypy`, `ruff`, `oxlint`, `cargo test|clippy|check`, `go test|vet|build`, or an `npm|pnpm|yarn|bun [run] <script>` resolving to one -- wrappers like `npx` / `pnpm exec` and leading `VAR=value` assignments are stripped first); a filter or pager ends it (`head`, `tail`, `grep`, `sed`, `awk`, `less`, `more`, `cat`, `tee`, `wc`); a success claim follows (an `echo`/`printf` matching `ok|clean|pass|green|success|done` after `&&`, or an `echo` of `$?`); and no `set -o pipefail` is in scope, either earlier in the same fenced block or earlier in the same command line. `${PIPESTATUS[0]}` is exempt -- it is the documented fix. Reading output through a pager with no success claim (`npm test | tail -50`) is normal shell usage and stays silent, as does an honest `... | grep error && echo "has errors"`. Static counterpart to `session/unverified-gate-claimed-clean`, which catches the dynamic case: a structurally-fine gate that crashed and got signed off anyway. Verified quiet against 18 sibling repos -- zero findings outside the fixture.
- **`commands/unknown-subcommand` (error).** Flags a documented invocation of the project's OWN binary using a subcommand the CLI does not implement. `commands/*` validated npm scripts, make targets and npx packages, but never `package.json#bin`. Two MCP server projects independently shipped a release script telling operators to verify a freshly built binary with `<bin> doctor --json`; no `doctor` existed, and because unknown args fall through to stdio server startup the "verification step" blocks forever and reads as a hang -- hence `error`, not `warning`. The known-subcommand set is resolved statically and tiered: Commander `.command('<name>')` literals first, then a hand-rolled `process.argv[2]` dispatch accepted ONLY when the set is closed (every comparison against the argv token is a string literal, a `switch` case, or a literal-array `.includes()`; comparisons against `undefined`/`null` do not open it). The moment the dispatch is open -- compared against a variable, used as a lookup key, `Object.keys`, `in`, `hasOwnProperty`, or a non-literal `.includes()` -- it emits nothing, as it does for a missing entry file, a bundled or minified one, or no recognizable dispatcher at all. That silence is deliberate: a wrong "that subcommand does not exist" is worse than a miss, because the reader's correct doc looks broken. The bundled-entry gate is what keeps ctxlint from misfiring on itself (its own `bin` is a 69k-line esbuild bundle). Comments and string bodies are stripped before any openness decision -- the motivating fixture's own comment says "an unknown subcommand in the docs reads as a hang", and a raw scan reads that `in` as the `in` operator and bails on a perfectly closed dispatch. The binary is never executed to discover its subcommands: the bug being caught is a CLI that hangs on unrecognized input, and shelling out to it is how a linter inherits that hang. Invocations are extracted independently of the shared command extractor, which gates on a fixed tool list and so never yields `./bin/tailscale-mcp doctor` at all -- a rule built on it would have shipped inert.
- **`session/unresolvable-sha` (warning).** Flags a memory citing a git SHA that no longer resolves. `session/stale-memory` covers dead PATHS; SHA citations rot faster, since a squash-merge invalidates every SHA on a branch at once and a rebase does it silently. Shape alone is not enough, and resolution alone is not either: a real memory corpus is full of hex-shaped tokens that are not commits -- UUID members from the `originSessionId` every memory carries, `sha256:` digest prefixes, decimal product ids, and words that happen to be hex (`beadfaced`) -- and none of them resolve, so a resolve-only rule reports all of them. The rule therefore requires a citation cue (`commit`, `SHA`, `HEAD`, `landed in`, `reverted`, ...) within 80 characters before the token on the same line, drops UUIDs / digests / decimals / version fragments / colours before any git call, skips fenced blocks, and only then asks `git cat-file -t`. Resolutions are bounded per run and an undecided token stays silent; without a git repository the rule reports nothing rather than falling back to the pattern. Measured on the authoring machine: 328 citations extracted from 511 real memory files, all genuine short SHAs, with no findings on this repo (its cited commits all resolve). MISATTRIBUTION is deliberately out of scope -- the motivating instance cited a SHA that DOES resolve but is not the commit that made the change, which needs the commit's diff compared against the surrounding prose and is a genuinely different, much fuzzier rule.

## [0.19.0] - 2026-08-07

> Scope note. `[Unreleased]` had been standing in for five tagged patch
> releases -- v0.18.3 through v0.18.7 (2026-06-29 to 2026-07-25) -- that
> shipped without sections of their own, so the entries below were written
> cumulatively across that range rather than for this release alone. Several
> `paths` and `hook-coverage` bullets describe a fix that landed in stages
> across more than one of those tags: the `hook-coverage/dead-hook` entry's
> MSYS drive-path clause shipped after v0.18.7, while the wildcard and
> `//FLAG` clauses shipped in v0.18.5. They are grouped here rather than
> split, because splitting a cumulatively-written bullet would invent per-tag
> precision the history does not support. New in 0.19.0 specifically: the
> four `session/*` additions and the three session fixes below them.

### Added

- **Session transcript reading (`src/core/transcript.ts`).** The session pillar previously read only `~/.claude/history.jsonl`, which records what the USER typed -- no tool invocations, no command output, no git state. Every hazard that lives in what the AGENT did was therefore invisible to it. The new reader parses the per-project transcripts under `~/.claude/projects/<encoded>/*.jsonl`: `tool_use` blocks with their inputs, the matching `tool_result` (`is_error`, and whether the call produced any output at all), and the `gitBranch` stamp on assistant records. Scoped to the current project and bounded (5 most recent transcripts, 200,000 lines) because the corpus reaches hundreds of megabytes across 100+ project directories on a working machine; the bound is reported on the result rather than applied silently, so a check cannot report "clean" off a truncated read. Results are memoized per project so several checks can consume it without re-streaming tens of megabytes each.
- **`session/shared-temp-path` (error).** Flags a fixed, non-session-scoped temp path that is WRITTEN and later READ BACK. `/tmp` is process-global, and under Git Bash on Windows it is shared across every concurrent agent session on the machine, so a backup/restore through a literal path races every other session that picked the same obvious name. From a real incident: an agent backed `package.json` up to `/tmp/pkg.bak`, ran `npm pack --dry-run`, then restored with `cp /tmp/pkg.bak package.json` -- a concurrent session working a sibling repo had used the same path in between, so the restore wrote a DIFFERENT package's manifest into the repo (wrong name, version, `bin`, dependencies). A release from that tree would have published under the wrong identity. The write/read PAIR is the signal, not either half: a scratch file nobody restores from cannot be clobbered into the workspace, and a read with no matching write is consuming something another tool produced deliberately. `mktemp` output and any path carrying a per-run component (`$$`, `$pid`, `$RANDOM`, a session id) are deliberately not flagged -- they are the correct form and appear constantly in the same transcripts, so flagging them would bury the real finding.
- **`session/unverified-gate-claimed-clean` (warning).** Flags a session that asserts a quality gate PASSED while that gate's own invocation failed or produced nothing. From a session where `biome check` segfaulted on exit -- via the npx wrapper, via the native `biome.exe`, unchanged by shell -- emitting zero bytes roughly a dozen times, twice reported as "zero diagnostics emitted, which is consistent with a clean run". Disproving that took a deliberate experiment: the same binary against a file with an unused variable and mangled formatting ALSO produced zero bytes, because the crash precedes diagnostic emission. Empty output carries no information about cleanliness at all. Prose that labels the state honestly ("unverified", "could not verify", "crashed", "blocked", "inconclusive") is deliberately not flagged -- that is the correct outcome, and the rule targets the false claim rather than the failed gate. Sibling to the static `commands/exit-status-masked`: this one is dynamic and fires on a plain `pnpm lint` that crashed, a command with nothing structurally wrong with it.
- **`session/default-branch-accumulation` (warning).** Flags ten or more distinct files written on `main`/`master` with no intervening commit. From a session that ran for hours across review, fix, coverage and audit phases and edited 25 files, every one landing uncommitted in the working tree of `main` -- surfacing only during a ship-readiness audit at the very end, with no git-shaped signal along the way. On a machine running a fleet of agents (the source repo had 11 locked worktrees and a `main` whose `HEAD` moved three times during one audit), a large uncommitted delta on a shared default branch is one `git checkout --` or `git stash` away from being someone else's cleanup. A commit or a branch-away (`git checkout -b`, `git switch -c`, `git worktree add`) resets the count; `git commit --dry-run` does not, since it lands nothing. The defect is ACCUMULATION, not the first write -- a one-line typo fix on `main` is normal and flagging it would make the rule noise.

### Fixed

- **`session/memory-index-overflow` silently never fired for a project path containing an underscore.** `encodeProjectDir` maps `: \ / .` to `-` but leaves `_` intact, while Claude Code's current encoding also folds `_`. Both forms exist on a machine with any history -- on the authoring box `C--Users-x-yaw-mcp_servers-npmjs-mcp` and `C--Users-x-yaw-mcp-servers-npmjs-mcp` are both present, whereas `C--Users-x-yaw-oam_js_runtime-oam` does NOT exist and only the folded form does -- so the scheme changed at some version rather than one form being wrong. The check resolved `MEMORY.md` through the unfolded form alone, so for any underscore-bearing project path (including this repo, `mcp_servers`) it read nothing and returned clean: no error, no output, just a check that never fired. New `projectDirCandidates()` sits beside `encodeProjectDir` and is used by both this check and the transcript reader (which had an inline copy of the same dual lookup). `encodeProjectDir` itself is deliberately unchanged, because `projectDirMatchesPath` consumers compare against its exact output and folding there would strand every project still on the older form. The check now also reports the path it actually read rather than the first candidate -- with two encodings in play, naming the wrong one sends the reader to a file that does not exist.
- **A session check could be fully implemented, catalogued and unit-tested while never running.** `session/shared-temp-path` shipped in exactly that state: absent from `ALL_SESSION_CHECKS` and never dispatched in `audit.ts`, with its whole unit suite green, because nothing compared the check modules against the runner. A new consistency test asserts every module under `src/core/checks/session/` appears in `ALL_SESSION_CHECKS` and is dispatched. The same rule was also inert for a second reason -- it scanned only `history.jsonl`, so it could not see the agent-run commands of the incident it was written for; it now reads the transcript (see Added) and finds 6 genuine write-then-restore pairs in a real 59 MB corpus, including `cp biome.json /tmp/biome.json.bak` ... `cp /tmp/biome.json.bak biome.json`.
- **`session/shared-temp-path` path extraction precision.** Two defects that only surfaced against real transcript data: a path was reported with its quotes doubled (`""$TMPDIR/x""`) because only one layer was stripped from a token lifted out of an already-quoted command, and the input-redirect pattern was loose enough to match heredocs (`<<'EOF'`) and comparison operators. Quotes are now stripped repeatedly and the redirect pattern excludes `<<` and restricts the captured token.
- **`hook-coverage/dead-hook` false positives on Windows / Git Bash permission entries.** Three token shapes authored in Git Bash on Windows were reported as dead hooks even though the script was fine or the token was never a path. (A) A permission matcher's trailing prefix wildcard (`Bash(bash ./scripts/gate.sh*)`, and the `:*` form) is now stripped before the existence check, so a real script referenced by a permission rule no longer reads as a missing file purely because of the `*`. (B) MSYS `//FLAG` tokens (`tasklist //FI`, `taskkill //F` -- Git Bash's escape for a native `/FLAG` argument) are recognized as command flags and skipped instead of being treated as absolute paths; a genuine UNC path (`//host/share`) is left alone. (C) MSYS drive paths (`/c/Users/...`) are translated to their Win32 form (`c:/Users/...`) on Windows before the existence check so a real file resolves; on POSIX `/c/...` is a genuine path and is never rewritten. A genuinely missing script is still reported in every case -- the wildcard strip does not suppress real dead hooks. `checkHookCoverage` gains an injectable `platform` param (defaulting to `process.platform`, mirroring the existing injectable `homeDir`) so the Windows-only drive translation is deterministically testable. New unit tests for the three helpers (`stripMatcherWildcard`, `isMsysFlag`, `translateMsysDrivePath`) plus integration cases through `checkHookCoverage`, including a win32-gated test that resolves a real `/c/` path.
- **`hook-coverage` no longer flags a mid-token glob.** A permission entry whose path contains a `*` that is not the trailing matcher wildcard (`Bash(cat ./logs/*.json)`) is a glob, not a single file, so there is nothing to stat -- it is now skipped instead of reported as a phantom missing file. Follow-up to the Windows/MSYS fix above; regression-tested.
- **`paths` false positives on directory-diagram fences and lowercase slash-prose.** Two over-extraction classes in `extractPathReferences` (`src/core/parser.ts`) that turned a clean `CLAUDE.md` into a wall of confident-but-wrong "directory does not exist" errors. (A) Inside a bare/unlabeled fence, an INDENTED line whose whole token is a lone single-segment directory name (`api/`, `db/`) is no longer emitted: in an ASCII directory diagram such a child is written relative to its parent line (`apps/` then `  api/` means `apps/api/`, not a root-level `api/`), so the root-relative token was a phantom. Non-indented entries and any multi-segment / extension-bearing token (`src/utils/helpers.ts`) are still validated, so a genuine flat file-tree in a bare fence is still checked. (B) A lowercase single-slash `word/word` token with no extension and no `./ ../ /` prefix (`unit/integration`, `skill/agent`, `content/length`) is now treated as prose and skipped, mirroring the existing `Capitalized/Capitalized` guard. To avoid false negatives, a token whose FIRST segment is a recognized top-level/source directory (`src apps packages scripts docs test lib dist infra config ...`) is still validated, so real 2-segment refs (`apps/api`, `src/utils`) and a genuinely broken `src/missing` keep being reported. Resolves 10 of the 13 false positives seen on the `typed` repo's `.claude/CLAUDE.md`. Residual (deferred at the time, now resolved in the follow-up entry below): multi-segment lowercase prose (`build/seed/probe/lint`) and relative-mention globs/placeholders (`meta/*_snapshot.json`, `meta/NNNN_snapshot.json`). New `fixtures/diagram-and-prose/` plus focused `paths.test.ts` cases, including negative controls that confirm a broken multi-segment path in a bare fence and a broken top-level ref in prose are still caught.
- **`paths` false positives from inline-code / prose extraction (follow-up; resolves the residual above and issue #41).** The remaining four over-extraction shapes on an always-loaded `.claude/CLAUDE.md`, every one naming a path that exists on disk. (A) A 3+ segment all-lowercase slash-prose token (`build/seed/probe/lint`, from "build, seed, probe, lint scripts") is now treated as prose, extending the 2-segment guard to 3+ segments. Unlike the 2-segment guard it does NOT rescue an allow-listed first segment (`build` is allow-listed, yet the whole token is prose), because a genuine 3+ segment path almost always carries an extension (`src/core/checks/paths.ts`) or a trailing slash (`src/core/checks/`) -- both of which stay validated, so a real resolvable ref is not lost. (B) A repeated-uppercase placeholder segment (`meta/NNNN_snapshot.json`, where `NNNN` stands in for a migration number) is doc shorthand, not a filename: a run of 3+ identical uppercase letters is skipped. (C) An unanchored single-`*` glob whose first segment is not a recognized top-level dir (`meta/*_snapshot.json`, shorthand for the nested `packages/db/migrations/meta/*_snapshot.json`) is prose shorthand; anchored globs (`./`, `../`, absolute, `**`, or a known top-level first segment such as `src/**/*.ts`) keep being validated. (D) An explicit-relative ref in a ROOT-LEVEL agent-config doc (`<root>/.claude/CLAUDE.md`) now resolves `./`-relative refs against the project root as a SECONDARY base (`contextDir` stays primary, so `@`-import / `./` autofix coordinates and rename provenance are unchanged), so `./packages/*` in `.claude/CLAUDE.md` means "packages/ from the repo root"; a non-dot subdir doc (`docs/CLAUDE.md`) is unaffected. Every guard ships a negative control confirming genuinely broken refs are still caught (extension-bearing multi-segment paths, anchored globs, top-level refs); new focused `paths.test.ts` cases plus an end-to-end all-four fixture. The secondary "N auto-fixable broken paths" session-start over-count was a downstream host-hook tally over these now-eliminated errors -- ctxlint's own `--fix-dry-run` correctly reported "No auto-fixable issues" throughout, so no fixer change was needed.
- **`paths` allow-list: added `core` and `services`** to `PATH_FIRST_SEGMENTS`, so 2-segment refs under those common top-level directories (`core/registry`, `services/api`) are validated as real paths rather than suppressed as lowercase slash-prose. Locked by a focused `paths.test.ts` case.
- **`commands/npx-not-in-deps` no longer fires on a DENIED command.** An `npx <pkg>` invocation the project has explicitly listed in `.claude/settings.json` (or `.claude/settings.local.json`) `permissions.deny` is one the user has told the agent never to run, so the "not found in dependencies -- consider adding it to devDependencies for reproducibility" nudge was noise (e.g. `npx netlify deploy` documented under a "NEVER run this" prohibition and denied in settings). `checkCommands` now loads the project deny list, unwraps the `Bash(...)` matcher and strips the trailing `:*` / `*`, and suppresses the finding when the documented command exactly matches or extends (at a word boundary) a deny prefix. Project-scoped only (never the user-global settings, matching the other command checks); a missing or unparseable settings file is a no-op, so the common no-settings case is unchanged. A different npx command not covered by the deny list, and a command that only shares a textual prefix (`npx netlifyctl` vs a `npx netlify` deny), keep being validated -- new `commands.test.ts` cases with a negative control.

### Internal

- **Removed GitHub Actions; `release.sh` is now the sole pipeline.** Deleted `.github/workflows/ci.yml` and `release.yml`. The release script already fell through to a local `npm publish` when `release.yml` is absent (step 6's publish-path detection), so no rewiring was needed; the one gap -- `npx tsc --noEmit`, which the workflows ran as a distinct step but `release.sh` did not -- is now folded into step 1 alongside lint. Tradeoffs of going local-only, accepted deliberately: no per-PR CI (the lint/type-check/test gate runs at release time and locally, not on every push), no ubuntu + node-version matrix leg (tests run only on the release host), and no npm `--provenance` attestation (sigstore signing needs the Actions OIDC token). Dependabot and CODEOWNERS are kept. README CI/Release badges and the CONTRIBUTING "fails CI" note were updated to match.
- **Windows-only vitest fork cap.** The git-heavy suites (`paths`, `integration`, `git`) spawn real `git` subprocesses per test; with vitest's default fork-per-CPU parallelism this oversubscribed a contended Windows box (worst under `release.sh`, which runs the full suite locally after lint+build) and those tests blew past even the 30s timeout -- a flake that aborted the local release test step. `vitest.config.ts` now caps `forks` to `maxForks: 4` on `win32` only and raises the per-test timeout to 60s on Windows (even capped, the git rename-provenance tests graze the 30s ceiling under release.sh's sequential install+lint+build+test load on a slow Windows box); Linux CI keeps full parallelism and the 30s timeout and stays the authoritative gate. No behavior or API change.

## [0.18.2] - 2026-06-26

### Internal

- **Performance sweep (deferred full-pass items).** Three hot-path optimizations, no behavior or API change. `findClosestMatch` (paths check) resolves the common basename case through a per-audit `Map<basename, paths[]>` index -- an O(1) lookup plus a Levenshtein over the same-basename shortlist, instead of scanning every project file on each broken reference. `scanForMcpConfigs` issues a single batched `glob(patterns[])` call rather than one glob per pattern (mirroring `scanForContextFiles`), keeping the escaping-symlink / 5 MB-cap exclusion. `getCommitsSinceBatch` (staleness) passes referenced paths to `git log` as `-- <pathspec>` arguments so git filters commits server-side instead of buffering the entire `--since` history into memory; globs and repo-escaping refs are excluded from the pathspec and still count via the in-process pass, and win32 folds case with the `:(icase)` magic prefix to stay consistent with the in-process normalizer.
- Test coverage for the above: graceful all-zero degradation when `git.raw` throws, out-of-repo pathspec exclusion, a real-git batch mixing a valid path with glob and escaping siblings, the basename index rebuilding when the project root changes, basename-match priority over a closer full-path fuzzy candidate, and the `scanForMcpConfigs` escaping-symlink exclusion.
- Repaired a broken `pnpm-lock.yaml` (a duplicated `tinyglobby` mapping key plus a stale `vite` specifier left by concurrent Dependabot merges) that was failing every branch's `--frozen-lockfile` CI install on `main`; regenerated with no resolved dependency-version changes.
- Dependency bumps: `commander` 14.0.3 -> 15.0.0 (bundled CLI parser; no CLI behavior change observed, full suite green), `@types/node` 25.9.3 -> 26.0.0 and `hono` 4.12.14 -> 4.12.18 (dev/build only).

### Security

- Cleared 4 Dependabot alerts (`vite` x2, `esbuild` x2) via `pnpm.overrides` pins plus a direct `vite` devDependency bump to `^8.0.16`, dropping the vulnerable transitive `esbuild@0.27.7` (pinned to `^0.28.1`). `pnpm audit` reports no known vulnerabilities. Both are build/test toolchain only -- `esbuild` is the bundler and `vite` is dev tooling, so neither ships in `dist/index.js`. No runtime API change.

## [0.18.1] - 2026-06-19

### Fixed

- **Path-check false positives on `CLAUDE.md` references.** `@`-imports (`@./rules/x.md`) now resolve relative to the importing file's OWN directory (matching Claude Code / `combineClaudeMd` import semantics) instead of the repo root, so a subdirectory doc's import is no longer reported as a broken path or fuzzy-"fixed" into durable bundle source. A bare relative ref (`rules/manifest.json`) is tried against both the repo root and the doc's own directory before being flagged. Refs resolving outside the project root (`ln -s ../../` symlink targets, absolute system paths) are skipped rather than autofixed into another tree. `.git/` internals and macOS `.app/` bundle paths (e.g. `pkill -f` arguments) are no longer extracted as references, while `.github/` workflow paths still validate. Scoped npm package mentions (`@anthropic-ai/sdk`) are no longer treated as imports.

## [0.18.0] - 2026-06-18

### Added

- **LSP server** (`src/lsp/server.ts`) -- ctxlint now exposes a language-server interface so editors can surface lint findings inline.
- **`.ctxlintignore`** (`src/core/ignore-file.ts`) -- a project-level ignore file to exclude paths from scans.
- **`ctxlint_fix` dry-run** -- the MCP fix tool can preview the changes it would write without touching files.
- **Watch-mode cache** (`src/core/cache.ts`) -- incremental re-audits under `--watch` reuse cached results instead of re-scanning unchanged inputs.

### Internal

- Git rename detection is batched (`findRenamesBatch`): the rename log runs once per project root and is cached, distributing lookups across all referenced paths instead of spawning one `git log` per path.
- `vitest` `testTimeout` raised to 30s (CLI/MCP integration tests spawn Node subprocesses that need headroom, especially on Windows); lint errors resolved (unused var in `audit.ts`, unused import in `lsp/server.ts`, `varsIgnorePattern` added to the eslint config).

## [0.17.0] - 2026-06-18

Two further full-pass rounds over the lint engine; all findings adversarially verified, full suite green (1002 tests at the time).

### Fixed

- **MCP secret-scan false negatives** -- a tool whose job is catching secrets was missing some: `server.args` is now scanned for hardcoded keys (was `headers`/`env`/`url` only), and the secret-in-url / hardcoded-bearer / api-key / env scans no longer whole-value-gate on `isEnvVarRef`, so a literal key sitting beside an unrelated `${VAR}` is scanned (against the env-ref-stripped residue) instead of skipped.
- **Autofix corruption** -- the fixer now claims only the exact scanner-located column of a stale path (`FixAction.column`), so a substring that also appears inside a KEPT path on the same line (e.g. `src/old.ts` within `src/old.ts.bak`) is not corrupted, and column drift between scan and apply skips the fix rather than blind-replacing. The autofix `newText` is rebased into the reference's own coordinate space (a `./`-relative ref in a subdirectory doc is no longer rewritten to an unresolvable root-relative path); the `sse`->`http` fix is anchored to the full `"type": "sse"` pair; and the wrong-root-key fix is suppressed when the expected key already exists (a blind swap would duplicate the key and drop a block).
- **Symlink / large-file safety** -- symlinks whose `realpathSync` target escapes the project root are excluded from `scanForContextFiles` and `scanForMcpConfigs` (prevents reading out-of-tree content like `~/.ssh/config` or `/etc/passwd` via a project-local symlink); files over 5 MB are excluded from project scans to avoid stalling the stdio MCP server. Neither gate applies to `scanGlobalMcpConfigs`, which already streams.
- **Other false positives / negatives** -- `session/stale-memory` gained the `homedir()` fallback its sibling scanners have (so `~/` refs are not skipped when `HOME`/`USERPROFILE` are unset); `bun test` is treated as a builtin (no spurious `script-not-found`); frontmatter requires a column-0 closing fence (an indented fence is correctly reported unclosed); contradiction detection requires true cross-file disagreement (a file listing several options in one category is not flagged against a file that picks one); `~/.claude.json` is stream-scanned for the MCP root key so a config past 8 KB is no longer dropped from discovery; the catalog schema enforces `format: "uri"` on `repository`.
- **CLI / MCP edge cases** -- `--version` degrades to a sentinel if the unbundled `package.json` read fails at module load (instead of throwing before the try-catch is set up); `ctxlint_validate_path` rejects empty / `.` / `./` (which previously reported the project root as an existing file); `--quiet` is honored on watch-mode reruns; the config JSON parse-error position is labeled "near" (it comes from a substring search, not the exact parser site); the no-tiktoken token fallback covers Thai and Brahmic scripts so dense-script docs are not under-counted.

### Security

- Updated vulnerable dependencies flagged by Dependabot (esbuild and transitive deps), and grouped Dependabot security updates so future bumps land together.

## [0.16.0] - 2026-06-10

### Added

- **`mcp-security/secret-scan-skipped`** (info, experimental) -- the three git-gated secret rules (`hardcoded-bearer`, `hardcoded-api-key`, `secret-in-url`) skip in files git does not track, but previously also skipped _silently_ when git could not answer at all (binary missing, permissions, failing repo). Tracking detection is now tri-state: a determined "untracked" stays silent as before, while an undeterminable status emits this finding so a possibly-tracked file never passes blind. MCP catalog grows to 29 rules.

### Fixed

- Both MCP spec documents still showed the over-wide `sk-(proj-)?[A-Za-z0-9_-]{20,}` key pattern that v0.15.0 split into three (`sk-ant-`, `sk-proj-`, and an alphanumeric-only generic form); the docs now match the shipped patterns.
- The `frontmatter/missing` suggestion for Windsurf rules derives its trigger list from `VALID_WINDSURF_TRIGGERS` instead of a hardcoded string that omitted `model_decision`.

### Internal

- Documented the deliberate bare-fence divergence between the context parser (extracts path references; file trees dominate) and the skills pillar (skips them; usage examples dominate) on both sides of the split.

## [0.15.1] - 2026-06-10

### Security

- Bumped **`brace-expansion`** to `>=5.0.6` via `pnpm.overrides`, closing GHSA-jxxr-4gwj-5jf2 (moderate: large numeric ranges defeat the documented `max` DoS protection). The vulnerable copy ships bundled in `dist/index.js` via `glob` -> `minimatch`, and ctxlint runs user-supplied globs from context files through that path, so the bundled copy is the one that matters. `pnpm audit` now reports no known vulnerabilities. No runtime API change.

### Internal

- CI workflows bumped `pnpm/action-setup` v4 -> v6 (node24 runtime) ahead of the 2026-06-16 node20 Actions deprecation.

## [0.15.0] - 2026-06-10

Full-pass audit of the entire codebase (161 files, every finding adversarially verified) followed by an independent review of the fix sweep: ~120 findings addressed across all pillars.

### Added

- **GitHub Actions CI** -- `ci.yml` (push/PR) and `release.yml` (`v*` tags) run lint, type-check, build, and tests across ubuntu/windows x node 20/22; `release.yml` publishes to npm with provenance, and `release.sh` now hands the publish off to CI and watches the run. `pretest` builds `dist/` so CLI-level tests can never silently exercise a stale bundle.
- **content-secrets rules published** -- the shipped inline-secrets check now has its rules in `context-lint-rules.json` and a spec section (catalog: 39 rules / 12 categories).
- **Catalog integrity guards** -- duplicate-rule-ID and unused-category checks, a prefix==category test (with the documented `ci/*` legacy allowlist), real-schema negative tests, and `build.mjs` now fails loudly on catalog drift instead of silently regenerating prose in place.

### Fixed

- **git utils**: both git readers pass `core.quotepath=false` so non-ASCII paths count and rename-match correctly; `normalizePath`/`normalizeRenamePath` case-fold on win32; rename detection works from subdirectory project roots, `./`-relative doc refs, and absolute MCP inputs (targets are relativized into git's repo-root coordinate space); ambiguous same-basename renames return no match instead of guessing (the result feeds an autofix); glob refs in staleness convert to their static directory prefix instead of silently counting 0.
- **parser**: `parseSections` only closes a section on a heading of equal-or-shallower depth; markdown emphasis (`**docs/missing**`) is no longer captured as a path; blockquote prose inside bare fences is no longer extracted as commands; double-star globs are extracted and validated with an ignore list and first-match short-circuit; `tsc` maps to the `typescript` package before the dependency lookup.
- **MCP pillar**: loopback coverage restored for `[::1]` and all of `127/8` (shared definition with `http-no-tls`, which now runs regardless of git-tracked status); `sk-ant-`/`sk-proj-` key patterns detect modern keys without flagging kebab-case identifiers; env-syntax autofix no longer corrupts multi-reference values; windsurf gets wrong-syntax checking; server line attribution is depth-aware; mixed-type `env`/`headers` blocks no longer disable secret scanning; consistency and path checks are scope-aware (user-user drift compared, only cross-scope pairs skipped; absolute args existence-checked at every scope).
- **session pillar**: loop detection groups by provider+session and splits at 30-minute gaps (routine daily reuse no longer flagged; rapid one-shot respawn loops still detected via a same-provider merge; timestamp-less entries excluded); stream errors degrade to partial results instead of crashing the audit; BOM-safe history parsing; sibling git probing bounded to a concurrency pool; symlinked skills/agents visible; quote-aware `gh secret set` name extraction; MEMORY.md line-count off-by-one fixed.
- **context checks**: contradiction detection is negation-aware ("never use yarn" no longer endorses yarn) and scans every match on a line; package-manager builtins (`pnpm install`) are no longer flagged as missing scripts; `hooks.Stop` and `permissions.ask` are credited as hard enforcement; the tier-tokens settings cache resets between runs; generic CI secret names require the uppercase env-var form in docs.
- **CLI/MCP server**: `--format json|sarif` stdout carries only the payload (progress and the `--fix` prompt go to stderr); `--depth 0` is honored; `ctxlint_fix` reports post-fix state instead of pre-fix counts.

### Removed

- **Package `main`/`exports` entry point** -- ctxlint is a CLI/MCP server, not a library; the entry added briefly during this cycle pointed at the self-executing bundle, so `import '@yawlabs/ctxlint'` would run the linter against the host process argv. The bare import now fails at resolution (`bin` and `./package.json` remain).

## [0.14.1] - 2026-06-07

### Security

- Bumped vulnerable transitive dependencies flagged by Dependabot. **`fast-uri`** (pulled via `@modelcontextprotocol/sdk` -> `ajv`) is updated to `>=3.1.2` -- it is the only flagged package bundled into the shipped `dist/index.js` -- closing two high-severity advisories: CVE-2026-6321 (path traversal via percent-encoded dot segments) and CVE-2026-6322 (host confusion via percent-encoded authority delimiters). The vulnerable URI-normalization path is not reachable through ctxlint's usage (ajv uses it for schema validation, and ctxlint makes no URI-based security decisions), but the bundled copy is updated regardless. Dev-only transitive deps `hono`, `postcss`, `qs`, and `ip-address` were also bumped via `pnpm.overrides` (build/test toolchain only -- never shipped). No runtime API change.

## [0.14.0] - 2026-06-07

### Fixed

- Session memory path extraction dropped Windows drive-absolute paths entirely and (once added) kept trailing sentence punctuation and `:line` suffixes, producing false "stale path" findings; the MCP `http-no-tls` loopback exemption used a `127.`-prefix string match that fail-open-exempted public hosts like `127.evil.com` (now anchored to the `127.0.0.0/8` dotted-quad, with the same fix applied to `mcph` apibase's now-removed `isPrivateHost`); and the `session-missing-secret` check mis-parsed `gh secret set` invocations with flag-first ordering or `-R` / `--repo=` repo forms.

### Removed

- **mcph config-linting pillar** (`.mcph.json` / mcp.hosting CLI config). The entire `mcph-*` rule family, the `--mcph` / `--mcph-only` / `--mcph-global` / `--mcph-strict-env-token` flags, the `ctxlint_mcph_audit` MCP tool, the `.mcph.json` / `.mcph.local.json` scanning, and the `mcph-config-lint-rules.json` catalog are removed. mcp.hosting has been decommissioned and replaced by Yaw Labs MCP ("Yaw MCP"), integrated directly into Yaw Terminal, so the config file these rules linted no longer exists.

## [0.13.1] - 2026-06-02

### Fixed

- **`findRenames` now detects real git renames.** The git-history auto-fixer's "Did you mean `<new path>`?" suggestion never fired: a path-scoped `git log -- <old>` returns nothing once `<old>` has been renamed away (the name no longer exists at HEAD, and `--follow` only tracks a path that still exists), so a referenced-but-renamed path always fell through to a fuzzy match. `findRenames` now scans an unscoped `--diff-filter=R` rename log and matches the entry whose source path is the broken reference. `parseRenameLog` gained an optional `targetPath` (exact match, then a most-recent basename fallback; no-target behaviour unchanged).

### Internal

- High-severity test coverage added across the lint engine: `findRenames`/`parseRenameLog`, the fixer dry-run and symlink-skip branches, and the catalog-schema validator's error paths. `parseRenameLog` was extracted from `findRenames` for direct testing (behaviour-preserving).

## [0.13.0] - 2026-06-02

### Added

- **Agent-skill lint pillar** (`AGENT_SKILL_LINT_SPEC`) - a fourth open spec covering Claude Code `~/.claude/skills/<name>/SKILL.md` and `~/.claude/agents/*.md`: frontmatter presence, broken path/command references, trigger-phrase collisions, orphaned skills, and dead tool restrictions. New `--skills` / `--skills-only` flags and an `agent-skill-lint-rules.json` catalog.
- **`hook-coverage` / dead-hook rule** - flags `.claude/settings.json` hook and permission entries that reference a script or path missing on disk (a dead gate silently no-ops). The user-global `~/.claude/settings.json` scan is gated behind `--hooks-global`.
- **Catalog JSON Schema + generate-from-catalog** - a governing schema for the rule catalogs with normalized metadata, plus a build step that generates the spec rule-count headers and the README family-table counts from the catalogs so the prose cannot drift from the machine-readable source.

### Fixed

- Corrected rule-count drift across the spec headers and the README table.
- The skill `broken-ref` check no longer false-flags `./` paths inside shell code fences.
- Removed stale references to the archived `mcp.hosting`.

## [0.12.3] - 2026-05-28

### Internal

- `release.sh` hardening: a tag-drift push guard, a `SKIP_LINT` escape hatch for the Windows-ARM lint segfault, and a `gh release create` step.

## [0.12.2] - 2026-05-28

### Changed

- `release.sh` now publishes to the MCP Registry and creates the GitHub release itself; `release.yml` and the other CI workflows were dropped in favor of the local release flow.
- README: replaced the mcp.hosting badge with an "Add to Yaw MCP" deep link, and pinned the `npx` spawn to `@latest` for auto-update.

### Internal

- Release-flow fixes: tty-gated confirmation prompt, unconditional `server.json` version sync, a `gh auth token` fallback for the MCP Registry, and CI hand-off instead of racing it.

## [0.12.1] - 2026-05-19

### Fixed

- A batch of correctness fixes across the git utilities, file scanner, fixer, and checks (from a full-pass review).

## [0.12.0] - 2026-05-17

### Fixed

- Path matching in `getCommitsSinceBatch` (the git commit-history utility).

## [0.11.0] — 2026-05-15

### Added

- **Path-detector classification stage** in `session-stale-memory`. A new `classifyPath()` filter rejects candidates that look path-like but aren't filesystem paths: slash commands (`/yaw-review`, `/release-yaw`), tilde approximations (`~80%`, `~23h`, `~1KB`, `~Nx`), URL paths (`/blog`, `/docs`, `/api/...` -- recognized via a `WEB_FIRST_SEGMENTS` vocabulary or a co-occurring `https?://` base URL in the same memory), and template placeholders (`~/.claude/skills/<name>/SKILL.md`, `src/{{module}}/index.ts`). Order: approximation -> template -> URL-path -> slash-command -> fall-through fs-path. `WEB_FIRST_SEGMENTS` lives at `tests/fixtures/web-first-segments.json` so additions go through a fixture edit + a test rather than a code edit, bundled into the dist at build time via an esbuild define.
- **`ignoreRules` config field** alongside the existing `ignore: CheckName[]`. Granular per-finding suppression with three filter axes: `check` (required, exact `CheckName`), `match` (regex tested against the finding message), and `pathPattern` (regex tested against each extracted path in a `session-stale-memory` message -- every path must match for the rule to fire). Optional `reason` field surfaces in drift reports. `ignore` is unchanged; `ignoreRules` is purely additive.
- **Drift report** in all three output formats: CLI text footer (after the main report), JSON `_meta.ignoreReport` block on `LintResult`, and the MCP response payload. Reports `dropped` count, `unusedRules` (rules that never fired -- stale-config debt), and `rulesMissingReason` (rules without a `reason` field -- undocumented suppression debt).

### Changed

- `session-stale-memory` produces fewer false positives. The same content that previously surfaced `~80%`, `/blog`, `/yaw-review`, etc. as broken filesystem references no longer flags them at all. Behaviour change is user-visible (hence the minor bump), but no consumer relied on the false-positive output.

### Security

- Ignore-rule regexes from `.ctxlintrc.json` are repo-author-trusted, same posture as `.eslintrc.json`. Compiled with `new RegExp(...)` and run with no step cap. Documented at the top of `src/core/ignore-rules.ts`.

### Why

A `ctxlint_session_audit` run against `~/yaw/mcp-hosting` on 2026-05-15 returned 20 findings, only 5 of which were actionable. 9 of the 15 false positives came from the path detector flagging slash commands / URL paths / approximations; the remaining 6 needed per-project context the auditor couldn't know (intentionally diverged config files, intentionally absent `release.yml`). Improvement 1 fixes the detector; Improvement 2 adds the mechanism so per-project context can be suppressed without disabling whole checks. Same audit now produces 5 findings, all actionable.

## [0.9.17] — 2026-04-16

### Added

- **`.mcph.json` linting** — 10 new rules under the `mcph-config/*` ID family for the config file read by the `@yawlabs/mcph` CLI. Distinct from `.mcp.json` (client-side MCP server list): `.mcph.json` holds auth token + API base + allow/deny lists for the mcph binary that orchestrates mcp.hosting-managed servers.
- Rules cover five themes: **token security** (`token-in-project-scope` error on git-tracked project files, `invalid-token-format`, configurable `prefer-env-token`), **API endpoint validation** (`insecure-apibase` on public plaintext HTTP, `invalid-apibase`), **schema conformance** (`unknown-field` to catch typos like `tokens` vs `token`, `stale-version`), **allow/deny list semantics** (`allowlist-denylist-conflict`, `duplicate-entries`), and **gitignore hygiene** (`local-file-not-gitignored` with auto-fix).
- New CLI flags: `--mcph`, `--mcph-only`, `--mcph-global`, `--mcph-strict-env-token` (upgrades `prefer-env-token` from warning to error).
- New machine-readable catalog: `mcph-config-lint-rules.json` (removed along with the mcph pillar in v0.14.0).
- Token-related rules emit per-shell `export MCPH_TOKEN` examples (bash/zsh, fish, PowerShell, direnv) and include the rotation URL (`https://mcp.hosting/settings/tokens`) when a leak is already on-disk.

### Why

`mcph install` flows hand out PATs (`mcp_pat_*`) that must not land in committed config. The existing `.mcp.json` rules don't apply — different schema, different threat model. This adds a parallel rule family so teams adopting mcph get the same leak-detection bar without writing custom scripts.

## [0.9.16] — 2026-04-16

### Security

- MCP tools now validate `projectPath` (and `ctxlint_validate_path`'s `path` parameter) at the tool boundary. Inputs containing shell metacharacters (`;`, `|`, backticks, `$(`, `${`, newlines) are rejected with a generic error that does not echo the input. `projectPath` must resolve to an existing directory.
- Defense-in-depth: ctxlint uses Node `fs` APIs (no shell), so there is no actual injection surface. This change eliminates false-positive signals from security scanners that grep tool output for reflected payloads and hardens a user-provided entry point against malformed input.

### Changed

- `ctxlint_audit` description no longer names sibling tools (`ctxlint_mcp_audit`, `ctxlint_session_audit`). Reworded to describe scope without choreographing workflows across tools — sibling tool names rot on rename and encourage LLMs to pattern-match from descriptions instead of reading each tool's own definition.

### Why

Dogfood run against mcp-compliance scored 97 → 98 → 100 across these changes. The injection false-positive was a real defense-in-depth gap once we looked at it (no shell, but also no validation); the cross-tool description was a guideline violation we were only one reword away from fixing.

## [0.9.15] — 2026-04-16

### Added

- `ctxlint serve` subcommand as a discoverable alias for `--mcp-server`. `mcp` is already overloaded in the lint flags (`--mcp`, `--mcp-only`, `--mcp-global`), so `serve` is the clearer name for launching the stdio MCP server. The `--mcp-server` flag continues to work for back-compat.

### Changed

- README integration examples (Claude Code, `.mcp.json`, VS Code, Claude Desktop) updated to use `serve` instead of `--mcp-server`.

### Why

Running `npx @yawlabs/ctxlint` without the flag drops into the CLI linter and exits — confusing for users expecting a stdio MCP server. `serve` gives a clean, discoverable entry point that matches the README's integration examples.

## [0.9.14] — 2026-04-16

Housekeeping release — keeps the published package in step with `main` after a post-0.9.13 formatting fix.

### Changed

- **Internal:** prettier-formatted a comment block in `src/mcp/server.ts`. No functional change; the bundled artifact is identical to 0.9.13 modulo the version string.

## [0.9.13] — 2026-04-16

Third pre-1.0 review pass — MCP server schema tightening and a session-scanner edge-case guard.

### Fixed

- **MCP tools' `checks` parameter is now domain-scoped.** Previously every MCP tool (`ctxlint_audit`, `ctxlint_fix`, `ctxlint_mcp_audit`, `ctxlint_session_audit`) accepted the full union of context/MCP/session check names — so a call like `ctxlint_audit` with `checks: ['mcp-schema']` would validate and then silently produce an empty result, because the audit path for that tool only scans context files. Each tool's schema now exposes only the check names for the domain it actually runs, so hosts (Claude Code, Cursor) can present valid options in their tool UI and invalid inputs fail at schema validation instead of silently dropping.
- **`session-scanner.ts` refuses to detect providers when `$HOME`/`%USERPROFILE%` are both unset.** In that pathological case, `join('', '.claude')` produced the relative path `.claude`, and `existsSync` would then match a project-local `.claude/` directory as if it were the user's global agent data. `detectProviders()` now returns `[]` when `home` is empty, which short-circuits every downstream reader (history, memories) because they're all gated on the matching provider being detected first.

## [0.9.12] — 2026-04-16

Follow-up to 0.9.11. One correctness fix carried over from the review that was deferred at release time.

### Fixed

- **`redundancy/duplicate-content` now uses true Jaccard similarity** (`|A ∩ B| / |A ∪ B|`) instead of `|A ∩ B| / max(|A|, |B|)`. The old metric inflated the score when one file was much smaller than the other — e.g. a 10-line AGENTS.md fully contained in a 200-line CLAUDE.md reported ~100% overlap when a user reading "content overlap" would expect ~5%. The user-facing percentage and the stored rule ID are unchanged; only the underlying computation moved. Threshold kept at 0.6 but flipped to `>=` so pairs landing exactly on the line still get flagged. Threshold and metric now documented inline.

## [0.9.11] — 2026-04-16

Second pre-1.0 review pass. Ten bug fixes across SARIF output, MCP tool hints, fixer correctness, init hook pinning, watch-mode cleanup, parser section bounds, tier-tokens settings error handling, pre-commit-framework hook pinning, plus doc corrections. No breaking changes.

### Fixed

- **SARIF now emits `logicalLocations` for synthetic cross-file buckets** instead of shoving labels like `(project)`, `(mcp)`, and `~/.claude/ (session audit)` into `physicalLocation.artifactLocation.uri`. GitHub Code Scanning interprets that URI as a repo-relative file path, so the old output either dropped cross-file findings or filed them against literal `(project)` paths. Real file paths continue to use `physicalLocation` unchanged.
- **`ctxlint_fix` MCP tool now advertises `destructiveHint: true`** (`src/mcp/server.ts`). The tool writes to disk via `applyFixes()` → `fs.writeFileSync`, so hosts need to know it's destructive when deciding whether to prompt the user for confirmation.
- **Fixer replaces every occurrence of `oldText` on a line**, not just the first. A directory rename landing on a line like ``"tests live in `src/old/a.ts` and `src/old/b.ts`"`` would previously leave the second reference dangling. Switched to `String.prototype.replaceAll`.
- **Pre-commit hooks written by `ctxlint init` now pin to the installed ctxlint version** (e.g. `npx @yawlabs/ctxlint@X.Y.Z --strict`). A bare `npx @yawlabs/ctxlint` would silently upgrade to `latest` when a repo got checked out months later, so the rule set a team agreed to enforce could drift under them. Re-run `ctxlint init` to bump the pin.
- **Watch mode closes `fs.watch` handles on `SIGINT`/`SIGTERM`** instead of relying on process exit to reap them, and clears the pending debounce timer first.
- **`.pre-commit-hooks.yaml` now pins `npx @yawlabs/ctxlint@X.Y.Z --strict`** to match the version pinning done by `ctxlint init`. The bare-`npx` entry resolved `latest` at commit time, so pre-commit-framework users could drift off the release their `rev:` pointed at. `release.sh` rewrites this file on each bump.
- **Parser `parseSections` closes non-final sections on the right line.** The previous `prev.endLine = i - 1` was one short of the intended 1-indexed inclusive convention (callers do `lines.slice(startLine - 1, endLine)`), so `tier-tokens.ts` section-breakdown token counts dropped the last content line of every non-final section. The test-fixture helper in `tier-tokens.test.ts` already encoded the correct convention, which made the divergence easy to confirm.
- **`tier-tokens.ts` surfaces malformed `.claude/settings.json` on stderr** instead of silently treating an unparseable settings file as "no hook enforcement configured". `loadSettingsSources` now distinguishes ENOENT (still silent — not every repo has one) from parse failures (warns with the underlying error).

### Docs

- `AGENT_SESSION_LINT_SPEC.md` prose now says "7 lint rules" (was "5") to match the catalog and `ALL_SESSION_CHECKS`.
- `MCP_CONFIG_LINT_SPEC.md` prose now says "43 lint rules" (was "27") — the 0.9.9 reconciliation missed this spot.
- `README.md` example output and pre-commit-framework `rev:` pin bumped off `v0.9.0`. Bundle-size blurb corrected from "~200 KB" to "~400 KB" — the actual tarball is 390 KB per `npm pack --dry-run` (unpacks to 2.1 MB; `dist/index.js` is 1.9 MB).
- `CLAUDE.md` end-of-session instruction clarified to exclude read-only tasks (reviews, explanations) so the assistant doesn't try to "commit and push" when there's nothing to commit.

## [0.9.10] — 2026-04-14

Staleness detector fix + pre-merge bench integration.

### Fixed

- **`staleness/stale` and `staleness/aging` silently never fired.** `getCommitsSinceBatch` in `src/utils/git.ts` ran `git log --format=___CTXLINT_COMMIT___`, which git rejects as an invalid pretty format ("fatal: invalid --pretty format: **_CTXLINT_COMMIT_**"). The surrounding try/catch swallowed the error, every referenced path got a zero commit count, and the `totalCommits === 0` short-circuit in `checkStaleness` returned no issues. Fix: prefix the sentinel with `%n` so git accepts the format. Detected by [ctxlint-bench](https://github.com/YawLabs/ctxlint-bench) — the case was XFAIL'd against 0.9.9 and XPASSed against this build. (#2, #3)

### CI

- **Pre-merge effectiveness gate.** New `.github/workflows/bench.yml` runs the private ctxlint-bench corpus against every PR's freshly-built binary (not just post-release via cron). Fails the check on any F1 regression vs baseline. Requires a `BENCH_REPO_TOKEN` repo secret with read access to `YawLabs/ctxlint-bench`. (#4)

## [0.9.9] — 2026-04-13

Spec-hygiene pass + CI unblock. Docs-only and test-only changes; no runtime or API changes.

### Fixed

- **CI typecheck.** `src/utils/__tests__/tokens.test.ts` used `afterEach` without importing it. Vitest's auto-loaded globals hid the miss locally, but `tsc --noEmit` in CI caught it and v0.9.8's CI went red. Imported explicitly.

### Docs

- **Cross-reference mcp-compliance.** Added "Related specifications" section to `MCP_CONFIG_LINT_SPEC.md` positioning `mcp-config-lint` (static config linting) and `mcp-compliance` (runtime server testing) as complementary open specs in the Yaw Labs family. Both target MCP spec `2025-11-25`.
- **Rule count reconciled.** `MCP_CONFIG_LINT_SPEC.md` and `README.md` said "23 lint rules" but the catalog has had 43 for several versions. Prose updated in 4 places. Category count (8) unchanged.

## [0.9.8] — 2026-04-12

Test hygiene pass closing the low-priority items from the pre-1.0 audit. 41 new tests (377 → 418); one incidental parser fix surfaced while writing them.

### Fixed

- **Parser strips trailing sentence punctuation from path captures.** A path at the end of a sentence like `"See src/utils/fmt.ts."` was captured as `src/utils/fmt.ts.` (trailing period), because the greedy `[\w.*-]*` in `PATH_PATTERN` absorbed it. Now trimmed post-capture, while still requiring the result to contain a `/` so we don't mangle legitimate file paths.

### Tests

- **Fixer:** quiet-mode logging suppression, JSON-fix-rollback when the candidate change would produce invalid JSON.
- **Token thresholds:** invalid-order validation (info ≥ warning, warning ≥ error) falls back to defaults with a stderr warning.
- **Commands:** parameterized shorthand package-manager coverage — `yarn`, `bun`, `bun run`, `yarn run` forms all exercise `commands/script-not-found`.
- **Contradictions:** positive-case tests for the 5 previously-uncovered categories (semicolons, quote style, naming convention, CSS approach, state management). Also: 3+ file cluster dedup verified.
- **Scanner:** 12 parameterized tests covering every nested-dotdir pattern (`.claude/rules/`, `.clinerules/`, `.continue/rules/`, `.aiassistant/rules/`, `.junie/guidelines.md`, `.github/copilot-instructions.md`, etc.) so a future pattern list edit can't silently drop one.
- **mcp-parser:** error-branch coverage for root-JSON-array, root-scalar, and `mcpServers` as string / array.
- **Parser edge cases:** CRLF line endings (no `\r` leakage into captures), unicode path documentation-of-limitation, fenced code blocks without a language specifier, `~/` refs not captured by the context-file parser.
- **mcp-commands:** Windows-npx-no-wrapper rule now exercised on all platforms via `Object.defineProperty(process, 'platform', ...)` — positive case on win32+project-scope, negatives on linux, user-scope, and when command is already `cmd`.
- **session/stale-memory:** mixed existence — only the missing refs are flagged when a memory has some existing and some missing paths.

## [0.9.7] — 2026-04-12

Six performance and correctness fixes carrying forward the pre-1.0 audit queue. No breaking changes.

### Performance

- **Staleness check now batches git calls.** Previously `checkStaleness` spawned one `git log` subprocess per referenced path per file (30 refs × 50ms fork+exec on Windows = 1.5s per stale file). New `getCommitsSinceBatch` runs a single `git log --since=<date> --name-only` call and parses commit blocks to compute per-path counts. Cuts staleness time to ~constant per file regardless of ref count.
- **Scanner discovery now does one glob call per directory instead of 32.** The nested `for (dir) for (pattern)` loop became 32N filesystem scans. Passing all patterns as an array to a single `glob()` call per directory lets the library share the directory read. ~32× fewer filesystem operations on the discovery path.
- **Contradictions check now pre-indexes directives** by `(category, file, label)` instead of running `.find()` linear scans inside nested loops. Effectively O(F²·M²·D) → O(F²·M²) with much smaller constants.

### Fixed

- **Contradictions output now collapses N-way clusters.** Three files declaring npm / pnpm / yarn previously produced 3 separate "X vs Y" pair issues for what reads as one cluster disagreement. Now emits a single issue listing all conflicting (file, label) tuples when 3+ files disagree. 2-file pair conflicts unchanged.
- **`mcp-commands/args-path-missing` no longer false-positives on URL args.** Values like `https://api.example.com/openapi.json`, `s3://bucket/spec.json`, and `git://...` matched the file-path heuristic (`segment/segment.ext`), got resolved against the project root, and were warned as missing. Added a URL-prefix skip for `http(s)`, `file`, `s3`, `gs`, `ssh`, `git`.
- **Fixer now deduplicates identical fix actions.** When two checks proposed the same `(line, oldText, newText)` — e.g. git-rename detection and fuzzy-match both surfacing the same target — the second `line.replace()` was a silent no-op but `totalFixes` still incremented, over-counting. Dedupe on the triple before applying.

### Improved

- **Config errors point at the line and column** where JSON parsing failed (when Node's error format allows extraction). Unknown top-level keys in `.ctxlintrc` now produce a warning on stderr with a Levenshtein-based "did you mean" suggestion when the typo is close (e.g. `chekcs` → `checks`). Config-root-not-object (JSON array or scalar at root) now errors clearly instead of type-lying to downstream callers.

## [0.9.6] — 2026-04-12

Eight fixes from a pre-1.0 bug / perf / UX audit. All backward-compatible for CI / non-interactive use. Interactive TTY behavior of `--fix` changes (see below) — safer, but new.

### Fixed

- **Tiktoken (~5 MB WASM) no longer loads on every invocation.** Previously a top-level `await import('tiktoken')` was hoisted into CLI init, so every `--version` / `--help` paid the cost. Now lazy via `createRequire` on first `countTokens()` call. Every CI run saves hundreds of milliseconds and ~5 MB of memory.
- **SARIF rule descriptors out of sync with active checks.** `ctxlint/tier-tokens` and `ctxlint/session-memory-index-overflow` were missing from `buildRuleDescriptors()`, so GitHub Code Scanning dropped metadata for any issue using those rule IDs. Added both. A new self-validating test asserts descriptors ⊇ every check in `ALL_*CHECKS` so this can't drift again.
- **`session/stale-memory` flagged `~/` paths as broken.** Node's `isAbsolute('~/…')` returns false, so the check resolved tilde refs under the project root, didn't find them, and fired. Now expands `~` to `$HOME` / `%USERPROFILE%` before the existence check.
- **`session/missing-secret` false-positived on basename-substring siblings.** A sibling named `ctxlint-fork` would match a `ctxlint` current via `.includes()`, wrongly concluding "current already has the secret." Now uses normalized path equality + last-segment equality against gh `--repo owner/repo` flag values.
- **`mcp-consistency/duplicate-server-name` false-positived on servers named `env`/`args`/`command`.** The old regex counted every occurrence of `"<name>":` anywhere in the raw file, so a server named `env` matched every nested `"env":` block in other servers. Replaced with a depth-aware JSON scanner that only counts keys at the server-object depth.
- **Parser captured "Word/Word" prose as file paths.** "Biome/Prettier format TS" emitted a `paths/not-found` error for `Biome/Prettier`. Added exclusions for `/^\d+\/\d+$/` (numeric fractions like `10/12`, `3/5`) and `/^[A-Z]\w*\/[A-Z]\w*$/` without a file extension (capitalized tool-name pairs). Word-with-extension paths like `Config/settings.ts` still captured correctly.
- **`tier-tokens/hard-enforcement-missing` fired on cross-sentence framing.** "Run `npm test`. Do not commit with failing tests" flagged `npm test` as unenforced even though `Do not` was part of a different sentence. Regex now requires the inviolable word and the backticked command to be in the same sentence (no `.!?` between). Also tightened enforcement-check against hook/deny entries to word-boundary matching, so `rm` doesn't match `npm run rm-old-logs` and the command phrase is canonicalized before comparison.

### Changed

- **`--fix` now prompts for confirmation in an interactive TTY** unless `--yes` is passed. Previously `--fix` applied all changes immediately, which bit users when fuzzy-match picked a wrong target. Non-TTY (CI) behavior is unchanged — `--fix` still writes directly.
- **`--fix` now skips symlinked context files by default** to avoid silently writing through to the symlink target. Pass `--follow-symlinks` to opt back in.

### Added

- **`--fix-dry-run`** flag. Shows the diff (`Would fix …`) without modifying files. Works in any environment.
- **`--yes`** flag. Skips the new interactive confirmation when using `--fix`. Required when `--fix` is run in a TTY without prompting.
- **`--follow-symlinks`** flag. Allows `--fix` to write through symlinks (previously the implicit default, now opt-in).

### Notes

Despite adding three flags (per policy normally a minor bump), this release ships as patch because the flags are safety additions around an existing capability (`--fix`) that the audit identified as a foot-gun, and the other seven items are pure bug fixes. CI workflows using `--fix` remain unchanged since non-TTY environments apply fixes directly.

## [0.9.5] — 2026-04-12

### Removed

- **`commands/npm-auth-trap`** (shipped in v0.9.4) — retracted. The rule was based on a false premise: that npm write operations (`deprecate`, `unpublish`, `dist-tag`, `access`, `owner`) return 422 from the CLI under WebAuthn-only 2FA, forcing users to the npmjs.com settings UI. In reality, `npm login --auth-type=web` establishes a session that **does** satisfy 2FA-for-writes, and the subsequent write commands succeed. The rule was pushing users away from a working CLI path based on a theory not verified against observable evidence. Removing the rule is allowed without a major bump because it was flagged `stability: "experimental"` — its matching logic and existence are both subject to revision.

### Fixed

- **`paths/directory-not-found` now fires.** The parser's `PATH_PATTERN` required a non-empty final segment, which meant trailing-slash directory references like `src/components/` were never captured. The rule was shipping in the catalog but could not fire from real context files. Widened the final segment to allow zero characters, so directory references are now passed to the check.

### Added

- `CONTRIBUTING.md` — new "Writing a new check" section covering check-file structure, `audit.ts` wiring, catalog entries, tests, and the stability convention. Plus corrected the Development Workflow table (the repo uses `npm run format` + `npm run lint`, not `npm run lint:fix` which never existed).
- Test coverage raised to **92.97% lines** (was 91.38% in v0.9.3). Added targeted tests for SARIF reporter edges (severity mapping, detail append, empty case, line clamping, rule descriptors) and tiktoken encoder lifecycle paths (`keepEncoderAlive`, `forceFreeEncoder`).

### Notes on the retraction

This release is the result of a policy-over-evidence failure on the tooling side. A plausible-sounding but unverified theory about npm + WebAuthn was codified into a ctxlint rule without cross-checking against the user's actual shell history. When the user pointed out that the CLI path had succeeded twice the same day, the rule was retracted and the incident prompted explicit "check evidence before asserting" guidance in the project's own ops documentation. Rule `commands/npm-auth-trap` was live in v0.9.4 for ~2 hours; if you pinned to v0.9.4, upgrade to v0.9.5 or add the rule to your `ignore` list.

## [0.9.4] — 2026-04-12

### Added

- `commands/npm-auth-trap` rule (**experimental**) — flags context-file references to `npm deprecate`, `unpublish`, `dist-tag add/rm/set`, `access grant/revoke/2fa`, or `owner add/rm` as local CLI commands. Under WebAuthn-only 2FA (no TOTP authenticator), these return 422 because npm treats CLI web-auth tokens as not-2FA-authenticated for writes. The suggestion routes users to `npmjs.com/package/<pkg>/settings` or a CI-driven workflow. Severity `info`; opinionated because it only bites users whose 2FA config lacks a TOTP fallback.

### Changed

- Parser's bash-block command extraction now captures all `npm <subcommand>` forms, not just `npm run <script>`. Previously `npm deprecate`, `npm unpublish`, etc. were silently dropped from the reference set — a real undercapture bug that masked several check paths from being exercised at all.
- Versioning policy: experimental rules (`stability: "experimental"` in the rule catalog) bump **patch**, not minor. Their matching logic is expected to evolve; treating them as stable-surface additions forces premature minor bumps. Stable rules still bump minor on addition, per the original policy.

## [0.9.3] — 2026-04-12

Pre-1.0 hardening pass. No breaking changes; everything is additive or internal.

### Added

- `CHANGELOG.md` with retroactive release history from v0.1.
- Versioning policy documenting what counts as major / minor / patch for this project.
- `stability` field on every rule in the three JSON catalogs (`stable` by default; `experimental` on the three most heuristic rules — `tier-tokens/hard-enforcement-missing`, `session/consecutive-repeat`, `session/cyclic-pattern`). Experimental rules may tune their matching logic without a major bump.
- Every emitted `LintIssue` now populates `ruleId` — 27 previously-unspecified issue pushes across `paths`, `commands`, `tokens`, `staleness`, `redundancy`, `contradictions`, and `frontmatter` checks now carry their rule ID. Downstream consumers can filter / suppress by specific rule, not just check category.
- README: exit-codes table, complete `.ctxlintrc` config reference, memory-index-overflow entry in the session-checks table.
- Fixture + tests for empty-project behavior (no context files, no `.claude/`, no `package.json`) — ctxlint exits `0` cleanly in every mode.

### Changed

- Upgraded transitive deps to resolve 9 Dependabot alerts (vite → 8.0.8, hono → 4.12.12, @hono/node-server → 1.19.13 via pnpm overrides). All 9 were dev-only; the shipped bundle was not affected.

## [0.9.2] — 2026-04-12

### Added

- `tier-tokens` check reports tier-aware token accounting for always-loaded context files.
  - `tier-tokens/section-breakdown` — reports the heaviest top-level sections so bloat has a demotion target.
  - `tier-tokens/aggregate` — warns when combined always-loaded files exceed the budget across the project.
  - `tier-tokens/hard-enforcement-missing` — flags `NEVER`/`ALWAYS`/`DO NOT`/`MUST NOT` framing paired with a backticked command in always-loaded files when no matching `PreToolUse` hook or `permissions.deny` entry exists in `settings.json`.
- `session-memory-index-overflow` check — warns when `MEMORY.md` exceeds Claude Code's documented 200-line / 25KB session-load cap.
- `tokenThresholds.tierBreakdown` and `tokenThresholds.tierAggregate` config fields.

### Fixed

- `.claude/rules/*.md` files are now classified correctly: rules without `paths` frontmatter are always-loaded; rules with `paths` are on-demand (previously all rules files were treated as on-demand, undercounting the always-loaded budget).

## [0.9.1] — 2026-04-11

### Added

- Unit coverage for session checks.

### Changed

- CLI now validates `--format` and `--depth` option values; invalid values exit with code 2 and a clear error.
- Config file parse errors surface the exact error, not a generic fallback.
- Internal: MCP check enum DRY'd up to remove duplication.

## [0.9.0] — 2026-04-09

### Added

- `ci-coverage` check — flags release/deploy CI workflows that aren't referenced from any context file.
- `ci-secrets` check — flags CI secrets referenced in workflows but not documented in a context file.
- `session-loop-detection` check — flags consecutive-repeat and cyclic patterns in agent history (signal that the agent is stuck).

### Fixed

- 32 bug, UX, and performance fixes across the linter (covered in commit `745650c`).

## [0.8.0] — 2026-04-08

### Added

- `--watch` mode — re-lint on context-file / MCP-config / `package.json` changes.
- GitHub Action wrapper (`action.yml`) for one-line CI integration.

### Changed

- Zero-dependency bundle via esbuild — `dist/index.js` is now a single-file release with no runtime `node_modules` install needed.

## [0.7.0] — 2026-04-07

### Added

- Session linting — cross-project consistency checks using AI agent session data (`~/.claude/`, `~/.codex/`, etc.).
- Initial session check set: `session-missing-secret`, `session-diverged-file`, `session-missing-workflow`, `session-stale-memory`, `session-duplicate-memory`.

## [0.6.0] — 2026-04-07

### Added

- Release automation workflow.
- Public linting specifications and machine-readable rule catalogs (`context-lint-rules.json`, `mcp-config-lint-rules.json`, `agent-session-lint-rules.json`).

### Fixed

- `--mcp` flag collision resolved.
- Repo URL casing for npm provenance.

## [0.5.0] — 2026-04-07

### Added

- MCP config linting across all major AI clients (Claude Code, Claude Desktop, VS Code, Cursor, Windsurf, Cline, Amazon Q, Continue).
- MCP check set: `mcp-schema`, `mcp-security`, `mcp-commands`, `mcp-deprecated`, `mcp-env`, `mcp-urls`, `mcp-consistency`, `mcp-redundancy`.

## [0.4.0] — 2026-04-07

### Added

- `--mcp` flag to enable MCP config linting alongside context checks.
- Tool annotations surface in MCP server output.
- Per-file checks now run in parallel.

### Changed

- Node.js 20+ required (dropped Node 18 — vitest 4.x requires 20+).

## [0.3.0] — (pre-release iteration)

### Added

- Contradiction detection across multiple context files.
- Frontmatter validation for Cursor `.mdc`, Copilot `.instructions.md`, Windsurf `.windsurf/rules/*.md`.
- SARIF output format (`--format sarif`) for GitHub code-scanning integration.
- Expanded format coverage: AGENTS.md, GEMINI.md, `.clinerules`, `.aiderules`, `.continuerules`, `.rules`, `.goosehints`, `replit.md`, `.junie/guidelines.md`, and more.

## [0.2.0] — 2026-04-05

### Added

- `--fix` flag for auto-fixing broken paths (git rename detection + fuzzy matching).
- Config file support (`.ctxlintrc`, `.ctxlintrc.json`).
- `ctxlint init` command — installs a git pre-commit hook.
- `ctxlint_fix` MCP tool.
- bun / bunx support.

## [0.1.0] — 2026-04-05

Initial release.

### Added

- Context file checks: `paths`, `commands`, `staleness`, `tokens`, `redundancy`.
- Output formats: text, JSON.
- CLI: `--strict`, `--checks`, `--ignore`, `--verbose`, `--tokens`.
- MCP server mode (`--mcp-server`).

---

## Versioning policy

ctxlint follows Semantic Versioning. For this project, the semantics map as:

- **MAJOR** — breaking change to the public surface:
  - **Stable** rule ID removed, renamed, or moved to a different category. (An experimental one may be withdrawn without a major bump -- see the closing paragraph of this section, and the 0.9.5 retraction of `commands/npm-auth-trap` above.)
  - CLI flag removed, renamed, or given incompatible semantics.
  - Config schema field removed, renamed, or given incompatible semantics.
  - JSON / SARIF output shape change that breaks downstream consumers.
  - Minimum Node.js version bumped.
- **MINOR** — additive or backward-compatible change:
  - New check name or new rule ID, **experimental or stable**. A new check is additive public surface whatever its stability: a new `--checks` value, a new SARIF rule descriptor, a new catalog entry.
  - New CLI flag or new config field.
  - New severity demotion (warning → info).
  - New output field in JSON / SARIF.
- **PATCH** — fixes and tuning:
  - False-positive fix or heuristic tuning.
  - Default threshold adjustment (unless it breaks existing CI).
  - Bug fix, performance improvement, documentation-only change.
  - Dependency upgrade that doesn't change behavior.
  - Changed matching logic on an **existing experimental** rule (`stability: "experimental"` in the catalog). Retuning what such a rule matches is exactly what its stability marker reserves the right to do, and it adds no surface — which is the case the earlier wording was really protecting.

The experimental-rule line is a correction, not a restatement: from the 0.9.4 entry above until 0.25.0, this policy placed a NEW experimental rule under PATCH, and practice had already diverged from it more than once -- 0.16.0 shipped the experimental `mcp-security/secret-scan-skipped` under a minor bump, and 0.25.0 shipped the experimental `session/large-read` the same way. The wording here is corrected to match that practice; releases cut before 0.25.0 are not retroactively reclassified.

The rule catalogs (`context-lint-rules.json`, `mcp-config-lint-rules.json`, `agent-session-lint-rules.json`) are the canonical public surface for rule IDs. A rule with `"stability": "experimental"` in the catalog may change without a major bump; rules default to `"stability": "stable"`.
