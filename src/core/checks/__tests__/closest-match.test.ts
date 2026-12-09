import { describe, it, expect } from 'vitest';
import { closestMatch } from '../closest-match.js';

describe('closestMatch', () => {
  it('returns the nearest candidate and its distance', () => {
    expect(closestMatch('buid', ['test', 'build', 'lint'])).toEqual({
      match: 'build',
      distance: 1,
    });
  });

  it('returns null when there are no candidates', () => {
    expect(closestMatch('build', [])).toBeNull();
  });

  it('returns an exact match at distance 0', () => {
    expect(closestMatch('lint', ['lint:fix', 'lint'])).toEqual({ match: 'lint', distance: 0 });
  });

  it('keeps the first candidate on a tie', () => {
    expect(closestMatch('cat', ['bat', 'hat'])).toEqual({ match: 'bat', distance: 1 });
  });

  it('respects maxDistance, inclusively', () => {
    expect(closestMatch('abc', ['abxy'], { maxDistance: 1 })).toBeNull();
    expect(closestMatch('abc', ['abxy'], { maxDistance: 2 })).toEqual({
      match: 'abxy',
      distance: 2,
    });
  });

  // The length-difference shortcut must not skip a candidate that wins.
  it('still finds a longer candidate after a closer-length one', () => {
    expect(closestMatch('core', ['xxxx', 'cores'])).toEqual({ match: 'cores', distance: 1 });
  });

  it('compares case-insensitively on request, returning the candidate as written', () => {
    expect(closestMatch('README', ['readme.md', 'Readme'])).toEqual({
      match: 'Readme',
      distance: 5,
    });
    expect(closestMatch('README', ['readme.md', 'Readme'], { ignoreCase: true })).toEqual({
      match: 'Readme',
      distance: 0,
    });
  });

  it('accepts any iterable of candidates', () => {
    expect(closestMatch('srv', new Set(['src', 'dist']))).toEqual({ match: 'src', distance: 1 });
  });
});
