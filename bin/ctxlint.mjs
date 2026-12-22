#!/usr/bin/env node
/**
 * Runtime launcher for @yawlabs/ctxlint.
 *
 * Prefers the newest usable oam runtime (https://oamjs.org) and falls back to
 * Node. It never runs the CLI on an oam older than the floor below. The CLI
 * itself (`dist/index.js`) is runtime-agnostic -- a pre-bundled ESM entry using
 * only `node:` builtins that oam implements -- so neither path changes behavior.
 * This covers every mode the binary has -- the linter (`ctxlint [path] ...`),
 * `ctxlint init`, the MCP server (`ctxlint serve` or `--mcp-server`) and the
 * language server (`ctxlint --lsp`) -- since every argument passes through
 * untouched.
 *
 * WHY THE FALLBACK COSTS NOTHING
 * npm has already started Node to run this launcher, so falling back is a plain
 * `import()` of the CLI into THIS process: no extra spawn, no extra startup,
 * byte-identical to invoking dist/index.js directly. Finding the candidates is
 * stat-only, so a machine without oam never pays for a subprocess.
 *
 * WHAT THE OAM PATH COSTS
 * Reaching oam through an npm `bin` means Node boots first, every oam binary
 * found is asked for its version, and then oam boots to run the CLI -- so the
 * launcher is slower than either runtime alone. It exists so `npx` users get
 * oam automatically. To skip it -- and for `serve`, which an MCP host starts
 * once per session, this is the better config -- point at oam directly:
 *   { "command": "oam", "args": ["run", "<abs>/dist/index.js", "--", "serve"] }
 *
 * WHICH OAM
 * OAM_BIN, when set and usable, is used as given. Otherwise every oam binary
 * discovery can see -- the installed locations, then PATH -- is asked for its
 * version, and the NEWEST one at or above the floor wins; a tie keeps search
 * order. Taking the first binary found instead let a stale copy early in the
 * search order hide a current one later: with oam 0.9.0 installed in ~/.oam/bin
 * and 0.15.2 on PATH, the launcher bound to 0.9.0 because installed locations
 * are searched first.
 *
 * An OAM_BIN that does not exist, is below the floor, or will not run is always
 * named on stderr, and discovery carries on. It used to end discovery: a
 * missing OAM_BIN meant Node with no hint why, and an old or unrunnable one
 * meant Node even when a usable oam was installed. Discovered binaries that
 * were passed over, and an oam.cmd/oam.bat shim on PATH, are named only when NO
 * usable oam is found; when one is, the others go unmentioned.
 *
 * ALREADY RUNNING ON OAM
 * A host can resolve this package's `bin` and launch `oam run <this file>`
 * instead of `node <this file>` -- Yaw MCP does, and so does oam's sidecar
 * regression matrix. When `process.versions.oam` clears the floor, the CLI is
 * imported into THIS process exactly as the Node fallback is -- no discovery,
 * no `oam --version` probe, no second oam. OAM_BIN is a discovery input, so it
 * is not consulted on that path: the host has already chosen which oam runs.
 * With no sandbox (below), nothing here needs a FRESH oam.
 *
 * A host oam BELOW the floor never runs the CLI. It used to, whenever discovery
 * came up empty or found only an old binary. It now hands the CLI off to the
 * newest usable oam, or to Node found on PATH, or exits with an error when
 * there is neither.
 *
 * From a host oam older than 0.9.0 that handoff PIPES stdio rather than
 * inheriting it. Before 0.9.0 oam treated `stdio: 'inherit'` as `'pipe'`, so
 * an inherited handoff from such a host connected the child to pipes nobody
 * reads: measured on @yawlabs/aws-mcp's identical launcher with a real oam
 * 0.8.2 host, the MCP handshake never answered. Piping the streams explicitly
 * completes it, to both oam and Node. oam 0.9.0 and newer honor `inherit`
 * (oam CHANGELOG [0.9.0]), so a host at or above it -- like a Node host --
 * hands over the same fds untouched instead of copying every MCP/LSP byte
 * through this process. An oam host whose version cannot be read pipes: it
 * never proved it is past the bug.
 *
 * NODE_OPTIONS FROM AN OAM HOST
 * oam 0.18.0 appends its own `--permission` / `--allow-*` execArgv entries to
 * every child's NODE_OPTIONS, for any program, and an oam child reads them back
 * from there. A Node child handed such a NODE_OPTIONS either runs under a
 * permission model nobody asked it for or, for an oam-only flag such as
 * `--allow-net`, refuses to start at all (Node 22: "--allow-net= is not allowed
 * in NODE_OPTIONS", exit 9). So when THIS process is oam, every child gets an
 * env copy with those tokens removed from NODE_OPTIONS -- see childEnv. That
 * removes what was inherited through the environment. It cannot stop the host
 * oam re-appending its OWN execArgv flags at spawn time, which happens only
 * when this launcher was itself started with `--permission` -- and then the
 * grants following it to the child is the point.
 *
 * NO SANDBOX HERE -- DELIBERATELY
 * oam's `--permission` is real hardening, but it does not fit a linter.
 * ctxlint's whole purpose is to read context files the caller names at run time
 * -- CLAUDE.md, skills, agent transcripts, MCP configs, anywhere on disk -- so a
 * filesystem-read grant would have to be `*` to keep the tool working. Narrowing
 * it would turn "this path is not linted" into a silent clean result, which is
 * the worst failure mode a linter has. Of what is left, its git-backed checks
 * run `git` through simple-git, so the child-process grant would have to stay
 * open too, and it never touches the network. The sandbox would gate nothing
 * real.
 *
 * MINIMUM OAM VERSION
 * The latest oam release, 0.28.0 -- bump OAM_MIN when oam ships a newer one.
 * Only the current oam is used and verified; an older one hands off or falls
 * back to Node. The floor is that support policy, not a fix for something the
 * CLI was exposed to. Below 0.9.0 `child_process.execFile` ran its arguments
 * through a SHELL, `exec` accepted `timeout` and ignored it, `spawnSync`
 * truncated at `maxBuffer` while reporting success, and
 * `stdio: 'inherit'`/`'ignore'` both behaved as `'pipe'`. The CLI reaches none
 * of those: its only child process is `git`, started by simple-git through
 * `spawn` with the default piped stdio, and on a real oam 0.8.2 `spawn` passed
 * `git`'s arguments through no shell while `execFile` did (measured). The
 * bundle's other `child_process` call sites -- vscode-languageserver's
 * global-module lookup helpers and commander's executable subcommands -- are
 * never called. This launcher's own handoff from a pre-0.9.0 oam host does
 * meet the `inherit` bug, which is why that handoff pipes.
 *
 * SELECTION
 *   CTXLINT_RUNTIME=auto    newest usable oam, else Node (default)
 *   CTXLINT_RUNTIME=oam     newest usable oam, else exit with an error
 *                           (already running on oam at the floor satisfies it)
 *   CTXLINT_RUNTIME=node    Node: in THIS process on Node, handed off to Node
 *                           on PATH when THIS process is oam
 *   OAM_BIN=/path/to/oam    use this oam when it is usable, before discovery
 * The value is case-insensitive; anything else behaves like `auto`.
 */

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, realpathSync, writeSync } from 'node:fs';
import { constants, homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Oldest oam this launcher will use. See MINIMUM OAM VERSION above. */
const OAM_MIN = [0, 28, 0];

/**
 * Bound on each `oam --version` probe, so a wedged binary on PATH cannot hang
 * the launch. A warm oam answers in milliseconds, but a cold start on a loaded
 * Windows box has been measured past 10 s for `oam --version` alone (see
 * scripts/verify-oam-floor.mjs, whose own bound is 60 s per step). A probe that
 * runs out reads as "could not be run" and the launch falls back to Node, so a
 * bound below that cold start silently passed over a healthy oam; 30 s clears
 * it with margin, and only a binary that is actually wedged ever waits it out.
 */
const VERSION_PROBE_TIMEOUT_MS = 30_000;

// Two forms, deliberately. `import()` on Windows REJECTS a bare `C:\...` path
// with ERR_UNSUPPORTED_ESM_URL_SCHEME (it reads `c:` as a protocol), so the
// in-process fallback must use the file:// URL. spawn() needs a real path.
const SERVER_URL = new URL('../dist/index.js', import.meta.url);
const SERVER_ENTRY = fileURLToPath(SERVER_URL);
const isWin = process.platform === 'win32';
const exe = isWin ? 'oam.exe' : 'oam';

/** Identity for de-duplicating paths: resolved, and case-folded on Windows. */
function pathKey(p) {
  let key = p;
  try {
    key = realpathSync(p);
  } catch {
    // Unresolvable: fall back to the literal path.
  }
  return isWin ? key.toLowerCase() : key;
}

/**
 * Every oam binary discovery can see, in search order, de-duplicated. Stat-only,
 * never a subprocess.
 *
 * Installed locations come BEFORE PATH, so when two binaries report the same
 * version the installed copy wins the tie. Someone who develops oam itself
 * usually has oam/target/release on PATH, and cargo replaces that binary
 * underneath running processes. Both forms are checked on Windows: the
 * installer defaults to %LOCALAPPDATA%\oam\bin there, but oam's docs name
 * ~/.oam/bin first. OAM_INSTALL_DIR, oam's own install-target variable (oam
 * docs/cli-reference.md), is searched before both when it is set: an oam
 * installed there and not on PATH was otherwise never found.
 *
 * PATH is resolved manually rather than by spawning `which`/`where`, which would
 * cost a subprocess on every launch just to decide whether to spawn.
 *
 * Windows: `.exe` ONLY -- deliberately narrower than PATHEXT. Node refuses to
 * run a .cmd/.bat through execFile/spawn without `shell: true` (EINVAL, and for
 * spawn it throws SYNCHRONOUSLY rather than emitting 'error'), so walking the
 * full PATHEXT list would hand back a path this launcher cannot execute. A
 * skipped shim is still reported when no usable oam is found -- see findOamShim.
 *
 * scripts/lib/oam-discovery.mjs is a port of this for verify-oam-floor.mjs
 * (this file cannot be imported); launcher.test.ts fails when they disagree.
 */
function discoverOamPaths() {
  const installed = [join(homedir(), '.oam', 'bin', exe)];
  if (isWin) {
    installed.unshift(
      join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'oam', 'bin', exe),
    );
  }
  if (process.env.OAM_INSTALL_DIR) installed.unshift(join(process.env.OAM_INSTALL_DIR, exe));
  const onPath = (process.env.PATH ?? '')
    .split(delimiter)
    .filter(Boolean)
    .map((dir) => join(dir, exe));
  const seen = new Set();
  const found = [];
  for (const candidate of [...installed, ...onPath]) {
    if (!existsSync(candidate)) continue;
    const key = pathKey(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(candidate);
  }
  return found;
}

/**
 * Version text -> [major, minor, patch], or null when it does not START with
 * one (an optional leading `v` aside). A pre-release suffix (0.9.0-rc.1)
 * truncates to its base version. Reads the host's own `process.versions.oam`
 * ("0.18.0"), and the version inside a binary's `oam --version` output via
 * parseOamVersionOutput, so the two cannot disagree about what a version
 * string means, or which floor it has to clear.
 *
 * A copy of parseVersion in scripts/lib/semver.mjs: this file ships and must
 * stay self-contained, so it cannot import from scripts/. launcher.test.ts
 * holds the two to the same answers.
 */
function parseVersion(text) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(text).trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/**
 * `oam --version` output -> [major, minor, patch], or null when it is not
 * oam's. oam prints `oam X.Y.Z`, and its own self-update smoke accepts a
 * binary only when stdout starts with "oam ". The version used to be taken from
 * anywhere in the output, so ANY executable named oam that printed a version
 * >= the floor -- Node's `v22.1.0` included -- was chosen, spawned as
 * `<it> run dist/index.js`, and failed after it had started, past the point
 * where the launcher can fall back. Same copy rule as parseVersion.
 */
function parseOamVersionOutput(text) {
  const m = /^oam (\d+\.\d+\.\d+)(?:[-+\s]|$)/.exec(String(text).trim());
  return m ? parseVersion(m[1]) : null;
}

/** `oam --version` -> [major, minor, patch], or null when it cannot be read. */
function oamVersion(cmd) {
  try {
    const out = execFileSync(cmd, ['--version'], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: VERSION_PROBE_TIMEOUT_MS,
      windowsHide: true,
    });
    return parseOamVersionOutput(out);
  } catch {
    // Not executable, wrong arch, wedged, or deleted since the stat. Caller degrades.
    return null;
  }
}

/** True when `v` is at least `min`, comparing major/minor/patch in order. */
function atLeast(v, min) {
  if (!v) return false;
  for (let i = 0; i < min.length; i++) {
    if (v[i] > min[i]) return true;
    if (v[i] < min[i]) return false;
  }
  return true;
}

/**
 * The newest candidate at or above the floor, or null. `candidates` is
 * `{ path, version }[]` in search order, `version` null when unreadable.
 * Strictly-greater replaces, so a tie keeps the earlier candidate.
 *
 * Pure on purpose, like runtimePlan: the choice is testable without binaries.
 *
 * @param {{ path: string, version: number[] | null }[]} candidates
 * @returns {{ path: string, version: number[] } | null}
 */
function pickNewest(candidates) {
  /** @type {{ path: string, version: number[] } | null} */
  let best = null;
  for (const candidate of candidates) {
    if (!atLeast(candidate.version, OAM_MIN)) continue;
    if (!best || !atLeast(best.version, candidate.version)) {
      best = /** @type {{ path: string, version: number[] }} */ (candidate);
    }
  }
  return best;
}

/**
 * Where the CLI runs, decided BEFORE any discovery:
 *   "in-process"   import it into THIS process
 *   "discover"     choose an oam and spawn it, or fall back to Node
 *   "handoff-node" hand it off to Node on PATH: THIS process is an oam, and
 *                  Node was asked for
 *
 * `hostOam` is `process.versions.oam`: oam's own key, absent on Node. An oam
 * host whose version cannot be read is treated as below the floor -- it never
 * proved it is a supported oam -- and a below-floor host discovers, so it hands
 * off to a usable oam or to Node rather than running the CLI itself. There is
 * no sandbox input because this launcher has no sandbox; see NO SANDBOX HERE
 * above. The floor is OAM_MIN itself, not a parameter, so a host oam and a
 * discovered one can never be held to different minimums.
 *
 * Pure on purpose: every input is passed in, so the whole decision is testable
 * without booting a runtime.
 */
function runtimePlan({ mode, hostOam }) {
  const onOam = hostOam !== undefined;
  if (mode === 'node') return onOam ? 'handoff-node' : 'in-process';
  return atLeast(parseVersion(hostOam ?? ''), OAM_MIN) ? 'in-process' : 'discover';
}

/**
 * Write a diagnostic to stderr synchronously, so a following process.exit
 * cannot truncate it.
 *
 * Not a bare writeSync: that call can short-write (it returns a byte count) and
 * on macOS it can throw EAGAIN, because Node makes a piped stderr non-blocking
 * there rather than blocking the write. Loop over the remaining bytes, and if
 * stderr turns out to be unusable give up quietly -- failing to print a
 * diagnostic is not worth crashing a stdio server over.
 */
function errSync(message) {
  const buf = Buffer.from(message);
  let off = 0;
  for (let attempts = 0; off < buf.length && attempts < 1000; attempts++) {
    try {
      off += writeSync(2, buf, off, buf.length - off);
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err)?.code !== 'EAGAIN') return;
      // Pipe is full and the reader has not drained yet -- retry.
    }
  }
}

/**
 * An oam-named .cmd/.bat on PATH: a real install in a shape this launcher
 * cannot spawn. Looked for only when no usable oam was found, and then reported
 * rather than ignored, because "no oam binary was found" reads as "install oam"
 * -- the one thing that will not help. Windows only; there is no such shim
 * concept on POSIX.
 */
function findOamShim() {
  if (!isWin) return null;
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue;
    for (const ext of ['.cmd', '.bat']) {
      const candidate = join(dir, `oam${ext}`);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/** A Node binary on PATH, or null. Stat-only; used only when THIS process is oam. */
function findNodeOnPath() {
  const name = isWin ? 'node.exe' : 'node';
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Why a candidate was passed over, for stderr.
 *
 * Two different causes, and they need different remedies. A null `version` is
 * NOT "old": oamVersion returns null when the binary could not be run at all
 * (not executable, wrong arch, wedged, deleted between the stat and the probe)
 * or when its --version output did not parse. Telling that user to
 * `oam self-update` sends them after the one cause it definitely is not, so the
 * wording splits here, and so does the remedy in `remedyFor`.
 */
function unusableReason(path, version, label = path) {
  const min = OAM_MIN.join('.');
  return version
    ? `${label} is oam ${version.join('.')}, older than ${min}`
    : `${label} could not be run, or did not report a version this launcher understands`;
}

/**
 * Choose the oam to spawn: a usable OAM_BIN, else the newest usable discovered
 * binary. Returns the choice (or null) plus what stderr needs:
 *   overrideNote     why OAM_BIN was passed over, or null
 *   skipped          why each discovered binary was passed over, when none was
 *                    chosen
 *   passedOver       the `version` of every existing binary rejected (OAM_BIN
 *                    included), so a hard failure can name the right remedy
 *   overrideMissing  OAM_BIN was set to a path that does not exist
 */
function chooseOam() {
  const override = process.env.OAM_BIN;
  /** @type {string | null} */
  let overrideNote = null;
  let overrideMissing = false;
  /** @type {(number[] | null)[]} */
  const passedOver = [];
  if (override) {
    if (!existsSync(override)) {
      overrideNote = `OAM_BIN=${override} does not exist`;
      overrideMissing = true;
    } else {
      const version = oamVersion(override);
      if (atLeast(version, OAM_MIN)) {
        return {
          chosen: { path: override, version },
          overrideNote,
          skipped: [],
          passedOver,
          overrideMissing,
        };
      }
      overrideNote = unusableReason(override, version, `OAM_BIN=${override}`);
      passedOver.push(version);
    }
  }
  const overrideKey = override ? pathKey(override) : null;
  const candidates = discoverOamPaths()
    .filter((path) => pathKey(path) !== overrideKey)
    .map((path) => ({ path, version: oamVersion(path) }));
  const chosen = pickNewest(candidates);
  const skipped = chosen ? [] : candidates.map((c) => unusableReason(c.path, c.version));
  if (!chosen) passedOver.push(...candidates.map((c) => c.version));
  return { chosen, overrideNote, skipped, passedOver, overrideMissing };
}

/**
 * What would fix "no usable oam", one line per cause that was actually seen.
 *
 * An outdated oam is fixed by `oam self-update`, an unrunnable one by checking
 * the binary, a missing OAM_BIN by pointing it somewhere real -- and only when
 * NOTHING was found is installing the remedy. On Linux other than x64 there is
 * no oam build to install (oam publishes darwin arm64/x64, windows arm64/x64
 * and linux x64), so that line says so rather than sending someone after a
 * download that does not exist.
 */
function remedyFor({ passedOver, overrideMissing, shim }) {
  const lines = [];
  if (passedOver.some((v) => v !== null)) {
    lines.push(`Run \`oam self-update\` to get oam ${OAM_MIN.join('.')} or newer.\n`);
  }
  if (passedOver.some((v) => v === null)) {
    lines.push('Check that it is an executable oam binary for this platform.\n');
  }
  if (overrideMissing) lines.push('Point OAM_BIN at an existing oam binary, or unset it.\n');
  if (lines.length === 0 && !shim) {
    lines.push(
      process.platform === 'linux' && process.arch !== 'x64'
        ? `oam publishes no build for linux-${process.arch}, so there is nothing to install here; set OAM_BIN=/path/to/oam if you built one yourself.\n`
        : 'Install oam from https://oamjs.org, or set OAM_BIN=/path/to/oam.\n',
    );
  }
  lines.push('Or use CTXLINT_RUNTIME=node to run on Node.\n');
  return lines.join('');
}

/**
 * NODE_OPTIONS with every `--permission` / `--allow-*` token removed. See
 * NODE_OPTIONS FROM AN OAM HOST above.
 *
 * Tokens split on whitespace outside double quotes, as Node splits the
 * variable. `--allow-fs-read` / `--allow-fs-write` also take their value as the
 * next token (`--allow-fs-read /tmp`), so that is dropped with them; every
 * other `--allow-*` without `=` is a boolean and stands alone.
 */
function stripPermissionFlags(nodeOptions) {
  const tokens = nodeOptions.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  const takesValue = new Set(['--allow-fs-read', '--allow-fs-write']);
  const kept = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const name = token.split('=')[0];
    if (name === '--permission' || name === '--experimental-permission') continue;
    if (name.startsWith('--allow-')) {
      const next = tokens[i + 1];
      if (!token.includes('=') && takesValue.has(name) && next && !next.startsWith('-')) i++;
      continue;
    }
    kept.push(token);
  }
  return kept.join(' ');
}

/**
 * The env every child is spawned with: process.env itself on Node, and on an
 * oam host a copy whose NODE_OPTIONS has lost the permission flags. The one
 * place both spawn sites get their env from, so the oam and Node handoffs
 * cannot drift apart. The key is matched case-insensitively on Windows, where
 * the environment is.
 */
function childEnv() {
  if (process.versions.oam === undefined) return process.env;
  const env = { ...process.env };
  const key = Object.keys(env).find((k) =>
    isWin ? k.toUpperCase() === 'NODE_OPTIONS' : k === 'NODE_OPTIONS',
  );
  if (key === undefined) return env;
  const stripped = stripPermissionFlags(env[key]);
  if (stripped) env[key] = stripped;
  else delete env[key];
  return env;
}

/** Run the CLI in THIS process. The zero-overhead fallback. */
async function runInProcess() {
  // Point argv[1] at the CLI first, so the in-process path is indistinguishable
  // from having executed the file directly -- an entry-point guard
  // (`import.meta.url === pathToFileURL(process.argv[1]).href`) must read true.
  // The spawn path needs no equivalent -- there argv[1] is already the CLI.
  process.argv[1] = SERVER_ENTRY;
  await import(SERVER_URL.href);
}

// ONE reporter for every failed in-process run -- the Node fallback and a
// supported oam host's in-process plan alike. runInProcess() is a bare
// import() that rejects when dist/index.js is missing, and at ESM top level an
// unhandled rejection is an uncaught exception -- replacing this launcher's
// diagnostic with a raw stack trace.
const fallbackFailed = (e) => {
  process.stderr.write(`ctxlint: could not run the CLI (${e?.message ?? e})\n`);
  process.exitCode = 1;
};

/**
 * Spawn the CLI in a child runtime and mirror its lifetime.
 *
 * `onLaunchFailed(err)` runs when the child could not be started at all; it is
 * never called once the child is running, which would double-start the CLI on
 * the same stdio.
 */
async function launchChild(cmd, args, onLaunchFailed) {
  // THIS process being an oam means one below the floor (a supported oam host
  // runs the CLI in-process) or one handing CTXLINT_RUNTIME=node off. Only an
  // oam older than 0.9.0 fails to hand over the fds on `stdio: 'inherit'`, so
  // pipe explicitly from that host, and from one whose version cannot be read;
  // see ALREADY RUNNING ON OAM.
  const hostOamVersion = process.versions.oam;
  const piped = hostOamVersion !== undefined && !atLeast(parseVersion(hostOamVersion), [0, 9, 0]);
  /** @type {import('node:child_process').ChildProcess | null} */
  let child = null;
  try {
    child = spawn(cmd, args, {
      // inherit keeps the SAME fds, so MCP's and LSP's framing on stdin/stdout
      // under `serve`/`--lsp` is untouched, and the linter's output behavior is
      // identical to running it directly. Piping preserves both as well: bytes
      // are copied unchanged, and stdin's end propagates to the child.
      stdio: piped ? ['pipe', 'pipe', 'pipe'] : 'inherit',
      env: childEnv(),
      windowsHide: true,
    });
  } catch (err) {
    // spawn() THROWS for some failures instead of emitting 'error', and the
    // 'error' listener is registered AFTER this call, so it can never observe
    // one -- an uncaught throw here kills the launcher with a raw stack trace
    // instead of falling back.
    await onLaunchFailed(err).catch(fallbackFailed);
    return;
  }

  // If the runtime cannot be executed at all (deleted between the version probe
  // and the spawn, wrong arch, permission), fall back rather than failing
  // outright. `spawned` guards against falling back AFTER the child has begun
  // running.
  //
  // Everything that assumes a live child waits for 'spawn'. A failed spawn
  // still emits 'close' (after 'error', with the negative errno as its code), so
  // an unguarded close handler would process.exit() out from under the fallback
  // onLaunchFailed has just started -- and stdin piped into a child that never
  // ran would swallow the caller's first bytes before the fallback could read
  // them. Until 'spawn', process.stdin has no reader and simply stays paused.
  let spawned = false;
  child.on('spawn', () => {
    spawned = true;
    if (piped) {
      // All three exist: stdio is ['pipe', 'pipe', 'pipe'] whenever `piped`.
      const { stdin, stdout, stderr } =
        /** @type {import('node:child_process').ChildProcessWithoutNullStreams} */ (child);
      process.stdin.pipe(stdin);
      stdout.pipe(process.stdout);
      stderr.pipe(process.stderr);
    }
    forwardSignals();
  });
  child.on('error', (err) => {
    if (spawned) return;
    // Handle the rejection instead of discarding it: a failing in-process
    // fallback would otherwise escape as an unhandled rejection, replacing
    // this launcher's diagnostic with a raw stack trace.
    onLaunchFailed(err).catch(fallbackFailed);
  });
  // A child that exits before reading everything closes its stdin; the
  // resulting EPIPE is not worth crashing over. Null when stdio is inherited.
  child.stdin?.on('error', () => {});

  // Forward termination so the server's own shutdown path runs in the child
  // rather than the child being orphaned.
  //
  // Registering ANY handler for these suppresses Node's default
  // terminate-on-signal, so the parent's exit has to be arranged explicitly.
  // `child.killed` only records that kill() was CALLED, never that the child
  // is gone, so gating on it swallows every signal after the first and wedges
  // the launcher with no escape hatch.
  //
  // Escalation is driven by a TIMER, not by counting signals. Counting is
  // ambiguous: a supervisor routinely sends SIGINT then SIGTERM milliseconds
  // apart, and a terminal Ctrl-C reaches the whole process group, so reading
  // "a second signal" as impatience hard-kills a child that is already
  // shutting down cleanly. A timer makes the count irrelevant -- ONE press is
  // enough, and a wedged child dies on schedule. setTimeout is monotonic, so
  // a wall-clock step cannot mis-gate the window either.
  //
  // POSIX vs Windows, and why we do NOT forward on Windows.
  // On POSIX child.kill(sig) delivers a real, catchable signal, so forwarding
  // is what lets the child run its shutdown. On Windows there are no POSIX
  // signals: child.kill IGNORES the name and calls TerminateProcess -- an
  // immediate hard kill (verified: a child with a SIGTERM handler never runs
  // it and dies with code=null, signal=SIGTERM). Forwarding there ABORTS the
  // graceful shutdown the console's own Ctrl-C just started, skipping the
  // child's process.on("exit") cleanup. The console has already notified the
  // child, so on Windows the timer below is the only kill we issue.
  const ESCALATE_AFTER_MS = 2000;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let escalation = null;
  // The launch try/catch above returns on failure, so the child is live here;
  // the cast only satisfies checkJs's closure narrowing (TS 7 no longer widens
  // an annotated `let child = null` for closures).
  const liveChild = /** @type {import('node:child_process').ChildProcess} */ (child);
  function forwardSignals() {
    for (const sig of /** @type {NodeJS.Signals[]} */ (['SIGINT', 'SIGTERM'])) {
      process.on(sig, () => {
        // No try/catch: kill() on an already-exited child returns false, it does
        // not throw. It throws only for a signal the platform does not know,
        // which SIGINT/SIGTERM/SIGKILL never are.
        if (!isWin) liveChild.kill(sig);
        if (escalation) return; // already counting down; further signals are noise
        escalation = setTimeout(() => {
          // Still here after its grace window. Stop waiting on it.
          liveChild.kill('SIGKILL');
          process.exit(128 + (constants.signals[sig] ?? 15));
        }, ESCALATE_AFTER_MS);
      });
    }
  }

  // Piped: wait for 'close', so the child's last stdout bytes are copied out
  // before this process exits. Inherited: 'exit' is enough, the fds were never
  // ours to drain. Either way, only for a child that actually ran -- see the
  // 'spawn' handler above.
  child.on(piped ? 'close' : 'exit', (code, signal) => {
    if (!spawned) return;
    if (escalation) clearTimeout(escalation);
    // Mirror the child's fate: a signal death becomes 128+n so callers see a
    // conventional shell exit status rather than a bare 0. ctxlint's exit code
    // is how CI reads a lint failure, so passing it through is load-bearing.
    if (signal) {
      process.exit(128 + (constants.signals[signal] ?? 15));
    }
    process.exit(code ?? 0);
  });
}

/**
 * Hand the CLI to Node on PATH. Only reachable when THIS process is oam -- one
 * below the floor, or any oam under CTXLINT_RUNTIME=node -- so there is no
 * in-process option left.
 */
async function handOffToNode(reason) {
  const node = findNodeOnPath();
  if (!node) {
    // An empty reason means CTXLINT_RUNTIME=node on a supported oam, where
    // updating oam is not the remedy.
    errSync(
      reason
        ? `ctxlint: ${reason}, and no Node was found on PATH to run the CLI instead.\n` +
            `Run \`oam self-update\` to get oam ${OAM_MIN.join('.')} or newer, or launch this command with node.\n`
        : 'ctxlint: CTXLINT_RUNTIME=node, but no Node was found on PATH to run the CLI.\n' +
            'Put node on PATH, or unset CTXLINT_RUNTIME to run on this oam.\n',
    );
    process.exit(1);
  }
  if (reason) errSync(`ctxlint: ${reason}; running on ${node} instead.\n`);
  await launchChild(node, [SERVER_ENTRY, ...process.argv.slice(2)], async (err) => {
    errSync(`ctxlint: failed to launch Node at ${node} (${err?.message ?? err})\n`);
    process.exit(1);
  });
}

/**
 * No usable oam, or the chosen one would not start, under a mode that allows
 * Node. `why` finishes the handoff note on an oam host, so it can say which of
 * the two happened.
 */
async function fallBackToNode(hostOam, why) {
  if (hostOam === undefined) {
    await runInProcess();
    return;
  }
  await handOffToNode(
    `this process is oam ${hostOam}, older than ${OAM_MIN.join('.')}, and ${why}`,
  );
}

const mode = (process.env.CTXLINT_RUNTIME ?? 'auto').toLowerCase();
const hostOam = process.versions.oam;
const plan = runtimePlan({ mode, hostOam });

if (plan === 'in-process') {
  await runInProcess().catch(fallbackFailed);
} else if (plan === 'handoff-node') {
  const belowFloor = !atLeast(parseVersion(hostOam), OAM_MIN);
  await handOffToNode(
    belowFloor ? `this process is oam ${hostOam}, older than ${OAM_MIN.join('.')}` : '',
  );
} else {
  const { chosen, overrideNote, skipped, passedOver, overrideMissing } = chooseOam();

  if (chosen) {
    if (overrideNote) {
      errSync(
        `ctxlint: ${overrideNote}; using ${chosen.path} (oam ${chosen.version.join('.')}).\n`,
      );
    }
    // `--` separates oam's own flags from the script's argv. Everything after it
    // lands in process.argv for the CLI, so the lint path, `init`, `serve` and
    // every flag survive the hop unchanged.
    await launchChild(
      chosen.path,
      ['run', SERVER_ENTRY, '--', ...process.argv.slice(2)],
      async (err) => {
        if (mode === 'oam') {
          errSync(`ctxlint: failed to launch oam at ${chosen.path} (${err?.message ?? err})\n`);
          process.exit(1);
        }
        errSync(
          `ctxlint: failed to launch oam at ${chosen.path} (${err?.message ?? err}); using Node instead.\n`,
        );
        await fallBackToNode(hostOam, 'the newer oam would not start');
      },
    );
  } else {
    const shim = findOamShim();
    const notes = [
      ...(overrideNote ? [overrideNote] : []),
      ...skipped,
      ...(shim
        ? [
            `found ${shim}, but Node cannot execute a .cmd/.bat directly -- install the native oam binary, or point OAM_BIN at one`,
          ]
        : []),
    ];
    if (mode === 'oam') {
      // Explicitly demanded, so this is a real misconfiguration -- do not
      // silently do something else.
      errSync(
        `ctxlint: CTXLINT_RUNTIME=oam but no usable oam (${OAM_MIN.join('.')} or newer) was found.\n` +
          notes.map((note) => `  ${note}\n`).join('') +
          remedyFor({ passedOver, overrideMissing, shim }),
      );
      process.exit(1);
    }
    // auto: falling back is correct, but silence is how someone never learns
    // their OAM_BIN is wrong or their oam is too old to use.
    if (notes.length > 0) errSync(`ctxlint: ${notes.join('; ')}; using Node instead.\n`);
    await fallBackToNode(hostOam, 'no newer oam was found').catch(fallbackFailed);
  }
}
