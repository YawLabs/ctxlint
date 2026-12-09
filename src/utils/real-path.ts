import * as fs from 'node:fs';

/**
 * The canonical path of an existing file or directory -- every symlink, a
 * chain of them and a symlinked ancestor (macOS /var -> /private/var) resolved
 * -- or null when the path does not exist or cannot be resolved (a dangling
 * link, a permission error).
 *
 * The one definition the checks compare real paths with, so two callers never
 * disagree about whether a pair of paths is the same file.
 */
export function realPath(p: string): string | null {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return null;
  }
}
