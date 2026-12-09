import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// Delete a file between discovery and parse: the first parse of GONE.md
// removes it from disk, then lets the real parser read it.
vi.mock('../parser.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../parser.js')>();
  return {
    ...actual,
    parseContextFile: vi.fn((file: Parameters<typeof actual.parseContextFile>[0]) => {
      if (path.basename(file.absolutePath) === 'GONE.md') fs.rmSync(file.absolutePath);
      return actual.parseContextFile(file);
    }),
  };
});

import { runAudit } from '../audit.js';

describe('runAudit with files changing under it', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxlint-race-'));
    fs.writeFileSync(path.join(root, 'package.json'), '{"name":"x"}');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('skips a context file deleted between discovery and parse', async () => {
    fs.writeFileSync(path.join(root, 'CLAUDE.md'), '# Root\n\nSee `src/missing.ts`.\n');
    fs.writeFileSync(path.join(root, 'GONE.md'), '# Gone\n');
    const result = await runAudit(root, ['paths'], { extraPatterns: ['GONE.md'] });
    expect(result.files.map((f) => f.path)).toEqual(['CLAUDE.md']);
    expect(result.files[0].issues.some((i) => i.check === 'paths')).toBe(true);
  });

  it('stamps each row with its kind and passes MCP symlink facts through', async () => {
    fs.writeFileSync(path.join(root, 'CLAUDE.md'), '# Root\n');
    fs.writeFileSync(path.join(root, 'real-mcp.json'), '{"mcpServers":{}}\n');
    let linked = true;
    try {
      fs.symlinkSync('real-mcp.json', path.join(root, '.mcp.json'));
    } catch {
      // No symlink privilege (Windows without developer mode): plain copy.
      linked = false;
      fs.copyFileSync(path.join(root, 'real-mcp.json'), path.join(root, '.mcp.json'));
    }
    const result = await runAudit(root, ['paths'], { mcp: true });
    const mcp = result.files.find((f) => f.path === '.mcp.json');
    expect(mcp?.kind).toBe('mcp');
    expect(mcp?.isSymlink).toBe(linked);
    if (linked) expect(mcp?.symlinkTarget).toBe('real-mcp.json');
    expect(result.files.find((f) => f.path === 'CLAUDE.md')?.kind).toBe('context');
  });
});
