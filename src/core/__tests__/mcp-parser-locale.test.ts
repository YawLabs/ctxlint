import { describe, it, expect, vi } from 'vitest';

// A stand-in git that answers in German unless the C locale is forced, so the
// test does not depend on which translations the machine's git has installed.
const execFileMock = vi.hoisted(() =>
  vi.fn(
    (
      _cmd: string,
      _args: string[],
      opts: { env?: NodeJS.ProcessEnv },
      cb: (err: Error | null, out?: { stdout: string; stderr: string }) => void,
    ) => {
      const env = opts.env ?? {};
      const english = env.LC_ALL === 'C' && env.LANG === 'C' && env.LANGUAGE === 'C';
      const stderr = english
        ? "error: pathspec 'x' did not match any file(s) known to git"
        : "Fehler: Pfadspezifikation 'x' stimmte mit keinen git-bekannten Dateien ueberein";
      cb(new Error(`Command failed: git ls-files --error-unmatch x\n${stderr}`));
    },
  ),
);

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  execFile: execFileMock,
}));

const { checkGitTracked } = await import('../mcp-parser.js');

describe('checkGitTracked under a non-English locale', () => {
  it('runs git under the C locale, so an untracked file still reads as untracked', async () => {
    vi.stubEnv('LC_ALL', 'de_DE.UTF-8');
    vi.stubEnv('LANG', 'de_DE.UTF-8');
    vi.stubEnv('LANGUAGE', 'de');
    try {
      expect(await checkGitTracked('/repo/.mcp.json', '/repo')).toBe('untracked');
    } finally {
      vi.unstubAllEnvs();
    }
    const env = execFileMock.mock.calls[0]![2].env!;
    expect([env.LC_ALL, env.LANG, env.LANGUAGE]).toEqual(['C', 'C', 'C']);
  });
});
