import cn from 'classnames';

import {
  NAME_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  GROUP_USERNAME_MAX_LENGTH,
  SCREEN_NAME_MAX_LENGTH,
  INCOMPLETE,
  screenNameLength,
} from '../utils/name-length';

// Username and display name controls for use with react-final-form-hooks. The
// validation error of the field should be the kind of the problem with the name
// (see usernameProblem and screenNameProblem) or any other value specific to
// the form.

// The fraction of the limit after which the character counter is shown
const COUNTER_THRESHOLD_RATIO = 0.75;

const enRu = (lang, enString, ruString) => (lang === 'ru' ? ruString : enString);

// The field with an error is highlighted when the user has left it, or at once
// if the name is wrong in a way that cannot be fixed by typing more
const showsError = (field) =>
  field.meta.error !== undefined && (field.meta.touched || field.meta.error !== INCOMPLETE);

/**
 * The class name of the element that wraps the name field, its label and its
 * hint.
 */
export function nameGroupClass(field, baseClass = 'form-group') {
  return cn(baseClass, showsError(field) && 'has-error');
}

/**
 * Text input for the username or for the display name. It does not limit the
 * text length: a too long name is highlighted and can be edited in place.
 */
export function NameInput({ field, ...additionalProps }) {
  return (
    <input
      type="text"
      aria-invalid={showsError(field) || undefined}
      {...field.input}
      {...additionalProps}
    />
  );
}

/**
 * The help text under the display name field. Shows the character counter when
 * the name is almost as long as the limit or is longer.
 */
export function ScreenNameHint({ field, id, lang = 'en' }) {
  return (
    <LengthHint
      id={id}
      length={screenNameLength(field.input.value)}
      maxLength={SCREEN_NAME_MAX_LENGTH}
      lang={lang}
    >
      {enRu(
        lang,
        `From ${NAME_MIN_LENGTH} to ${SCREEN_NAME_MAX_LENGTH} characters`,
        `От ${NAME_MIN_LENGTH} до ${SCREEN_NAME_MAX_LENGTH} символов`,
      )}
    </LengthHint>
  );
}

/**
 * The help text under the username field. Group usernames are longer and can
 * contain dashes.
 */
export function UsernameHint({ field, id, isGroup = false, lang = 'en' }) {
  const maxLength = isGroup ? GROUP_USERNAME_MAX_LENGTH : USERNAME_MAX_LENGTH;
  return (
    <LengthHint id={id} length={field.input.value.trim().length} maxLength={maxLength} lang={lang}>
      {enRu(
        lang,
        `From ${NAME_MIN_LENGTH} to ${maxLength} characters: latin letters a..z, digits 0..9`,
        `От ${NAME_MIN_LENGTH} до ${maxLength} символов: латинские буквы a..z, цифры 0..9`,
      )}
      {isGroup && enRu(lang, ', single dashes between them', ', одиночные дефисы между ними')}
    </LengthHint>
  );
}

function LengthHint({ id, length, maxLength, lang, children }) {
  return (
    <p id={id} className="help-block">
      {children}
      {length >= maxLength * COUNTER_THRESHOLD_RATIO &&
        enRu(
          lang,
          ` (${length} of ${maxLength} characters used)`,
          ` (использовано ${length} из ${maxLength})`,
        )}
    </p>
  );
}
