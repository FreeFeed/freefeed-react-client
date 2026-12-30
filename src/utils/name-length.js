// Length limits of usernames and display names, the same as on the server

export const NAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 25;
export const GROUP_USERNAME_MAX_LENGTH = 35;
export const SCREEN_NAME_MAX_LENGTH = 25;

const graphemeSegmenter =
  typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/**
 * The length of the display name as the server counts it: in graphemes (not in
 * UTF-16 units) and without the surrounding spaces.
 *
 * @param {string} text
 * @returns {number}
 */
export function screenNameLength(text) {
  const name = text.trim();
  return graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(name)).length
    : Array.from(name).length;
}

// The kinds of problems with a name, for use as the validation errors of the
// form fields. The user can fix an incomplete name just by typing more, so
// there is no need to bother them until they leave the field. An invalid name
// cannot be fixed this way.
export const INCOMPLETE = 'incomplete';
export const INVALID = 'invalid';

/**
 * Checks the display name as the server does.
 *
 * @param {string} text
 * @returns {undefined | typeof INCOMPLETE | typeof INVALID} undefined if the
 * name is valid
 */
export function screenNameProblem(text) {
  const length = screenNameLength(text);
  if (length > SCREEN_NAME_MAX_LENGTH) {
    return INVALID;
  }
  return length < NAME_MIN_LENGTH ? INCOMPLETE : undefined;
}

const USERNAME_RE = /^[a-z\d]+$/i;
// Letters and digits with single dashes between them. The trailing dash is
// allowed here: it means that the name is not complete yet.
const GROUP_USERNAME_START_RE = /^[a-z\d]+(-[a-z\d]+)*-?$/i;

/**
 * Checks the username of a user or of a group as the server does (the stop
 * lists are not checked here). The surrounding spaces are ignored.
 *
 * @param {string} text
 * @param {boolean} [isGroup]
 * @returns {undefined | typeof INCOMPLETE | typeof INVALID} undefined if the
 * name is valid
 */
export function usernameProblem(text, isGroup = false) {
  const name = text.trim();
  const maxLength = isGroup ? GROUP_USERNAME_MAX_LENGTH : USERNAME_MAX_LENGTH;
  if (name === '') {
    return INCOMPLETE;
  }
  if (name.length > maxLength || !(isGroup ? GROUP_USERNAME_START_RE : USERNAME_RE).test(name)) {
    return INVALID;
  }
  if (name.endsWith('-')) {
    // There must be a room for a character after the dash
    return name.length < maxLength ? INCOMPLETE : INVALID;
  }
  return name.length < NAME_MIN_LENGTH ? INCOMPLETE : undefined;
}
