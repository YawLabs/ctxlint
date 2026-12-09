import { readFileContent } from '../utils/fs.js';
import { countTokens } from '../utils/tokens.js';
import { classifyLines, type LineClass } from '../utils/markdown.js';
import type { ParsedContextFile, Section, PathReference, CommandReference } from './types.js';
import type { DiscoveredFile } from './scanner.js';

// Match paths with at least one / that look like project file references
// (trailing-slash directory refs like `src/components/` also match via the
// `*` quantifier on the final segment; directory refs are routed to the
// `paths/directory-not-found` rule by the consuming check). A middle segment
// is either a whole-star glob (`*`/`**`) or starts with a word-ish char, so
// double-star globs (`src/**/*.test.ts`, spec 2.1's own example) are
// captured; the consuming check routes anything containing `*` to
// `paths/glob-no-match`. A middle segment must NOT start with `*` followed
// by text: markdown emphasis wrappers (`**docs/missing**`, `*either/or*`,
// `**I/O**`) would otherwise be captured whole — bypassing the ^-anchored
// PATH_EXCLUDE and Word/Word guards — and emit false glob-no-match errors.
// Since `*` is also not a valid leading delimiter, emphasis kills the whole
// match. Trade-off: leading-star named segments (`*tests/foo`) are not
// captured.
// Ignore URLs, common false positives.
//
// LIMITATION: forward-slash only. Backslash/Windows-style paths
// (`src\components\foo.ts`) are NOT captured by this pattern -- the segment
// separator is a literal `/`. Only POSIX-shaped path references are detected.
//
// Capture-group note (load-bearing for the column calc at the extract site):
// group 1 is the path itself, deliberately split from the leading delimiter in
// the non-capturing `(?:^|[\s`"'(])` prefix. The column is computed as
// `match.index + match[0].length - match[1].length + 1`, which depends on
// match[1] being the path (without the delimiter). The `/g` flag makes the
// regex stateful across `exec` calls, so callers MUST reset
// `PATH_PATTERN.lastIndex = 0` before scanning each line -- otherwise the first
// match on a line starts mid-line at the previous line's leftover lastIndex and
// the column (and even which matches are found) goes wrong.
const PATH_PATTERN =
  /(?:^|[\s`"'(])((\.{0,2}\/)?(?:(?:\*{1,2}|[\w@.-][\w@.*-]*)\/)+[\w.*-]*(?:\.\w+)?)(?=[\s`"'),;:]|$)/gm;

// Package-artifact prefixes to skip (`.deb/`, `.rpm/`, `.tar.gz/...`).
//
// URLs need no arm here: PATH_PATTERN's segment class has no `:`, so a scheme
// (`https:`, `ftp:`, `mailto:`) can never start a match, and the host after
// `//` is not preceded by a delimiter the pattern accepts. Slash-abbreviation
// prose (`n/a`, `w/o`, `I/O`) needs none either: as whole tokens they are
// dropped by the two-segment slash-prose guard (Fix B below), and an arm
// anchored only at the start would also drop real paths such as
// `n/api/handler.ts`. `e.g.` has no `/`, so PATH_PATTERN never yields it.
const PATH_EXCLUDE = /^(\.deb\/|\.rpm[.\/]|\.tar[.\/]|\.zip[.\/])/i;

// Recognized top-level / source directory names. Used by the lowercase
// slash-prose guard (Fix B in extractPathReferences): a 2-segment `word/word`
// token whose FIRST segment is one of these is treated as a real path ref and
// still validated, so `apps/api`, `src/utils`, `packages/db`, and a genuinely
// broken `src/missing` keep being reported. Anything else lowercase + 2-segment
// + extension-less is treated as prose (`unit/integration`, `skill/agent`,
// `content/length`). Deliberately excludes prose-ambiguous words that commonly
// START an "X/Y" phrase (`client/server`, `input/output`, `read/write`) so they
// are NOT pulled back into validation. Dot-leading dirs (`.github`, `.claude`)
// are omitted on purpose: the guard's regex anchors the first segment to a
// lowercase letter, so a `.github/workflows` ref never reaches this set and is
// always validated.
const PATH_FIRST_SEGMENTS = new Set([
  'src',
  'app',
  'apps',
  'lib',
  'libs',
  'pkg',
  'packages',
  'scripts',
  'docs',
  'test',
  'tests',
  'dist',
  'build',
  'infra',
  'config',
  'bin',
  'cmd',
  'core',
  'services',
  'internal',
  'public',
  'static',
  'assets',
  'components',
  'pages',
  'migrations',
  'modules',
  'vendor',
  'examples',
  'e2e',
  'node_modules',
]);

// Command patterns. The tool list mirrors spec 2.2's "common command
// patterns to recognize" and the validator's PKG_DEPENDENT_TOOL_PATTERN in
// checks/commands.ts -- a tool listed there but missing here is never
// extracted, so it would silently never be validated.
//
// The JVM build tools (`./gradlew`, `gradle`, `./mvnw`, `mvn`, plus the
// Windows `.bat`/`.cmd` wrappers) end in a whitespace-or-end lookahead rather
// than `\b`: `\b` also matches before `.` and `/`, so `gradle.properties` and
// `gradle/libs.versions.toml` -- file names, written in the same backticks --
// would extract as commands. A wrapper reached by a relative path
// (`../../gradlew`) is not extracted: it runs from a directory the line does
// not name.
const COMMAND_PREFIXES = /^\s*[\$>]\s+(.+)$/;
const COMMON_COMMANDS =
  /^(?:(?:npm|npx|pnpm|yarn|make|cargo|go\s+(?:run|build|test)|python|pytest|vitest|jest|mocha|tsc|eslint|prettier|bun|deno)\b|(?:\.[\\/])?(?:gradlew(?:\.bat)?|mvnw(?:\.cmd)?)(?=\s|$)|(?:gradle|mvn(?:\.cmd)?)(?=\s|$))/;

export function parseContextFile(file: DiscoveredFile): ParsedContextFile {
  const content = readFileContent(file.absolutePath);
  // Split on CRLF too: content is not newline-normalized (fixer.ts rewrites
  // files by line and must keep their own endings), and a trailing `\r` on
  // every line would defeat the `$`-anchored line regexes below (`.` does not
  // match `\r`), silently dropping `$ cmd` prompt lines in CRLF files.
  const lines = content.split(/\r?\n/);
  // One fence classification drives all three passes, so they agree on which
  // lines are fenced (``` and ~~~, CommonMark closer rules, no one-line
  // ```code``` openers) and on each fence's info string.
  const classes = classifyLines(lines);
  const sections = parseSections(lines, classes);
  const paths = extractPathReferences(lines, classes, sections);
  const commands = extractCommandReferences(lines, classes, sections);

  return {
    filePath: file.absolutePath,
    relativePath: file.relativePath,
    isSymlink: file.isSymlink,
    symlinkTarget: file.symlinkTarget,
    totalTokens: countTokens(content),
    totalLines: lines.length,
    content,
    sections,
    references: {
      paths,
      commands,
    },
  };
}

/** A fence's language tag as the extractors compare it: info string, lowercased. */
function fenceLang(cls: LineClass): string {
  return cls.fenceInfo.toLowerCase();
}

function parseSections(lines: string[], classes: LineClass[]): Section[] {
  const sections: Section[] = [];
  // Sections whose endLine is still open: an ancestor chain ordered by
  // strictly increasing heading level, innermost last.
  const openStack: Section[] = [];

  for (let i = 0; i < lines.length; i++) {
    // Same fence/comment state the extractors use: a `# comment` line in a
    // shell block is not a heading, and treating it as one would mislabel
    // every later reference's section. HTML-comment lines are skipped too: a
    // fence inside a comment (commented out, or after a stray unclosed `<!--`)
    // is classified `comment`, not `fence`, and its `# ...` lines are no more
    // a heading than the fence's own.
    if (classes[i].fence || classes[i].comment) continue;
    const match = lines[i].match(/^(#{1,6})\s+(.+)/);
    if (match) {
      const level = match[1].length;
      // Close every open section at the same or a deeper level; SHALLOWER
      // open sections (ancestors) stay open so a parent's range spans its
      // subsections -- per-section token attribution (tier-tokens
      // section-breakdown slices `lines.slice(startLine - 1, endLine)` per
      // top-level section) relies on the parent range including child
      // content. `endLine` is the 1-indexed last content line of the closed
      // section, i.e. the line right before this heading. `i` is 0-indexed
      // here, so the line before the current heading (1-indexed) is `i`,
      // not `i - 1`. (Callers use `lines.slice(startLine - 1, endLine)` --
      // an exclusive-end slice into 0-indexed `lines` -- which lines up
      // with this convention.)
      while (openStack.length > 0) {
        const innermost = openStack[openStack.length - 1];
        if (innermost.level < level) break;
        innermost.endLine = i;
        openStack.pop();
      }
      const section: Section = {
        title: match[2].trim(),
        startLine: i + 1, // 1-indexed
        endLine: -1,
        level,
      };
      sections.push(section);
      openStack.push(section);
    }
  }

  // Close all still-open sections at EOF.
  for (const open of openStack) {
    open.endLine = lines.length;
  }

  return sections;
}

function getSectionForLine(line: number, sections: Section[]): string | undefined {
  for (let i = sections.length - 1; i >= 0; i--) {
    if (line >= sections[i].startLine) {
      return sections[i].title;
    }
  }
  return undefined;
}

function extractPathReferences(
  lines: string[],
  classes: LineClass[],
  sections: Section[],
): PathReference[] {
  const paths: PathReference[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cls = classes[i];
    if (cls.fenceDelimiter) continue;
    const inCodeBlock = cls.fence;
    const codeBlockLang = fenceLang(cls);

    // Skip code blocks that look like example code (not file references)
    if (inCodeBlock && isExampleCodeBlock(codeBlockLang)) {
      continue;
    }

    // Extract paths from this line
    PATH_PATTERN.lastIndex = 0;
    let match;
    while ((match = PATH_PATTERN.exec(line)) !== null) {
      const value = match[1];

      // Skip URLs and false positives
      if (PATH_EXCLUDE.test(value)) continue;

      // Skip very short paths that are likely not file references
      if (value.length < 3) continue;

      // Skip version-like patterns (v1.0/2.0)
      if (/^v?\d+\.\d+\//.test(value)) continue;

      // Skip numeric fractions like "10/12" (date, score, ratio)
      if (/^\d+\/\d+$/.test(value)) continue;

      // Skip "Word/Word" prose where both segments look like capitalized tool
      // names and there's no file extension or path hint. E.g. `Biome/Prettier`,
      // `Jest/Vitest` — two Capitalized words joined by a single slash with no
      // extension, no leading ./, ../, or additional path segments.
      if (/^[A-Z][\w.-]*\/[A-Z][\w.-]*$/.test(value) && !value.includes('.')) {
        continue;
      }

      // Strip trailing sentence punctuation that the greedy `[\w.*-]*`
      // accidentally absorbed. "src/foo.ts." at end of a sentence should
      // capture as "src/foo.ts". We only strip if what's left still looks
      // like a path (has a `/`).
      let cleanValue = value;
      while (/[.,;:]$/.test(cleanValue) && cleanValue.includes('/')) {
        cleanValue = cleanValue.slice(0, -1);
      }
      if (!cleanValue.includes('/')) continue;

      // Fix A2 -- ASCII directory-DIAGRAM tree children in a bare/unlabeled
      // fence. A layout diagram writes an indented child RELATIVE to its parent
      // line (`apps/` then `  api/`, meaning `apps/api/` -- NOT a root-level
      // `api/`), so the extracted root-relative `api/` is a phantom that the
      // paths check then reports as a missing directory. Inside a bare fence
      // ONLY, drop an INDENTED line whose entire extracted token is a lone
      // single-segment directory name (`name/`, no interior slash). This is
      // narrow on purpose: NON-indented entries (the diagram's real top-level
      // parents, `apps/` `packages/`) and any multi-segment / extension-bearing
      // token (`src/utils/helpers.ts`) are still validated, so a genuine FLAT
      // file-tree in a bare fence keeps being checked (the documented intent at
      // isExampleCodeBlock below). Reuses the inCodeBlock/codeBlockLang fence
      // state; path-extraction only -- isExampleCodeBlock is untouched.
      if (
        inCodeBlock &&
        codeBlockLang === '' &&
        /^\s/.test(line) &&
        /^[\w@.-]+\/$/.test(cleanValue)
      ) {
        continue;
      }

      // Fix B -- 2-segment slash-prose, ANY case. Phrases like "unit/integration
      // tests", "skill/agent path references", "content/length router", "no
      // push/PR CI", and "the CI/build step" yield tokens (`unit/integration`,
      // `skill/agent`, `content/length`, `push/PR`, `CI/build`) that match
      // PATH_PATTERN but name no file.
      //
      // Case-AGNOSTIC on purpose. The original guard matched `[a-z]/[a-z]` and
      // the Capitalized/Capitalized guard above matched `[A-Z]/[A-Z]`, so the
      // two MIXED-case forms fell through the gap between them and were the
      // last reported prose false positives (`push/PR`, `CI/build`). Case tells
      // us nothing about whether a token is a path; the first segment does.
      //
      // Conservative against false negatives -- a token whose FIRST segment is a
      // recognized top-level / source directory (PATH_FIRST_SEGMENTS) is NOT
      // suppressed, so real 2-segment refs (`apps/api`, `src/utils`) and a
      // genuinely broken `src/missing` are still validated. The lookup is
      // lowercased so a capitalized real ref (`Src/utils`, `Docs/api`) is
      // rescued too. The segment char class excludes `.` (so an extension or
      // version like `foo.bar/baz` is not suppressed) and the leading
      // `[A-Za-z]` still excludes `./`, `../`, and `/` prefixes.
      const twoSegmentProse = /^([A-Za-z][\w-]*)\/[A-Za-z][\w-]*$/.exec(cleanValue);
      if (twoSegmentProse && !PATH_FIRST_SEGMENTS.has(twoSegmentProse[1].toLowerCase())) {
        continue;
      }

      // Fix B2 -- 3+ segment lowercase slash-prose. Extends the 2-segment guard
      // above: a slash-joined list written in prose ("build, seed, probe, lint
      // scripts" -> `build/seed/probe/lint`, "read/write/execute perms") yields a
      // token that matches PATH_PATTERN but names no file. An all-lowercase,
      // extension-less, no-prefix, no-trailing-slash, no-glob token of 3+ word
      // segments is almost always prose. Unlike the 2-segment guard this does NOT
      // rescue a recognized first segment (`build` IS in PATH_FIRST_SEGMENTS, yet
      // `build/seed/probe/lint` is prose): a genuine 3+ segment path almost
      // always carries an extension (`src/core/checks/paths.ts`) or a trailing
      // slash (`src/core/checks/`) -- both excluded by the segment class (no `.`)
      // and the `$` anchor (no trailing `/`) -- so a real, resolvable ref is not
      // lost. A broken extension-less 3+ segment ref is the accepted tradeoff
      // (rare, low-value) mirroring the 2-segment guard's own tradeoff.
      if (/^[a-z][\w-]*(?:\/[a-z][\w-]*){2,}$/.test(cleanValue)) continue;

      // Fix C -- repeated-uppercase placeholder segment (`meta/NNNN_snapshot.json`
      // is doc shorthand for a migration NUMBER, not a literal filename: `NNNN`
      // stands in for 0000/0001/...). A run of 3+ identical uppercase letters is a
      // placeholder convention real committed filenames don't use, so emitting a
      // "does not exist" error on it is always a false positive. Bracket / percent
      // placeholders (`logs/<date>/x`, `builds/{id}/y`, `out/%s.log`) can't reach
      // here -- PATH_PATTERN's segment class excludes `< > { } %` -- so the
      // repeated-letter form is the only placeholder shape that needs guarding.
      if (/([A-Z])\1{2,}/.test(cleanValue)) continue;

      // Fix D -- unanchored single-`*` glob shorthand in prose. A glob like
      // `meta/*_snapshot.json` (shorthand for the real, nested
      // `packages/db/migrations/meta/*_snapshot.json`) has a `*` but no path
      // anchor. A glob a doc genuinely wants validated is anchored: explicitly
      // relative (`./ ../`) or absolute (leading `/`), recursive (`**`), or rooted
      // at a recognized top-level dir (`src/**/*.ts`, `packages/*`). An unanchored
      // single-`*` glob whose first segment is NOT a known top-level dir is almost
      // always a nested-path shorthand mentioned in prose, so suppress it rather
      // than emit a confident-but-wrong glob-no-match. Anchored globs (including
      // a genuinely broken `src/*.fakext`) keep being validated.
      if (cleanValue.includes('*')) {
        const anchored =
          /^\.{0,2}\//.test(cleanValue) ||
          cleanValue.includes('**') ||
          // Lowercased like Fix B's lookup, so `Src/*.ts` counts as rooted.
          PATH_FIRST_SEGMENTS.has(cleanValue.split('/')[0].toLowerCase());
        if (!anchored) continue;
      }

      // Skip VCS internals (`.git/hooks/pre-push`) and macOS app-bundle
      // internals (`yaw.app/Contents/MacOS/yaw`, a common `pkill -f` argument):
      // neither is a project source reference, and resolving them produces
      // confident-but-wrong "broken path" + autofix noise. `.github/` is NOT
      // matched -- the trailing slash after `.git` is required, so workflow
      // paths (`.github/workflows/release.yml`) still validate. `.app/` mirrors
      // the existing artifact exclusions (.deb/, .rpm, .tar, .zip).
      if (/(^|\/)\.git\//.test(cleanValue) || /\.app\//.test(cleanValue)) continue;

      // match[0] includes the leading delimiter, match[1] is the captured path
      const column = match.index! + match[0].length - match[1].length + 1;
      paths.push({
        value: cleanValue,
        line: i + 1, // 1-indexed
        column,
        section: getSectionForLine(i + 1, sections),
      });
    }
  }

  return paths;
}

function isExampleCodeBlock(lang: string): boolean {
  // These languages likely contain example code, not file path references.
  // Unlabeled ('') fences are deliberately NOT in this list: bare fences in
  // context files commonly hold file trees and config layouts whose paths
  // users want validated. This diverges from the skills pillar
  // (checks/skills.ts checkBrokenRefs), which SKIPS bare fences -- there a
  // bare fence is usually a usage example, and a broken-ref error on
  // illustrative text is noise. Same primitive, different base rates.
  return [
    'javascript',
    'js',
    'typescript',
    'ts',
    'python',
    'py',
    'go',
    'rust',
    'java',
    'c',
    'cpp',
    'ruby',
    'php',
    'json',
    'yaml',
    'yml',
    'toml',
    'xml',
    'html',
    'css',
    'sql',
    'graphql',
    'jsx',
    'tsx',
  ].includes(lang);
}

function extractCommandReferences(
  lines: string[],
  classes: LineClass[],
  sections: Section[],
): CommandReference[] {
  const commands: CommandReference[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cls = classes[i];
    if (cls.fenceDelimiter) continue;
    const inCodeBlock = cls.fence;
    const codeBlockLang = fenceLang(cls);

    // Spec 2.2: command references include content in bash/sh/shell/zsh
    // blocks AND blocks with no language tag (commonly shell snippets). The
    // COMMON_COMMANDS / $-prefix gates below keep non-command lines in bare
    // blocks (sample output, directory trees) from being extracted.
    const isShellBlock = inCodeBlock && ['bash', 'sh', 'shell', 'zsh', ''].includes(codeBlockLang);
    // In untagged fences `>` is commonly blockquote/redirect/REPL output
    // rather than a prompt (PR templates quote prose like "> make sure tests
    // pass before merging", which would otherwise extract as a make command),
    // so only `$`-prefixed lines are honored there. Tagged shell fences keep
    // honoring the `>` prompt.
    const isBareFence = inCodeBlock && codeBlockLang === '';

    // A non-shell fence (ts, json, md, ...) holds example source, not
    // instructions: a template literal like `npm run build` in a ts block is
    // a string, not a command reference.
    if (inCodeBlock && !isShellBlock) continue;

    // Check for $ or > prefixed commands (outside code blocks or in shell blocks).
    // `>`-prefixed lines count as commands only inside TAGGED shell fences:
    // outside code blocks they are markdown blockquotes, in bare fences see
    // the isBareFence note above.
    const prefixMatch = line.match(COMMAND_PREFIXES);
    const quoteLike = line.trimStart().startsWith('>');
    if (prefixMatch && (!quoteLike || (inCodeBlock && !isBareFence))) {
      commands.push({
        value: prefixMatch[1].trim(),
        line: i + 1,
        column: prefixMatch.index! + prefixMatch[0].length - prefixMatch[1].length + 1,
        section: getSectionForLine(i + 1, sections),
      });
      continue;
    }

    // In bash/shell code blocks, treat each non-empty line as a command
    if (isShellBlock) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#') && !trimmed.startsWith('//')) {
        // Check if it looks like a command
        if (
          COMMON_COMMANDS.test(trimmed) ||
          trimmed.startsWith('$') ||
          (trimmed.startsWith('>') && !isBareFence)
        ) {
          const cmd = trimmed.replace(/^\s*[\$>]\s*/, '');
          if (cmd) {
            // Find the actual position of the command text in the line
            const cmdStart = line.indexOf(trimmed) + trimmed.indexOf(cmd);
            commands.push({
              value: cmd,
              line: i + 1,
              column: cmdStart + 1,
              section: getSectionForLine(i + 1, sections),
            });
          }
        }
      }
      continue;
    }

    // Inline backtick commands
    const inlineMatches = line.matchAll(/`([^`]+)`/g);
    for (const m of inlineMatches) {
      const cmd = m[1].trim();
      if (COMMON_COMMANDS.test(cmd)) {
        // The column is where the trimmed command starts, past the opening
        // backtick AND any leading whitespace inside it (`  npm test`).
        const leading = m[1].length - m[1].trimStart().length;
        commands.push({
          value: cmd,
          line: i + 1,
          column: (m.index ?? 0) + 2 + leading,
          section: getSectionForLine(i + 1, sections),
        });
      }
    }
  }

  return commands;
}
