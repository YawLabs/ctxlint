import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { contextScanOptions, resolveWithinRoot } from '../server.js';
import { scanForContextFiles } from '../../core/scanner.js';
import { loadConfig } from '../../core/config.js';

// In-process unit tests for server.ts helpers. server.test.ts spawns the
// built dist/index.js; these exercise the source directly.

let tmp: string;
let root: string;
let outside: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-srv-')));
  root = path.join(tmp, 'root');
  outside = path.join(tmp, 'outside');
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'x');
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A directory link: a junction on Windows (no privilege needed), a symlink elsewhere. */
function linkDir(target: string, at: string): boolean {
  try {
    fs.symlinkSync(target, at, process.platform === 'win32' ? 'junction' : 'dir');
    return true;
  } catch {
    return false;
  }
}

describe('resolveWithinRoot', () => {
  it('accepts in-root paths, existing or not', () => {
    fs.writeFileSync(path.join(root, 'a.md'), 'x');
    expect(resolveWithinRoot('a.md', root)).toBe(path.join(root, 'a.md'));
    expect(resolveWithinRoot('missing/deep/b.md', root)).toBe(
      path.join(root, 'missing', 'deep', 'b.md'),
    );
  });

  it('rejects lexical escapes', () => {
    expect(() => resolveWithinRoot('../outside/secret.txt', root)).toThrow(/escapes/);
  });

  it('rejects a path through an in-root link that points outside the root', () => {
    if (!linkDir(outside, path.join(root, 'link'))) return; // links unavailable here
    expect(() => resolveWithinRoot('link/secret.txt', root)).toThrow(/escapes/);
    // A missing file behind the link must not answer "does not exist" either.
    expect(() => resolveWithinRoot('link/nope.txt', root)).toThrow(/escapes/);
  });

  it('accepts an in-root link that points inside the root', () => {
    fs.mkdirSync(path.join(root, 'real'));
    fs.writeFileSync(path.join(root, 'real', 'f.md'), 'x');
    if (!linkDir(path.join(root, 'real'), path.join(root, 'alias'))) return;
    expect(resolveWithinRoot('alias/f.md', root)).toBe(path.join(root, 'alias', 'f.md'));
  });
});

describe('contextScanOptions', () => {
  it('makes the token report honour .ctxlintrc exclude and contextFiles', async () => {
    fs.writeFileSync(path.join(root, 'CLAUDE.md'), '# hi\n');
    fs.writeFileSync(path.join(root, 'AGENTS.md'), '# hi\n');
    fs.writeFileSync(path.join(root, 'DOCS.md'), '# hi\n');
    fs.writeFileSync(
      path.join(root, '.ctxlintrc'),
      JSON.stringify({ exclude: ['AGENTS.md'], contextFiles: ['DOCS.md'] }),
    );
    const found = await scanForContextFiles(root, contextScanOptions(loadConfig(root)));
    expect(found.map((f) => f.relativePath).sort()).toEqual(['CLAUDE.md', 'DOCS.md']);
  });
});
