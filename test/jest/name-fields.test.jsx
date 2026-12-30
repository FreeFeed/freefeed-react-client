/* global describe, it, expect */
import { render, screen, fireEvent } from '@testing-library/react';
import { useField, useForm } from 'react-final-form-hooks';
import {
  NameInput,
  ScreenNameHint,
  UsernameHint,
  nameGroupClass,
} from '../../src/components/name-fields';
import { screenNameProblem, usernameProblem } from '../../src/utils/name-length';

const noop = () => {};
const flag = '🇫🇮'; // one grapheme, 4 UTF-16 units

function Form({ isGroup, lang, screenName: initialScreenName = '' }) {
  const form = useForm({
    onSubmit: noop,
    validate: (values) => ({
      username:
        values.username === 'reserved' ? 'other' : usernameProblem(values.username, isGroup),
      screenName: screenNameProblem(values.screenName),
    }),
    initialValues: { username: '', screenName: initialScreenName },
  });
  const username = useField('username', form.form);
  const screenName = useField('screenName', form.form);
  return (
    <>
      <div className={nameGroupClass(username)}>
        <NameInput field={username} aria-label="username" />
        <UsernameHint field={username} isGroup={isGroup} id="username-hint" lang={lang} />
      </div>
      <div className={nameGroupClass(screenName)}>
        <NameInput field={screenName} aria-label="name" />
        <ScreenNameHint field={screenName} id="name-hint" lang={lang} />
      </div>
    </>
  );
}

function renderForm(props) {
  const { container } = render(<Form {...props} />);
  return {
    username: screen.getByLabelText('username'),
    screenName: screen.getByLabelText('name'),
    usernameHint: container.querySelector('#username-hint'),
    screenNameHint: container.querySelector('#name-hint'),
  };
}

const type = (input, value) => fireEvent.change(input, { target: { value } });
const hasError = (input) => input.parentElement.classList.contains('has-error');

describe('Name fields', () => {
  it('tells about the limits of the user names', () => {
    const { usernameHint, screenNameHint } = renderForm();
    expect(usernameHint).toHaveTextContent(
      /^From 3 to 25 characters: latin letters a..z, digits 0..9$/,
    );
    expect(screenNameHint).toHaveTextContent(/^From 3 to 25 characters$/);
  });

  it('has the longer limit and allows dashes for the group usernames', () => {
    const { usernameHint } = renderForm({ isGroup: true });
    expect(usernameHint).toHaveTextContent(
      /^From 3 to 35 characters: latin letters a..z, digits 0..9, single dashes between them$/,
    );
  });

  it('shows the username counter only when the field is 75% full', () => {
    const { username, usernameHint } = renderForm({ isGroup: true });

    type(username, 'a'.repeat(26));
    expect(usernameHint).not.toHaveTextContent(/used/);

    type(username, 'a'.repeat(27));
    expect(usernameHint).toHaveTextContent(/\(27 of 35 characters used\)$/);
  });

  it('counts the display name length in graphemes and without the spaces around', () => {
    const { screenName, screenNameHint } = renderForm();
    type(screenName, `  ${flag.repeat(19)}  `);
    expect(screenNameHint).toHaveTextContent(/\(19 of 25 characters used\)$/);
  });

  it('does not count the spaces around the username', () => {
    const { username, usernameHint } = renderForm();
    type(username, ` ${'a'.repeat(19)} `);
    expect(usernameHint).toHaveTextContent(/\(19 of 25 characters used\)$/);
  });

  it('accepts the name over the limit, highlights it at once and counts it', () => {
    const { username, screenName, usernameHint, screenNameHint } = renderForm();
    type(username, 'a'.repeat(28));
    type(screenName, 'a'.repeat(28));

    expect(username.value).toBe('a'.repeat(28));
    expect(hasError(username)).toBe(true);
    expect(usernameHint).toHaveTextContent(/\(28 of 25 characters used\)$/);

    expect(screenName.value).toBe('a'.repeat(28));
    expect(hasError(screenName)).toBe(true);
    expect(screenNameHint).toHaveTextContent(/\(28 of 25 characters used\)$/);
  });

  it('speaks Russian', () => {
    const { screenName, usernameHint, screenNameHint } = renderForm({ lang: 'ru' });
    type(screenName, 'a'.repeat(20));
    expect(usernameHint).toHaveTextContent(
      /^От 3 до 25 символов: латинские буквы a..z, цифры 0..9$/,
    );
    expect(screenNameHint).toHaveTextContent(/^От 3 до 25 символов \(использовано 20 из 25\)$/);
  });

  it('highlights the incomplete name only after the user leaves the field', () => {
    const { screenName } = renderForm();
    type(screenName, 'ab');
    expect(hasError(screenName)).toBe(false);
    expect(screenName).not.toHaveAttribute('aria-invalid');

    fireEvent.blur(screenName);
    expect(hasError(screenName)).toBe(true);
    expect(screenName).toHaveAttribute('aria-invalid', 'true');

    type(screenName, 'abc');
    expect(hasError(screenName)).toBe(false);
    expect(screenName).not.toHaveAttribute('aria-invalid');
  });

  it('highlights at once the name that cannot be fixed by typing more', () => {
    const { username } = renderForm({ isGroup: true });
    type(username, 'my-');
    expect(hasError(username)).toBe(false);

    type(username, 'my--');
    expect(hasError(username)).toBe(true);
    expect(username).toHaveAttribute('aria-invalid', 'true');
  });

  it('does not allow dashes in the usernames of users', () => {
    const { username } = renderForm();
    type(username, 'my-');
    expect(hasError(username)).toBe(true);
  });

  it('highlights at once the error that is specific to the form', () => {
    const { username } = renderForm();
    type(username, 'reserved');
    expect(hasError(username)).toBe(true);
  });
});
