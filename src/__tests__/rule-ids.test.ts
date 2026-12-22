import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const SCRIPT = path.join(ROOT, 'scripts', 'generate-rule-ids.mjs');

const CATALOG_FILES = [
  'context-lint-rules.json',
  'mcp-config-lint-rules.json',
  'agent-session-lint-rules.json',
  'agent-skill-lint-rules.json',
];

// One rule per catalog; session/missing-secret exercises the alias table so
// the emitted union contains the implementation-namespaced ID.
const CATALOG_RULES: Record<string, string[]> = {
  'context-lint-rules.json': ['paths/not-found'],
  'mcp-config-lint-rules.json': ['mcp-schema/invalid-json'],
  'agent-session-lint-rules.json': ['session/missing-secret'],
  'agent-skill-lint-rules.json': ['skill/orphaned'],
};

describe('scripts/generate-rule-ids.mjs', () => {
  const tmpDirs: string[] = [];
  afterEach(() => {
    for (const d of tmpDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  function mkTmp(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-rule-ids-'));
    tmpDirs.push(dir);
    return dir;
  }

  /**
   * A scratch repo holding a copy of the generator and the four catalog files
   * it reads. ROOT is derived from the script's own location, so the copy in
   * <dir>/scripts reads <dir>/*.json, exactly as the real repo does.
   */
  function scratchRepo(
    opts: {
      rules?: Record<string, string[]>;
      generated?: string;
      generatedIsDir?: boolean;
    } = {},
  ): string {
    const dir = mkTmp();
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.mkdirSync(path.join(dir, 'src', 'core'), { recursive: true });
    fs.copyFileSync(SCRIPT, path.join(dir, 'scripts', 'generate-rule-ids.mjs'));
    fs.copyFileSync(
      path.join(ROOT, 'scripts', 'generate-catalog-prose.mjs'),
      path.join(dir, 'scripts', 'generate-catalog-prose.mjs'),
    );
    fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), {
      recursive: true,
    });
    for (const file of CATALOG_FILES) {
      const ids = opts.rules?.[file] ?? CATALOG_RULES[file];
      fs.writeFileSync(path.join(dir, file), JSON.stringify({ rules: ids.map((id) => ({ id })) }));
    }
    const generatedPath = path.join(dir, 'src', 'core', 'rule-ids.generated.ts');
    if (opts.generatedIsDir) {
      fs.mkdirSync(generatedPath);
    } else if (opts.generated !== undefined) {
      fs.writeFileSync(generatedPath, opts.generated);
    }
    return dir;
  }

  function runCli(dir: string, args: string[] = []) {
    const script = path.join(dir, 'scripts', 'generate-rule-ids.mjs');
    try {
      const stdout = execFileSync(process.execPath, [script, ...args], {
        cwd: dir,
        encoding: 'utf-8',
        stdio: 'pipe',
      });
      return { status: 0, stdout, stderr: '' };
    } catch (err: any) {
      return {
        status: err.status as number,
        stdout: String(err.stdout),
        stderr: String(err.stderr),
      };
    }
  }

  it('package.json generate scripts run both generators', () => {
    // CONTRIBUTING tells contributors to run `pnpm run generate` after a catalog
    // edit; a prose-only entry would silently stop regenerating the union.
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
    expect(pkg.scripts.generate).toContain('generate-rule-ids.mjs');
    expect(pkg.scripts['generate:check']).toContain('generate-rule-ids.mjs --check');
  });

  it('checked-in generated union is in sync (--check)', () => {
    // The real repo: main() must actually run and print its verdict, which a
    // silent exit 0 from a skipped main() would not.
    const r = runCli(ROOT, ['--check']);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('Rule ID union is in sync.');
  });

  it('--check exits 1 on a drifted file, names it, and leaves it unwritten', () => {
    const dir = scratchRepo({ generated: '// stale\n' });
    const r = runCli(dir, ['--check']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('out of sync');
    expect(r.stderr).toContain('rule-ids.generated.ts');
    expect(r.stdout).toBe('');
    expect(fs.readFileSync(path.join(dir, 'src', 'core', 'rule-ids.generated.ts'), 'utf-8')).toBe(
      '// stale\n',
    );
  });

  it('write mode regenerates a drifted file and is idempotent', async () => {
    const dir = scratchRepo({ generated: '// stale\n' });
    const generatedPath = path.join(dir, 'src', 'core', 'rule-ids.generated.ts');

    const first = runCli(dir);
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout).toContain('regenerated');
    const content = fs.readFileSync(generatedPath, 'utf-8');
    // The generated file is the exact renderRuleIdsFile() text for this tree.
    const mod = await import(
      pathToFileURL(path.join(dir, 'scripts', 'generate-rule-ids.mjs')).href
    );
    expect(content).toBe(mod.renderRuleIdsFile());
    expect(content).toContain("'session-missing-secret/missing-secret'");
    expect(content).toContain("'session/missing-secret'");

    const check = runCli(dir, ['--check']);
    expect(check.status, check.stderr).toBe(0);
    expect(check.stdout).toContain('Rule ID union is in sync.');

    // A second write run changes nothing and reports in sync.
    const again = runCli(dir);
    expect(again.status, again.stderr).toBe(0);
    expect(again.stdout).toContain('Rule ID union is in sync.');
    expect(fs.readFileSync(generatedPath, 'utf-8')).toBe(content);
  });

  it('a missing generated file is reported as drift (exit 1), not a stack trace', () => {
    const dir = scratchRepo();
    const r = runCli(dir, ['--check']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('out of sync');
    expect(r.stderr).toContain('rule-ids.generated.ts');
    expect(r.stderr).not.toMatch(/ENOENT|at .*generate-rule-ids/);
  });

  it('a non-ENOENT read error propagates instead of reading as out-of-sync', () => {
    const dir = scratchRepo({ generatedIsDir: true });
    const r = runCli(dir, ['--check']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/EISDIR|EACCES|EPERM/);
    expect(r.stderr).not.toContain('out of sync');
  });

  it('rejects a malformed rule ID in a catalog and writes nothing', () => {
    const dir = scratchRepo({
      rules: { 'context-lint-rules.json': ["paths/bad'quote"] },
    });
    const r = runCli(dir);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('does not match');
    expect(r.stderr).toContain("paths/bad'quote");
    expect(fs.existsSync(path.join(dir, 'src', 'core', 'rule-ids.generated.ts'))).toBe(false);
  });

  it('runs when invoked through a junctioned or symlinked checkout', () => {
    const dir = scratchRepo({ generated: '// stale\n' });
    const link = path.join(mkTmp(), 'linked-checkout');
    fs.symlinkSync(dir, link, process.platform === 'win32' ? 'junction' : 'dir');

    const drifted = runCli(link, ['--check']);
    expect(drifted.status).toBe(1);
    expect(drifted.stderr).toContain('out of sync');

    const wrote = runCli(link);
    expect(wrote.status, wrote.stderr).toBe(0);

    const synced = runCli(link, ['--check']);
    expect(synced.status, synced.stderr).toBe(0);
    expect(synced.stdout).toContain('Rule ID union is in sync.');
  });
});
