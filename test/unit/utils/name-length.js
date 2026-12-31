import { describe, expect, it } from 'vitest';
import {
  INCOMPLETE,
  INVALID,
  screenNameLength,
  screenNameProblem,
  usernameProblem,
} from '../../../src/utils/name-length';

const flag = '🇫🇮'; // one grapheme, 4 UTF-16 units

describe('screenNameLength', () => {
  it('counts graphemes and ignores the surrounding spaces', () => {
    expect(screenNameLength('abc')).toBe(3);
    expect(screenNameLength('  a b  ')).toBe(3);
    expect(screenNameLength(flag.repeat(25))).toBe(25);
  });
});

describe('Name problems', () => {
  it('checks the display name: from 3 to 25 characters without the spaces around', () => {
    for (const name of ['abc', '  abc  ', 'a'.repeat(25), ` ${flag.repeat(25)} `]) {
      expect(screenNameProblem(name), name).toBe(undefined);
    }
    for (const name of ['', 'ab', ' ab ']) {
      expect(screenNameProblem(name), name).toBe(INCOMPLETE);
    }
    expect(screenNameProblem('a'.repeat(26))).toBe(INVALID);
  });

  it('checks the username of a user', () => {
    for (const name of ['abc', ' abc ', 'Abc42', 'a'.repeat(25)]) {
      expect(usernameProblem(name), name).toBe(undefined);
    }
    for (const name of ['', '  ', 'ab']) {
      expect(usernameProblem(name), name).toBe(INCOMPLETE);
    }
    for (const name of ['a b', 'a-', 'a-b-c', 'я', 'a'.repeat(26)]) {
      expect(usernameProblem(name), name).toBe(INVALID);
    }
  });

  it('checks the username of a group', () => {
    for (const name of ['abc', 'a-b-c', 'Group-42', 'a'.repeat(35)]) {
      expect(usernameProblem(name, true), name).toBe(undefined);
    }
    for (const name of ['', 'ab', 'a-', 'my-', 'a-b-', `${'a'.repeat(33)}-`]) {
      expect(usernameProblem(name, true), name).toBe(INCOMPLETE);
    }
    for (const name of ['-', '-my', 'my--', 'my--group', 'a b', 'a'.repeat(36)]) {
      expect(usernameProblem(name, true), name).toBe(INVALID);
    }
  });

  it('does not wait for more characters after the dash at the end of the full name', () => {
    expect(usernameProblem(`${'a'.repeat(34)}-`, true)).toBe(INVALID);
  });
});
