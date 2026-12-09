import { existsSync } from 'node:fs';
import { resolve, isAbsolute } from 'node:path';
import type { LintIssue, SessionContext } from '../../types.js';
import { projectDirMatchesPath } from '../../session-parser.js';
import { homeDir } from '../../../utils/claude-home.js';

/**
 * Resolve a reference to an absolute filesystem path for existence checking.
 * Handles the cases:
 *   `~/path`           → expand to $HOME (POSIX node doesn't expand `~`)
 *   `/abs/path`        → absolute
 *   `./rel` / `rel.md` → project-root-relative
 *   `/tmp/x`, `/var/tmp/x` → null: temp files are ephemeral by design, so one
 *                       that is gone says nothing about the memory
 *
 * On win32 a POSIX-rooted path is Git Bash's view of the disk: `/c/Users/x` is
 * `C:/Users/x`, and handing it to node as-is checks `C:\c\Users\x` (a false
 * stale). Any other POSIX root (`/usr`, `/etc`) maps into the Git install
 * directory, which cannot be located reliably, so it is skipped.
 */
function resolveRef(ref: string, projectRoot: string): string | null {
  if (/^\/(?:var\/)?tmp(?:\/|$)/.test(ref)) return null;
  if (process.platform === 'win32' && /^\/(?![\/])/.test(ref)) {
    const drive = /^\/([A-Za-z])(\/.*)?$/.exec(ref);
    if (!drive) return null;
    return resolve(`${drive[1].toUpperCase()}:${drive[2] ?? '/'}`);
  }
  if (ref.startsWith('~/') || ref === '~') {
    // The same home the home-scoped scanners resolve (utils/claude-home.ts),
    // os.homedir() fallback included, so ~/ refs still resolve when neither
    // HOME nor USERPROFILE is set. `~` is the HOME directory, not the Claude
    // config dir: a memory saying `~/.claude/x` means exactly that path.
    const home = homeDir();
    if (!home) return null;
    return ref === '~' ? home : resolve(home, ref.slice(2));
  }
  if (isAbsolute(ref)) return ref;
  return resolve(projectRoot, ref);
}

/**
 * Check Claude Code memory files for references to paths that no longer exist.
 */
export async function checkStaleMemory(ctx: SessionContext): Promise<LintIssue[]> {
  const issues: LintIssue[] = [];

  // Only check memories belonging to the current project
  const projectMemories = ctx.memories.filter((m) =>
    projectDirMatchesPath(m.projectDir, ctx.currentProject),
  );

  for (const mem of projectMemories) {
    const brokenPaths: string[] = [];

    for (const ref of mem.referencedPaths) {
      const fullPath = resolveRef(ref, ctx.currentProject);
      if (!fullPath) continue; // unresolvable (no HOME) — skip silently

      if (!existsSync(fullPath)) {
        brokenPaths.push(ref);
      }
    }

    if (brokenPaths.length > 0) {
      const name = mem.name || mem.filePath.split(/[/\\]/).pop() || 'unknown';
      issues.push({
        severity: 'info',
        check: 'session-stale-memory',
        ruleId: 'session-stale-memory/stale-memory',
        line: 0,
        message: `Memory "${name}" references ${brokenPaths.length} path(s) that no longer exist: ${brokenPaths.join(', ')}`,
        affectedPaths: brokenPaths,
        suggestion: `Update or remove the memory file: ${mem.filePath}`,
        detail: `Memory files with broken path references may cause the AI agent to follow stale instructions`,
      });
    }
  }

  return issues;
}
