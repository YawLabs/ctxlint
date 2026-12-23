import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs';
import {
  parseVersion as scriptsParseVersion,
  parseOamVersionOutput as scriptsParseOamVersionOutput,
  // @ts-expect-error scripts/lib is plain JS with no type declarations
} from '../../scripts/lib/semver.mjs';
// @ts-expect-error scripts/lib is plain JS with no type declarations
import { discoverOamPaths as scriptsDiscoverOamPaths } from '../../scripts/lib/oam-discovery.mjs';

const REPO_ROOT = path.resolve(__dirname, '../..');
const LAUNCHER = path.resolve(REPO_ROOT, 'bin/ctxlint.mjs');
const CLI = path.resolve(REPO_ROOT, 'dist/index.js');
const PKG = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, 'package.json'), 'utf-8'));

// Every temp dir a test makes, removed after it. The generous hook timeout is
// for Windows, where a dir holding a hard link to the running node.exe (the
// OAM_INSTALL_DIR case) can take several retries to release.
const tmpDirs: string[] = [];
afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    try {
      fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Best effort: a locked leftover in the OS temp dir must not fail a test.
    }
  }
}, 60_000);
function mkTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

/**
 * An environment with no oam anywhere: HOME and LOCALAPPDATA point at an empty
 * directory, so the installed locations are empty, and PATH holds only the
 * directory of the Node running this test. Keeps a real oam on the developer's
 * box out of reach.
 */
function isolated(extra: Record<string, string> = {}): Record<string, string> {
  const empty = mkTmp('ctxlint-launcher-home-');
  return {
    PATH: path.dirname(process.execPath),
    USERPROFILE: empty,
    HOME: empty,
    LOCALAPPDATA: empty,
    ...extra,
  };
}
const missingOam = path.join(os.tmpdir(), 'no-such-dir', 'oam.exe');

type Plan = 'in-process' | 'discover' | 'handoff-node';
type RuntimePlan = (ctx: { mode: string; hostOam: string | undefined }) => Plan;
type Candidate = { path: string; version: number[] | null };
type PickNewest = (candidates: Candidate[]) => Candidate | null;

/** Pull named declarations out of the launcher source, loudly. */
function extract(patterns: RegExp[]): string {
  const source = fs.readFileSync(LAUNCHER, 'utf-8');
  return patterns
    .map((pattern) => {
      const match = source.match(pattern);
      if (!match) {
        throw new Error(
          `could not extract ${pattern} from bin/ctxlint.mjs -- renamed or reformatted?`,
        );
      }
      return match[0];
    })
    .join('\n');
}

const OAM_MIN_DECL = /const OAM_MIN = \[[^\]]*\];/;
const ATLEAST_DECL = /function atLeast\(v, min\) \{[\s\S]*?\n\}/;

/**
 * Evaluate the REAL `runtimePlan` source, together with the declarations it
 * closes over, without importing the launcher.
 *
 * Why not import it: the launcher's module body resolves a runtime at import
 * time and either spawns oam or imports the CLI -- which lints the importer's
 * argv and cwd and calls process.exit (see entry.test.ts) -- so importing it
 * from a test would run ctxlint inside the test worker. Making it importable
 * would mean gating that body behind an entry-point check -- a behaviour change
 * to a shipped runtime artifact whose failure mode (the guard reads false under
 * an npm shim, and the launcher silently does nothing) is worse than the gap
 * this closes. This is the same idiom tailscale-mcp's launcher test uses.
 *
 * Extracting the text exercises the shipped logic rather than a copy that can
 * drift, and a failed extraction is a loud assertion, not a silent skip.
 */
const PARSE_VERSION_DECL = /function parseVersion\(text\) \{[\s\S]*?\n\}/;
const PARSE_OAM_OUTPUT_DECL = /function parseOamVersionOutput\(text\) \{[\s\S]*?\n\}/;

function loadRuntimePlan(): RuntimePlan {
  const pieces = extract([
    OAM_MIN_DECL,
    PARSE_VERSION_DECL,
    ATLEAST_DECL,
    /function runtimePlan\(\{ mode, hostOam \}\) \{[\s\S]*?\n\}/,
  ]);
  return new Function(`${pieces}\nreturn runtimePlan;`)() as RuntimePlan;
}

function loadPickNewest(): { pickNewest: PickNewest; floor: number[] } {
  const pieces = extract([
    OAM_MIN_DECL,
    ATLEAST_DECL,
    /function pickNewest\(candidates\) \{[\s\S]*?\n\}/,
  ]);
  return new Function(`${pieces}\nreturn { pickNewest, floor: OAM_MIN };`)() as {
    pickNewest: PickNewest;
    floor: number[];
  };
}

describe('launcher runtimePlan()', () => {
  const runtimePlan = loadRuntimePlan();

  it('runs in-process when already hosted on an oam at or above the floor', () => {
    // The bug this exists for: a host that launches `oam run bin/ctxlint.mjs`
    // got a SECOND oam, because the launcher discovered and spawned one without
    // asking what it was already running on. `auto` and `oam` both have to take
    // the shortcut -- `oam` demands oam, and the host already is one.
    //
    // 0.29.0 pins the floor as inclusive (it IS the supported release), and
    // 0.100.0 pins a numeric compare: it sorts BEFORE 0.29.0 as a string, so a
    // compare over the raw text would treat a newer oam as too old.
    // 0.29.0-dev truncates to [0,29,0] in parseVersion and clears the floor;
    // ssh-mcp ranks prereleases below the floor, these launchers do not.
    for (const mode of ['auto', 'oam']) {
      for (const hostOam of [
        '0.29.0-dev',
        '0.29.0',
        '0.29.1',
        '0.30.0',
        '0.100.0',
        '1.0.0',
        '0.30.0-dev',
      ]) {
        expect(runtimePlan({ mode, hostOam }), `mode=${mode} hostOam=${hostOam}`).toBe(
          'in-process',
        );
      }
    }
  });

  it('never runs in-process on a host oam below the floor', () => {
    // Below the floor the host must hand off. Running there was the bug: only
    // the latest oam release is what ctxlint is used and verified on (see
    // MINIMUM OAM VERSION in the launcher).
    for (const mode of ['auto', 'oam']) {
      for (const hostOam of [
        // 0.28.x is below the floor; 0.28.1 pins the patch-position compare (a
        // compare that only looked at major/minor would clear the floor).
        '0.28.1',
        '0.28.0',
        '0.28.0-dev',
        '0.27.1',
        '0.27.0',
        '0.27.0-dev',
        '0.26.1',
        '0.26.0',
        '0.26.0-dev',
        '0.25.1',
        '0.25.0',
        '0.25.0-dev',
        '0.24.1',
        '0.24.0',
        '0.23.1',
        '0.23.0',
        '0.22.1',
        '0.22.0',
        '0.21.2',
        '0.21.1',
        '0.21.0',
        '0.21.0-dev',
        '0.20.2',
        '0.20.1',
        '0.20.0',
        '0.19.5',
        '0.19.4',
        '0.19.0',
        '0.19.0-dev',
        '0.18.0',
        '0.17.0',
        '0.15.2',
        '0.9.0',
        '0.8.2',
        '0.0.1',
      ]) {
        expect(runtimePlan({ mode, hostOam }), `mode=${mode} hostOam=${hostOam}`).toBe('discover');
      }
    }
  });

  it('discovers as before on Node, where process.versions has no oam key', () => {
    // An unreadable value must not count as "new enough" either: that would
    // skip discovery on a host that never proved it is a supported oam.
    for (const mode of ['auto', 'oam']) {
      for (const hostOam of [undefined, '', 'dev']) {
        expect(runtimePlan({ mode, hostOam }), `mode=${mode} hostOam=${hostOam}`).toBe('discover');
      }
    }
  });

  it('runs CTXLINT_RUNTIME=node on Node: in-process on a Node host, handed off from any oam host', () => {
    expect(runtimePlan({ mode: 'node', hostOam: undefined })).toBe('in-process');
    for (const hostOam of ['0.8.2', '0.29.0', '1.0.0', 'dev']) {
      expect(runtimePlan({ mode: 'node', hostOam }), `hostOam=${hostOam}`).toBe('handoff-node');
    }
  });
});

describe('launcher pickNewest()', () => {
  const { pickNewest, floor } = loadPickNewest();
  const at = (p: string, version: number[] | null): Candidate => ({ path: p, version });

  it('pins the floor to the latest oam release', () => {
    expect(floor).toEqual([0, 29, 0]);
  });

  it('takes the newest usable oam, not the first one found', () => {
    // The bug: discovery stopped at the first binary that existed, so an older
    // copy in an earlier location (the installed dir is searched before PATH)
    // hid a newer one later.
    const chosen = pickNewest([
      at('installed', [0, 29, 0]),
      at('path-a', [0, 30, 0]),
      at('path-b', [0, 29, 9]),
    ]);
    expect(chosen?.path).toBe('path-a');
  });

  it('compares numerically and keeps search order on a tie', () => {
    expect(pickNewest([at('a', [0, 29, 0]), at('b', [0, 100, 0])])?.path).toBe('b');
    expect(pickNewest([at('first', [0, 29, 0]), at('second', [0, 29, 0])])?.path).toBe('first');
  });

  it('skips binaries below the floor or with no readable version', () => {
    expect(
      pickNewest([at('old', [0, 9, 0]), at('broken', null), at('good', [0, 29, 0])])?.path,
    ).toBe('good');
    expect(pickNewest([at('old', [0, 28, 0]), at('broken', null)])).toBeNull();
    expect(pickNewest([at('old', [0, 24, 0]), at('broken', null)])).toBeNull();
    expect(pickNewest([])).toBeNull();
  });
});

describe('launcher version parsing', () => {
  type Parse = (text: string) => number[] | null;
  // Extracted per test, so a missing function fails these tests, not the file.
  const load = () =>
    new Function(
      `${extract([PARSE_VERSION_DECL, PARSE_OAM_OUTPUT_DECL])}\nreturn { parseVersion, parseOamVersionOutput };`,
    )() as { parseVersion: Parse; parseOamVersionOutput: Parse };

  // Unanchored, ANY executable named oam whose --version held a version
  // anywhere was taken for oam -- Node's own `v22.1.0` included -- and once it
  // was spawned nothing fell back. oam prints `oam X.Y.Z`, and oam's own
  // self-update smoke accepts a binary only when stdout starts with "oam ".
  it("reads only oam's own `oam X.Y.Z` as an oam version", () => {
    const { parseOamVersionOutput } = load();
    expect(parseOamVersionOutput('oam 0.21.1\n')).toEqual([0, 21, 1]);
    expect(parseOamVersionOutput('oam 0.21.0-dev\n')).toEqual([0, 21, 0]);
    for (const text of ['v22.1.0\n', 'not-oam 0.21.1', 'build 0.21.1 of oam', 'oam\n', '']) {
      expect(parseOamVersionOutput(text), JSON.stringify(text)).toBeNull();
    }
  });

  it('reads a host version only from its start', () => {
    const { parseVersion } = load();
    expect(parseVersion('0.20.2')).toEqual([0, 20, 2]);
    expect(parseVersion('0.21.0-dev')).toEqual([0, 21, 0]);
    expect(parseVersion('dev-0.21.0')).toBeNull();
  });

  // The launcher cannot import scripts/lib (it ships, scripts/ does not), so
  // its copies are held to the scripts' versions here.
  it('agrees with scripts/lib/semver.mjs', () => {
    const { parseVersion, parseOamVersionOutput } = load();
    for (const text of ['0.20.2', 'v1.2.3', '0.21.0-dev', 'dev', '', ' 1.0.0 ']) {
      expect(parseVersion(text), JSON.stringify(text)).toEqual(scriptsParseVersion(text));
    }
    for (const text of ['oam 0.21.1\n', 'oam 0.21.0-rc.1', 'v22.1.0', 'oam x', 'oam 1.2.3 extra']) {
      expect(parseOamVersionOutput(text), JSON.stringify(text)).toEqual(
        scriptsParseOamVersionOutput(text),
      );
    }
  });

  // scripts/verify-oam-floor.mjs measured a cold `oam --version` past 10 s on
  // a loaded Windows box. A bound below that reads a healthy oam as broken and
  // silently runs the CLI on Node instead.
  it('bounds the --version probe above the measured cold start', () => {
    const { bound } = new Function(
      `${extract([/const VERSION_PROBE_TIMEOUT_MS = [\d_]+;/])}\nreturn { bound: VERSION_PROBE_TIMEOUT_MS };`,
    )() as { bound: number };
    expect(bound).toBeGreaterThan(10_000);
  });
});

describe('launcher discoverOamPaths()', () => {
  type Discover = () => string[];
  /** The launcher's real discovery, run against a posed process. */
  function launcherDiscover(proc: { platform: string; env: Record<string, string> }): Discover {
    const pieces = extract([
      /const isWin = process\.platform === 'win32';/,
      /const exe = isWin \? 'oam\.exe' : 'oam';/,
      /function pathKey\(p\) \{[\s\S]*?\n\}/,
      /function discoverOamPaths\(\) \{[\s\S]*?\n\}/,
    ]);
    return new Function(
      'process',
      'existsSync',
      'realpathSync',
      'homedir',
      'join',
      'delimiter',
      `${pieces}\nreturn discoverOamPaths;`,
    )(
      proc,
      fs.existsSync,
      fs.realpathSync,
      () => proc.env.HOME,
      path.join,
      path.delimiter,
    ) as Discover;
  }

  // verify-oam-floor.mjs had its own discovery, which de-duplicated by case
  // only, so the oam it verified was not always the one the launcher picks.
  it('finds the same binaries, in the same order, as scripts/lib/oam-discovery.mjs', () => {
    const exeName = process.platform === 'win32' ? 'oam.exe' : 'oam';
    const home = mkTmp('ctxlint-discover-home-');
    const install = mkTmp('ctxlint-discover-install-');
    const onPath = mkTmp('ctxlint-discover-path-');
    for (const dir of [path.join(home, '.oam', 'bin'), install, onPath]) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, exeName), '');
    }
    // PATH names the install dir again (a duplicate) and a dir with no oam.
    const env = {
      HOME: home,
      LOCALAPPDATA: home,
      OAM_INSTALL_DIR: install,
      PATH: [onPath, install, home].join(path.delimiter),
    };
    const fromLauncher = launcherDiscover({ platform: process.platform, env })();
    const fromScripts = scriptsDiscoverOamPaths({ env, platform: process.platform, homedir: home });
    expect(fromLauncher).toEqual([
      path.join(install, exeName),
      path.join(home, '.oam', 'bin', exeName),
      path.join(onPath, exeName),
    ]);
    expect(fromScripts).toEqual(fromLauncher);
  });
});

type LauncherRun = { stdout: string; stderr: string; code: number | null };

/**
 * Preload source that makes the launcher's `--version` probe of each path in
 * `paths` answer `oam <version>`, the way a real oam does. Only the probe
 * (execFileSync) is posed: spawning the path still runs the real binary.
 * Imported under names no other preload uses, so it composes with them.
 */
function posingAsOam(paths: string[], version = '0.29.0'): string {
  if (paths.length === 0) return '';
  return [
    'import __poseCp from "node:child_process";',
    'import { syncBuiltinESMExports as __poseSync } from "node:module";',
    `const __posed = new Set(${JSON.stringify(paths)});`,
    'const __realExecFileSync = __poseCp.execFileSync;',
    '__poseCp.execFileSync = function (cmd, args, opts) {',
    `  if (__posed.has(cmd) && args?.[0] === "--version") return "oam ${version}\\n";`,
    '  return __realExecFileSync.call(this, cmd, args, opts);',
    '};',
    '__poseSync();',
  ].join('\n');
}

/**
 * Run the REAL bin under Node, optionally posing as oam by preloading a
 * `process.versions.oam` key, and return what it wrote.
 *
 * The unit tests above prove the decision; these prove the launcher WIRES it
 * -- that the call site actually reads `process.versions.oam` -- which no
 * amount of testing `runtimePlan` in isolation can. A real oam cannot be
 * assumed on every box this suite runs on, and the preload changes exactly the
 * one fact the launcher branches on.
 *
 * OAM_BIN is pinned to the Node binary running this test, which makes the two
 * outcomes unmistakable without a real oam. In-process, `--version` reaches
 * dist/index.js and prints the package version with exit 0. On the discovery
 * path, the preload (posingAsOam) makes the launcher's `--version` probe of
 * that Node answer `oam 0.29.0`, which clears the floor, so it is chosen and
 * the launcher spawns `node run <entry> -- --version` -- which has no `run`
 * subcommand, prints no version and exits non-zero. A usable OAM_BIN is taken
 * before discovery runs, so a real oam on the developer's box is never reached
 * either. `fakeOam` lists the paths whose probe is posed; [] poses none, and
 * Node then answers with its own `v2x.y.z`.
 *
 * Env is a whitelist so a CTXLINT_* var exported by the developer's shell
 * cannot change what is being asserted.
 */
function runLauncher(
  hostOam: string | undefined,
  extraEnv: Record<string, string> = {},
  extraPreload = '',
  fakeOam: string[] = [process.execPath],
): Promise<LauncherRun> {
  // Every run also reports, at exit, what the LAUNCHER process's argv[1] ended
  // up as. runInProcess points it at dist/index.js; a handoff leaves it on the
  // launcher. That is the only way to tell "ran in-process" from "handed off to
  // a child that printed the same version".
  const exitMarker = `import { writeSync } from "node:fs"; process.on("exit", () => { try { writeSync(2, "LAUNCHER_ARGV1=" + process.argv[1] + "\\n"); } catch {} });`;
  const posing =
    hostOam === undefined
      ? ''
      : `Object.defineProperty(process.versions, "oam", { value: ${JSON.stringify(hostOam)}, enumerable: true });`;
  const preload = [
    '--import',
    `data:text/javascript,${encodeURIComponent(
      [exitMarker, posing, posingAsOam(fakeOam), extraPreload].join('\n'),
    )}`,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...preload, LAUNCHER, '--version'], {
      env: { PATH: process.env.PATH ?? '', OAM_BIN: process.execPath, ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', reject);
    // `close` rather than `exit`, so both pipes have drained before asserting.
    child.on('close', (code) => resolve({ stdout, stderr, code }));
  });
}

// The in-process path imports dist/index.js, so the end-to-end cases need a
// build. Skip rather than fail when a developer runs `vitest` directly without
// one; `pnpm test` and `pnpm run test:run` always build first (pretest).
const buildAvailable = fs.existsSync(CLI);
// Each case boots one to three Node processes (launcher, `--version` probe,
// spawned child). 60s matches vitest.config.ts's Windows testTimeout, where a
// single `node` spawn on a contended box was measured well past 15s.
const TIMEOUT_MS = 60_000;

const servedByCli = (run: LauncherRun) => run.code === 0 && run.stdout.trim() === PKG.version;

describe('launcher on an oam host', () => {
  // A spawned child failing, not the launcher diagnosing: every launcher
  // message starts with `ctxlint: `. Without this, a launcher that fell back
  // to Node with a warning and then crashed would pass for a spawn.
  const expectSpawned = (run: LauncherRun, why: string) => {
    expect(servedByCli(run), `${why}, got ${JSON.stringify(run)}`).toBe(false);
    expect(run.code).not.toBe(0);
    expect(run.stderr).not.toMatch(/^ctxlint: /m);
  };

  it.skipIf(!buildAvailable)(
    'control: on plain Node the launcher still discovers and spawns',
    async () => {
      // Without this, the in-process cases below would also pass for a launcher
      // that ALWAYS runs in-process and never uses oam at all.
      expectSpawned(await runLauncher(undefined), 'expected a spawn');
    },
    TIMEOUT_MS,
  );

  const onOamEnvs: Record<string, string>[] = [{}, { CTXLINT_RUNTIME: 'oam' }];
  for (const extraEnv of onOamEnvs) {
    it.skipIf(!buildAvailable)(
      `runs in-process instead of spawning a nested oam (env ${JSON.stringify(extraEnv)})`,
      async () => {
        const run = await runLauncher('0.29.0', extraEnv);
        expect(servedByCli(run), JSON.stringify(run)).toBe(true);
        expect(run.stderr).toMatch(/LAUNCHER_ARGV1=.*dist[\\/]index\.js/);
      },
      TIMEOUT_MS,
    );
  }

  it.skipIf(!buildAvailable)(
    'still discovers when the host oam is below the floor',
    async () => {
      expectSpawned(await runLauncher('0.28.0'), 'a below-floor host must not shortcut');
    },
    TIMEOUT_MS,
  );
});

describe('launcher with no usable oam', () => {
  it.skipIf(!buildAvailable)(
    'passes over a binary whose --version is not oam`s, and runs on Node',
    async () => {
      // Node itself as OAM_BIN, probed for real: it answers `v2x.y.z`, which an
      // unanchored parse took for an oam past the floor -- the launcher then
      // spawned `node run <entry>`, which failed with no fallback.
      const run = await runLauncher(undefined, isolated({ OAM_BIN: process.execPath }), '', []);
      expect(servedByCli(run), JSON.stringify(run)).toBe(true);
      expect(run.stderr).toMatch(
        /^ctxlint: OAM_BIN=.* could not be run, or did not report a version this launcher understands; using Node instead\.$/m,
      );
    },
    TIMEOUT_MS,
  );

  it.skipIf(!buildAvailable)(
    'names an OAM_BIN that does not exist instead of falling back silently',
    async () => {
      const run = await runLauncher(undefined, isolated({ OAM_BIN: missingOam }));
      expect(run.code, JSON.stringify(run)).toBe(0);
      expect(run.stdout.trim()).toBe(PKG.version);
      expect(run.stderr).toMatch(/^ctxlint: OAM_BIN=.*does not exist; using Node instead\.$/m);
    },
    TIMEOUT_MS,
  );

  it.skipIf(!buildAvailable)(
    'exits 1 under CTXLINT_RUNTIME=oam rather than falling back to Node',
    async () => {
      const run = await runLauncher(
        undefined,
        isolated({ OAM_BIN: missingOam, CTXLINT_RUNTIME: 'oam' }),
      );
      expect(run.code, JSON.stringify(run)).toBe(1);
      expect(run.stdout.trim(), 'nothing may be served').toBe('');
      expect(run.stderr).toMatch(/CTXLINT_RUNTIME=oam but no usable oam \(0\.29\.0 or newer\)/);
      // The remedy names the cause that was seen: a missing OAM_BIN, not an
      // install that nothing suggests is needed.
      expect(run.stderr).toMatch(/Point OAM_BIN at an existing oam binary, or unset it\./);
      expect(run.stderr).not.toMatch(/oamjs\.org/);
      expect(run.stderr).toMatch(/Or use CTXLINT_RUNTIME=node to run on Node\./);
    },
    TIMEOUT_MS,
  );

  it.skipIf(!buildAvailable)(
    'hands a below-floor oam host off to Node rather than running on it',
    async () => {
      const run = await runLauncher('0.9.0', isolated({ OAM_BIN: missingOam }));
      expect(run.code, JSON.stringify(run)).toBe(0);
      expect(run.stdout.trim(), 'the Node child must still run the CLI').toBe(PKG.version);
      expect(run.stderr).toMatch(
        /this process is oam 0\.9\.0, older than 0\.29\.0, and no newer oam was found; running on .*node/,
      );
      // Run by the child, not in the launcher process: argv[1] was never
      // pointed at dist/index.js.
      expect(run.stderr).toMatch(/LAUNCHER_ARGV1=.*ctxlint\.mjs/);
    },
    TIMEOUT_MS,
  );

  it.skipIf(!buildAvailable)(
    'refuses to run on a below-floor oam host when there is no Node either',
    async () => {
      const noNode = mkTmp('ctxlint-launcher-nopath-');
      const run = await runLauncher('0.9.0', {
        ...isolated(),
        PATH: noNode,
        OAM_BIN: path.join(noNode, 'oam.exe'),
      });
      expect(run.code, JSON.stringify(run)).toBe(1);
      expect(run.stdout.trim(), 'nothing may be served').toBe('');
      expect(run.stderr).toMatch(/no Node was found on PATH/);
    },
    TIMEOUT_MS,
  );

  it.skipIf(!buildAvailable)(
    'still falls back when the chosen oam fails to spawn on an oam host',
    async () => {
      // The chosen binary passed its --version probe and then could not be
      // spawned (deleted or replaced in between). A failed spawn emits 'error'
      // and then 'close' with the negative errno, and on an oam host the
      // launcher waits for 'close' -- so an unguarded close handler exited the
      // launcher mid-fallback and nothing ran. The preload makes the FIRST
      // spawn target a path that does not exist (the version probe is
      // execFileSync, not spawn); the Node fallback spawns normally.
      const failFirstSpawn = [
        'import childProcess from "node:child_process";',
        'import { syncBuiltinESMExports } from "node:module";',
        'const realSpawn = childProcess.spawn;',
        'let failed = false;',
        'childProcess.spawn = function (cmd, args, opts) {',
        '  if (failed) return realSpawn.call(this, cmd, args, opts);',
        '  failed = true;',
        '  return realSpawn.call(this, cmd + ".does-not-exist", args, opts);',
        '};',
        'syncBuiltinESMExports();',
      ].join('\n');
      const run = await runLauncher(
        '0.9.0',
        isolated({ OAM_BIN: process.execPath }),
        failFirstSpawn,
      );
      expect(run.code, JSON.stringify(run)).toBe(0);
      expect(run.stdout.trim(), 'the Node fallback must still run the CLI').toBe(PKG.version);
      expect(run.stderr).toMatch(/failed to launch oam at .*using Node instead/);
      // The handoff note says the found oam would not start. "No newer oam was
      // found" would be false here: one was found, and it passed its version
      // check.
      expect(run.stderr).toMatch(
        /this process is oam 0\.9\.0, older than 0\.29\.0, and the newer oam would not start; running on .*node/,
      );
      expect(run.stderr).not.toMatch(/no newer oam was found/);
    },
    TIMEOUT_MS,
  );

  // Both spellings: the mode is read case-insensitively.
  for (const value of ['node', 'NODE']) {
    it.skipIf(!buildAvailable)(
      `hands CTXLINT_RUNTIME=${value} off to Node even on a supported oam host`,
      async () => {
        const run = await runLauncher('0.29.0', isolated({ CTXLINT_RUNTIME: value }));
        expect(run.code, JSON.stringify(run)).toBe(0);
        expect(run.stdout.trim()).toBe(PKG.version);
        expect(run.stderr).toMatch(/LAUNCHER_ARGV1=.*ctxlint\.mjs/);
      },
      TIMEOUT_MS,
    );
  }
});

type RemedyFor = (ctx: {
  passedOver: (number[] | null)[];
  overrideMissing: boolean;
  shim: string | null;
}) => string;

/**
 * The real `remedyFor`, with `process` passed in so a platform the suite is
 * not running on can be posed. Everything else it reads is the launcher's own.
 */
function loadRemedyFor(proc: { platform: string; arch: string }): RemedyFor {
  const pieces = extract([
    OAM_MIN_DECL,
    /function remedyFor\(\{ passedOver, overrideMissing, shim \}\) \{[\s\S]*?\n\}/,
  ]);
  return new Function('process', `${pieces}\nreturn remedyFor;`)(proc) as RemedyFor;
}

describe('launcher remedyFor()', () => {
  const win = loadRemedyFor({ platform: 'win32', arch: 'x64' });
  const none = { passedOver: [], overrideMissing: false, shim: null };

  it('sends an outdated oam to `oam self-update`, not to the website', () => {
    const text = win({ ...none, passedOver: [[0, 17, 0]] });
    expect(text).toMatch(/Run `oam self-update` to get oam 0\.29\.0 or newer\./);
    expect(text).not.toMatch(/oamjs\.org/);
  });

  it('sends an unrunnable oam to check the binary, not to update it', () => {
    const text = win({ ...none, passedOver: [null] });
    expect(text).toMatch(/Check that it is an executable oam binary/);
    expect(text).not.toMatch(/self-update/);
    expect(text).not.toMatch(/oamjs\.org/);
  });

  it('names every cause that was seen, once each', () => {
    const text = win({
      passedOver: [[0, 9, 0], null, [0, 17, 1]],
      overrideMissing: true,
      shim: null,
    });
    expect(text.match(/self-update/g)).toHaveLength(1);
    expect(text).toMatch(/Check that it is an executable oam binary/);
    expect(text).toMatch(/Point OAM_BIN at an existing oam binary/);
  });

  it('points at the install only when nothing was found', () => {
    expect(win(none)).toMatch(/Install oam from https:\/\/oamjs\.org/);
    // A .cmd/.bat shim is an install in a shape the launcher cannot run; its
    // own note already says what to do, and "install oam" would not help.
    expect(win({ ...none, shim: 'C:\\bin\\oam.cmd' })).not.toMatch(/oamjs\.org/);
  });

  it('does not send linux-arm64 after a build that does not exist', () => {
    const text = loadRemedyFor({ platform: 'linux', arch: 'arm64' })(none);
    expect(text).toMatch(/oam publishes no build for linux-arm64/);
    expect(text).not.toMatch(/oamjs\.org/);
    expect(loadRemedyFor({ platform: 'linux', arch: 'x64' })(none)).toMatch(/oamjs\.org/);
  });

  it('always offers CTXLINT_RUNTIME=node last', () => {
    for (const ctx of [none, { ...none, passedOver: [[0, 17, 0]] }]) {
      expect(win(ctx).trimEnd().split('\n').at(-1)).toBe(
        'Or use CTXLINT_RUNTIME=node to run on Node.',
      );
    }
  });
});

describe('launcher stripPermissionFlags()', () => {
  const strip = new Function(
    `${extract([/function stripPermissionFlags\(nodeOptions\) \{[\s\S]*?\n\}/])}\nreturn stripPermissionFlags;`,
  )() as (nodeOptions: string) => string;

  it('removes --permission and every --allow-* token', () => {
    expect(
      strip('--permission --allow-fs-read=* --allow-child-process --allow-net=example.com:443'),
    ).toBe('');
    expect(strip('--experimental-permission --allow-worker')).toBe('');
  });

  it('keeps every other flag, in order', () => {
    expect(strip('--max-old-space-size=4096 --permission --no-warnings --allow-addons')).toBe(
      '--max-old-space-size=4096 --no-warnings',
    );
  });

  it('drops the separate value of --allow-fs-read / --allow-fs-write, and nothing else', () => {
    expect(strip('--allow-fs-read /tmp --allow-fs-write "C:\\a b" --enable-source-maps')).toBe(
      '--enable-source-maps',
    );
    // A boolean --allow-* never swallows the flag after it.
    expect(strip('--allow-child-process --no-warnings')).toBe('--no-warnings');
  });

  it('leaves a quoted value holding spaces whole', () => {
    expect(strip('--require "C:\\my dir\\hook.js" --permission')).toBe(
      '--require "C:\\my dir\\hook.js"',
    );
  });
});

describe('launcher handoff from an oam host', () => {
  it.skipIf(!buildAvailable)(
    'strips oam permission flags from NODE_OPTIONS before handing off to Node',
    async () => {
      // oam 0.18.0 appends its --permission/--allow-* execArgv to a child's
      // NODE_OPTIONS. --allow-net is oam-only, and Node 22 refuses to start
      // with it there (exit 9), so an unstripped handoff never runs the CLI.
      // Set inside the preload so the launcher itself, a real Node, starts.
      const run = await runLauncher(
        '0.9.0',
        isolated({ OAM_BIN: missingOam }),
        'process.env.NODE_OPTIONS = "--allow-net=example.com:443 --permission --allow-fs-read=*";',
      );
      expect(run.code, JSON.stringify(run)).toBe(0);
      expect(run.stdout.trim(), 'the Node child must run the CLI').toBe(PKG.version);
      expect(run.stderr).toMatch(/LAUNCHER_ARGV1=.*ctxlint\.mjs/);
    },
    TIMEOUT_MS,
  );

  it.skipIf(!buildAvailable)(
    'pipes the handoff from a pre-0.9.0 oam host and still delivers its output',
    async () => {
      // 0.9.0 and newer inherit stdio (see the handoff cases above); below it
      // the launcher copies the child's streams itself.
      const run = await runLauncher('0.8.2', isolated({ OAM_BIN: missingOam }));
      expect(run.code, JSON.stringify(run)).toBe(0);
      expect(run.stdout.trim()).toBe(PKG.version);
      expect(run.stderr).toMatch(/this process is oam 0\.8\.2, older than 0\.29\.0/);
    },
    TIMEOUT_MS,
  );
});

describe('launcher discovery honours OAM_INSTALL_DIR', () => {
  it.skipIf(!buildAvailable)(
    'finds an oam installed only in OAM_INSTALL_DIR',
    async () => {
      // A stand-in "oam": the Node binary under oam's name, whose --version
      // probe is posed to answer `oam 0.29.0`. That clears the floor, so
      // discovery picks it and spawns `oam run <entry> -- --version`, which
      // Node cannot run -- the same unmistakable spawn signature the OAM_BIN
      // cases use.
      const installDir = mkTmp('ctxlint-oam-install-');
      const exeName = process.platform === 'win32' ? 'oam.exe' : 'oam';
      const fake = path.join(installDir, exeName);
      try {
        fs.linkSync(process.execPath, fake);
      } catch {
        fs.copyFileSync(process.execPath, fake);
        fs.chmodSync(fake, 0o755);
      }
      const env = isolated({ OAM_BIN: '' });
      const without = await runLauncher(undefined, env, '', [fake]);
      expect(servedByCli(without), `control: no oam anywhere, ${JSON.stringify(without)}`).toBe(
        true,
      );
      const withDir = await runLauncher(undefined, { ...env, OAM_INSTALL_DIR: installDir }, '', [
        fake,
      ]);
      expect(servedByCli(withDir), `expected a spawn, got ${JSON.stringify(withDir)}`).toBe(false);
      expect(withDir.stderr).not.toMatch(/^ctxlint: /m);
    },
    TIMEOUT_MS,
  );
});

describe('launcher in-process failure', () => {
  it.skipIf(!buildAvailable)(
    'reports a CLI that cannot be loaded on a supported oam host instead of a raw stack',
    async () => {
      // The in-process plan was the one runInProcess() call without
      // .catch(fallbackFailed): a failed import escaped as an unhandled
      // rejection. The hook makes importing dist/index.js fail.
      const failImport = [
        'import { registerHooks as __hooks } from "node:module";',
        '__hooks({ resolve(spec, ctx, next) {',
        '  if (spec.endsWith("/dist/index.js")) throw new Error("simulated load failure");',
        '  return next(spec, ctx);',
        '} });',
      ].join('\n');
      const run = await runLauncher('0.29.0', isolated(), failImport);
      expect(run.code, JSON.stringify(run)).toBe(1);
      expect(run.stderr).toMatch(/^ctxlint: could not run the CLI \(simulated load failure\)$/m);
    },
    TIMEOUT_MS,
  );
});
