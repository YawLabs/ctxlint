import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { PLACEHOLDER_NAME, readUtf8BuildFile } from '../jvm-shared.js';

describe('readUtf8BuildFile', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-jvm-shared-'));
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const write = (name: string, data: string | Buffer): string => {
    const file = path.join(tmp, name);
    fs.writeFileSync(file, data);
    return file;
  };

  it('returns UTF-8 text as is', () => {
    expect(readUtf8BuildFile(write('settings.gradle', "include 'app'\n"))).toBe("include 'app'\n");
  });

  it('strips a UTF-8 BOM', () => {
    expect(readUtf8BuildFile(write('pom.xml', '\uFEFF<project/>'))).toBe('<project/>');
  });

  // Read as UTF-8, a UTF-16 file lexes to no include at all; the throw makes
  // the build "unknowable" instead of "has no projects".
  it('throws on UTF-16, with or without a BOM', () => {
    const le = write('le.gradle', Buffer.from('\uFEFFinclude', 'utf16le'));
    const bare = write('bare.gradle', Buffer.from('include', 'utf16le'));
    expect(() => readUtf8BuildFile(le)).toThrow(/is not UTF-8/);
    expect(() => readUtf8BuildFile(bare)).toThrow(/is not UTF-8/);
  });

  it('throws when the file is missing', () => {
    expect(() => readUtf8BuildFile(path.join(tmp, 'absent.gradle'))).toThrow();
  });
});

describe('PLACEHOLDER_NAME', () => {
  it.each([
    'module',
    'module-name',
    'moduleName',
    'project_path',
    'subproject',
    'feature-id',
    'my-module',
    'my-feature-impl',
    'example-module',
    'sample-project',
    'my-app',
    'my-service',
    'your-module',
    'some-lib',
    'foo',
    'xxx',
  ])('treats %s as a placeholder', (name) => {
    expect(PLACEHOLDER_NAME.test(name)).toBe(true);
  });

  // A my-/sample-/example- prefix on its own is a real module name in plenty
  // of builds; only the prefix on a generic noun is a stand-in.
  it.each([
    'sample-service',
    'sample-app',
    'example-android',
    'examples',
    'my-api',
    'my-app-backend',
    'myapp',
    'core',
    'modules',
    'feature-flags-core',
  ])('checks %s as a real name', (name) => {
    expect(PLACEHOLDER_NAME.test(name)).toBe(false);
  });
});
