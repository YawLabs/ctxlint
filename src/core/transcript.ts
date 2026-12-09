import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { claudeConfigDir } from '../utils/claude-home.js';
import { countTokens } from '../utils/tokens.js';
import { projectDirCandidates } from './session-parser.js';

/**
 * Reader for Claude Code session TRANSCRIPTS, as distinct from `history.jsonl`.
 *
 * Why this exists: `history.jsonl` records only what the USER typed. It carries
 * no tool invocations, no command output and no git state, so a session check
 * built on it can only ever see prompts. Every hazard that lives in what the
 * AGENT did -- the command it ran, the gate that crashed, the branch the edits
 * landed on -- is invisible from there.
 *
 * The transcripts under `~/.claude/projects/<encoded>/<uuid>.jsonl` (`~/.claude`
 * being Claude Code's config dir, `CLAUDE_CONFIG_DIR` when set) do carry all
 * of it: `tool_use` blocks with their inputs, the matching `tool_result` with
 * `is_error` and output, and a `gitBranch` stamp on every assistant record.
 *
 * Scope is deliberately ONE project. The transcript corpus on a working machine
 * runs to hundreds of megabytes across a hundred-plus project directories, so a
 * global sweep is not viable per audit -- and it is not wanted either. These
 * checks ask "what happened in THIS repo", which is the same scoping
 * `session/memory-index-overflow` already uses to find its MEMORY.md.
 */

export interface TranscriptEvent {
  /**
   * `command` -- a shell command the agent ran.
   * `assistant-text` -- prose the agent emitted to the user.
   * `file-write` -- a path the agent wrote via Write/Edit/NotebookEdit.
   * `file-read` -- a path the agent read via Read.
   *
   * A consumer that walks the WHOLE stream rather than filtering to the kinds
   * it wants must decide whether a newly added kind belongs in its walk: an
   * event-count window or a "last branch stamp seen" tracker changes meaning
   * the moment unrelated events are interleaved into it.
   */
  kind: 'command' | 'assistant-text' | 'file-write' | 'file-read';
  /** The command line, the prose, or the written/read path, per `kind`. */
  text: string;
  /** Originating tool name (`Bash`, `PowerShell`, `Write`, `Edit`, `Read`, ...). */
  tool: string;
  /**
   * The `tool_use` id, on tool-originated events. A continued session copies
   * the tail of the one before it into its own file under a new session id,
   * so the same call can appear twice; this is what identifies it as one call.
   */
  toolUseId?: string;
  /**
   * `file-read` only: the Read asked for a slice (`offset`, `limit` or
   * `pages`) rather than the whole file.
   */
  partial?: boolean;
  /** The harness flagged the tool_result as an error. Undefined when unpaired. */
  isError?: boolean;
  /**
   * The tool produced no stdout and no stderr. This is the signature of a
   * runner that died before emitting diagnostics, which is not the same thing
   * as a runner that ran and found nothing. Undefined when unpaired.
   */
  emptyOutput?: boolean;
  /** Length of the tool_result's text, in UTF-16 code units. Undefined when unpaired. */
  outputChars?: number;
  /**
   * `command` only: the head and tail of the result text (up to
   * `OUTPUT_EXCERPT_CHARS` of each, joined by a newline when the middle was
   * cut). Enough to spot a crash banner at either end without keeping whole
   * outputs in this memoized read. Undefined when unpaired.
   */
  outputExcerpt?: string;
  /**
   * `command` only: true when the FULL result text carries git's commit
   * summary line (`[<branch> <sha>] <subject>`). Computed before the excerpt
   * is cut, so a long hook or push log cannot hide a commit that landed.
   */
  commitLanded?: boolean;
  /**
   * `file-read` only: `countTokens` of the result text -- what the Read put
   * into the prompt of every later turn. Undefined when unpaired.
   */
  outputTokens?: number;
  /**
   * `file-read` only: lines in the result, as the harness reported them
   * (`toolUseResult.file.numLines`). Undefined when the record carries none.
   */
  outputLines?: number;
  /** Branch recorded on the record, when the harness stamped one. */
  gitBranch?: string;
  /**
   * The record is a sidechain one: a subagent's work, written into the parent
   * session's file under the parent's session id and turn. Its tool results
   * live in the SUBAGENT's context, not the parent's, so a consumer measuring
   * what the main session carries must leave these out.
   */
  sidechain?: boolean;
  /**
   * 1-based ordinal of the assistant turn this event belongs to, within its
   * session. A turn is one API response; see `turnOf` for how one is counted.
   * Events on records that are not themselves a turn take the session's
   * latest ordinal (0 before its first turn).
   */
  turn: number;
  timestamp: number;
  sessionId: string;
}

/** Tools whose input names a file the agent wrote. */
const WRITE_TOOLS: Record<string, string> = {
  Write: 'file_path',
  Edit: 'file_path',
  NotebookEdit: 'notebook_path',
};

/** Tools whose input names a file the agent read. */
const READ_TOOLS: Record<string, string> = {
  Read: 'file_path',
};

/**
 * git's commit summary line: `[<branch> <sha>] <subject>`, also
 * `[<branch> (root-commit) <sha>]` and `[detached HEAD <sha>]`.
 */
export const COMMIT_SUMMARY_LINE =
  /^\[(?:detached HEAD|[^\s\]]+)(?: \(root-commit\))? [0-9a-f]{7,40}\] /m;

/** Characters kept from each end of a command's output (`outputExcerpt`). */
const OUTPUT_EXCERPT_CHARS = 1000;

/** Read inputs that narrow the call to a slice of the file. */
const PARTIAL_READ_FIELDS = ['offset', 'limit', 'pages'];

/** Tools that run a shell command. */
const COMMAND_TOOLS: Record<string, string> = {
  Bash: 'command',
  PowerShell: 'command',
};

/**
 * Bounds. A single transcript reaches tens of megabytes, and a long-lived repo
 * accumulates many. Both caps are surfaced on the result (`truncated`) rather
 * than applied silently -- a check that reports "clean" off a truncated read
 * would be asserting something it did not look at -- and every consumer says
 * so in its finding (`truncationNote`).
 *
 * The caps give up the OLDEST records: the newest transcripts are read first,
 * and a transcript that would overrun the line budget is read from its tail.
 */
const MAX_TRANSCRIPTS = 5;
const MAX_LINES = 200000;

/** Overrides for the read bounds. Tests use them to exercise the caps cheaply. */
export interface TranscriptLimits {
  maxTranscripts?: number;
  maxLines?: number;
}

export interface TranscriptRead {
  events: TranscriptEvent[];
  /** Transcript files actually read. */
  filesRead: number;
  /** True when a cap stopped the read short of the full corpus. */
  truncated: boolean;
  /** Assistant turns per session id, counted as `turnOf` counts them. */
  sessionTurns: Map<string, number>;
  /**
   * Per session id, the turn count at each `/compact` boundary, ascending.
   * Sessions that never compacted have no entry.
   */
  sessionCompactions: Map<string, number[]>;
}

/**
 * One line for a finding's detail when the read was capped, else undefined.
 * A check that found nothing in a capped read has not shown the project clean,
 * and a check that found something may have missed more.
 */
export function truncationNote(read: TranscriptRead): string | undefined {
  if (!read.truncated) return undefined;
  return (
    `Transcript read was capped (${read.filesRead} most recent transcript` +
    `${read.filesRead === 1 ? '' : 's'}, newest lines kept): older activity was not examined.`
  );
}

function emptyRead(): TranscriptRead {
  return {
    events: [],
    filesRead: 0,
    truncated: false,
    sessionTurns: new Map(),
    sessionCompactions: new Map(),
  };
}

/**
 * Later turns of `ev`'s session that re-send its result as prompt context:
 * every turn after the one that made the call, up to the session's last turn
 * or its next `/compact` boundary, whichever comes first. A compaction
 * replaces the history with a summary, so a result read before one stops
 * riding along at it.
 */
export function turnsCarried(read: TranscriptRead, ev: TranscriptEvent): number {
  const total = read.sessionTurns.get(ev.sessionId) ?? ev.turn;
  const boundary = read.sessionCompactions.get(ev.sessionId)?.find((b) => b >= ev.turn);
  return Math.max(0, (boundary ?? total) - ev.turn);
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/**
 * Flatten a tool_result's `content` to text. The harness writes either a bare
 * string or an array of typed blocks depending on the tool.
 */
function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((b) => (b && typeof b === 'object' ? asString((b as { text?: unknown }).text) : ''))
    .join('');
}

/**
 * Memoized per project: several checks consume this and re-streaming tens of
 * megabytes per check would dominate the audit. Long-lived callers (watch
 * mode, the MCP server) clear it between audits.
 */
const cache = new Map<string, Promise<TranscriptRead>>();

/**
 * Read the project's transcripts. `home`, when given, pins the corpus to
 * `<home>/.claude/projects`; otherwise Claude Code's config dir is resolved
 * per call (`CLAUDE_CONFIG_DIR`, else `<home>/.claude` -- see
 * `utils/claude-home.ts`), the same resolution every home-scoped check uses.
 */
export function readProjectTranscript(
  project: string,
  home?: string,
  limits: TranscriptLimits = {},
): Promise<TranscriptRead> {
  const configDir = claudeConfigDir(home);
  const maxTranscripts = limits.maxTranscripts ?? MAX_TRANSCRIPTS;
  const maxLines = limits.maxLines ?? MAX_LINES;
  const key = `${configDir} ${project} ${maxTranscripts} ${maxLines}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = readUncached(project, configDir, maxTranscripts, maxLines);
    cache.set(key, hit);
  }
  return hit;
}

/**
 * Drop every memoized read. Tests use it so fixture reads do not leak across
 * cases; watch mode and the MCP server use it so a later audit in the same
 * process sees transcripts that grew since the first one.
 */
export function clearTranscriptCache(): void {
  cache.clear();
}

/**
 * Transcript directories that exist for this project. Claude Code has used more
 * than one project-dir encoding (see `projectDirCandidates`), and a session's
 * transcripts can be split across both, so read every form that is present.
 *
 * Deduplicated by identity, not by name: the candidates include `c--...` and
 * `C--...`, and on a case-insensitive filesystem (Windows, macOS) both "exist"
 * as the SAME directory -- listing each would read every transcript twice,
 * duplicate every event, and spend the file cap on copies. A junction or
 * symlink between two encodings is the same directory too.
 */
function candidateDirs(project: string, configDir: string): string[] {
  const root = join(configDir, 'projects');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const d of projectDirCandidates(project).map((n) => join(root, n))) {
    if (!existsSync(d)) continue;
    const id = dirIdentity(d);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(d);
  }
  return out;
}

/**
 * A key that is equal for two paths naming the same directory. Device + inode
 * when the platform reports one; else the resolved real path, case-folded where
 * the filesystem usually is case-insensitive.
 */
function dirIdentity(d: string): string {
  try {
    const st = statSync(d, { bigint: true });
    if (st.ino !== 0n) return `ino:${st.dev}:${st.ino}`;
  } catch {
    // Fall through to the path form.
  }
  let real = d;
  try {
    real = realpathSync.native(d);
  } catch {
    // Keep the path as given.
  }
  const folded = process.platform === 'win32' || process.platform === 'darwin';
  return `path:${folded ? real.toLowerCase() : real}`;
}

/** Turn bookkeeping for one session. */
interface SessionTurnState {
  /** Turn key (see `turnOf`) -> 1-based ordinal. Its size is the turn count. */
  ordinals: Map<string, number>;
  /** `ordinals.size` at each compact boundary, in stream order. */
  compactions: number[];
}

interface ReadState {
  events: TranscriptEvent[];
  /**
   * tool_use id -> the event awaiting its result, so `isError` / `emptyOutput`
   * / sizes can be attached when the matching tool_result arrives on a later
   * line.
   */
  pending: Map<string, TranscriptEvent>;
  sessions: Map<string, SessionTurnState>;
  /** Mints a unique turn key for an assistant record that carries no id. */
  anonymous: number;
}

/**
 * Lines in a file, as readline would yield them: one per newline, plus a final
 * unterminated line. A byte scan, so it costs I/O but no parsing or memory.
 */
async function countLines(p: string): Promise<number> {
  const stream = createReadStream(p);
  let lines = 0;
  let last = -1;
  try {
    for await (const chunk of stream) {
      const buf = chunk as Buffer;
      for (let i = 0; i < buf.length; i++) if (buf[i] === 0x0a) lines++;
      if (buf.length > 0) last = buf[buf.length - 1];
    }
  } finally {
    stream.destroy();
  }
  return last !== -1 && last !== 0x0a ? lines + 1 : lines;
}

async function readUncached(
  project: string,
  configDir: string,
  maxTranscripts: number,
  maxLines: number,
): Promise<TranscriptRead> {
  if (!configDir || !project) return emptyRead();
  const dirs = candidateDirs(project, configDir);
  if (dirs.length === 0) return emptyRead();

  const names: Array<{ dir: string; name: string }> = [];
  for (const dir of dirs) {
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      names.push({ dir, name });
    }
  }
  const files = names
    .filter(({ name }) => name.endsWith('.jsonl'))
    .map(({ dir, name }) => {
      const p = join(dir, name);
      try {
        return { p, mtime: statSync(p).mtimeMs };
      } catch {
        return null;
      }
    })
    .filter((f): f is { p: string; mtime: number } => f !== null)
    // Most recent first: when the cap bites, the sessions dropped should be the
    // oldest ones, not whichever the directory listing happened to yield last.
    .sort((a, b) => b.mtime - a.mtime);

  let truncated = files.length > maxTranscripts;
  const selected = files.slice(0, maxTranscripts);

  // Spend the line budget newest-first. A file that fits is read whole; the
  // one that overruns it keeps only its LAST `remaining` lines (the newest
  // records, which is what a cap should keep), and older files after it are
  // skipped. Knowing where the tail starts takes a counting pass per file: a
  // byte scan, cheap next to the JSON parse it bounds.
  const plan: Array<{ p: string; skip: number }> = [];
  let remaining = maxLines;
  for (const { p } of selected) {
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    let total: number;
    try {
      total = await countLines(p);
    } catch {
      // Locked or vanished between listing and open: nothing to read.
      continue;
    }
    const take = Math.min(total, remaining);
    if (take < total) truncated = true;
    plan.push({ p, skip: total - take });
    remaining -= take;
  }

  const st: ReadState = { events: [], pending: new Map(), sessions: new Map(), anonymous: 0 };

  for (const { p, skip } of plan) {
    const input = createReadStream(p, { encoding: 'utf-8' });
    const rl = createInterface({ input, crlfDelay: Infinity });
    let index = 0;
    try {
      for await (const raw of rl) {
        if (index++ < skip) continue;
        const line = raw.trim();
        if (!line) continue;
        let rec: Record<string, unknown>;
        try {
          rec = JSON.parse(line) as Record<string, unknown>;
        } catch {
          continue;
        }
        collect(rec, st);
      }
    } catch {
      // A transcript being appended to by a live session can throw mid-stream
      // (EBUSY/EPERM on Windows). Degrade to what was read rather than losing
      // the whole audit.
    } finally {
      // `rl.close()` alone leaves the underlying stream (and its fd) open
      // when the loop exits early or throws; destroy it explicitly.
      rl.close();
      input.destroy();
    }
  }

  const sessionTurns = new Map<string, number>();
  const sessionCompactions = new Map<string, number[]>();
  for (const [id, s] of st.sessions) {
    sessionTurns.set(id, s.ordinals.size);
    if (s.compactions.length > 0) {
      sessionCompactions.set(
        id,
        [...s.compactions].sort((a, b) => a - b),
      );
    }
  }

  return {
    events: st.events,
    filesRead: plan.length,
    truncated,
    sessionTurns,
    sessionCompactions,
  };
}

function sessionState(st: ReadState, sessionId: string): SessionTurnState {
  let s = st.sessions.get(sessionId);
  if (!s) {
    s = { ordinals: new Map(), compactions: [] };
    st.sessions.set(sessionId, s);
  }
  return s;
}

/**
 * The 1-based turn ordinal of an assistant record within its session.
 *
 * Claude Code writes one API response as SEVERAL records -- one per content
 * block -- that share a `message.id` (one measured transcript: 1,338 assistant
 * records for 640 distinct ids), so counting records would roughly double the
 * turns. The id is the turn. `requestId` is the fallback, being shared across
 * a response's records the same way; a record with neither is taken as a turn
 * of its own, the only reading that does not invent a merge the transcript
 * never recorded.
 *
 * Not counted, and so given the session's current ordinal instead of a new
 * one: `<synthetic>` records, which the harness writes itself without making a
 * request, and sidechain records, which belong to a subagent's context rather
 * than this session's.
 */
function turnOf(
  rec: Record<string, unknown>,
  message: { id?: unknown; model?: unknown } | undefined,
  st: ReadState,
  sessionId: string,
): number {
  const s = sessionState(st, sessionId);
  if (message?.model === '<synthetic>' || rec.isSidechain === true) return s.ordinals.size;
  // The `#` prefix keeps a minted key apart from real ids, which are
  // underscore-prefixed alphanumerics (`msg_...`).
  const key = asString(message?.id) || asString(rec.requestId) || `#anonymous:${++st.anonymous}`;
  let ordinal = s.ordinals.get(key);
  if (ordinal === undefined) {
    ordinal = s.ordinals.size + 1;
    s.ordinals.set(key, ordinal);
  }
  return ordinal;
}

/** A Read input field that is set, as opposed to absent, null or empty. */
function isSet(v: unknown): boolean {
  return v !== undefined && v !== null && v !== '';
}

/**
 * Line count the harness reports for a Read result. It lives on the enclosing
 * user record (`toolUseResult.file`), not in the tool_result block, so it is
 * matched back by path: a record carrying some other file's result must not
 * lend its count.
 */
function readResultLines(rec: Record<string, unknown>, path: string): number | undefined {
  const result = rec.toolUseResult;
  if (!result || typeof result !== 'object') return undefined;
  const file = (result as { file?: unknown }).file;
  if (!file || typeof file !== 'object') return undefined;
  const { filePath, numLines } = file as { filePath?: unknown; numLines?: unknown };
  if (filePath !== path) return undefined;
  return typeof numLines === 'number' ? numLines : undefined;
}

function collect(rec: Record<string, unknown>, st: ReadState): void {
  const sessionId = asString(rec.sessionId) || asString(rec.session_id);

  // A compaction replaces the session's history with a summary, so results
  // read before it stop being re-sent from here on. Recorded as the turn count
  // so far, which is what `turnsCarried` compares a read's turn against.
  if (rec.type === 'system' && rec.subtype === 'compact_boundary') {
    const s = sessionState(st, sessionId);
    s.compactions.push(s.ordinals.size);
    return;
  }

  const message = rec.message as { content?: unknown; id?: unknown; model?: unknown } | undefined;
  const turn =
    rec.type === 'assistant'
      ? turnOf(rec, message, st, sessionId)
      : (st.sessions.get(sessionId)?.ordinals.size ?? 0);

  const content = message?.content;
  if (!Array.isArray(content)) return;

  const timestamp = Date.parse(asString(rec.timestamp)) || 0;
  const gitBranch = asString(rec.gitBranch) || undefined;
  const sidechain = rec.isSidechain === true;

  for (const raw of content) {
    if (!raw || typeof raw !== 'object') continue;
    const block = raw as Record<string, unknown>;
    const type = asString(block.type);

    if (type === 'text' && rec.type === 'assistant') {
      const text = asString(block.text);
      if (text) {
        st.events.push({
          kind: 'assistant-text',
          text,
          tool: '',
          gitBranch,
          ...(sidechain ? { sidechain } : {}),
          turn,
          timestamp,
          sessionId,
        });
      }
      continue;
    }

    if (type === 'tool_use') {
      const tool = asString(block.name);
      const input = (block.input ?? {}) as Record<string, unknown>;
      const cmdField = COMMAND_TOOLS[tool];
      const writeField = WRITE_TOOLS[tool];
      const readField = READ_TOOLS[tool];
      let ev: TranscriptEvent | null = null;
      if (cmdField) {
        const text = asString(input[cmdField]);
        if (text) ev = { kind: 'command', text, tool, gitBranch, turn, timestamp, sessionId };
      } else if (writeField) {
        const text = asString(input[writeField]);
        if (text) ev = { kind: 'file-write', text, tool, gitBranch, turn, timestamp, sessionId };
      } else if (readField) {
        const text = asString(input[readField]);
        if (text) {
          ev = {
            kind: 'file-read',
            text,
            tool,
            partial: PARTIAL_READ_FIELDS.some((f) => isSet(input[f])),
            gitBranch,
            turn,
            timestamp,
            sessionId,
          };
        }
      }
      if (ev) {
        if (sidechain) ev.sidechain = true;
        const id = asString(block.id);
        if (id) ev.toolUseId = id;
        st.events.push(ev);
        if (id) st.pending.set(id, ev);
      }
      continue;
    }

    if (type === 'tool_result') {
      const id = asString(block.tool_use_id);
      const ev = id ? st.pending.get(id) : undefined;
      if (!ev) continue;
      st.pending.delete(id);
      const out = resultText(block.content);
      ev.isError = block.is_error === true;
      ev.emptyOutput = out.trim().length === 0;
      ev.outputChars = out.length;
      if (ev.kind === 'command') {
        ev.outputExcerpt =
          out.length <= OUTPUT_EXCERPT_CHARS * 2
            ? out
            : `${out.slice(0, OUTPUT_EXCERPT_CHARS)}\n${out.slice(-OUTPUT_EXCERPT_CHARS)}`;
        if (COMMIT_SUMMARY_LINE.test(out)) ev.commitLanded = true;
      }
      if (ev.kind === 'file-read') {
        // Counted here, while the text is in hand, because the text itself is
        // not kept: this read is memoized, and Read results are the bulk of a
        // transcript's bytes. Every Read is counted, partial ones included --
        // what to do with the count is the consumer's policy, not the reader's.
        ev.outputTokens = countTokens(out);
        const lineCount = readResultLines(rec, ev.text);
        if (lineCount !== undefined) ev.outputLines = lineCount;
      }
    }
  }
}
