import { describe, it, expect, vi, beforeEach } from 'vitest';

const getRemotes = vi.fn();
vi.mock('simple-git', () => ({
  simpleGit: vi.fn(() => ({ getRemotes })),
}));

import { simpleGit } from 'simple-git';
import { currentGitOrg, githubOrgFromRemote, resetGitOrgCache } from '../sibling-org.js';

describe('githubOrgFromRemote', () => {
  it.each([
    ['git@github.com:YawLabs/ctxlint.git', 'YawLabs'],
    ['https://github.com/YawLabs/ctxlint.git', 'YawLabs'],
    ['ssh://git@github.com/YawLabs/ctxlint.git', 'YawLabs'],
    ['ssh://git@github.com:22/YawLabs/ctxlint.git', 'YawLabs'],
    ['git@github.com:12345/repo.git', '12345'],
  ])('%s -> %s', (url, org) => {
    expect(githubOrgFromRemote(url)).toBe(org);
  });

  it('returns undefined for a non-GitHub remote', () => {
    expect(githubOrgFromRemote('git@gitlab.com:org/repo.git')).toBeUndefined();
  });
});

describe('currentGitOrg', () => {
  beforeEach(() => {
    resetGitOrgCache();
    getRemotes.mockReset();
    vi.mocked(simpleGit).mockClear();
    getRemotes.mockResolvedValue([
      { name: 'origin', refs: { fetch: 'ssh://git@github.com:22/acme/repo.git', push: '' } },
    ]);
  });

  it('reads the owner of origin, including an ssh:// URL with a port', async () => {
    expect(await currentGitOrg('/some/repo')).toBe('acme');
  });

  it('asks git once per root until the cache is reset', async () => {
    await Promise.all([currentGitOrg('/some/repo'), currentGitOrg('/some/repo')]);
    await currentGitOrg('/some/repo');
    expect(getRemotes).toHaveBeenCalledTimes(1);

    await currentGitOrg('/other/repo');
    expect(getRemotes).toHaveBeenCalledTimes(2);

    resetGitOrgCache();
    await currentGitOrg('/some/repo');
    expect(getRemotes).toHaveBeenCalledTimes(3);
  });

  it('returns undefined when git fails', async () => {
    getRemotes.mockRejectedValue(new Error('not a git repository'));
    expect(await currentGitOrg('/not/git')).toBeUndefined();
  });
});
