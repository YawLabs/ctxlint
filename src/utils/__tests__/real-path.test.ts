import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { realPath } from '../real-path.js';

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-realpath-')));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('realPath', () => {
  it('returns the canonical path of an existing file', () => {
    const file = path.join(tmp, 'a.md');
    fs.writeFileSync(file, 'x');
    expect(realPath(file)).toBe(file);
  });

  it('returns null for a missing path', () => {
    expect(realPath(path.join(tmp, 'missing.md'))).toBeNull();
  });

  it('sees through a symlinked directory', (ctx) => {
    fs.mkdirSync(path.join(tmp, 'real'));
    fs.writeFileSync(path.join(tmp, 'real', 'a.md'), 'x');
    try {
      fs.symlinkSync(
        path.join(tmp, 'real'),
        path.join(tmp, 'link'),
        process.platform === 'win32' ? 'junction' : 'dir',
      );
    } catch {
      return ctx.skip();
    }
    expect(realPath(path.join(tmp, 'link', 'a.md'))).toBe(path.join(tmp, 'real', 'a.md'));
  });
});
