import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error scripts/lib is plain JS with no type declarations
import { atLeast, compareVersions, parseVersion } from '../../scripts/lib/semver.mjs';
// @ts-expect-error scripts/lib is plain JS with no type declarations
import { isMainModule } from '../../scripts/lib/main-module.mjs';
import {
  applyCountsToSpec,
  specCountHeaders,
  // @ts-expect-error scripts are plain JS with no type declarations
} from '../../scripts/generate-catalog-prose.mjs';

// The shared helpers in scripts/lib. The launcher's own copies are held to
// these in launcher.test.ts; the floor checkers are covered through their
// CLIs in oam-floor.test.ts and yaw-mcp-floor.test.ts.
const ROOT = path.resolve(__dirname, '../..');

const tmpDirs: string[] = [];
afterEach(() => {
  for (const d of tmpDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('scripts/lib/semver.mjs', () => {
  it('parses X.Y.Z only from the start of the text', () => {
    expect(parseVersion('v0.20.2')).toEqual([0, 20, 2]);
    expect(parseVersion(' 1.2.3-rc.1\n')).toEqual([1, 2, 3]);
    expect(parseVersion('oam 0.20.2')).toBeNull();
    expect(parseVersion('')).toBeNull();
  });

  it('compares numerically, not as text', () => {
    expect(compareVersions([0, 100, 0], [0, 21, 0])).toBe(1);
    expect(compareVersions([0, 20, 2], [0, 20, 2])).toBe(0);
    expect(compareVersions([0, 9, 9], [1, 0, 0])).toBe(-1);
    expect(atLeast([0, 20, 2], [0, 20, 2])).toBe(true);
    expect(atLeast([0, 20, 1], [0, 20, 2])).toBe(false);
    expect(atLeast(null, [0, 0, 0])).toBe(false);
  });
});

describe('scripts/lib/main-module.mjs', () => {
  it('answers true through a junction or symlink, and false for another file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-main-module-'));
    tmpDirs.push(dir);
    const file = path.join(dir, 'a.mjs');
    fs.writeFileSync(file, '');
    const link = path.join(dir, 'linked');
    fs.symlinkSync(dir, link, process.platform === 'win32' ? 'junction' : 'dir');
    const url = pathToFileURL(fs.realpathSync(file)).href;
    expect(isMainModule(path.join(link, 'a.mjs'), url)).toBe(true);
    expect(isMainModule(path.join(dir, 'b.mjs'), url)).toBe(false);
    expect(isMainModule(undefined, url)).toBe(false);
  });

  // generate-catalog-prose.mjs compared argv[1] with its own path as raw
  // strings, so run through a junctioned checkout its main() never ran and
  // `--check` exited 0 having checked nothing.
  it('makes generate-catalog-prose --check run through a junctioned checkout', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-junction-'));
    tmpDirs.push(dir);
    const link = path.join(dir, 'checkout');
    fs.symlinkSync(ROOT, link, process.platform === 'win32' ? 'junction' : 'dir');
    const stdout = execFileSync(
      process.execPath,
      [path.join(link, 'scripts', 'generate-catalog-prose.mjs'), '--check'],
      { cwd: link, encoding: 'utf8' },
    );
    expect(stdout).toContain('Catalog-derived prose is in sync.');
  });
  // verify-oam-floor.mjs called main() unconditionally, so importing it (for a
  // helper, or from a test) launched oam. Every script with a main() gates it.
  it('every script that defines main() runs it only behind isMainModule', () => {
    const scripts = fs.readdirSync(path.join(ROOT, 'scripts')).filter((f) => f.endsWith('.mjs'));
    const withMain = scripts.filter((f) =>
      /^(?:async )?function main\(/m.test(fs.readFileSync(path.join(ROOT, 'scripts', f), 'utf8')),
    );
    expect(withMain).toContain('verify-oam-floor.mjs');
    for (const f of withMain) {
      const src = fs.readFileSync(path.join(ROOT, 'scripts', f), 'utf8');
      expect(src, f).toMatch(/^if \(isMainModule\(process\.argv\[1\], import\.meta\.url\)\) \{$/m);
      expect(src, f).not.toMatch(/^(?:await )?main\(\);?$/m);
    }
  });
});

describe('scripts/generate-catalog-prose.mjs total-header guard', () => {
  // A multi-category spec states its total with "organized into"; an "N rules
  // in M categories" sentence beside it is a subset count. It used to be
  // rewritten to the catalog total (and then passed --check forever).
  const body =
    '- 43 lint rules organized into 12 categories\n\n' +
    'The security family: 6 rules in 2 categories.\n';

  it('rewrites the total header but leaves a subset sentence alone', () => {
    expect(applyCountsToSpec(body, 44, ['a', 'b', 'c'])).toBe(
      '- 44 lint rules organized into 3 categories\n\n' +
        'The security family: 6 rules in 2 categories.\n',
    );
  });

  it('specCountHeaders does not report the subset sentence as a header', () => {
    expect(specCountHeaders(body)).toEqual([{ rules: 43, categories: 12 }]);
  });

  it('still treats "in N categories" as the total in a spec with no "organized into" header', () => {
    expect(applyCountsToSpec('13 rules in 1 category (`session`)', 14, ['session'])).toBe(
      '14 rules in 1 category (`session`)',
    );
    expect(specCountHeaders('13 rules in 1 category')).toEqual([{ rules: 13, categories: 1 }]);
  });
});
