/* global vi, describe, it, expect */
import { render, screen, fireEvent } from '@testing-library/react';
import GroupCreateForm from '../../src/components/group-create-form';
import { CREATE_GROUP } from '../../src/redux/action-types';
import { StateProvider } from './state-provider';

function renderForm(groupCreateForm = {}) {
  const dispatch = vi.fn();
  const enhancer = (createStore) => (reducer, state) => ({
    ...createStore(reducer, state),
    dispatch,
  });
  render(
    <StateProvider state={{ groupCreateForm }} enhancer={enhancer}>
      <GroupCreateForm />
    </StateProvider>,
  );
  return {
    createdGroups: () =>
      dispatch.mock.calls.filter(([a]) => a.type === CREATE_GROUP).map(([a]) => a.payload),
    username: screen.queryByLabelText('Username:'),
    screenName: screen.queryByLabelText('Display name:'),
    button: screen.queryByRole('button', { name: 'Create' }),
  };
}

const type = (input, value) => fireEvent.change(input, { target: { value } });
const hasError = (input) => input.closest('.form-group').classList.contains('has-error');

describe('GroupCreateForm', () => {
  it('shows the limits of the group names', () => {
    const { username, screenName } = renderForm();
    expect(username).toHaveAccessibleDescription(/From 3 to 35 characters.*single dashes/);
    expect(screenName).toHaveAccessibleDescription(/From 3 to 25 characters/);
  });

  it('does not allow to create a group without a valid username', () => {
    const { username, button } = renderForm();
    expect(button).toBeDisabled();

    type(username, 'my--group');
    expect(button).toBeDisabled();

    type(username, 'my-group');
    expect(button).toBeEnabled();
  });

  it('highlights the wrong names: at once or after the user leaves the field', () => {
    const { username, screenName } = renderForm();

    type(username, 'ab');
    type(screenName, 'ab');
    expect(hasError(username)).toBe(false);
    expect(hasError(screenName)).toBe(false);

    fireEvent.blur(screenName);
    expect(hasError(screenName)).toBe(true);

    // Dashes are allowed here, but not two in a row
    type(username, 'my-');
    expect(hasError(username)).toBe(false);
    type(username, 'my--');
    expect(hasError(username)).toBe(true);
  });

  it('allows an empty display name but not a too short one', () => {
    const { username, screenName, button } = renderForm();
    type(username, 'abc');
    expect(button).toBeEnabled();

    type(screenName, 'ab');
    expect(button).toBeDisabled();

    type(screenName, 'abc');
    expect(button).toBeEnabled();

    // It will be sent as empty
    type(screenName, '   ');
    expect(button).toBeEnabled();
  });

  it('requires the display name if the username is too long to be used as it', () => {
    const { username, screenName, button } = renderForm();
    type(username, 'a'.repeat(25));
    expect(button).toBeEnabled();

    type(username, 'a'.repeat(26));
    expect(button).toBeDisabled();
    expect(hasError(screenName)).toBe(true);
    expect(screen.getByText(/too long to be used as the display name/)).toBeInTheDocument();

    type(screenName, 'abc');
    expect(button).toBeEnabled();
    expect(screen.queryByText(/too long to be used as the display name/)).toBeNull();
  });

  it('creates the group with the trimmed names and the default privacy', () => {
    const { username, screenName, button, createdGroups } = renderForm();
    type(username, ' my-group ');
    type(screenName, ' My group ');
    type(screen.getByLabelText('Description:'), 'About');
    fireEvent.click(button);

    expect(createdGroups()).toEqual([
      {
        username: 'my-group',
        screenName: 'My group',
        description: 'About',
        isPrivate: '0',
        isProtected: '0',
        isRestricted: '0',
      },
    ]);
  });

  it('sends the selected privacy', () => {
    const { username, button, createdGroups } = renderForm();
    type(username, 'my-group');
    fireEvent.click(screen.getByLabelText(/private group/i));
    fireEvent.click(button);

    expect(createdGroups()).toEqual([
      expect.objectContaining({ isPrivate: '1', isProtected: '1', isRestricted: '0' }),
    ]);
  });

  it('does not allow to submit while the group is being created', () => {
    const { username, button } = renderForm({ status: 'loading' });
    type(username, 'my-group');
    expect(button).toBeDisabled();
  });

  it('shows the server error and keeps the form', () => {
    const { username } = renderForm({ status: 'error', errorMessage: 'Already exists' });
    expect(screen.getByRole('alert')).toHaveTextContent('Already exists');
    expect(username).toBeInTheDocument();
  });

  it('shows the link to the created group instead of the form', () => {
    const { username } = renderForm({ status: 'success', groupUrl: '/my-group' });
    expect(screen.getByRole('alert')).toHaveTextContent('Group has been created');
    expect(screen.getByRole('link')).toHaveAttribute('href', '/my-group');
    expect(username).toBeNull();
  });
});
