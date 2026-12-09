import { describe, it, expect } from 'vitest';
import {
  COMMAND_WRAPPERS,
  endsWithContinuation,
  hookShellWords,
  shellWords,
  stripCommandPrefix,
  wrapperFlagTakesValue,
} from '../shell-words.js';
import { WRAPPERS } from '../exit-status.js';

describe('shellWords', () => {
  it('splits on blanks and removes quotes', () => {
    expect(shellWords(`./gradlew ":a:b" 'x y' -Pk=v`)).toEqual([
      './gradlew',
      ':a:b',
      'x y',
      '-Pk=v',
    ]);
  });

  it('stops at the first control operator or redirection', () => {
    expect(shellWords('./mvnw -pl core test && echo done')).toEqual([
      './mvnw',
      '-pl',
      'core',
      'test',
    ]);
    expect(shellWords('./gradlew build | tail')).toEqual(['./gradlew', 'build']);
    expect(shellWords('./gradlew build; x')).toEqual(['./gradlew', 'build']);
    expect(shellWords('./gradlew build > out.log')).toEqual(['./gradlew', 'build']);
  });

  it('drops a trailing comment but keeps a # inside a word', () => {
    expect(shellWords('./gradlew a#b # note')).toEqual(['./gradlew', 'a#b']);
  });

  it('keeps a `<placeholder>` in its word instead of reading a redirection', () => {
    expect(shellWords('./mvnw -pl <module> test')).toEqual(['./mvnw', '-pl', '<module>', 'test']);
    expect(shellWords('./mvnw -pl :<module>-core')).toEqual(['./mvnw', '-pl', ':<module>-core']);
  });

  it('returns null on an unterminated quote', () => {
    expect(shellWords('./gradlew ":a:b')).toBeNull();
  });
});

describe('endsWithContinuation', () => {
  it('reads a lone trailing marker as a continuation', () => {
    expect(endsWithContinuation(['./mvnw', '-pl', 'core', '\\'])).toBe(true);
    expect(endsWithContinuation(['mvnw', '-pl', 'core', '^'])).toBe(true);
    expect(endsWithContinuation(['./mvnw', '-pl', 'core', '`'])).toBe(true);
  });

  it('reads a marker glued to the last word as a continuation', () => {
    expect(endsWithContinuation(['./mvnw', '-pl', 'core\\'])).toBe(true);
    expect(endsWithContinuation(['mvnw', '-pl', 'core^'])).toBe(true);
    expect(endsWithContinuation(['./mvnw', '-pl', 'core`'])).toBe(true);
  });

  it('ignores a marker that is not last, and a lone marker with no command', () => {
    expect(endsWithContinuation(['./mvnw', 'a\\ b', 'test'])).toBe(false);
    expect(endsWithContinuation(['\\'])).toBe(false);
    expect(endsWithContinuation([])).toBe(false);
  });
});

describe('stripCommandPrefix', () => {
  it('drops leading assignments', () => {
    expect(stripCommandPrefix(['JAVA_HOME=/opt/jdk', 'A=1', './gradlew', 'build'])).toEqual([
      './gradlew',
      'build',
    ]);
  });

  it('drops env and sudo with their flags and flag values', () => {
    expect(stripCommandPrefix(['sudo', '-u', 'ci', './gradlew', ':a:b'])).toEqual([
      './gradlew',
      ':a:b',
    ]);
    expect(stripCommandPrefix(['env', '-u', 'CI', 'A=1', './mvnw', 'test'])).toEqual([
      './mvnw',
      'test',
    ]);
    expect(stripCommandPrefix(['sudo', '--user=ci', './gradlew'])).toEqual(['./gradlew']);
  });

  it("does not read sudo's -h (help) as taking a value", () => {
    expect(stripCommandPrefix(['sudo', '-h', './gradlew', ':a:b'])).toEqual(['./gradlew', ':a:b']);
  });

  it('drops sh / bash running a script file, but not sh -c', () => {
    expect(stripCommandPrefix(['sh', 'gradlew', ':a:test'])).toEqual(['gradlew', ':a:test']);
    expect(stripCommandPrefix(['bash', '-c', './gradlew x'])).toEqual([
      'bash',
      '-c',
      './gradlew x',
    ]);
  });

  it('returns [] when nothing follows the prefix', () => {
    expect(stripCommandPrefix(['A=1'])).toEqual([]);
    expect(stripCommandPrefix(['sudo', '-u', 'ci'])).toEqual([]);
  });
});

describe('COMMAND_WRAPPERS', () => {
  it('is the source of exit-status WRAPPERS (plus the package runners)', () => {
    for (const [name, flags] of Object.entries(COMMAND_WRAPPERS)) {
      expect(WRAPPERS[name]).toEqual(flags);
    }
    expect(Object.keys(WRAPPERS).sort()).toEqual(
      [...Object.keys(COMMAND_WRAPPERS), 'npx', 'bunx'].sort(),
    );
  });

  it('wrapperFlagTakesValue only for a listed, separate-value flag', () => {
    expect(wrapperFlagTakesValue('sudo', '-u')).toBe(true);
    expect(wrapperFlagTakesValue('sudo', '-h')).toBe(false);
    expect(wrapperFlagTakesValue('sudo', '--user=ci')).toBe(false);
    expect(wrapperFlagTakesValue('nice', '-n')).toBe(true);
    expect(wrapperFlagTakesValue('ls', '-u')).toBe(false);
    expect(wrapperFlagTakesValue('toString', '-u')).toBe(false);
  });
});

describe('hookShellWords', () => {
  const texts = (cmd: string) => hookShellWords(cmd).map((w) => w.text);
  const starts = (cmd: string) =>
    hookShellWords(cmd)
      .filter((w) => w.commandStart)
      .map((w) => w.text);

  it('joins adjacent quoted and unquoted pieces into one word', () => {
    expect(texts(`"$CLAUDE_PROJECT_DIR"/.claude/hooks/x.sh 'a b'c`)).toEqual([
      '$CLAUDE_PROJECT_DIR/.claude/hooks/x.sh',
      'a bc',
    ]);
  });

  it('keeps reading after operators and inside parentheses', () => {
    expect(texts('a && (b; c) | d')).toEqual(['a', 'b', 'c', 'd']);
    expect(starts('a && (b; c) | d')).toEqual(['a', 'b', 'c', 'd']);
  });

  it('marks redirection targets and does not let `&>` start a command', () => {
    const words = hookShellWords('cmd &> log ./x.sh && b &>> l2 c');
    expect(words.map((w) => [w.text, w.redirectTarget, w.commandStart])).toEqual([
      ['cmd', false, true],
      ['log', true, false],
      ['./x.sh', false, false],
      ['b', false, true],
      ['l2', true, false],
      ['c', false, false],
    ]);
  });

  it('a background `&` still starts a new command', () => {
    expect(starts('a & ./b.sh')).toEqual(['a', './b.sh']);
  });

  it('keeps command position across leading assignments', () => {
    expect(starts('A=1 B=2 ./run.sh x')).toEqual(['A=1', 'B=2', './run.sh']);
  });

  it('runs an unterminated quote to the end of the line', () => {
    expect(texts(`bash 'a b`)).toEqual(['bash', 'a b']);
    expect(texts(`bash "a b`)).toEqual(['bash', 'a b']);
  });

  it('escapes only shell-special characters with an unquoted backslash', () => {
    expect(texts('echo a\\ b C:\\x\\y.ps1')).toEqual(['echo', 'a b', 'C:\\x\\y.ps1']);
  });
});
