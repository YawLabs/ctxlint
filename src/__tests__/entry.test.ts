import { describe, it, expect } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { VERSION } from '../version.js';
import { VALUE_OPTIONS } from '../utils/cli-options.js';

const CLI = path.resolve(__dirname, '../../dist/index.js');
const FIXTURES = path.resolve(__dirname, '../../fixtures');
const PKG = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf-8'));

function run(args: string[]): { stdout: string; stderr: string; exitCode: number } {
  try {
    const stdout = execFileSync('node', [CLI, ...args], {
      encoding: 'utf-8',
      // 60s to match vitest.config.ts's Windows testTimeout. This inner
      // ceiling was left at 15s when that was raised, so a real `node`
      // spawn on a contended Windows box was killed at 15s and surfaced
      // as ETIMEDOUT / exitCode 1 -- a load artifact indistinguishable
      // from a genuine failure. The outer testTimeout still catches a
      // true hang.
      timeout: 60000,
    });
    return { stdout, stderr: '', exitCode: 0 };
  } catch (err: any) {
    return { stdout: err.stdout || '', stderr: err.stderr || '', exitCode: err.status ?? 1 };
  }
}

describe('entry point routing (index.ts)', () => {
  // Send a real MCP initialize request over stdio and require the server's own
  // answer: closing stdin right after makes the server exit, so the spawn
  // returns instead of waiting on the timeout.
  function mcpInitialize(args: string[]): any {
    const init = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'entry-test', version: '1.0' },
      },
    };
    let stdout: string;
    try {
      stdout = execFileSync('node', [CLI, ...args], {
        encoding: 'utf-8',
        input: JSON.stringify(init) + '\n',
        timeout: 60000,
      });
    } catch (err: any) {
      stdout = err.stdout || '';
    }
    for (const line of stdout.split('\n')) {
      try {
        const msg = JSON.parse(line);
        if (msg.id === 1) return msg;
      } catch {
        continue;
      }
    }
    return undefined;
  }

  it('--mcp-server flag launches MCP server (answers initialize over stdio)', () => {
    expect(mcpInitialize(['--mcp-server'])?.result?.serverInfo?.name).toBe('ctxlint');
  });

  it('`serve` subcommand launches MCP server (alias for --mcp-server)', () => {
    expect(mcpInitialize(['serve'])?.result?.serverInfo?.name).toBe('ctxlint');
  });

  it('without --mcp-server runs the CLI linter', () => {
    const { stdout, exitCode } = run([path.join(FIXTURES, 'healthy-project')]);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('CLAUDE.md');
  });

  // A mode flag counts only as a standalone option: here "--lsp" is the
  // VALUE of --checks, so the CLI runs and rejects it as a check name rather
  // than an LSP server starting and waiting on stdin.
  it('a mode flag given as an option value does not switch modes', () => {
    const { stderr, exitCode } = run(['--checks', '--lsp']);
    expect(exitCode).toBe(2);
    expect(stderr).toContain('unknown check name in --checks: --lsp');

    const mcp = run(['--ignore', '--mcp-server']);
    expect(mcp.exitCode).toBe(2);
    expect(mcp.stderr).toContain('unknown check name in --ignore: --mcp-server');
  });

  it('serve --help prints usage instead of starting the server', () => {
    const { stdout, exitCode } = run(['serve', '--help']);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('Usage: ctxlint serve');
    expect(stdout).toContain('ctxlint ./serve');
  });

  // Matches `--mcp-server --version`: the version, not the usage text.
  it('serve -V / --version prints the version', () => {
    for (const flag of ['-V', '--version']) {
      const { stdout, exitCode } = run(['serve', flag]);
      expect(exitCode).toBe(0);
      expect(stdout.trim()).toBe(VERSION);
    }
  });

  it('--help alongside a server flag prints the CLI help', () => {
    for (const flag of ['--lsp', '--mcp-server']) {
      const { stdout, exitCode } = run([flag, '--help']);
      expect(exitCode).toBe(0);
      expect(stdout).toContain('Usage: ctxlint');
      expect(stdout).toContain('--strict');
    }
  });

  // index.ts routes before commander loads, so it keeps a list of the
  // value-taking options (shared with cli.ts's hook parser via
  // utils/cli-options.ts). Every `--x <value>` option --help shows must be on
  // it, or `--that-option --lsp` would start the LSP server again.
  it("the shared value-option list matches the CLI's value-taking options", () => {
    const { stdout } = run(['--help']);
    const fromHelp = [...stdout.matchAll(/^ {2}(--[a-z-]+) <[a-z]+>/gm)].map((m) => m[1]).sort();
    expect(fromHelp.length).toBeGreaterThan(0);
    expect([...VALUE_OPTIONS].sort()).toEqual(fromHelp);
    // Both consumers import the one list rather than keeping a copy.
    for (const file of ['../index.ts', '../cli.ts']) {
      const source = fs.readFileSync(path.resolve(__dirname, file), 'utf-8');
      expect(source).toContain("import { VALUE_OPTIONS } from './utils/cli-options.js';");
      expect(source).not.toMatch(/const VALUE_OPTIONS\b/);
    }
  });
});

describe('CLI --watch', () => {
  // Spawned (not execFileSync): watch mode never exits on its own.
  function startWatch(args: string[]) {
    const child = spawn('node', [CLI, ...args], { stdio: 'pipe' });
    const out = { stdout: '', stderr: '', exited: false as boolean, code: null as number | null };
    child.stdout.on('data', (d: Buffer) => (out.stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => (out.stderr += d.toString()));
    child.on('exit', (code) => {
      out.exited = true;
      out.code = code;
    });
    return { child, out };
  }

  async function until(pred: () => boolean, what: string, ms = 30000): Promise<void> {
    const deadline = Date.now() + ms;
    while (!pred()) {
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  // With no context files the run printed the JSON twice, then the watch
  // banner on stdout, then exited 0 because no file watcher could be opened.
  // It must print one document, keep the banner off stdout, stay alive, and
  // pick up a context file created later -- here a nested one the old
  // hand-kept list of root files could never have seen.
  it('with no context files: one JSON document, banner on stderr, stays alive, sees new nested files', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-watch-'));
    const { child, out } = startWatch([dir, '--watch', '--format', 'json']);
    try {
      await until(() => out.stderr.includes('Watching for changes') || out.exited, 'banner');
      expect(out.exited).toBe(false);
      expect(out.stdout).not.toContain('Watching for changes');
      expect(JSON.parse(out.stdout).files).toEqual([]);

      // Let the watcher settle before the first write so the event is not lost.
      await new Promise((r) => setTimeout(r, 1000));
      const before = out.stdout.length;
      fs.mkdirSync(path.join(dir, 'pkg'));
      fs.writeFileSync(path.join(dir, 'pkg', 'CLAUDE.md'), '# Nested\n');
      await until(() => {
        const tail = out.stdout.slice(before);
        return tail.includes('pkg/CLAUDE.md') && tail.trimEnd().endsWith('}');
      }, 'rerun output');
      const rerun = JSON.parse(out.stdout.slice(before));
      expect(rerun.files.map((f: { path: string }) => f.path)).toEqual(['pkg/CLAUDE.md']);
      expect(out.exited).toBe(false);
    } finally {
      if (!out.exited) {
        const exited = new Promise((r) => child.once('exit', r));
        child.kill();
        await exited;
      }
      // Windows can hold the just-released watch handle briefly.
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }, 90000);

  // The scanner never returns .claude/settings.json or workflow files, but
  // hook-coverage and ci-coverage read them: editing one must re-lint.
  it('re-lints when .claude/settings.json or a workflow changes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-watch-'));
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# Project\n');
    fs.mkdirSync(path.join(dir, '.claude'));
    fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), '{"hooks":{}}\n');
    const { child, out } = startWatch([dir, '--watch', '--format', 'json']);
    const docs = () => out.stdout.split(/\n(?=\{)/).filter((s) => s.trim()).length;
    try {
      await until(() => out.stderr.includes('Watching for changes') || out.exited, 'banner');
      expect(out.exited).toBe(false);
      expect(docs()).toBe(1);

      await new Promise((r) => setTimeout(r, 1000));
      const before = out.stdout.length;
      fs.writeFileSync(
        path.join(dir, '.claude', 'settings.json'),
        JSON.stringify({
          hooks: {
            PreToolUse: [{ hooks: [{ type: 'command', command: 'bash .claude/hooks/gone.sh' }] }],
          },
        }),
      );
      await until(() => {
        const tail = out.stdout.slice(before);
        return tail.includes('dead-hook') && tail.trimEnd().endsWith('}');
      }, 'settings.json rerun');
      expect(JSON.parse(out.stdout.slice(before)).files.length).toBeGreaterThan(0);

      const beforeWf = out.stdout.length;
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.github', 'workflows', 'release.yml'),
        'on: push\njobs:\n  publish:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm publish\n',
      );
      await until(() => {
        const tail = out.stdout.slice(beforeWf);
        return tail.trimEnd().endsWith('}') && tail.includes('"files"');
      }, 'workflow rerun');
      expect(out.exited).toBe(false);
    } finally {
      if (!out.exited) {
        const exited = new Promise((r) => child.once('exit', r));
        child.kill();
        await exited;
      }
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }, 120000);
});

describe('CLI --mcp flag (config linting, not server)', () => {
  it('--mcp-only runs MCP config checks and finds issues', () => {
    const { stdout } = run([
      path.join(FIXTURES, 'mcp-configs', 'wrong-root-key'),
      '--format',
      'json',
      '--mcp-only',
    ]);
    const parsed = JSON.parse(stdout);
    expect(parsed.files.length).toBeGreaterThan(0);
    expect(parsed.summary.errors).toBeGreaterThan(0);
  });

  it('--mcp adds MCP checks alongside context file checks', () => {
    const { stdout } = run([
      path.join(FIXTURES, 'mcp-configs', 'hardcoded-secrets'),
      '--format',
      'json',
      '--mcp',
    ]);
    const parsed = JSON.parse(stdout);
    // The project's .mcp.json is linted, and by the MCP checks: --mcp adds
    // them on top of the context checks rather than being ignored.
    const mcpFile = parsed.files.find((f: { path: string }) => f.path === '.mcp.json');
    expect(mcpFile).toBeDefined();
    expect(mcpFile.issues.map((i: { check: string }) => i.check)).toContain('mcp-security');
  });
});

describe('CLI help and version', () => {
  it('--help shows all flags including --mcp-server', () => {
    const { stdout } = run(['--help']);
    expect(stdout).toContain('--mcp-server');
    expect(stdout).toContain('--mcp-only');
    expect(stdout).toContain('--mcp-global');
    // Its own row: a bare toContain('--mcp') is satisfied by --mcp-server.
    expect(stdout).toMatch(/^ {2}--mcp {2,}\S/m);
    expect(stdout).toContain('--strict');
    expect(stdout).toContain('--fix');
    expect(stdout).toContain('--format');
  });

  // A default that commander also renders printed "(default: 2) (default: "2")".
  it('--help prints each default once', () => {
    const { stdout } = run(['--help']);
    const depthRow = stdout.split('\n').find((l) => l.trimStart().startsWith('--depth'));
    expect(depthRow).toBeDefined();
    expect(depthRow!.match(/\(default:/g)).toHaveLength(1);
  });

  it('--help description mentions MCP', () => {
    const { stdout } = run(['--help']);
    expect(stdout).toContain('MCP server configs');
  });

  it('--version outputs the correct version', () => {
    const { stdout } = run(['--version']);
    expect(stdout.trim()).toBe(VERSION);
  });

  // The README Options block reads as a transcript of --help, and drifted from
  // it: --lsp and --no-ignore-file were missing, and `serve` from Commands
  // (#64). Compared as sets of flag and command names, since the README wording
  // and wrapping are its own. `serve` is the one README-only command: index.ts
  // routes it before commander, so --help cannot list it.
  it('README Options block lists every flag and command --help does', () => {
    const { stdout } = run(['--help']);
    const readme = fs.readFileSync(path.resolve(__dirname, '../../README.md'), 'utf-8');
    const block = readme.match(/\n## Options\n+```\n([\s\S]*?)\n```/)?.[1];
    expect(block).toBeDefined();

    // Flags: the long name at the start of each option row, e.g. `  -V, --version`.
    const flags = (text: string) =>
      [...text.matchAll(/^ {2}(?:-\w, )?(--[a-z][a-z-]*)/gm)].map((m) => m[1]).sort();
    // Commands: the first word of each row under `Commands:`.
    const commands = (text: string) =>
      (text.split(/^Commands:\n/m)[1] ?? '')
        .split('\n')
        .map((l) => l.match(/^ {2}([a-z][a-z-]*)\b/)?.[1])
        .filter((c): c is string => c !== undefined)
        .sort();

    const helpFlags = flags(stdout.split(/^Commands:$/m)[0]);
    expect(helpFlags).toContain('--lsp');
    expect(flags(block!.split(/^Commands:$/m)[0])).toEqual(helpFlags);

    const helpCommands = commands(stdout);
    expect(helpCommands).toContain('init');
    expect(commands(block!)).toEqual([...new Set([...helpCommands, 'serve'])].sort());
  });
});

describe('package.json consistency', () => {
  // NOT `PKG.version === VERSION`: under vitest (unbundled) VERSION is read
  // from the same package.json PKG was parsed from, so that comparison can
  // never fail. server.json's two version fields are independently written
  // (release.sh step 4 syncs them), so drift there is a real failure mode --
  // a mismatched manifest publishes an MCP Registry entry pointing at the
  // wrong npm version.
  it('server.json versions match package.json', () => {
    const serverJson = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../server.json'), 'utf-8'),
    );
    expect(serverJson.version).toBe(PKG.version);
    expect(serverJson.packages[0].version).toBe(PKG.version);
  });

  // Same failure mode, and release.sh step 4 syncs these too (through
  // scripts/sync-version-refs.mjs). The README pins went unsynced from v0.9.10
  // until a hand bump to v0.25.0, which was stale again by 0.25.3 (#63).
  // Line-exact rather than toContain, so a matching version string elsewhere
  // in the file cannot satisfy it; independent of the script's own patterns,
  // which version-refs.test.ts covers.
  it('pre-commit hook entry and README pins match package.json', () => {
    const hooks = fs
      .readFileSync(path.resolve(__dirname, '../../.pre-commit-hooks.yaml'), 'utf-8')
      .split(/\r?\n/);
    expect(hooks.filter((l) => l.trim().startsWith('entry:')).map((l) => l.trim())).toEqual([
      `entry: npx --yes @yawlabs/ctxlint@${PKG.version} --strict`,
    ]);

    const readme = fs
      .readFileSync(path.resolve(__dirname, '../../README.md'), 'utf-8')
      .split(/\r?\n/);
    const repoLine = readme.findIndex(
      (l) => l.trim() === '- repo: https://github.com/yawlabs/ctxlint',
    );
    expect(repoLine).toBeGreaterThanOrEqual(0);
    expect(readme[repoLine + 1].trim()).toBe(`rev: v${PKG.version}`);
    expect(readme.filter((l) => /^ctxlint v\d/.test(l))).toEqual([`ctxlint v${PKG.version}`]);
  });

  // dist/index.js is a self-executing CLI dispatcher: it reads process.argv
  // at module top level and runs the linter (or MCP server) unconditionally,
  // exporting nothing. A "main" or "." export would make
  // `import '@yawlabs/ctxlint'` lint the host's argv/cwd and process.exit()
  // the importer. This is a CLI-only package -- bin is the public surface,
  // and a bare import must fail to RESOLVE (loud) rather than execute.
  it('does not expose an importable "." entry (CLI-only package)', () => {
    expect(PKG.main).toBeUndefined();
    expect(PKG.types).toBeUndefined();
    expect(PKG.exports['.']).toBeUndefined();
    expect(PKG.exports['./package.json']).toBe('./package.json');
    // bin points at the oam runtime launcher, not straight at the CLI. The
    // launcher prefers oam (https://oamjs.org) and falls back to running
    // dist/index.js in its own process, so the public surface is unchanged --
    // but it MUST stay a bin entry rather than becoming an export, which is
    // what the assertions above pin. Both files ship: see the "files" check.
    expect(PKG.bin.ctxlint).toBe('bin/ctxlint.mjs');
    expect(PKG.files).toContain('bin/ctxlint.mjs');
    expect(PKG.files).toContain('dist/index.js');
  });

  it('bare-specifier import fails to resolve instead of executing the CLI', () => {
    const req = createRequire(__filename);
    // Positive control: self-reference resolution is active (the "exports"
    // field enables it), so the failure below is the missing "." entry, not
    // a missing-node_modules artifact.
    expect(() => req.resolve('@yawlabs/ctxlint/package.json')).not.toThrow();

    let code: string | undefined;
    try {
      req.resolve('@yawlabs/ctxlint');
    } catch (err: any) {
      code = err.code;
    }
    expect(code).toBe('ERR_PACKAGE_PATH_NOT_EXPORTED');
  });

  it('test scripts build first (CLI tests run against dist)', () => {
    expect(PKG.scripts.pretest).toBe('node build.mjs');
    expect(PKG.scripts['pretest:run']).toBe('node build.mjs');
  });

  it('engines requires Node >=20', () => {
    expect(PKG.engines.node).toBe('>=20');
  });

  it('repository URL uses correct case (YawLabs)', () => {
    expect(PKG.repository.url).toContain('YawLabs/ctxlint');
  });

  it('bugs URL uses correct case', () => {
    expect(PKG.bugs.url).toContain('YawLabs/ctxlint');
  });

  it('description mentions MCP', () => {
    expect(PKG.description).toContain('MCP');
  });

  it('files array includes specs and rule catalogs', () => {
    expect(PKG.files).toContain('CONTEXT_LINT_SPEC.md');
    expect(PKG.files).toContain('MCP_CONFIG_LINT_SPEC.md');
    expect(PKG.files).toContain('context-lint-rules.json');
    expect(PKG.files).toContain('mcp-config-lint-rules.json');
  });

  it('files array includes pre-commit hooks', () => {
    expect(PKG.files).toContain('.pre-commit-hooks.yaml');
  });

  // NOT bundled: tokens.ts loads tiktoken through createRequire, which esbuild
  // leaves as a runtime lookup, and the published tarball ships no
  // node_modules. So an installed ctxlint counts tokens with the chars/4
  // fallback in utils/tokens.ts, not cl100k. Keeping it a devDependency is the
  // deliberate trade (a 5.5 MB wasm encoder for an estimate), but the
  // parenthetical that used to sit here claimed the opposite.
  it('tiktoken is a dev dependency (the published bundle estimates instead)', () => {
    expect(PKG.devDependencies?.tiktoken).toBeDefined();
    expect(PKG.dependencies?.tiktoken).toBeUndefined();
  });

  // Canary for the REPO_ROOT hazard documented at catalog-meta.ts. That module
  // resolves the repo root two levels up from its own file, which is correct
  // for <repo>/src/core/ and WRONG for the published <pkg>/dist/index.js --
  // there it lands on the parent of the installed package. It is safe today
  // only because nothing in the runtime graph imports it, so esbuild drops it.
  //
  // Wiring a catalog reader into the CLI (a `ctxlint rules` subcommand, an
  // --explain flag) would pull it in and break silently: no build error, just
  // a read one directory too high.
  //
  // The MODULE BANNER is the load-bearing marker. esbuild prefixes each
  // bundled module with `// <path>`, so that string appears if and only if
  // catalog-meta is in the graph -- whatever is imported from it.
  //
  // Export names and path literals are NOT sufficient on their own, measured
  // by rebuilding the module under the repo's own esbuild options against
  // three import shapes. Every one ships the broken `resolve(HERE, '..',
  // '..')`, but tree-shaking decides what else survives:
  //
  //   imports              broken resolve   readCatalog   path literals
  //   REPO_ROOT only             yes             no            no
  //   readCatalog only           yes            yes            no
  //   CATALOGS + readCatalog     yes            yes           yes
  //
  // So a literals-only check misses two of the three, and adding
  // `readCatalog` still misses the first. The banner catches all three.
  //
  // Not asserting on `REPO_ROOT`: vendored simple-git puts `IS_REPO_ROOT` in
  // the bundle today, so that substring is a false positive, not a canary.
  it('catalog readers stay out of the shipped bundle', () => {
    const bundle = fs.readFileSync(CLI, 'utf-8');

    // Anti-vacuity guard. The banner marker exists only because build.mjs
    // sets minify:false; under minification every assertion below would pass
    // for the wrong reason and this test would quietly stop gating anything.
    expect(bundle).toContain('// src/core/');

    for (const marker of [
      'src/core/catalog-meta.ts',
      'readCatalog',
      'schemas/ctxlint-catalog.schema.json',
      'agent-session-lint-rules.json',
      'context-lint-rules.json',
    ]) {
      expect(bundle).not.toContain(marker);
    }
  });
});

describe('CLI --depth flag', () => {
  // nested-context's only context file sits at sub/CLAUDE.md (depth 1), so a
  // true root-only scan finds nothing while the default depth finds it. The
  // old `parseInt(...) || 2` coerced --depth 0 to 2, making both runs equal.
  it('--depth 0 scans only the project root (not coerced to the default)', () => {
    const rootOnly = run([
      path.join(FIXTURES, 'nested-context'),
      '--format',
      'json',
      '--depth',
      '0',
    ]);
    expect(rootOnly.exitCode).toBe(0);
    expect(JSON.parse(rootOnly.stdout).files).toEqual([]);

    const defaultDepth = run([path.join(FIXTURES, 'nested-context'), '--format', 'json']);
    expect(JSON.parse(defaultDepth.stdout).files.length).toBeGreaterThan(0);
  });

  // A typo'd depth used to fall back to the default (or clamp a negative to
  // 0), silently scanning a different tree than the one asked for.
  it('a non-integer or negative --depth exits 2 with a message', () => {
    for (const bad of ['abc', '-1', '1.5', '']) {
      const result = run([
        path.join(FIXTURES, 'nested-context'),
        '--format',
        'json',
        `--depth=${bad}`,
      ]);
      expect(result.exitCode, `--depth=${bad}`).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/--depth must be a non-negative integer/);
    }
  });

  it('a --depth above the cap still runs (capped at 10)', () => {
    const result = run([
      path.join(FIXTURES, 'nested-context'),
      '--format',
      'json',
      '--depth',
      '99',
    ]);
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).files.length).toBeGreaterThan(0);
  });
});

describe('CLI --tokens with a machine format', () => {
  // stdout in json / sarif mode carries only the payload; --tokens used to
  // print its text table there instead of the requested document.
  it('--tokens --format json|sarif exits 2 and prints nothing on stdout', () => {
    for (const format of ['json', 'sarif']) {
      const result = run([path.join(FIXTURES, 'nested-context'), '--tokens', '--format', format]);
      expect(result.exitCode, format).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/--tokens .*cannot be combined with --format/);
    }
  });

  it('--tokens with the default text format still prints the token report', () => {
    const result = run([path.join(FIXTURES, 'nested-context'), '--tokens']);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Token Usage Report');
  });
});

describe('repo policy', () => {
  const ROOT = path.resolve(__dirname, '../..');

  // CONTRIBUTING.md spells the pre-commit gate out in several places; two of
  // them dropped the scripts type-check the others (and release.sh) run.
  it('every CONTRIBUTING.md pre-commit command line includes typecheck:scripts', () => {
    const doc = fs.readFileSync(path.join(ROOT, 'CONTRIBUTING.md'), 'utf-8');
    const gateLines = doc.split('\n').filter((l) => l.includes('pnpm run lint &&'));
    expect(gateLines.length).toBeGreaterThanOrEqual(4);
    for (const line of gateLines) expect(line).toContain('pnpm run typecheck:scripts');
  });

  // Org policy: never suggest the web login flow -- it overwrites the
  // automation token in ~/.npmrc with a 2FA-bound session and the next
  // publish EOTPs. The failure-path guidance must point at restoring the
  // automation token instead.
  it('release.sh never suggests npm login', () => {
    const releaseSh = fs.readFileSync(path.join(ROOT, 'release.sh'), 'utf-8');
    expect(releaseSh).not.toMatch(/npm login/);
  });

  // GH Actions script-injection guard: `${{ inputs.* }}` interpolated into a
  // `run:` body becomes part of the shell script verbatim. Inputs must flow
  // through env vars; the only lines allowed to interpolate are the
  // CTXLINT_* env assignments.
  it('action.yml does not interpolate expressions into run scripts', () => {
    const action = fs.readFileSync(path.join(ROOT, 'action.yml'), 'utf-8');
    const interpolatingLines = action.split('\n').filter((l) => l.includes('${{'));
    expect(interpolatingLines.length).toBeGreaterThan(0);
    for (const line of interpolatingLines) {
      expect(line).toMatch(/^\s+CTXLINT_[A-Z_]+: \$\{\{ inputs\./);
    }
  });

  // Org policy (GitHub Actions removed 2026-07): ctxlint runs no CI. release.sh
  // is the sole pipeline. Guard against a workflow being reintroduced without
  // revisiting the local-only release flow (release.sh step 6 would then try to
  // hand the publish back off to CI).
  it('has no GitHub Actions workflows (release.sh is the sole pipeline)', () => {
    const workflowsDir = path.join(ROOT, '.github', 'workflows');
    const present = fs.existsSync(workflowsDir)
      ? fs.readdirSync(workflowsDir).filter((f) => /\.ya?ml$/.test(f))
      : [];
    expect(present).toEqual([]);
  });

  // Nothing-lost guarantee for the removed ci.yml / release.yml: every gate
  // those workflows ran (lint, `tsc --noEmit`, build, the test suite) plus the
  // npm publish must live in release.sh, which now runs on the workstation.
  // The type-check especially -- it was a distinct workflow step release.sh
  // previously lacked, and its loss would be silent (tsc doesn't run under
  // vitest).
  it('release.sh carries every gate the removed workflows ran, and publishes locally', () => {
    const releaseSh = fs.readFileSync(path.join(ROOT, 'release.sh'), 'utf-8');
    expect(releaseSh).toMatch(/pnpm run lint/);
    expect(releaseSh).toMatch(/"\$BIN\/tsc" --noEmit/);
    expect(releaseSh).toMatch(/pnpm run build/);
    expect(releaseSh).toMatch(/pnpm run test:run/);
    // The workstation publish path specifically -- a plain `npm publish --access
    // public` NOT followed by --provenance. Guards against the local branch
    // being removed while the (now dead) CI `--provenance` line lingers.
    expect(releaseSh).toMatch(/npm publish --access public(?! --provenance)/);
  });
});

describe('CLI error paths', () => {
  // A path that does not exist used to print "No context files found." and exit
  // 0 -- byte-identical to a genuinely empty project. A typo'd path in a CI step
  // or pre-commit hook therefore reported success forever.
  it('a nonexistent project path errors with exit 2, not a silent success', () => {
    const missing = path.join(os.tmpdir(), 'ctxlint-definitely-not-a-real-directory-xyz');
    const { stderr, exitCode } = run([missing]);
    expect(exitCode).toBe(2);
    expect(stderr).toContain('is not an existing directory');
  });

  // The control that gives the test above its meaning: an EXISTING empty
  // directory must still be the quiet exit-0 case, so the two are now
  // distinguishable rather than both reading as success.
  it('an existing but empty directory is still a clean exit 0', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-empty-'));
    try {
      const { stdout, exitCode } = run([empty]);
      expect(exitCode).toBe(0);
      expect(stdout).toContain('No context files found');
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });

  // A malformed auto-discovered .ctxlintrc threw past the action handler and
  // printed a raw Node stack trace with internal dist frames. The explicit
  // `--config` path already had the clean console.error + exit 2; this asserts
  // the discovered path now fails identically.
  it('a malformed .ctxlintrc exits 2 with a clean message and no stack trace', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-badcfg-'));
    try {
      fs.writeFileSync(path.join(dir, '.ctxlintrc'), '{ this is not json');
      fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# P\n');
      const { stderr, exitCode } = run([dir]);
      expect(exitCode).toBe(2);
      expect(stderr).toContain('Invalid JSON in');
      // The actual regression: no thrown-exception presentation.
      expect(stderr).not.toContain('dist/index.js:');
      expect(stderr).not.toMatch(/^\s+at /m);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
