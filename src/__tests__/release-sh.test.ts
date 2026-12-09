import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const releaseSh = readFileSync(fileURLToPath(new URL('../../release.sh', import.meta.url)), 'utf8');

describe('release.sh MCP Registry calls', () => {
  // mcp-publisher waits for the registry's answer with no limit of its own, so
  // release.sh runs each call to it -- every login and every publish attempt --
  // through mcp_bounded, its time limit. A call added or edited without it
  // would hang the release on a registry that never answers.
  it('runs every mcp-publisher login and publish through mcp_bounded', () => {
    const calls = releaseSh
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('#') && /"\$MP" (login|publish)\b/.test(line));
    expect(calls.filter((line) => line.includes('"$MP" login')).length).toBeGreaterThanOrEqual(2);
    expect(calls.filter((line) => line.includes('"$MP" publish')).length).toBeGreaterThanOrEqual(1);
    for (const line of calls) {
      expect(line, 'release.sh runs mcp-publisher without its time limit').toMatch(
        /mcp_bounded "\$MP" (login|publish)\b/,
      );
    }
  });

  // A first login the limit stopped is the registry not answering, not a bad
  // token: mcp_login_fail says so, where a bare fail would blame the token.
  it('fails a first login through mcp_login_fail', () => {
    expect(releaseSh).toMatch(/^mcp_login_fail\(\) \{$/m);
    expect(releaseSh).toMatch(/mcp_login_fail "mcp-publisher login failed/);
    expect(releaseSh).not.toMatch(/\bfail "mcp-publisher login failed/);
    // The registry decides the namespace grant at login but refuses only at
    // publish, so a login failure that names a token scope blames something
    // that cannot cause it.
    expect(releaseSh).not.toMatch(/mcp_login_fail "[^"]*read:org/);
  });

  // A proxy's refusal is matched right after the quoted URL, so a reason
  // phrase with a colon counts and a server's bytes echoed inside Go's quotes
  // do not; and a publish refused with a 403 gets its note, from a flag taken
  // before the publish log is removed.
  it("matches a proxy's refusal after the URL, and notes a 403 on publish", () => {
    expect(releaseSh).toContain('error sending request: [A-Z][a-z]+ "[^"]*": (');
    expect(releaseSh).toMatch(/MCP_REFUSED_NAMESPACE=true; fi\n\s*rm -f "\$MCP_PUBLISH_LOG"/);
    expect(releaseSh).toContain(
      'A 403 on publish is the registry refusing the io.github.YawLabs namespace',
    );
  });

  // Since 2026-12-06 the registry refuses gh's gho_ OAuth token with a 401
  // ("This type of token is not accepted") -- aws-mcp v2.7.6 met it after npm
  // and the GitHub release had shipped. The interactive device-flow login
  // cannot publish an org namespace (403), so a classic PAT in
  // MCP_REGISTRY_TOKEN is the one supported route.
  it('the MCP Registry token must be a classic PAT, checked in pre-flight and again at step 8', () => {
    const preflightCall = releaseSh.indexOf(
      'if [ -f server.json ]; then\n  resolve_registry_auth\n',
    );
    expect(
      preflightCall,
      'pre-flight no longer resolves the registry credential',
    ).toBeGreaterThanOrEqual(0);
    expect(releaseSh.indexOf('resolve_registry_auth() {')).toBeLessThan(preflightCall);
    expect(releaseSh.indexOf('registry_token_accepted() {')).toBeLessThan(preflightCall);
    expect(preflightCall, 'resolved after step 1').toBeLessThan(releaseSh.indexOf('step 1 "Lint'));
    expect(releaseSh).toMatch(/if ! registry_token_accepted "\$MCP_REGISTRY_LOGIN_TOKEN"; then/);
    expect(releaseSh).toContain('  [[ "$1" =~ ^ghp_[A-Za-z0-9]+$ ]]\n');
    // Re-resolved at step 8, before its first login (re-read at each step boundary).
    const step8 = releaseSh.indexOf('step 8 "Publish to MCP Registry"');
    const recheck = releaseSh.indexOf('\n  resolve_registry_auth\n', step8);
    expect(recheck, 'step 8 does not re-resolve').toBeGreaterThan(step8);
    expect(recheck).toBeLessThan(releaseSh.indexOf('"$MP" login github', step8));
    // No gh-token fallback: it yields a refused credential.
    expect(releaseSh).not.toMatch(/=\$\(gh auth token/);
    expect(releaseSh).not.toMatch(/MCP_REGISTRY_TOKEN:=/);
    expect(releaseSh).not.toMatch(/^\s*MCP_REGISTRY_TOKEN=/m);
    expect(releaseSh).not.toMatch(/\$\(gh auth token\)/);
    // Every login -- the first, the refresh before attempt 1 and the retry
    // refresh -- uses the checked token, handed over in MCP_GITHUB_TOKEN so
    // the PAT never sits in the process list.
    const logins = code(releaseSh)
      .split('\n')
      .filter((line) => /"\$MP" login github/.test(line) && !line.includes("'$MP'"));
    expect(logins.length).toBe(3);
    for (const login of logins)
      expect(login).toMatch(
        /^\s*MCP_GITHUB_TOKEN="\$MCP_REGISTRY_LOGIN_TOKEN" mcp_bounded "\$MP" login github /,
      );
    // No -token on any command line, the printed resume hints included.
    expect(code(releaseSh)).not.toMatch(/login github -token/);
    expect(code(releaseSh)).toContain(
      `MCP_GITHUB_TOKEN=\\"\\$MCP_REGISTRY_TOKEN\\" '$MP' login github`,
    );
  });

  // mcp-publisher reads MCP_GITHUB_TOKEN when -token is empty (github-at.go,
  // v1.3.6 through v1.8.23); a comment saying otherwise misleads whoever next
  // weighs moving the token off the command line.
  it('does not claim mcp-publisher reads no token env var', () => {
    const prose = releaseSh.replace(/\n\s*#\s*/g, ' ');
    expect(prose).not.toMatch(/reads no token env|only non-interactive input/);
    expect(prose).toContain('MCP_GITHUB_TOKEN when -token is empty');
  });

  // The first mcp_bounded call sets the limit up; a flag inherited from the
  // environment must not stand in for that.
  it('sets the time limit up itself, whatever the environment carries', () => {
    expect(releaseSh).toMatch(/^MCP_TIMEOUT_READY=""$/m);
  });
});

// ---------------------------------------------------------------------------
// Pre-flight, push and step-boundary behaviour. release.sh publishes to npm, so
// no test runs it whole: these read its text, and the helpers that carry real
// logic are cut out and executed on their own under bash.
// ---------------------------------------------------------------------------

/** The text from `start` up to `end`, loudly. */
function between(start: string, end: string): string {
  const from = releaseSh.indexOf(start);
  const to = releaseSh.indexOf(end, from + start.length);
  if (from === -1 || to === -1) throw new Error(`release.sh no longer has ${start} ... ${end}`);
  return releaseSh.slice(from, to);
}
/** Comment lines dropped, so prose cannot satisfy an assertion about code. */
const code = (text: string) =>
  text
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

const preflight = () => code(between('# ---- Pre-flight checks ----', 'step 1 "Lint'));
const stepBody = (n: number) => code(between(`step ${n} "`, `step ${n + 1} "`));

/**
 * Git for Windows' bash -- never C:\Windows\System32\bash.exe (WSL), which PATH
 * can find first -- and plain `bash` elsewhere. Null when there is none.
 */
function findBash(): string | null {
  if (process.platform !== 'win32') return 'bash';
  try {
    const exec = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
    const root = path.resolve(exec, '..', '..', '..');
    for (const rel of ['usr/bin/bash.exe', 'bin/bash.exe']) {
      if (existsSync(path.join(root, rel))) return path.join(root, rel);
    }
  } catch {
    // No git, so no Git Bash.
  }
  return null;
}
const BASH = findBash();
// Each bash case spawns a handful of git and bash processes, which a loaded
// Windows box was measured taking past 60 s to start.
const BASH_TIMEOUT_MS = 180_000;

const tmpDirs: string[] = [];
afterEach(() => {
  for (const d of tmpDirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A scratch git repo: one tagged commit, then one commit after the tag. */
function scratchRepo(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'ctxlint-release-sh-'));
  tmpDirs.push(dir);
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'test');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgsign', 'false');
  writeFileSync(path.join(dir, 'package.json'), '{}\n');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  git('tag', '-a', 'v0.1.0', '-m', 'v0.1.0');
  writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git('add', '.');
  git('commit', '-q', '-m', 'feat: add a');
  return dir;
}

/** Run `script` under bash in `cwd`, with release.sh's helpers defined. */
function runHelpers(cwd: string, script: string): string {
  const prelude = [
    'set -euo pipefail',
    'info() { echo "INFO $1"; }',
    'warn() { echo "WARN $1"; }',
    'fail() { echo "FAIL $1"; exit 1; }',
    'VERSION=0.2.0',
    between('# --- CHANGELOG promotion', '# --- end CHANGELOG helpers ---'),
    between('# ---- Release-written files ----', '# ---- end release-written files ----'),
  ].join('\n');
  return execFileSync(BASH as string, ['-c', `${prelude}\n${script}`], {
    cwd,
    encoding: 'utf8',
  });
}

describe.skipIf(!BASH)('release.sh registry login', () => {
  // The login line exactly as release.sh writes it, run against a stand-in
  // mcp-publisher: an assignment in front of the shell function mcp_bounded
  // has to reach the process it runs, with and without timeout(1), and the
  // token must not be among its arguments.
  const mcpBounded = between('mcp_bounded() {', '\n}\n') + '\n}\n';
  const loginLine = code(releaseSh)
    .split('\n')
    .find((line) => line.includes('mcp_bounded "$MP" login github'));
  const login = (loginLine ?? '').replace(/>\/dev\/null.*$/, '').trim();

  // timeout(1) is coreutils: stock macOS has none, so that case runs only
  // where bash can find it.
  const hasTimeout = !!BASH && spawnSync(BASH, ['-c', 'command -v timeout']).status === 0;
  it.each([['without timeout(1)', ''], ...(hasTimeout ? [['through timeout(1)', 'timeout']] : [])])(
    'hands the token to mcp-publisher in its environment, %s',
    (_label, timeoutBin) => {
      expect(login).toMatch(/^MCP_GITHUB_TOKEN=/);
      const dir = mkdtempSync(path.join(tmpdir(), 'ctxlint-release-login-'));
      tmpDirs.push(dir);
      const fake = path.join(dir, 'fake-mcp-publisher').replace(/\\/g, '/');
      writeFileSync(fake, '#!/bin/sh\necho "env=${MCP_GITHUB_TOKEN:-unset} args=$*"\n');
      const out = execFileSync(
        BASH as string,
        [
          '-c',
          [
            'set -euo pipefail',
            'MCP_TIMEOUT_READY=1',
            `MCP_TIMEOUT_BIN='${timeoutBin}'`,
            'MCP_PUBLISH_TIMEOUT_S=60',
            'MCP_PUBLISH_KILL_AFTER_S=5',
            mcpBounded,
            `MP='${fake}'`,
            'chmod +x "$MP"',
            login,
            'echo "after=${MCP_GITHUB_TOKEN:-unset}"',
          ].join('\n'),
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            MCP_GITHUB_TOKEN: '',
            MCP_REGISTRY_LOGIN_TOKEN: 'ghp_FakeToken123',
          },
          timeout: BASH_TIMEOUT_MS,
        },
      );
      expect(out).toContain('env=ghp_FakeToken123 args=login github');
      expect(out).not.toMatch(/args=.*ghp_/);
      // Scoped to the one command: the release script's own shell keeps none.
      expect(out).toContain('after=unset');
    },
    BASH_TIMEOUT_MS,
  );
});

describe.skipIf(!BASH)('release.sh registry_token_accepted', () => {
  const fn = between('registry_token_accepted() {', '\n}\n') + '\n}\n';
  /**
   * Whether the function accepts `token`. Handed over in the environment, as
   * release.sh gets it: Git Bash's runtime strips a trailing CR from argv
   * when a native process spawns it, so an argument would hide that case.
   */
  const accepted = (token: string) =>
    execFileSync(
      BASH as string,
      ['-c', `${fn}if registry_token_accepted "$TOK"; then echo yes; else echo no; fi`],
      { encoding: 'utf8', env: { ...process.env, TOK: token } },
    ).trim() === 'yes';

  // A `ghp_*` glob accepted a bare "ghp_" and a token with the trailing CR of
  // a CRLF ~/.bash_profile line: both pass pre-flight, then fail at login
  // after npm and the GitHub release have shipped.
  it(
    'accepts a whole classic PAT and nothing else',
    () => {
      const real = 'ghp_' + 'aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5';
      expect(accepted(real)).toBe(true);
      expect(accepted('ghp_')).toBe(false);
      expect(accepted(`${real}\r`)).toBe(false);
      expect(accepted(`${real}\n`)).toBe(false);
      expect(accepted(` ${real}`)).toBe(false);
      expect(accepted('gho_' + real.slice(4))).toBe(false);
      expect(accepted('github_pat_' + real.slice(4))).toBe(false);
      expect(accepted('')).toBe(false);
    },
    BASH_TIMEOUT_MS,
  );
});

describe('release.sh pre-flight', () => {
  it('requires main, fetches, and refuses a branch behind origin/main', () => {
    const pre = preflight();
    expect(pre).toMatch(/git rev-parse --abbrev-ref HEAD/);
    expect(pre).toMatch(/!= "main"/);
    expect(pre).toMatch(/git fetch[^\n]*origin/);
    expect(pre).toMatch(/HEAD\.\.origin\/main/);
  });

  it('checks every tool and login the later steps need, before step 1', () => {
    const pre = preflight();
    for (const tool of ['node', 'pnpm', 'npm', 'jq', 'gh', 'curl']) {
      expect(pre, tool).toMatch(new RegExp(`command -v ${tool}\\b`));
    }
    expect(pre).toMatch(/npm whoami/);
    expect(pre).toMatch(/gh auth status/);
  });

  it('has no CI mode: a version argument is required, whatever CI says', () => {
    expect(releaseSh).not.toMatch(/IS_CI|GITHUB_REF_NAME|--provenance|CI mode/);
    expect(releaseSh).not.toMatch(/\.github\/workflows\/release\.yml/);
  });

  it('checks the tree and asks for confirmation on a resume too', () => {
    const pre = preflight();
    expect(pre).not.toMatch(/RESUMING" != "true" \]/);
    expect(pre).toMatch(/dirty_outside_release_files/);
  });
});

describe.skipIf(!BASH)('release.sh dirty_outside_release_files', () => {
  it(
    'ignores the files the release writes and names anything else',
    () => {
      const dir = scratchRepo();
      writeFileSync(path.join(dir, 'package.json'), '{"version":"0.2.0"}\n');
      expect(runHelpers(dir, 'dirty_outside_release_files').trim()).toBe('');
      writeFileSync(path.join(dir, 'a.txt'), 'edited\n');
      writeFileSync(path.join(dir, 'new.txt'), 'new\n');
      const out = runHelpers(dir, 'dirty_outside_release_files');
      expect(out).toMatch(/a\.txt/);
      expect(out).toMatch(/new\.txt/);
      expect(out).not.toMatch(/package\.json/);
    },
    BASH_TIMEOUT_MS,
  );
});

describe.skipIf(!BASH)('release.sh CHANGELOG generation', () => {
  // A generated entry used to put "- subject" directly under "### Changed",
  // which prettier rewrites. The entry is written after step 3's
  // `prettier --check .`, so it was the NEXT release's test run that failed.
  it(
    'writes an entry from commit subjects that prettier accepts as is',
    async () => {
      const dir = scratchRepo();
      writeFileSync(
        path.join(dir, 'CHANGELOG.md'),
        '# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-01-01\n\n### Added\n\n- first\n',
      );
      runHelpers(dir, 'promote_changelog');
      const text = readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8');
      expect(text).toMatch(/## \[0\.2\.0\] - \d{4}-\d{2}-\d{2}\n\n### Changed\n\n- feat: add a\n/);
      const prettier = await import('prettier');
      expect(await prettier.check(text, { parser: 'markdown' }), text).toBe(true);
    },
    BASH_TIMEOUT_MS,
  );

  it(
    'prints the version section as the release notes',
    () => {
      const dir = scratchRepo();
      writeFileSync(
        path.join(dir, 'CHANGELOG.md'),
        '# Changelog\n\n## [0.2.0] - 2026-01-02\n\n### Fixed\n\n- a bug\n\n## [0.1.0] - 2026-01-01\n',
      );
      expect(runHelpers(dir, 'release_notes')).toBe('### Fixed\n\n- a bug\n');
    },
    BASH_TIMEOUT_MS,
  );
});

describe('release.sh local tools', () => {
  // npm 11.21.3's npx quotes the bin name for cmd.exe, which then resolves a
  // .cmd shim against the current directory: `npx tsc` died with "Cannot find
  // module ...\typescript\bin\tsc" and stopped the v0.30.1 release at step 1.
  it('never runs a tool through npx', () => {
    expect(code(releaseSh)).not.toMatch(/\bnpx\b/);
  });

  it('runs local tools by path from the repo root', () => {
    expect(code(releaseSh)).toMatch(/^BIN=node_modules\/\.bin$/m);
  });

  it('fails pre-flight, before anything is written, when a by-path tool is not installed', () => {
    const tools = code(releaseSh)
      .match(/"\$BIN\/([\w-]+)"/g)!
      .map((m) => m.slice('"$BIN/'.length, -1));
    expect(tools.length).toBeGreaterThan(0);
    const checked = preflight()
      .match(/for tool in ([^;]+); do/)![1]
      .split(/\s+/);
    for (const tool of new Set(tools)) expect(checked, tool).toContain(tool);
    expect(preflight()).toContain('[ -x "$BIN/$tool" ] || fail');
    // "Before anything is written": the loop must run before the resume
    // path's sync_version_files, the first thing pre-flight writes.
    const loopAt = preflight().indexOf('for tool in ');
    const syncAt = preflight().indexOf('  sync_version_files');
    expect(syncAt).toBeGreaterThan(-1);
    expect(loopAt).toBeGreaterThan(-1);
    expect(loopAt).toBeLessThan(syncAt);
  });

  // mcp-compliance is optional (a missing install warns), so it must not be
  // swept into the hard-fail loop above -- but it is still run by path.
  it('runs mcp-compliance by path, outside the required-tool loop', () => {
    expect(stepBody(3)).toMatch(/^MCPC=\$BIN\/mcp-compliance$/m);
    expect(preflight().match(/for tool in ([^;]+); do/)![1]).not.toContain('mcp-compliance');
  });

  it('names the installed node_modules in the prerequisites and the pre-flight summary', () => {
    expect(between('# Prerequisites', '# ====')).toMatch(
      /pnpm install[^\n]*\n[^\n]*node_modules\/\.bin/,
    );
    expect(preflight()).toMatch(/info "Tools and logins: [^"]*node_modules\/\.bin/);
  });
});

describe('release.sh steps', () => {
  it('formats server.json after jq rewrites it', () => {
    const sync = code(between('sync_version_files() {', '\n}\n'));
    expect(sync).toContain('jq ');
    expect(sync.indexOf('"$BIN/prettier" --write server.json')).toBeGreaterThan(
      sync.indexOf('jq '),
    );
  });

  // Pre-flight's branch check is minutes old by step 5; a switch in between
  // would commit and tag the release off main.
  it('re-checks the branch at the top of step 5, before committing', () => {
    const step5 = stepBody(5);
    const recheck = step5.indexOf('BRANCH=$(git rev-parse --abbrev-ref HEAD)');
    expect(recheck).toBeGreaterThan(-1);
    expect(step5.indexOf('if [ "$BRANCH" != "main" ]; then')).toBeGreaterThan(recheck);
    expect(recheck).toBeLessThan(step5.indexOf('git commit'));
  });

  it('does not call the Yaw MCP floor current when the registry could not be read', () => {
    const step3 = stepBody(3);
    const yaw = step3.slice(step3.indexOf('YAW_FLOOR_OUT=$('));
    expect(yaw).toMatch(
      /elif grep -q "staleness not checked" <<< "\$YAW_FLOOR_OUT"; then\n\s*warn /,
    );
    expect(yaw.indexOf('staleness not checked')).toBeLessThan(yaw.indexOf('no drift"'));
  });

  it('re-reads the version at step 4 and prettier-checks what step 4 wrote', () => {
    const step4 = stepBody(4);
    expect(step4).toContain(`CURRENT_VERSION=$(node -p "require('./package.json').version")`);
    expect(step4.indexOf('"$BIN/prettier" --check')).toBeGreaterThan(
      step4.indexOf('assert_changelog_promoted'),
    );
  });

  // A non-atomic `git push origin main --tags` lands the tag even when main is
  // rejected, and pushes every stray local tag along with it.
  it('pushes main and this one tag atomically', () => {
    expect(stepBody(5)).toContain('git push --atomic origin main "refs/tags/v${VERSION}"');
    expect(code(releaseSh)).not.toMatch(/push[^\n]*--tags|--follow-tags/);
  });

  // A resume after a pull or rebase has HEAD off the tag the earlier run made;
  // publishing from there puts commits on npm the tag does not contain.
  it('refuses an existing tag that does not point at HEAD, naming both SHAs', () => {
    const step5 = stepBody(5);
    const tagged = step5.slice(step5.indexOf('if git tag -l "v${VERSION}"'));
    expect(tagged).toContain('TAG_COMMIT=$(git rev-parse "v${VERSION}^{commit}")');
    expect(tagged).toContain('HEAD_COMMIT=$(git rev-parse HEAD)');
    expect(tagged).toMatch(
      /if \[ "\$TAG_COMMIT" != "\$HEAD_COMMIT" \]; then\n\s*fail "[^"]*\$TAG_COMMIT[^"]*\$HEAD_COMMIT/,
    );
    // Checked before anything is pushed.
    expect(tagged.indexOf('TAG_COMMIT')).toBeLessThan(tagged.indexOf('git push --atomic'));
  });

  it('does not tell a resume whose tag is already on origin to pull', () => {
    const pre = preflight();
    const behind = pre.slice(pre.indexOf('if [ "$BEHIND" != "0" ]'));
    const tagOnOrigin = behind.indexOf(
      'git ls-remote --exit-code --tags origin "refs/tags/v${VERSION}"',
    );
    expect(tagOnOrigin).toBeGreaterThan(-1);
    const resumeFail = /fail "([^"]*)"/.exec(behind.slice(tagOnOrigin));
    expect(resumeFail?.[1]).toMatch(/Do NOT pull/);
    expect(resumeFail?.[1]).not.toMatch(/-- pull/);
    // CURRENT_VERSION is known before the behind check needs it.
    expect(pre.indexOf('CURRENT_VERSION=$(node -p')).toBeLessThan(pre.indexOf('if [ "$BEHIND"'));
  });

  it('says what landed when origin cannot be read after the tag', () => {
    const step5 = stepBody(5);
    expect(step5).not.toMatch(/\$\(git ls-remote[^)]*2>\/dev\/null \| awk/);
    expect(step5).toMatch(/if ! ORIGIN_TAGS=\$\(git ls-remote/);
  });

  it('carries no dead branches', () => {
    expect(releaseSh).not.toMatch(/3221225477 \]/);
    expect(releaseSh).not.toMatch(/^\s*(npm|pnpm)\(\) \{/m);
    expect(releaseSh).not.toMatch(/changelog_update_links|PREV_TAG/);
  });

  it('does not call a stale oam floor current when one is allowed', () => {
    expect(stepBody(3)).toMatch(/grep -q '\^STALE:'/);
  });

  // The header, the failure messages and the duplicate-version branch have to
  // agree on whether a re-run is safe.
  it('describes re-running the same way everywhere', () => {
    expect(releaseSh).not.toMatch(/do NOT re-run|each step is idempotent/i);
    expect(releaseSh).toMatch(/^# If interrupted, re-run with the same version/m);
  });
});

describe('release.sh mcp-publisher download', () => {
  it('pins a release, fails on HTTP errors, and checks the archive against a pinned digest', () => {
    const step8 = code(between('step 8 "', 'step 9 "'));
    expect(code(releaseSh)).not.toMatch(/releases\/latest/);
    expect(releaseSh).toMatch(/^MCP_PUBLISHER_VERSION=v\d+\.\d+\.\d+$/m);
    expect(step8).toMatch(/curl -fsSL/);
    expect(step8).toMatch(/mcp_publisher_sha256/);
    // One digest per platform the OS/arch detection can produce.
    for (const p of [
      'darwin_amd64',
      'darwin_arm64',
      'linux_amd64',
      'linux_arm64',
      'windows_amd64',
      'windows_arm64',
    ]) {
      expect(releaseSh, p).toMatch(new RegExp(`${p}\\) echo [0-9a-f]{64} ;;`));
    }
  });

  // The six mcp-publisher_*.tar.gz lines of registry_1.8.23_checksums.txt.
  // A pin moved without its digests would fail every download closed; digests
  // moved without the pin would do the same.
  it('pins v1.8.23 with the release checksums of each platform archive', () => {
    expect(releaseSh).toMatch(/^MCP_PUBLISHER_VERSION=v1\.8\.23$/m);
    const digests: Record<string, string> = {
      darwin_amd64: '6f322f40c026617fa52d12fc759a180cb39a1b5faa4f6952d214985cb5dbb734',
      darwin_arm64: '8de65360d7f6334132f71418459eed525932f57f664bfaf1b9923b9df35c3a00',
      linux_amd64: 'd338561760933e87af6dfce4673b0b9e76d2bb7b954f8d090a9285a77a2d449c',
      linux_arm64: 'e51a5525015dafba9ec38a5a2efc624b9a224c0a5f6263332656b6e7ed53edf8',
      windows_amd64: '69addf31645af2fb8f2ca488efb5176237441f4b18e36f4fd55f9520a8980bcc',
      windows_arm64: 'fb9ca557dcdcf13936b50f1ad06049c728d26c0682d99ce1ffc186bdcb2bbdd6',
    };
    for (const [platform, sha] of Object.entries(digests)) {
      expect(releaseSh, platform).toContain(`    ${platform}) echo ${sha} ;;`);
    }
    // An unknown platform has no digest, and that fails closed.
    expect(releaseSh).toMatch(/^ {4}\*\) return 1 ;;$/m);
    expect(code(between('step 8 "', 'step 9 "'))).toMatch(
      /MP_SHA256=\$\(mcp_publisher_sha256 "\$\{OS\}_\$\{ARCH\}"\) \\\n\s*\|\| fail "No pinned mcp-publisher digest/,
    );
  });

  // The cache used to be trusted on its versioned path alone, and that path
  // named no arch, so an amd64 build cached on an ARM64 host stayed in use.
  it('reuses a cached binary only at an os/arch path with a sidecar naming the pinned hash', () => {
    const step8 = code(between('step 8 "', 'step 9 "'));
    expect(step8).toContain(
      'MP="$HOME/.local/bin/mcp-publisher-${MCP_PUBLISHER_VERSION}-${OS}_${ARCH}"',
    );
    expect(step8).toContain('MP_SIDECAR="${MP}.sha256"');
    expect(step8).toContain(`[ "$(sed -n 's/^tarball=//p' "$MP_SIDECAR")" = "$MP_SHA256" ]`);
    expect(step8).toContain(
      `[ "$(sed -n 's/^binary=//p' "$MP_SIDECAR")" = "$(file_sha256 "$MP")" ]`,
    );
    expect(step8).toContain(
      `printf 'tarball=%s\\nbinary=%s\\n' "$MP_SHA256" "$(file_sha256 "$MP")" > "$MP_SIDECAR"`,
    );
    // The sidecar is written only after the tarball hash check passed.
    expect(step8.indexOf('if [ "$MP_GOT" != "$MP_SHA256" ]; then')).toBeGreaterThan(-1);
    expect(step8.indexOf('if [ "$MP_GOT" != "$MP_SHA256" ]; then')).toBeLessThan(
      step8.indexOf('> "$MP_SIDECAR"'),
    );
    // MCP_PUBLISHER skips the download and the hash check, but must be runnable.
    expect(step8).toMatch(
      /if \[ -n "\$\{MCP_PUBLISHER:-\}" \]; then\n\s*MP="\$MCP_PUBLISHER"\n\s*\[ -x "\$MP" \] \|\| fail/,
    );
    // The Windows arch comes from the environment, not uname -m.
    expect(step8).not.toMatch(/ARCH=\$\(uname -m/);
    expect(step8).toContain(
      'ARCH=$(mcp_publisher_arch "$OS" "$(uname -m)" "${PROCESSOR_ARCHITEW6432:-}" "${PROCESSOR_ARCHITECTURE:-}" "${PROCESSOR_IDENTIFIER:-}")',
    );
  });
});

describe.skipIf(!BASH)('release.sh mcp_publisher_arch', () => {
  const fn = between('mcp_publisher_arch() {', '\n}\n') + '\n}\n';
  const arch = (...args: string[]) =>
    execFileSync(BASH as string, ['-c', `${fn}mcp_publisher_arch "$@"`, 'bash', ...args], {
      encoding: 'utf8',
    }).trim();

  it(
    'reads the Windows arch from the environment, including x64 Git Bash on ARM64',
    () => {
      // x64 Git Bash under emulation on ARM64: uname -m and PROCESSOR_ARCHITECTURE
      // both say x64, PROCESSOR_ARCHITEW6432 is unset; only the identifier says ARMv8.
      expect(arch('windows', 'x86_64', '', 'AMD64', 'ARMv8 (64-bit) Family 8 Model 1')).toBe(
        'arm64',
      );
      expect(arch('windows', 'x86_64', '', 'ARM64', 'ARMv8 (64-bit)')).toBe('arm64');
      expect(arch('windows', 'i686', 'ARM64', 'x86', 'ARMv8 (64-bit)')).toBe('arm64');
      expect(arch('windows', 'x86_64', '', 'AMD64', 'Intel64 Family 6 Model 154')).toBe('amd64');
      expect(arch('linux', 'aarch64', '', '', '')).toBe('arm64');
      expect(arch('linux', 'x86_64', '', '', '')).toBe('amd64');
      expect(arch('darwin', 'arm64', '', '', '')).toBe('arm64');
      expect(arch('darwin', 'x86_64', '', '', '')).toBe('amd64');
    },
    BASH_TIMEOUT_MS,
  );
});

describe.skipIf(!BASH)('release.sh syntax', () => {
  it(
    'parses under bash -n',
    () => {
      execFileSync(BASH as string, [
        '-n',
        fileURLToPath(new URL('../../release.sh', import.meta.url)),
      ]);
    },
    BASH_TIMEOUT_MS,
  );
});

// A resume whose push already landed used to be unfinishable: origin/main
// moving on past the release commit failed pre-flight's "behind origin/main"
// check, and pulling moved HEAD off the tag, which step 5 then refused.
describe('release.sh resume after the push', () => {
  it('needs only origin/main to contain HEAD once the tag is on origin at HEAD', () => {
    const pre = preflight();
    expect(pre).toMatch(
      /if release_tag_pushed_at_head; then\n {2}if ! git merge-base --is-ancestor HEAD origin\/main; then\n {4}fail /,
    );
    // Decided before the behind-origin check that would refuse it.
    expect(pre.indexOf('if release_tag_pushed_at_head; then')).toBeLessThan(
      pre.indexOf('BEHIND=$(git rev-list --count HEAD..origin/main)'),
    );
    // Defined before pre-flight calls it.
    expect(releaseSh.indexOf('release_tag_pushed_at_head() {')).toBeLessThan(
      releaseSh.indexOf('# ---- Pre-flight checks ----'),
    );
  });

  it('skips the push in step 5, re-reading origin rather than trusting pre-flight', () => {
    const step5 = stepBody(5);
    expect(step5).toMatch(
      /if git fetch --quiet origin main && release_tag_pushed_at_head \\\n\s*&& git merge-base --is-ancestor HEAD origin\/main; then\n\s*info "[^"]*nothing to push"\nelse\n\s*git push --atomic/,
    );
  });
});

describe.skipIf(!BASH)('release.sh release_tag_pushed_at_head', () => {
  const fn = between('release_tag_pushed_at_head() {', '\n}\n') + '\n}\n';
  /** git in `cwd`, failing with git's own stderr rather than just the command. */
  const git = (cwd: string, ...args: string[]) => {
    try {
      return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      throw new Error(`git ${args.join(' ')}: ${String((e as { stderr?: Buffer }).stderr)}`, {
        cause: e,
      });
    }
  };
  const pushedAtHead = (cwd: string) =>
    execFileSync(
      BASH as string,
      ['-c', `VERSION=0.2.0\n${fn}if release_tag_pushed_at_head; then echo yes; else echo no; fi`],
      { cwd, encoding: 'utf8' },
    ).trim();

  it(
    'is true only for a local tag at HEAD that origin has as the same tag object',
    () => {
      const dir = scratchRepo();
      const origin = mkdtempSync(path.join(tmpdir(), 'ctxlint-release-origin-'));
      tmpDirs.push(origin);
      git(origin, 'init', '-q', '--bare');
      git(dir, 'remote', 'add', 'origin', origin);
      git(dir, 'push', '-q', 'origin', 'main');

      expect(pushedAtHead(dir), 'no tag').toBe('no');
      git(dir, 'tag', '-a', 'v0.2.0', '-m', 'v0.2.0');
      expect(pushedAtHead(dir), 'tagged, not pushed').toBe('no');
      git(dir, 'push', '-q', 'origin', 'refs/tags/v0.2.0');
      expect(pushedAtHead(dir), 'tagged and pushed').toBe('yes');

      // origin/main moving on does not change the answer: the tag still names HEAD.
      const other = mkdtempSync(path.join(tmpdir(), 'ctxlint-release-clone-'));
      tmpDirs.push(other);
      git(other, 'clone', '-q', '-b', 'main', origin, '.');
      git(other, 'config', 'user.email', 'test@example.invalid');
      git(other, 'config', 'user.name', 'test');
      git(other, 'config', 'commit.gpgsign', 'false');
      git(other, 'commit', '-q', '--allow-empty', '-m', 'later');
      git(other, 'push', '-q', 'origin', 'main');
      expect(pushedAtHead(dir), 'origin/main ahead').toBe('yes');

      // A different local tag object at the same commit is drift, not "pushed".
      git(dir, 'tag', '-d', 'v0.2.0');
      git(dir, 'tag', '-a', 'v0.2.0', '-m', 'v0.2.0 again');
      expect(pushedAtHead(dir), 'local tag object differs').toBe('no');

      // HEAD off the tag.
      git(dir, 'tag', '-d', 'v0.2.0');
      git(dir, 'fetch', '-q', 'origin', 'tag', 'v0.2.0');
      expect(pushedAtHead(dir), 'restored').toBe('yes');
      git(dir, 'commit', '-q', '--allow-empty', '-m', 'after the tag');
      expect(pushedAtHead(dir), 'HEAD moved').toBe('no');
    },
    BASH_TIMEOUT_MS,
  );
});
