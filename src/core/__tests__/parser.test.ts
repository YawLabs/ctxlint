import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { parseContextFile } from '../parser.js';
import type { DiscoveredFile } from '../scanner.js';

const FIXTURES = path.resolve(__dirname, '../../../fixtures');

function makeDiscovered(fixtureName: string, fileName: string): DiscoveredFile {
  return {
    absolutePath: path.join(FIXTURES, fixtureName, fileName),
    relativePath: fileName,
    isSymlink: false,
    type: 'context',
  };
}

describe('parser', () => {
  it('extracts path references', () => {
    const result = parseContextFile(makeDiscovered('broken-paths', 'CLAUDE.md'));
    const paths = result.references.paths.map((p) => p.value);
    expect(paths).toContain('src/auth/middleware.ts');
    expect(paths).toContain('config/database.yml');
    expect(paths).toContain('src/app.ts');
  });

  it('extracts command references', () => {
    const result = parseContextFile(makeDiscovered('wrong-commands', 'AGENTS.md'));
    const commands = result.references.commands.map((c) => c.value);
    expect(commands).toContain('pnpm test');
  });

  it('counts tokens', () => {
    const result = parseContextFile(makeDiscovered('healthy-project', 'CLAUDE.md'));
    expect(result.totalTokens).toBeGreaterThan(0);
    expect(result.totalLines).toBeGreaterThan(0);
  });

  it('parses sections', () => {
    const result = parseContextFile(makeDiscovered('healthy-project', 'CLAUDE.md'));
    expect(result.sections.length).toBeGreaterThan(0);
    expect(result.sections[0].title).toBe('Project');
  });
});

describe('parser BOM handling', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-parser-bom-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('parses sections correctly when the file starts with a UTF-8 BOM', () => {
    const p = path.join(tmpDir, 'CLAUDE.md');
    fs.writeFileSync(p, '﻿# Project\n\nUse `src/main.ts` as the entry.\n');
    const file: DiscoveredFile = {
      absolutePath: p,
      relativePath: 'CLAUDE.md',
      isSymlink: false,
      type: 'context',
    };
    const result = parseContextFile(file);
    expect(result.sections.length).toBeGreaterThan(0);
    expect(result.sections[0].title).toBe('Project');
    const paths = result.references.paths.map((r) => r.value);
    expect(paths).toContain('src/main.ts');
  });

  it('points an inline command column past whitespace inside the backticks', () => {
    const p = path.join(tmpDir, 'CLAUDE.md');
    const line = 'Run `  npm test` and `npm run lint`.';
    fs.writeFileSync(p, `# Project\n\n${line}\n`);
    const result = parseContextFile({
      absolutePath: p,
      relativePath: 'CLAUDE.md',
      isSymlink: false,
      type: 'context',
    });
    const byValue = new Map(result.references.commands.map((c) => [c.value, c]));
    const padded = byValue.get('npm test')!;
    expect(line.slice(padded.column - 1, padded.column - 1 + 'npm test'.length)).toBe('npm test');
    const plain = byValue.get('npm run lint')!;
    expect(line.slice(plain.column - 1, plain.column - 1 + 'npm run lint'.length)).toBe(
      'npm run lint',
    );
  });
});

describe('parser non-source path exclusions', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-parser-skip-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function pathsFor(content: string): string[] {
    const p = path.join(tmpDir, 'CLAUDE.md');
    fs.writeFileSync(p, content);
    const file: DiscoveredFile = {
      absolutePath: p,
      relativePath: 'CLAUDE.md',
      isSymlink: false,
      type: 'context',
    };
    return parseContextFile(file).references.paths.map((r) => r.value);
  }

  it('skips .git/ internals but keeps .github/ workflow paths', () => {
    const paths = pathsFor(
      'Hook lives at .git/hooks/pre-push and CI is .github/workflows/release.yml\n',
    );
    expect(paths).not.toContain('.git/hooks/pre-push');
    expect(paths).toContain('.github/workflows/release.yml');
  });

  it('skips URLs in every common shape but keeps a real path beside them', () => {
    // Exact list: no fragment of any URL (`example.com/docs/guide.md`,
    // `host/pub/file.tar`, ...) may leak out. The path pattern's segment class
    // has no `:`, so a scheme can never start a match, and the host part is
    // never preceded by a delimiter the pattern accepts.
    const paths = pathsFor(
      [
        'See https://example.com/api/v1/users and http://localhost:3000/api/health.',
        'Docs: [guide](https://example.com/docs/guide.md) or <https://x.io/a/b.ts>.',
        'Mirror: `ftp://host/pub/file.tar` -- contact mailto:dev@example.com/x',
        'Entry point: src/real.ts',
      ].join('\n'),
    );
    expect(paths).toEqual(['src/real.ts']);
  });

  it('keeps real paths whose first segment starts like n/a, w/o or i/o', () => {
    const paths = pathsFor('See n/api/handler.ts, w/out/main.go and i/o-utils/read.ts.\n');
    expect(paths).toEqual(['n/api/handler.ts', 'w/out/main.go', 'i/o-utils/read.ts']);
  });

  it('validates a single-star glob rooted at a capitalized top-level dir', () => {
    // Fix D (anchored-glob rescue) must look the first segment up lowercased,
    // like Fix B does, so `Src/*.ts` is treated as rooted at `src`.
    expect(pathsFor('Sources: `Src/*.ts`\n')).toEqual(['Src/*.ts']);
  });

  it('skips macOS .app/ bundle paths (pkill -f argument)', () => {
    const paths = pathsFor('Run `pkill -f yaw.app/Contents/MacOS/yaw` to stop it.\n');
    expect(paths).not.toContain('yaw.app/Contents/MacOS/yaw');
  });
});

describe('parser JVM build-tool command extraction', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-parser-jvm-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function commandsFor(content: string): string[] {
    const p = path.join(tmpDir, 'AGENTS.md');
    fs.writeFileSync(p, content);
    const file: DiscoveredFile = {
      absolutePath: p,
      relativePath: 'AGENTS.md',
      isSymlink: false,
      type: 'context',
    };
    return parseContextFile(file).references.commands.map((r) => r.value);
  }

  it('extracts Gradle and Maven wrappers and tools from inline code and shell fences', () => {
    const commands = commandsFor(
      [
        '- `./gradlew :server:test`',
        '- `gradlew.bat build` and `.\\gradlew.bat check`',
        '- `./mvnw -pl core test` and `mvn verify` and `mvnw.cmd install`',
        '- `mvn.cmd -pl web test`',
        '```bash',
        'gradle :app:run',
        './mvnw -pl web -am package',
        '```',
      ].join('\n'),
    );
    expect(commands).toEqual([
      './gradlew :server:test',
      'gradlew.bat build',
      '.\\gradlew.bat check',
      './mvnw -pl core test',
      'mvn verify',
      'mvnw.cmd install',
      'mvn.cmd -pl web test',
      'gradle :app:run',
      './mvnw -pl web -am package',
    ]);
  });

  it('does not extract build file names or tools reached by a relative path', () => {
    const commands = commandsFor(
      [
        'Versions live in `gradle/libs.versions.toml`; JVM flags in `gradle.properties`.',
        'The wrapper jar is `gradlew-wrapper.jar`; the daemon is `mvnd`.',
        '```bash',
        '../../gradlew bootRun',
        'cd build-logic && ./gradlew build',
        '```',
      ].join('\n'),
    );
    expect(commands).toEqual([]);
  });
});
