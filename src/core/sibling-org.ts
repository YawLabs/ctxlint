import * as path from 'node:path';
import type { SiblingRepo } from './types.js';

/**
 * The GitHub owner named by a git remote URL, or undefined for a non-GitHub
 * remote. Accepts the scp-like form (`git@github.com:org/repo.git`), https,
 * and `ssh://` URLs with or without a port (`ssh://git@github.com:22/org/repo`)
 * -- a bare `github\.com[:/]` match took the port for the owner there.
 */
export function githubOrgFromRemote(url: string): string | undefined {
  return url.match(/github\.com(?::\d+(?=\/))?[:/]([^/]+)\//)?.[1];
}

// One lookup per project per audit: the session scanner and two session
// checks each ask for the same root's owner, and each ask spawned git.
// Cleared by resetGitOrgCache at the start of every runAudit, so a
// long-lived process (MCP server, LSP, watch mode) still sees a changed
// remote on its next audit.
const orgCache = new Map<string, Promise<string | undefined>>();

/** Forget memoized currentGitOrg lookups (runAudit calls this per audit). */
export function resetGitOrgCache(): void {
  orgCache.clear();
}

/**
 * The GitHub owner of a repo's `origin` remote, or undefined when it has no
 * git metadata, no origin, or a non-GitHub remote. Siblings carry the same
 * value as `gitOrg` (see `resolveSibling` in session-scanner.ts), so checks that
 * compare a project with its siblings can keep the comparison inside one
 * organization. Memoized per resolved root until resetGitOrgCache.
 *
 * simple-git is imported lazily so tests that stub this module (and mock
 * `node:fs`) never load it.
 */
export function currentGitOrg(projectRoot: string): Promise<string | undefined> {
  const key = path.resolve(projectRoot);
  let pending = orgCache.get(key);
  if (!pending) {
    pending = lookupGitOrg(projectRoot);
    orgCache.set(key, pending);
  }
  return pending;
}

async function lookupGitOrg(projectRoot: string): Promise<string | undefined> {
  try {
    const { simpleGit } = await import('simple-git');
    const remotes = await simpleGit(projectRoot).getRemotes(true);
    const origin = remotes.find((r) => r.name === 'origin');
    const fetchUrl = origin?.refs?.fetch;
    return fetchUrl ? githubOrgFromRemote(fetchUrl) : undefined;
  } catch {
    return undefined; // no git, or not a directory simple-git accepts
  }
}

/**
 * Siblings worth comparing this project against: those under the same GitHub
 * owner when the project has one. Repos that merely share a parent directory
 * with an unrelated owner carry unrelated conventions, and comparing against
 * them is noise. With no owner to match (no remote, non-GitHub remote) every
 * sibling is kept, since there is nothing to filter on.
 */
export function sameOrgSiblings(
  siblings: SiblingRepo[],
  currentOrg: string | undefined,
): SiblingRepo[] {
  if (!currentOrg) return siblings;
  const org = currentOrg.toLowerCase();
  return siblings.filter((s) => s.gitOrg?.toLowerCase() === org);
}
